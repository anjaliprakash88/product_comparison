from django.urls import path
from products.views import (
    BrandListView,
    CategoryListView,
    ClassificationListView,
    ProductListView,
)

# =======================================================================
# Products API URLs
# =======================================================================
urlpatterns = [
    path("categories/", CategoryListView.as_view(), name="category-list"),
    path("classifications/", ClassificationListView.as_view(), name="classification-list"),
    path("brands/", BrandListView.as_view(), name="brand-list"),
    path("products/", ProductListView.as_view(), name="product-list"),
]
