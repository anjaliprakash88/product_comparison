from django.db.models import Prefetch, Q

from accreditations.models import ApprovalRequirement
from products.models import Product
from specifications.models import CategoryAttribute
from tenders.models import Tender, TenderRequirement


# =======================================================================
# Fetch Optimized Tender Requirements Queryset
# =======================================================================
def get_tender_requirements_queryset(*, tender_id: int | None = None):
    qs = (
        TenderRequirement.objects.select_related(
            "tender",
            "category",
            "classification",
        )
        .prefetch_related(
            "specifications__attribute",
            "certificates__approval_requirement",
            "candidate_products__product__manufacturer",
            "selections__product__manufacturer",
            "selections__supplier_offer__supplier_product__supplier",
        )
        .order_by("boq_number", "id")
    )
    if tender_id is not None:
        qs = qs.filter(tender_id=tender_id)
    return qs


# =======================================================================
# Fetch Tenders Queryset with Optional Filters & Prefetched Relations
# =======================================================================
def get_tender_queryset(
    *,
    status: str | None = None,
    tender_type: str | None = None,
    buyer_portal_id: int | None = None,
    search: str | None = None,
):
    qs = Tender.objects.select_related("buyer_portal", "created_by").prefetch_related(
        "documents",
        Prefetch(
            "requirements",
            queryset=get_tender_requirements_queryset(),
        ),
    )

    if status and status.strip():
        qs = qs.filter(status=status.strip())
    if tender_type and tender_type.strip():
        qs = qs.filter(tender_type=tender_type.strip())
    if buyer_portal_id is not None:
        qs = qs.filter(buyer_portal_id=buyer_portal_id)
    if search and search.strip():
        term = search.strip()
        qs = qs.filter(
            Q(tender_number__icontains=term)
            | Q(title__icontains=term)
            | Q(buyer_portal__buyer_company__icontains=term)
        )

    return qs


# =======================================================================
# Search Active Product Catalogue for a BOQ Requirement
# =======================================================================
def search_catalogue_for_requirement(
    requirement: TenderRequirement,
    *,
    search: str | None = None,
    category_id: int | None = None,
    classification_id: int | None = None,
):
    qs = Product.objects.filter(status=Product.Status.ACTIVE).select_related(
        "category",
        "classification",
        "brand",
        "manufacturer",
        "distributor",
    )

    target_category_id = category_id or requirement.category_id
    target_classification_id = classification_id or requirement.classification_id

    if target_category_id:
        qs = qs.filter(category_id=target_category_id)
    if target_classification_id:
        qs = qs.filter(classification_id=target_classification_id)

    if search and search.strip():
        term = search.strip()
        qs = qs.filter(
            Q(name__icontains=term)
            | Q(sku__icontains=term)
            | Q(description__icontains=term)
            | Q(brand__name__icontains=term)
            | Q(manufacturer__supplier_name__icontains=term)
        )

    candidate_ids = set(
        requirement.candidate_products.values_list("product_id", flat=True)
    )
    selected_ids = set(
        requirement.selections.values_list("product_id", flat=True)
    )

    return list(qs.order_by("sku", "id")), candidate_ids, selected_ids


# =======================================================================
# Fetch Dynamic Category Technical & Approval Template for BOQ Setup
# =======================================================================
def get_category_requirement_template(
    *,
    category_id: int,
    country_id: int | None = None,
):
    attr_qs = CategoryAttribute.objects.filter(
        category_id=category_id,
        is_active=True,
    ).order_by("display_order", "id")

    cert_qs = ApprovalRequirement.objects.select_related(
        "authority",
        "country",
    ).filter(
        category_id=category_id,
        is_active=True,
    )
    if country_id is not None:
        cert_qs = cert_qs.filter(country_id=country_id)

    return {
        "attributes": list(attr_qs),
        "certificates": list(cert_qs),
    }
