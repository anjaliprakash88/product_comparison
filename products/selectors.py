from decimal import Decimal
from django.db.models import Q
from common.utils import convert_price, parse_decimal, validate_min_max
from products.models import (
    Brand,
    Product,
    ProductCategory,
    ProductClassification,
    ProductDocument,
)


# =======================================================================
# Fetch Active Product Categories
# =======================================================================
def get_active_categories():
    return ProductCategory.objects.filter(is_active=True)


# =======================================================================
# Fetch Active Product Classifications (Grouping)
# =======================================================================
def get_active_classifications():
    return ProductClassification.objects.filter(is_active=True)


# =======================================================================
# Fetch Active Brands
# =======================================================================
def get_active_brands():
    return Brand.objects.filter(is_active=True)


# =======================================================================
# Fetch Active Products with Optional Filters
# =======================================================================
def get_active_products(
    category_id=None,
    classification_id=None,
    brand_id=None,
    manufacturer_id=None,
    distributor_id=None,
    country=None,
    search=None,
    min_price=None,
    max_price=None,
    price_currency="USD",
):
    qs = (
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
            "certificates__approval_requirement__authority",
            "documents",
        )
        .filter(status=Product.Status.ACTIVE)
    )
    if category_id:
        qs = qs.filter(category_id=category_id)
    if classification_id:
        qs = qs.filter(classification_id=classification_id)
    if brand_id:
        qs = qs.filter(brand_id=brand_id)
    if manufacturer_id:
        qs = qs.filter(manufacturer_id=manufacturer_id)
    if distributor_id:
        qs = qs.filter(distributor_id=distributor_id)
    if country and country.strip():
        qs = qs.filter(country_of_origin__iexact=country.strip())
    if search and search.strip():
        term = search.strip()
        qs = qs.filter(
            Q(name__icontains=term)
            | Q(sku__icontains=term)
            | Q(description__icontains=term)
            | Q(brand__name__icontains=term)
            | Q(manufacturer__supplier_name__icontains=term)
            | Q(distributor__supplier_name__icontains=term)
            | Q(country_of_origin__icontains=term)
        )

    parsed_min = parse_decimal(min_price)
    parsed_max = parse_decimal(max_price)
    validate_min_max(parsed_min, parsed_max)

    if parsed_min is not None or parsed_max is not None:
        curr = (price_currency or "USD").strip().upper()
        if curr not in ("USD", "AED"):
            curr = "USD"
        other_curr = "AED" if curr == "USD" else "USD"

        same_q = Q(currency__iexact=curr)
        other_q = Q(currency__iexact=other_curr)
        if parsed_min is not None:
            same_q &= Q(unit_price__gte=parsed_min)
            other_q &= Q(unit_price__gte=convert_price(Decimal(parsed_min), curr, other_curr))
        if parsed_max is not None:
            same_q &= Q(unit_price__lte=parsed_max)
            other_q &= Q(unit_price__lte=convert_price(Decimal(parsed_max), curr, other_curr))
        qs = qs.filter(unit_price__isnull=False).filter(same_q | other_q)

    return qs


# =======================================================================
# Fetch Product General Documents
# =======================================================================
def get_product_documents(product_id=None):
    qs = ProductDocument.objects.select_related("product").all()
    if product_id:
        qs = qs.filter(product_id=product_id)
    return qs
