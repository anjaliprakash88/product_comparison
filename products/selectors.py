from django.db.models import Q
from products.models import Product, ProductCategory


# =======================================================================
# Fetch Active Product Categories
# =======================================================================
def get_active_categories():
    return ProductCategory.objects.filter(is_active=True)


# =======================================================================
# Fetch Active Products with Optional Filters
# =======================================================================
def get_active_products(category_id=None, search=None):
    qs = Product.objects.select_related("category").filter(status=Product.Status.ACTIVE)
    if category_id:
        qs = qs.filter(category_id=category_id)
    if search and search.strip():
        term = search.strip()
        qs = qs.filter(
            Q(product_name__icontains=term)
            | Q(product_code__icontains=term)
            | Q(description__icontains=term)
        )
    return qs