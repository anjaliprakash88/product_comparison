from django.db.models import Exists, OuterRef, Q
from django.utils import timezone

from accreditations.models import ApprovalRequirement, ProductCertificate
from common.utils import parse_decimal, validate_min_max
from supplier_offers.models import SupplierOffer
from suppliers.models import Supplier


# =======================================================================
# Fetch Filtered & Sorted Active Supplier Offers
# =======================================================================
def get_filtered_offers(filters: dict):
    today = timezone.now().date()
    qs = (
        SupplierOffer.objects.select_related(
            "supplier_product",
            "supplier_product__supplier",
            "supplier_product__product",
            "supplier_product__product__category",
            "supplier_product__product__classification",
            "supplier_product__product__brand",
            "supplier_product__product__manufacturer",
            "supplier_product__product__distributor",
            "supplier_product__product__point_of_contact",
        )
        .prefetch_related(
            "supplier_product__product__attribute_values__attribute",
            "supplier_product__product__certificates",
        )
        .filter(
            offer_status=SupplierOffer.OfferStatus.ACTIVE,
            supplier_product__supplier__status=Supplier.Status.ACTIVE,
        )
        .filter(Q(valid_until__isnull=True) | Q(valid_until__gte=today))
    )

    if category_id := filters.get("category_id"):
        qs = qs.filter(supplier_product__product__category_id=category_id)

    if classification_id := filters.get("classification_id"):
        qs = qs.filter(supplier_product__product__classification_id=classification_id)

    if brand_id := filters.get("brand_id"):
        qs = qs.filter(supplier_product__product__brand_id=brand_id)

    if product_id := filters.get("product_id"):
        qs = qs.filter(supplier_product__product_id=product_id)

    if search := (filters.get("search") or "").strip():
        qs = qs.filter(
            Q(supplier_product__product__name__icontains=search)
            | Q(supplier_product__product__sku__icontains=search)
            | Q(supplier_product__product__description__icontains=search)
            | Q(supplier_product__product__brand__name__icontains=search)
            | Q(supplier_product__supplier__supplier_name__icontains=search)
            | Q(supplier_product__model_number__icontains=search)
        )

    if currency := filters.get("currency"):
        qs = qs.filter(currency__iexact=currency)

    min_price = parse_decimal(filters.get("min_price"))
    max_price = parse_decimal(filters.get("max_price"))
    validate_min_max(min_price, max_price)

    if min_price is not None:
        qs = qs.filter(unit_price__gte=min_price)
    if max_price is not None:
        qs = qs.filter(unit_price__lte=max_price)

    if max_moq := filters.get("max_moq"):
        qs = qs.filter(minimum_order_quantity__lte=max_moq)

    if max_delivery_days := filters.get("max_delivery_days"):
        qs = qs.filter(delivery_days__lte=max_delivery_days)

    if stock_availability := filters.get("stock_availability"):
        qs = qs.filter(stock_availability=stock_availability)

    if supplier_type := filters.get("supplier_type"):
        qs = qs.filter(supplier_product__supplier__supplier_type=supplier_type)

    if supplier_ids := filters.get("supplier_ids"):
        qs = qs.filter(supplier_product__supplier_id__in=supplier_ids)

    if country := filters.get("country"):
        qs = qs.filter(
            Q(supplier_product__supplier__country__iexact=country)
            | Q(supplier_product__product__country_of_origin__iexact=country)
        )

    spec_filters = filters.get("specifications") or {}
    for raw_attr_id, values in spec_filters.items():
        if not values:
            continue
        try:
            attr_id = int(raw_attr_id)
        except (TypeError, ValueError) as exc:
            raise ValueError(f"Invalid specification attribute id: {raw_attr_id}") from exc

        value_list = values if isinstance(values, (list, tuple, set)) else [values]
        cleaned = [str(v) for v in value_list if v not in (None, "")]
        if cleaned:
            qs = qs.filter(
                supplier_product__product__attribute_values__attribute_id=attr_id,
                supplier_product__product__attribute_values__value_text__in=cleaned,
            )

    cert_status = filters.get("certification_status")
    mandatory_only = bool(filters.get("mandatory_only"))

    if cert_status:
        cert_q = Q(product_id=OuterRef("supplier_product__product_id"))
        if cert_status == "expired":
            cert_q &= Q(expiry_date__lt=today)
        elif cert_status == "valid":
            cert_q &= Q(expiry_date__isnull=True) | Q(expiry_date__gte=today)
        qs = qs.filter(Exists(ProductCertificate.objects.filter(cert_q)))

    if mandatory_only:
        req_q = Q(
            category_id=OuterRef("supplier_product__product__category_id"),
            is_mandatory=True,
            is_active=True,
        )
        qs = qs.filter(Exists(ApprovalRequirement.objects.filter(req_q)))

    sort_by = filters.get("sort_by", "unit_price")
    allowed_sorts = {
        "unit_price",
        "-unit_price",
        "delivery_days",
        "-delivery_days",
        "id",
    }
    if sort_by not in allowed_sorts:
        sort_by = "unit_price"

    return qs.distinct().order_by(sort_by)
