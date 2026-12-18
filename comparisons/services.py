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
# Validate Products for Comparison
# =======================================================================
def validate_products_for_comparison(product_ids):
    unique_ids = list(dict.fromkeys(product_ids or []))
    if len(unique_ids) < 2:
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

    return ordered_products


# =======================================================================
# Build Side-by-Side Comparison Matrix & Validation Summary
# =======================================================================
def build_comparison_matrix(products):
    today = timezone.now().date()
    category_id = products[0].category_id
    mandatory_reqs = list(
        ApprovalRequirement.objects.filter(
            category_id=category_id,
            is_mandatory=True,
            is_active=True,
        )
    )

    columns = []
    spec_names = []
    product_spec_maps = {}
    product_category_attr_sets = {}
    validation_issues = []

    for product in products:
        category_attr_names = {
            attr.name for attr in product.category.category_attributes.all()
        }
        product_category_attr_sets[product.id] = category_attr_names

        spec_map = {}
        for pav in product.attribute_values.all():
            attr_name = pav.attribute.name
            raw_val = (
                pav.value_text
                if pav.value_text
                else (", ".join(map(str, pav.value_json)) if isinstance(pav.value_json, list) else str(pav.value_json or ""))
            )
            unit_suffix = f" {pav.attribute.unit}" if (raw_val and pav.attribute.unit) else ""
            spec_map[attr_name] = f"{raw_val}{unit_suffix}" if raw_val else ""
            if attr_name not in spec_names:
                spec_names.append(attr_name)

        # Validate mandatory certificates & required specs
        product_certs = list(product.certificates.all())
        valid_req_ids = {
            c.approval_requirement_id
            for c in product_certs
            if c.approval_requirement_id
            and (c.expiry_date is None or c.expiry_date >= today)
        }
        missing_mandatory = [
            req.approval_code for req in mandatory_reqs if req.id not in valid_req_ids
        ]
        expired_certs = [
            c.certificate_name
            for c in product_certs
            if c.expiry_date and c.expiry_date < today
        ]

        if missing_mandatory:
            compliance_status = f"Missing: {', '.join(missing_mandatory)}"
            validation_issues.append(
                f"{product.sku}: missing mandatory certificate(s) {', '.join(missing_mandatory)}"
            )
        elif expired_certs:
            compliance_status = f"Expired: {', '.join(expired_certs)}"
            validation_issues.append(
                f"{product.sku}: expired certificate(s) {', '.join(expired_certs)}"
            )
        else:
            compliance_status = "Compliant"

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
                    product.manufacturer.supplier_name if product.manufacturer else None
                ),
                "distributor": _format_comparison_cell(
                    product.distributor.supplier_name if product.distributor else None
                ),
                "country": _format_comparison_cell(product.country_of_origin),
                "point_of_contact": _format_point_of_contact(product),
                "certificates": summarize_product_certificates(product),
                "documents": documents_summary,
                "document_items": documents_items,
                "compliance_status": compliance_status,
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
                row_values[pid] = _format_comparison_cell(None, is_not_applicable=True)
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

    return {
        "products": columns,
        "rows": rows,
        "validation": validation,
        "price_summary": price_summary,
    }


# =======================================================================
# Save Comparison Snapshot (Atomic)
# =======================================================================
@transaction.atomic
def save_comparison_snapshot(*, user, title, product_ids):
    products = validate_products_for_comparison(product_ids)
    matrix = build_comparison_matrix(products)

    comparison = ProductComparison.objects.create(
        title=title,
        created_by=user,
    )

    items = [
        ComparisonItem(
            comparison=comparison,
            product=product,
            position=index,
            snapshot={
                row["criterion"]: row["values"][product.id] for row in matrix["rows"]
            },
        )
        for index, product in enumerate(products, start=1)
    ]
    ComparisonItem.objects.bulk_create(items)
    return comparison, matrix
