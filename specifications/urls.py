from django.urls import path
from specifications.views import (
    CategoryAttributeListCreateView,
    CategoryFilterAttributesView,
    ProductSpecificationsView,
)

# =======================================================================
# Specifications API URLs
# =======================================================================
urlpatterns = [
    path(
        "categories/<int:category_id>/filter-attributes/",
        CategoryFilterAttributesView.as_view(),
        name="category-filter-attributes",
    ),
    path(
        "specifications/attributes/",
        CategoryAttributeListCreateView.as_view(),
        name="specification-attribute-list",
    ),
    path(
        "products/<int:product_id>/specifications/",
        ProductSpecificationsView.as_view(),
        name="product-specifications",
    ),
]
