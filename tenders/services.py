from decimal import Decimal
from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils import timezone

from accreditations.models import ProductCertificate
from products.models import Product, ProductDocument
from supplier_offers.models import SupplierOffer
from suppliers.models import Supplier, SupplierProduct
from tenders.models import (
    CandidateProduct,
    Tender,
    TenderProductSelection,
    TenderRequirement,
)


# =======================================================================
# Selection Quantity Allocation Summary Helper
# =======================================================================
def get_selection_quantity_summary(requirement: TenderRequirement) -> dict:
    selections = list(requirement.selections.all())
    total_selected = sum(
        (s.selected_quantity for s in selections),
        Decimal("0"),
    )
    remaining = requirement.quantity - total_selected
    return {
        "required_quantity": str(requirement.quantity),
        "selected_quantity": str(total_selected),
        "remaining_quantity": str(max(remaining, Decimal("0"))),
        "is_fully_mapped": (
            requirement.quantity > 0 and total_selected == requirement.quantity
        ),
        "is_partially_mapped": (
            Decimal("0") < total_selected < requirement.quantity
        ),
        "is_split": len(selections) > 1,
    }


# =======================================================================
# Synchronize Tender Workflow Status Based on BOQ Progress
# =======================================================================
def sync_tender_selection_status(tender: Tender) -> None:
    if tender.status == Tender.Status.SUBMITTED:
        return

    requirements = list(
        tender.requirements.prefetch_related("selections", "candidate_products")
    )
    if not requirements:
        return

    all_fully_mapped = True
    any_sourcing_activity = False

    for req in requirements:
        selections = list(req.selections.all())
        total_selected = sum(
            (s.selected_quantity for s in selections),
            Decimal("0"),
        )
        if req.quantity <= 0 or total_selected != req.quantity:
            all_fully_mapped = False
        if selections or list(req.candidate_products.all()):
            any_sourcing_activity = True

    if all_fully_mapped:
        target_status = Tender.Status.SELECTED
    elif any_sourcing_activity:
        if tender.status == Tender.Status.COMPARING:
            target_status = Tender.Status.COMPARING
        else:
            target_status = Tender.Status.SOURCING
    else:
        return

    if tender.status != target_status:
        tender.status = target_status
        tender.save(update_fields=["status", "updated_at"])


# =======================================================================
# Mark Tender Status as Comparing When Candidates Are Evaluated
# =======================================================================
def mark_tender_comparing(requirement: TenderRequirement) -> None:
    tender = requirement.tender
    if tender.status in (
        Tender.Status.DRAFT,
        Tender.Status.UNDER_REVIEW,
        Tender.Status.SOURCING,
    ):
        tender.status = Tender.Status.COMPARING
        tender.save(update_fields=["status", "updated_at"])


# =======================================================================
# Validate Product Eligibility Against BOQ Requirement
# =======================================================================
def _validate_product_for_requirement(
    requirement: TenderRequirement,
    product: Product,
) -> None:
    if product.status != Product.Status.ACTIVE:
        raise ValidationError(
            f"Product '{product.sku}' is not active (current status: {product.status})."
        )
    if product.category_id != requirement.category_id:
        raise ValidationError(
            f"Product '{product.sku}' belongs to category '{product.category.name}', "
            f"which does not match BOQ requirement category '{requirement.category.name}'."
        )


# =======================================================================
# Validate Selection Quantity Against BOQ Requirement
# =======================================================================
def validate_selection_quantity(
    requirement: TenderRequirement,
    selected_quantity: Decimal,
    *,
    exclude_selection_id: int | None = None,
) -> None:
    if selected_quantity <= 0:
        raise ValidationError("Selected quantity must be greater than zero.")

    qs = requirement.selections.all()
    if exclude_selection_id is not None:
        qs = qs.exclude(pk=exclude_selection_id)

    existing_total = sum(
        (s.selected_quantity for s in qs),
        Decimal("0"),
    )
    if existing_total + selected_quantity > requirement.quantity:
        raise ValidationError(
            f"Total selected quantity ({existing_total + selected_quantity}) "
            f"exceeds BOQ requirement ({requirement.quantity} {requirement.uom})."
        )


# =======================================================================
# Add Single Candidate Product to BOQ Requirement
# =======================================================================
@transaction.atomic
def add_candidate_product(
    requirement: TenderRequirement,
    product: Product,
    notes: str = "",
) -> CandidateProduct:
    _validate_product_for_requirement(requirement, product)
    candidate, created = CandidateProduct.objects.get_or_create(
        requirement=requirement,
        product=product,
        defaults={"notes": notes},
    )
    if not created and notes:
        candidate.notes = notes
        candidate.save(update_fields=["notes"])

    sync_tender_selection_status(requirement.tender)
    return candidate


# =======================================================================
# Bulk Add Candidate Products to BOQ Requirement
# =======================================================================
@transaction.atomic
def add_candidate_products_bulk(
    requirement: TenderRequirement,
    product_ids: list[int],
    notes: str = "",
) -> list[CandidateProduct]:
    unique_ids = list(dict.fromkeys(product_ids))
    products = list(
        Product.objects.select_related("category").filter(pk__in=unique_ids)
    )
    if len(products) != len(unique_ids):
        raise ValidationError("One or more selected products do not exist.")

    product_map = {p.id: p for p in products}
    candidates = [
        add_candidate_product(
            requirement=requirement,
            product=product_map[pid],
            notes=notes,
        )
        for pid in unique_ids
    ]
    return candidates


# =======================================================================
# Remove Shortlisted Candidate Product from BOQ Requirement
# =======================================================================
@transaction.atomic
def remove_candidate_product(
    requirement: TenderRequirement,
    product_id: int,
) -> None:
    if requirement.selections.filter(product_id=product_id).exists():
        raise ValidationError(
            "Cannot remove a candidate product that is currently selected for this BOQ item. "
            "Delete the selection first."
        )
    deleted_count, _ = CandidateProduct.objects.filter(
        requirement=requirement,
        product_id=product_id,
    ).delete()
    if deleted_count == 0:
        raise ValidationError("Candidate product not found for this BOQ requirement.")

    sync_tender_selection_status(requirement.tender)


# =======================================================================
# Create New Supplier Product in Catalogue & Shortlist as Candidate
# =======================================================================
@transaction.atomic
def create_supplier_product_and_candidate(
    *,
    requirement: TenderRequirement,
    data: dict,
) -> tuple[Product, CandidateProduct]:
    supplier_id = data.get("supplier_id")
    supplier = (
        Supplier.objects.filter(pk=supplier_id).first() if supplier_id else None
    )

    manufacturer_obj = (
        supplier
        if (supplier and supplier.supplier_type == Supplier.SupplierType.OEM)
        else None
    )
    distributor_obj = (
        supplier
        if (supplier and supplier.supplier_type == Supplier.SupplierType.DISTRIBUTOR)
        else None
    )

    product = Product.objects.create(
        name=data["product_name"].strip(),
        sku=data["product_code"].strip(),
        description=data.get("description", ""),
        category_id=requirement.category_id,
        classification_id=(
            data.get("classification_id") or requirement.classification_id
        ),
        manufacturer=manufacturer_obj,
        distributor=distributor_obj,
        unit_price=data.get("unit_price"),
        currency=(data.get("currency") or "USD").upper(),
        delivery_days=data.get("delivery_days"),
        warranty_period=data.get("warranty_period", ""),
        status=Product.Status.ACTIVE,
    )

    if supplier is not None:
        SupplierProduct.objects.get_or_create(
            supplier=supplier,
            product=product,
            model_number=data.get("model_number", "").strip(),
            defaults={
                "manufacturer": (
                    data.get("manufacturer_name", "").strip()
                    or supplier.supplier_name
                ),
                "supplier_product_code": product.sku,
            },
        )

    note_parts = [
        p.strip()
        for p in (
            data.get("manufacturer_name"),
            data.get("model_number"),
            data.get("notes"),
        )
        if p and p.strip()
    ]
    candidate = add_candidate_product(
        requirement=requirement,
        product=product,
        notes=" | ".join(note_parts),
    )
    return product, candidate


# =======================================================================
# Validate Supplier Offer Eligibility for BOQ Selection
# =======================================================================
def _validate_supplier_offer_for_product(
    product: Product,
    supplier_offer: SupplierOffer | None,
) -> None:
    if supplier_offer is None:
        return
    if supplier_offer.supplier_product.product_id != product.id:
        raise ValidationError(
            "Selected supplier offer does not belong to the chosen product."
        )
    if supplier_offer.offer_status in (
        SupplierOffer.OfferStatus.EXPIRED,
        SupplierOffer.OfferStatus.WITHDRAWN,
    ):
        raise ValidationError(
            f"Supplier offer #{supplier_offer.id} is {supplier_offer.get_offer_status_display()} "
            "and cannot be selected."
        )
    today = timezone.now().date()
    if supplier_offer.valid_until is not None and supplier_offer.valid_until < today:
        raise ValidationError(
            f"Supplier offer #{supplier_offer.id} expired on {supplier_offer.valid_until}."
        )


# =======================================================================
# Select Product & Optional Supplier Offer for BOQ Requirement
# =======================================================================
@transaction.atomic
def select_product_for_requirement(
    *,
    requirement: TenderRequirement,
    product: Product,
    selected_quantity: Decimal,
    supplier_offer=None,
    compliance_notes: str = "",
    user=None,
) -> TenderProductSelection:
    # Lock BOQ requirement row to guard against concurrent over-allocation
    locked_req = (
        TenderRequirement.objects.select_for_update()
        .select_related("tender", "category")
        .get(pk=requirement.pk)
    )
    _validate_product_for_requirement(locked_req, product)
    _validate_supplier_offer_for_product(product, supplier_offer)

    if locked_req.selections.filter(product=product).exists():
        raise ValidationError(
            f"Product '{product.sku}' is already selected for BOQ {locked_req.boq_number}. "
            "Update its selected quantity instead."
        )

    validate_selection_quantity(locked_req, selected_quantity)
    add_candidate_product(locked_req, product)

    selection = TenderProductSelection.objects.create(
        requirement=locked_req,
        product=product,
        supplier_offer=supplier_offer,
        selected_quantity=selected_quantity,
        compliance_notes=compliance_notes,
        selected_by=user if getattr(user, "is_authenticated", False) else None,
    )

    sync_tender_selection_status(locked_req.tender)
    return selection


# =======================================================================
# Update Existing Product Selection Quantity / Notes
# =======================================================================
@transaction.atomic
def update_selection(
    selection: TenderProductSelection,
    *,
    selected_quantity: Decimal | None = None,
    compliance_notes: str | None = None,
) -> TenderProductSelection:
    locked_req = (
        TenderRequirement.objects.select_for_update()
        .select_related("tender")
        .get(pk=selection.requirement_id)
    )
    if selected_quantity is not None:
        validate_selection_quantity(
            locked_req,
            selected_quantity,
            exclude_selection_id=selection.pk,
        )
        selection.selected_quantity = selected_quantity

    if compliance_notes is not None:
        selection.compliance_notes = compliance_notes

    selection.save(update_fields=["selected_quantity", "compliance_notes"])
    sync_tender_selection_status(locked_req.tender)
    return selection


# =======================================================================
# Delete Product Selection & Re-Sync Tender Status
# =======================================================================
@transaction.atomic
def delete_selection(selection: TenderProductSelection) -> None:
    tender = selection.requirement.tender
    selection.delete()
    sync_tender_selection_status(tender)


# =======================================================================
# Build BOQ-by-BOQ Tender Compliance & Selection Sheet
# =======================================================================
def build_tender_compliance_sheet(tender: Tender) -> dict:
    rows = []
    for req in tender.requirements.all():
        req_specs = [
            {
                "attribute": s.attribute.name,
                "unit": s.attribute.unit,
                "required_value": (
                    s.value_text if s.value_text else s.value_json
                ),
                "is_mandatory": s.is_mandatory,
            }
            for s in req.specifications.all()
        ]
        req_certs = [
            {
                "certificate_name": c.certificate_name,
                "is_mandatory": c.is_mandatory,
            }
            for c in req.certificates.all()
        ]
        selections = [
            {
                "selection_id": sel.id,
                "product_id": sel.product_id,
                "product_sku": sel.product.sku,
                "product_name": sel.product.name,
                "manufacturer_name": (
                    sel.product.manufacturer.supplier_name
                    if sel.product.manufacturer
                    else None
                ),
                "supplier_offer_id": sel.supplier_offer_id,
                "supplier_name": (
                    sel.supplier_offer.supplier_product.supplier.supplier_name
                    if sel.supplier_offer_id
                    else None
                ),
                "unit_price": (
                    str(sel.supplier_offer.unit_price)
                    if sel.supplier_offer_id
                    else (
                        str(sel.product.unit_price)
                        if sel.product.unit_price is not None
                        else None
                    )
                ),
                "currency": (
                    sel.supplier_offer.currency
                    if sel.supplier_offer_id
                    else sel.product.currency
                ),
                "selected_quantity": str(sel.selected_quantity),
                "compliance_notes": sel.compliance_notes,
            }
            for sel in req.selections.all()
        ]
        summary = get_selection_quantity_summary(req)
        rows.append(
            {
                "requirement_id": req.id,
                "boq_number": req.boq_number,
                "required_product_name": req.required_product_name,
                "category": req.category.name,
                "classification": (
                    req.classification.name if req.classification else None
                ),
                "quantity": str(req.quantity),
                "uom": req.uom,
                "specifications": req_specs,
                "required_certificates": req_certs,
                "selections": selections,
                "selection_summary": summary,
                "is_mapped": summary["is_fully_mapped"],
                "has_selections": bool(selections),
            }
        )

    return {
        "tender_id": tender.id,
        "tender_number": tender.tender_number,
        "title": tender.title,
        "status": tender.status,
        "buyer_company": tender.buyer_portal.buyer_company,
        "documents_count": tender.documents.count(),
        "total_boq_items": len(rows),
        "mapped_boq_items": sum(1 for r in rows if r["is_mapped"]),
        "partially_mapped_boq_items": sum(
            1 for r in rows if r["has_selections"] and not r["is_mapped"]
        ),
        "items": rows,
    }


# =======================================================================
# Build Final Tender Submission Response Package Manifest
# =======================================================================
def build_tender_response_package(tender: Tender, *, build_uri=None) -> dict:
    compliance = build_tender_compliance_sheet(tender)

    selected_product_ids = sorted(
        {
            sel.product_id
            for req in tender.requirements.all()
            for sel in req.selections.all()
        }
    )

    certs_qs = ProductCertificate.objects.select_related("product").filter(
        product_id__in=selected_product_ids
    )
    certificates_manifest = [
        {
            "id": c.id,
            "product_id": c.product_id,
            "product_sku": c.product.sku,
            "certificate_name": c.certificate_name,
            "certificate_number": c.certificate_number,
            "issued_by": c.issued_by,
            "expiry_date": c.expiry_date,
            "has_file": bool(c.document),
            "file_url": (
                build_uri(c.document.url)
                if (c.document and build_uri is not None)
                else (c.document.url if c.document else None)
            ),
        }
        for c in certs_qs
    ]

    docs_qs = ProductDocument.objects.select_related("product").filter(
        product_id__in=selected_product_ids
    )
    product_documents_manifest = [
        {
            "id": d.id,
            "product_id": d.product_id,
            "product_sku": d.product.sku,
            "title": d.title,
            "document_type": d.document_type,
            "document_type_display": d.get_document_type_display(),
            "file_url": (
                build_uri(d.file.url)
                if (d.file and build_uri is not None)
                else (d.file.url if d.file else None)
            ),
        }
        for d in docs_qs
    ]

    tender_documents_manifest = [
        {
            "id": td.id,
            "doc_type": td.doc_type,
            "doc_type_display": td.get_doc_type_display(),
            "title": td.title,
            "file_url": (
                build_uri(td.file.url)
                if (td.file and build_uri is not None)
                else (td.file.url if td.file else None)
            ),
        }
        for td in tender.documents.all()
    ]

    submission_doc_types = {
        "final_quotation",
        "submission_document",
    }
    submission_documents_manifest = [
        d for d in tender_documents_manifest if d["doc_type"] in submission_doc_types
    ]

    return {
        "tender_id": tender.id,
        "tender_number": tender.tender_number,
        "tender_type": tender.tender_type,
        "status": tender.status,
        "submission_mode": "manual_portal_upload",
        "compliance_sheet": compliance,
        "selected_product_ids": selected_product_ids,
        "tender_documents": tender_documents_manifest,
        "submission_documents": submission_documents_manifest,
        "product_certificates": certificates_manifest,
        "product_documents": product_documents_manifest,
    }
