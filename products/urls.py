from django.urls import path
from products.views import CategoryListView, ProductListView

# =======================================================================
# Products API URLs
# =======================================================================
urlpatterns = [
    path("categories/", CategoryListView.as_view(), name="category-list"),
    path("products/", ProductListView.as_view(), name="product-list"),
]