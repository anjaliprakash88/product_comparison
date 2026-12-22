from django.urls import path
from products.views import (
    BrandListView,
    CategoryListView,
    ClassificationListView,
    ProductDocumentDeleteView,
    ProductDocumentDownloadView,
    ProductDocumentListCreateView,
    ProductListView,
    ProductDetailView
)

# =======================================================================
# Products API URLs
# =======================================================================
urlpatterns = [
    path("categories/", CategoryListView.as_view(), name="category-list"),
    path("classifications/", ClassificationListView.as_view(), name="classification-list"),
    path("brands/", BrandListView.as_view(), name="brand-list"),
    path("products/", ProductListView.as_view(), name="product-list"),
    path("products/<int:pk>/", ProductDetailView.as_view(), name="product-detail"),
    path(
        "products/documents/",
        ProductDocumentListCreateView.as_view(),
        name="product-document-list",
    ),
    path(
        "products/documents/<int:doc_id>/",
        ProductDocumentDeleteView.as_view(),
        name="product-document-delete",
    ),
    path(
        "products/documents/<int:doc_id>/download/",
        ProductDocumentDownloadView.as_view(),
        name="product-document-download",
    ),
]
