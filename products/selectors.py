from django.db.models import Q
from products.models import Brand, Product, ProductCategory, ProductClassification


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
    return qs
