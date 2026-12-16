from django.urls import path
from specifications.views import CategoryFilterAttributesView

# =======================================================================
# Specifications API URLs
# =======================================================================
urlpatterns = [
    path(
        "categories/<int:category_id>/filter-attributes/",
        CategoryFilterAttributesView.as_view(),
        name="category-filter-attributes",
    ),
]