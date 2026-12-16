from django.urls import path
from comparisons.views import CompareOffersView, SaveComparisonView

# =======================================================================
# Comparisons API URLs
# =======================================================================
urlpatterns = [
    path("comparisons/compare/", CompareOffersView.as_view(), name="compare-offers"),
    path("comparisons/save/", SaveComparisonView.as_view(), name="save-comparison"),
]