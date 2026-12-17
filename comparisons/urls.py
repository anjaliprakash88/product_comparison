from django.urls import path
from comparisons.views import (
    CompareProductsView,
    SaveComparisonView,
    SavedComparisonListView,
)

# =======================================================================
# Comparisons API URLs
# =======================================================================
urlpatterns = [
    path("comparisons/", SavedComparisonListView.as_view(), name="comparison-list"),
    path("comparisons/compare/", CompareProductsView.as_view(), name="compare-products"),
    path("comparisons/save/", SaveComparisonView.as_view(), name="save-comparison"),
]
