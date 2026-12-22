import re
from decimal import Decimal, InvalidOperation

from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils import timezone

from accreditations.models import ApprovalRequirement
from accreditations.services import summarize_product_certificates
from common.utils import (
    USD_TO_AED_RATE,
    convert_price,
    display_or_default,
    format_min_max_range,
    format_price_with_aed,
    quantize_money,
)
from comparisons.models import ComparisonItem, ProductComparison
from products.models import Product
from tenders.models import TenderRequirement
from tenders.services import mark_tender_comparing


# =======================================================================
# Comparison Cell Formatting Helper
# =======================================================================
def _format_comparison_cell(value, *, is_not_applicable=False):
    if is_not_applicable:
        return "Not Applicable"
    return display_or_default(value, default="Not Provided")


# =======================================================================
# Format Point of Contact Helper
# =======================================================================
def _format_point_of_contact(product: Product):
    poc = product.point_of_contact
    if not poc:
        return "Not Provided"
    parts = [poc.name]
    if poc.email:
        parts.append(poc.email)
    if poc.phone:
        parts.append(poc.phone)
    return " | ".join(parts)


# =======================================================================
# Format Raw Specification Value Helper
# =======================================================================
def _format_raw_spec_value(value_text: str, value_json, unit: str = "") -> str:
    if value_text:
        raw = value_text.strip()
    elif isinstance(value_json, list):
        raw = ", ".join(map(str, value_json)).strip()
    elif value_json is not None and value_json != "":
        raw = str(value_json).strip()
    else:
        raw = ""

    if not raw:
        return ""
    unit_suffix = f" {unit}" if unit else ""
    return f"{raw}{unit_suffix}"


# =======================================================================
# Build Structured BOQ Requirement Baseline Payload
# =======================================================================
def build_requirement_baseline(requirement: TenderRequirement) -> dict:
    specs = []
    criterion_values = {
        "Classification": (
            requirement.classification.name
            if requirement.classification
            else "Any"
        ),
        "Delivery": display_or_default(
            requirement.delivery_period,
            default="Not Specified",
        ),
        "Warranty": display_or_default(
            requirement.warranty,
            default="Not Specified",
        ),
    }

    if requirement.buyer_target_price is not None:
        criterion_values["Unit Price"] = format_price_with_aed(
            requirement.buyer_target_price,
            requirement.tender.currency,
        )

    for spec in requirement.specifications.all():
        formatted = _format_raw_spec_value(
            spec.value_text,
            spec.value_json,
            spec.attribute.unit,
        )
        specs.append(
            {
                "attribute_id": spec.attribute_id,
                "attribute": spec.attribute.name,
                "unit": spec.attribute.unit,
                "value_text": spec.value_text,
                "value_json": spec.value_json,
                "display_value": formatted or "Required",
                "is_mandatory": spec.is_mandatory,
            }
        )
        criterion_values[spec.attribute.name] = formatted or (
            "Mandatory" if spec.is_mandatory else "Optional"
        )

    certs = [
        {
            "id": cert.id,
            "approval_requirement_id": cert.approval_requirement_id,
            "certificate_name": cert.certificate_name,
            "is_mandatory": cert.is_mandatory,
        }
        for cert in requirement.certificates.all()
    ]
    if certs:
        criterion_values["Certificates"] = ", ".join(
            f"{c['certificate_name']}{' (Mandatory)' if c['is_mandatory'] else ''}"
            for c in certs
        )

    return {
        "id": requirement.id,
        "tender_id": requirement.tender_id,
        "tender_number": requirement.tender.tender_number,
        "boq_number": requirement.boq_number,
        "required_product_name": requirement.required_product_name,
        "category": requirement.category.name,
        "classification": (
            requirement.classification.name
            if requirement.classification
            else None
        ),
        "quantity": str(requirement.quantity),
        "uom": requirement.uom,
        "buyer_target_price": (
            str(requirement.buyer_target_price)
            if requirement.buyer_target_price is not None
            else None
        ),
        "currency": requirement.tender.currency,
        "delivery_period": requirement.delivery_period,
        "warranty": requirement.warranty,
        "delivery_address": requirement.delivery_address,
        "standards_notes": requirement.standards_notes,
        "specifications": specs,
        "certificates": certs,
        "criterion_values": criterion_values,
    }


# =======================================================================
# Specification & Requirement Evaluation Helpers (Normalized Matching)
# =======================================================================
_NUM_RE = re.compile(r"-?\d+(?:\.\d+)?")


def _extract_number(text: str) -> Decimal | None:
    match = _NUM_RE.search(text or "")
    if not match:
        return None
    try:
        return Decimal(match.group(0))
    except InvalidOperation:
        return None


def _evaluate_spec_match(expected_raw: str, actual_raw: str) -> str:
    """Compare a product specification value against a BOQ requirement value.

    Returns one of: 'match', 'partial_match', 'mismatch', 'not_provided'.
    """
    actual_clean = (actual_raw or "").strip()
    expected_clean = (expected_raw or "").strip()

    if not actual_clean:
        return "not_provided"
    if not expected_clean:
        return "match"

    exp_lower = expected_clean.lower()
    act_lower = actual_clean.lower()

    if act_lower == exp_lower:
        return "match"

    # Handle minimum / maximum threshold phrases (e.g., "Minimum 200", ">= 200", "Max 50")
    exp_num = _extract_number(exp_lower)
    act_num = _extract_number(act_lower)
    if exp_num is not None and act_num is not None:
        if any(tok in exp_lower for tok in ("min", "minimum", ">=", "at least")):
            return "match" if act_num >= exp_num else "mismatch"
        if any(tok in exp_lower for tok in ("max", "maximum", "<=", "at most", "up to")):
            return "match" if act_num <= exp_num else "mismatch"
        # Pure numeric equivalence (e.g., "200.0" == "200" or "200°C" == "200 C")
        exp_stripped = re.sub(r"[\s°]+", "", exp_lower)
        act_stripped = re.sub(r"[\s°]+", "", act_lower)
        if exp_stripped == act_stripped or (
            exp_num == act_num
            and re.sub(r"[\d.\-\s°]+", "", exp_lower)
            == re.sub(r"[\d.\-\s°]+", "", act_lower)
        ):
            return "match"

    # Normalized token containment (e.g., "SS316" vs "Stainless Steel SS316")
    if exp_lower in act_lower or act_lower in exp_lower:
        return "partial_match"

    return "mismatch"


def _evaluate_price_against_target(
    product_price: Decimal | None,
    product_currency: str,
    target_price: Decimal | None,
    target_currency: str,
) -> str:
    if target_price is None:
        return "not_applicable"
    if product_price is None:
        return "not_provided"

    p_curr = (product_currency or "USD").upper()
    t_curr = (target_currency or "AED").upper()
    if p_curr == t_curr:
        return "match" if product_price <= target_price else "mismatch"
    if p_curr in ("USD", "AED") and t_curr in ("USD", "AED"):
        p_usd = convert_price(product_price, p_curr, "USD")
        t_usd = convert_price(target_price, t_curr, "USD")
        return "match" if p_usd <= t_usd else "mismatch"
    return "not_applicable"


# =======================================================================
# Validate Products for Comparison
# =======================================================================
def validate_products_for_comparison(
    product_ids=None,
    *,
    requirement: TenderRequirement | None = None,
):
    resolved_ids = product_ids
    if not resolved_ids and requirement is not None:
        resolved_ids = [
            cp.product_id for cp in requirement.candidate_products.all()
        ]
        if not resolved_ids:
            qs = Product.objects.filter(
                status=Product.Status.ACTIVE,
                category_id=requirement.category_id,
            )
            if requirement.classification_id:
                qs = qs.filter(classification_id=requirement.classification_id)
            resolved_ids = list(qs.values_list("id", flat=True)[:20])

    unique_ids = list(dict.fromkeys(resolved_ids or []))
    min_required = 1 if requirement is not None else 2
    if len(unique_ids) < min_required:
        if requirement is not None:
            raise ValidationError(
                "Select at least one active product to compare against this BOQ requirement."
            )
        raise ValidationError("Select at least two products for comparison.")

    products = list(
        Product.objects.select_related(
            "category",
            "classification",
            "brand",
            "manufacturer",
            "distributor",
            "point_of_contact",
        )
        .prefetch_related(
            "attribute_values__attribute",
            "category__category_attributes",
            "certificates__approval_requirement",
            "documents",
        )
        .filter(id__in=unique_ids)
    )

    if len(products) != len(unique_ids):
        raise ValidationError("One or more selected products do not exist.")

    product_map = {p.id: p for p in products}
    ordered_products = [product_map[pid] for pid in unique_ids]

    for product in ordered_products:
        if product.status != Product.Status.ACTIVE:
            raise ValidationError(f"Product {product.sku} is not active.")

    categories = {p.category_id for p in ordered_products}
    if len(categories) > 1:
        raise ValidationError("Selected products must belong to the same category.")

    if (
        requirement is not None
        and ordered_products[0].category_id != requirement.category_id
    ):
        raise ValidationError(
            f"Selected products belong to category '{ordered_products[0].category.name}', "
            f"which does not match BOQ requirement category '{requirement.category.name}'."
        )

    return ordered_products


# =======================================================================
# Build Side-by-Side Comparison Matrix & Validation Summary
# =======================================================================
def build_comparison_matrix(
    products,
    *,
    requirement: TenderRequirement | None = None,
):
    today = timezone.now().date()
    category_id = products[0].category_id
    mandatory_reqs = list(
        ApprovalRequirement.objects.filter(
            category_id=category_id,
            is_mandatory=True,
            is_active=True,
        )
    )

    req_mandatory_specs = []
    req_all_specs_by_name = {}
    req_all_certs = []
    req_mandatory_certs = []
    spec_names = []

    if requirement is not None:
        for rspec in requirement.specifications.all():
            if rspec.attribute.name not in spec_names:
                spec_names.append(rspec.attribute.name)
            req_all_specs_by_name[rspec.attribute.name] = rspec
            if rspec.is_mandatory:
                req_mandatory_specs.append(rspec)
        req_all_certs = list(requirement.certificates.all())
        req_mandatory_certs = [
            rcert for rcert in req_all_certs if rcert.is_mandatory
        ]

    columns = []
    product_spec_maps = {}
    product_raw_spec_by_attr_id = {}
    product_category_attr_sets = {}
    product_cert_eval_by_id = {}
    validation_issues = []

    for product in products:
        category_attr_names = {
            attr.name for attr in product.category.category_attributes.all()
        }
        product_category_attr_sets[product.id] = category_attr_names

        spec_map = {}
        raw_by_attr_id = {}
        for pav in product.attribute_values.all():
            attr_name = pav.attribute.name
            raw_only = _format_raw_spec_value(pav.value_text, pav.value_json, "")
            formatted_with_unit = _format_raw_spec_value(
                pav.value_text,
                pav.value_json,
                pav.attribute.unit,
            )
            spec_map[attr_name] = formatted_with_unit
            raw_by_attr_id[pav.attribute_id] = raw_only
            if attr_name not in spec_names:
                spec_names.append(attr_name)

        product_raw_spec_by_attr_id[product.id] = raw_by_attr_id

        # Validate category mandatory certificates, BOQ certificates & BOQ specs
        product_certs = list(product.certificates.all())
        valid_certs = [
            c
            for c in product_certs
            if c.expiry_date is None or c.expiry_date >= today
        ]
        valid_req_ids = {
            c.approval_requirement_id
            for c in valid_certs
            if c.approval_requirement_id
        }
        valid_cert_names = {
            c.certificate_name.strip().lower()
            for c in valid_certs
            if c.certificate_name
        }

        missing_mandatory = [
            req.approval_code
            for req in mandatory_reqs
            if req.id not in valid_req_ids
        ]
        for rcert in req_mandatory_certs:
            matched_by_id = (
                rcert.approval_requirement_id is not None
                and rcert.approval_requirement_id in valid_req_ids
            )
            matched_by_name = (
                rcert.certificate_name.strip().lower() in valid_cert_names
            )
            if not matched_by_id and not matched_by_name:
                if rcert.certificate_name not in missing_mandatory:
                    missing_mandatory.append(rcert.certificate_name)

        expired_certs = [
            c.certificate_name
            for c in product_certs
            if c.expiry_date and c.expiry_date < today
        ]

        spec_gaps = []
        for rspec in req_mandatory_specs:
            expected_raw = _format_raw_spec_value(
                rspec.value_text,
                rspec.value_json,
                "",
            )
            actual_raw = raw_by_attr_id.get(rspec.attribute_id, "")
            eval_status = _evaluate_spec_match(expected_raw, actual_raw)
            if eval_status == "not_provided":
                spec_gaps.append(f"{rspec.attribute.name} (missing)")
            elif eval_status == "mismatch":
                spec_gaps.append(
                    f"{rspec.attribute.name} ({actual_raw} != {expected_raw})"
                )

        # Evaluate overall BOQ certificate status (Match / Partial / Mismatch / Not Provided)
        cert_status = "not_applicable"
        if requirement is not None and req_all_certs:
            matched_cert_count = 0
            for rcert in req_all_certs:
                matched_by_id = (
                    rcert.approval_requirement_id is not None
                    and rcert.approval_requirement_id in valid_req_ids
                )
                matched_by_name = (
                    rcert.certificate_name.strip().lower() in valid_cert_names
                )
                if matched_by_id or matched_by_name:
                    matched_cert_count += 1
            if not product_certs:
                cert_status = "not_provided"
            elif matched_cert_count == len(req_all_certs) and not missing_mandatory:
                cert_status = "match"
            elif matched_cert_count > 0:
                cert_status = "partial_match"
            else:
                cert_status = "mismatch"
        product_cert_eval_by_id[product.id] = cert_status

        # Compute technical compliance match percentage (technical specs + certs + classification only;
        # commercial price NEVER overrides a technical or certificate mismatch).
        technical_match_percent = None
        mandatory_issues = []
        if missing_mandatory:
            mandatory_issues.append(f"Missing Certs: {', '.join(missing_mandatory)}")
        if expired_certs:
            mandatory_issues.append(f"Expired Certs: {', '.join(expired_certs)}")
        if spec_gaps:
            mandatory_issues.append(f"Spec Gaps: {', '.join(spec_gaps)}")

        if requirement is not None:
            tech_checks = []
            if requirement.classification_id:
                tech_checks.append(
                    1.0 if product.classification_id == requirement.classification_id else 0.0
                )
            for rspec in req_all_specs_by_name.values():
                expected_raw = _format_raw_spec_value(
                    rspec.value_text, rspec.value_json, ""
                )
                actual_raw = raw_by_attr_id.get(rspec.attribute_id, "")
                st = _evaluate_spec_match(expected_raw, actual_raw)
                if st == "match":
                    tech_checks.append(1.0)
                elif st == "partial_match":
                    tech_checks.append(0.5)
                else:
                    tech_checks.append(0.0)
            for rcert in req_all_certs:
                matched_by_id = (
                    rcert.approval_requirement_id is not None
                    and rcert.approval_requirement_id in valid_req_ids
                )
                matched_by_name = (
                    rcert.certificate_name.strip().lower() in valid_cert_names
                )
                tech_checks.append(1.0 if (matched_by_id or matched_by_name) else 0.0)

            if tech_checks:
                technical_match_percent = round(
                    (sum(tech_checks) / len(tech_checks)) * 100
                )
            else:
                technical_match_percent = 100 if not mandatory_issues else 0

        status_parts = []
        if missing_mandatory:
            status_parts.append(f"Missing Certs: {', '.join(missing_mandatory)}")
            validation_issues.append(
                f"{product.sku}: missing mandatory certificate(s) {', '.join(missing_mandatory)}"
            )
        if expired_certs:
            status_parts.append(f"Expired: {', '.join(expired_certs)}")
            validation_issues.append(
                f"{product.sku}: expired certificate(s) {', '.join(expired_certs)}"
            )
        if spec_gaps:
            status_parts.append(f"BOQ Spec Deviations: {', '.join(spec_gaps)}")
            validation_issues.append(
                f"{product.sku}: BOQ specification deviation(s) — {', '.join(spec_gaps)}"
            )

        compliance_status = " | ".join(status_parts) if status_parts else "Compliant"

        price_display = format_price_with_aed(product.unit_price, product.currency)
        curr_upper = (product.currency or "USD").upper()
        unit_price_usd = (
            str(convert_price(product.unit_price, curr_upper, "USD"))
            if product.unit_price is not None and curr_upper in ("USD", "AED")
            else None
        )
        unit_price_aed = (
            str(convert_price(product.unit_price, curr_upper, "AED"))
            if product.unit_price is not None and curr_upper in ("USD", "AED")
            else None
        )
        delivery_display = (
            f"{product.delivery_days} days"
            if product.delivery_days is not None
            else "Not Provided"
        )

        product_docs = list(product.documents.all())
        documents_summary = (
            ", ".join(
                f"{d.title} ({d.get_document_type_display()})"
                for d in product_docs
            )
            if product_docs
            else "Not Provided"
        )
        documents_items = [
            {
                "id": d.id,
                "title": d.title,
                "document_type": d.document_type,
                "document_type_display": d.get_document_type_display(),
            }
            for d in product_docs
        ]

        product_spec_maps[product.id] = spec_map
        columns.append(
            {
                "product_id": product.id,
                "sku": product.sku,
                "product_name": product.name,
                "category": product.category.name,
                "classification": _format_comparison_cell(
                    product.classification.name if product.classification else None
                ),
                "brand": _format_comparison_cell(
                    product.brand.name if product.brand else None
                ),
                "manufacturer": _format_comparison_cell(
                    product.manufacturer.supplier_name
                    if product.manufacturer
                    else None
                ),
                "distributor": _format_comparison_cell(
                    product.distributor.supplier_name
                    if product.distributor
                    else None
                ),
                "country": _format_comparison_cell(product.country_of_origin),
                "point_of_contact": _format_point_of_contact(product),
                "certificates": summarize_product_certificates(product),
                "documents": documents_summary,
                "document_items": documents_items,
                "compliance_status": compliance_status,
                "technical_match_percent": technical_match_percent,
                "mandatory_issues": mandatory_issues,
                "has_mandatory_mismatch": bool(mandatory_issues),
                "unit_price": price_display,
                "unit_price_usd": unit_price_usd,
                "unit_price_aed": unit_price_aed,
                "delivery": delivery_display,
                "warranty": _format_comparison_cell(product.warranty_period),
            }
        )

    rows = [
        {
            "criterion": "Product Code / SKU",
            "values": {col["product_id"]: col["sku"] for col in columns},
        },
        {
            "criterion": "Classification",
            "values": {col["product_id"]: col["classification"] for col in columns},
        },
        {
            "criterion": "Brand",
            "values": {col["product_id"]: col["brand"] for col in columns},
        },
        {
            "criterion": "Manufacturer",
            "values": {col["product_id"]: col["manufacturer"] for col in columns},
        },
        {
            "criterion": "Distributor",
            "values": {col["product_id"]: col["distributor"] for col in columns},
        },
        {
            "criterion": "Country",
            "values": {col["product_id"]: col["country"] for col in columns},
        },
        {
            "criterion": "Point of Contact",
            "values": {col["product_id"]: col["point_of_contact"] for col in columns},
        },
    ]

    for spec_name in spec_names:
        row_values = {}
        for col in columns:
            pid = col["product_id"]
            if spec_name in product_spec_maps[pid] and product_spec_maps[pid][spec_name]:
                row_values[pid] = product_spec_maps[pid][spec_name]
            elif spec_name not in product_category_attr_sets[pid]:
                row_values[pid] = _format_comparison_cell(
                    None,
                    is_not_applicable=True,
                )
            else:
                row_values[pid] = _format_comparison_cell(None)
        rows.append({"criterion": spec_name, "values": row_values})

    rows.extend(
        [
            {
                "criterion": "Certificates",
                "values": {col["product_id"]: col["certificates"] for col in columns},
            },
            {
                "criterion": "Documents",
                "values": {col["product_id"]: col["documents"] for col in columns},
            },
            {
                "criterion": "Validation Status",
                "values": {
                    col["product_id"]: col["compliance_status"] for col in columns
                },
            },
            {
                "criterion": "Unit Price",
                "values": {col["product_id"]: col["unit_price"] for col in columns},
            },
            {
                "criterion": "Delivery",
                "values": {col["product_id"]: col["delivery"] for col in columns},
            },
            {
                "criterion": "Warranty",
                "values": {col["product_id"]: col["warranty"] for col in columns},
            },
        ]
    )

    requirement_baseline = None
    if requirement is not None:
        requirement_baseline = build_requirement_baseline(requirement)
        baseline_map = requirement_baseline.get("criterion_values", {})
        product_by_id = {p.id: p for p in products}
        for row in rows:
            criterion = row["criterion"]
            if criterion in baseline_map:
                row["required"] = baseline_map[criterion]

            # Populate per-product match statuses only for relevant requirement criteria
            statuses = {}
            if criterion == "Classification":
                for col in columns:
                    pid = col["product_id"]
                    p = product_by_id[pid]
                    if not requirement.classification_id:
                        statuses[pid] = "not_applicable"
                    elif not p.classification_id:
                        statuses[pid] = "not_provided"
                    elif p.classification_id == requirement.classification_id:
                        statuses[pid] = "match"
                    else:
                        statuses[pid] = "mismatch"
            elif criterion in req_all_specs_by_name:
                rspec = req_all_specs_by_name[criterion]
                expected_raw = _format_raw_spec_value(
                    rspec.value_text, rspec.value_json, ""
                )
                for col in columns:
                    pid = col["product_id"]
                    actual_raw = product_raw_spec_by_attr_id[pid].get(
                        rspec.attribute_id, ""
                    )
                    statuses[pid] = _evaluate_spec_match(expected_raw, actual_raw)
            elif criterion == "Certificates":
                for col in columns:
                    pid = col["product_id"]
                    statuses[pid] = product_cert_eval_by_id.get(
                        pid, "not_applicable"
                    )
            elif criterion == "Unit Price":
                for col in columns:
                    pid = col["product_id"]
                    p = product_by_id[pid]
                    statuses[pid] = _evaluate_price_against_target(
                        p.unit_price,
                        p.currency,
                        requirement.buyer_target_price,
                        requirement.tender.currency,
                    )
            elif criterion == "Delivery":
                req_del = (requirement.delivery_period or "").strip()
                for col in columns:
                    pid = col["product_id"]
                    p = product_by_id[pid]
                    if not req_del:
                        statuses[pid] = "not_applicable"
                    elif p.delivery_days is None:
                        statuses[pid] = "not_provided"
                    else:
                        statuses[pid] = "match"
            elif criterion == "Warranty":
                req_war = (requirement.warranty or "").strip()
                for col in columns:
                    pid = col["product_id"]
                    p = product_by_id[pid]
                    if not req_war:
                        statuses[pid] = "not_applicable"
                    elif not (p.warranty_period or "").strip():
                        statuses[pid] = "not_provided"
                    else:
                        statuses[pid] = _evaluate_spec_match(
                            req_war, p.warranty_period
                        )
            elif criterion == "Validation Status":
                for col in columns:
                    pid = col["product_id"]
                    statuses[pid] = (
                        "mismatch" if col["has_mandatory_mismatch"] else "match"
                    )
            if statuses:
                row["statuses"] = statuses

        mark_tender_comparing(requirement)

    usd_prices = []
    for p in products:
        if p.unit_price is not None:
            c = (p.currency or "USD").upper()
            if c in ("USD", "AED"):
                usd_prices.append(convert_price(p.unit_price, c, "USD"))

    range_info = format_min_max_range(usd_prices, "USD")
    if usd_prices:
        min_usd = min(usd_prices)
        max_usd = max(usd_prices)
        diff_usd = quantize_money(max_usd - min_usd)
        min_aed = convert_price(min_usd, "USD", "AED")
        max_aed = convert_price(max_usd, "USD", "AED")
        diff_aed = quantize_money(max_aed - min_aed)
        price_summary = {
            **range_info,
            "min_usd": str(quantize_money(min_usd)),
            "max_usd": str(quantize_money(max_usd)),
            "spread_usd": str(diff_usd),
            "min_aed": str(min_aed),
            "max_aed": str(max_aed),
            "spread_aed": str(diff_aed),
            "usd_to_aed_rate": str(USD_TO_AED_RATE),
        }
    else:
        price_summary = {
            **range_info,
            "min_usd": None,
            "max_usd": None,
            "spread_usd": None,
            "min_aed": None,
            "max_aed": None,
            "spread_aed": None,
            "usd_to_aed_rate": str(USD_TO_AED_RATE),
        }

    validation = {
        "is_valid": len(validation_issues) == 0,
        "same_category": True,
        "category_name": products[0].category.name,
        "compared_count": len(products),
        "issues": validation_issues,
    }

    result = {
        "products": columns,
        "rows": rows,
        "validation": validation,
        "price_summary": price_summary,
    }
    if requirement_baseline is not None:
        result["requirement_baseline"] = requirement_baseline

    return result


# =======================================================================
# Save Comparison Snapshot (Atomic)
# =======================================================================
@transaction.atomic
def save_comparison_snapshot(
    *,
    user,
    title,
    product_ids=None,
    requirement: TenderRequirement | None = None,
):
    products = validate_products_for_comparison(
        product_ids,
        requirement=requirement,
    )
    matrix = build_comparison_matrix(
        products,
        requirement=requirement,
    )

    comparison = ProductComparison.objects.create(
        title=title,
        requirement=requirement,
        requirement_baseline=matrix.get("requirement_baseline") or {},
        created_by=user,
    )

    items = [
        ComparisonItem(
            comparison=comparison,
            product=product,
            position=index,
            snapshot={
                row["criterion"]: row["values"][product.id]
                for row in matrix["rows"]
            },
        )
        for index, product in enumerate(products, start=1)
    ]
    ComparisonItem.objects.bulk_create(items)
    return comparison, matrix
