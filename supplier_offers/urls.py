from django.urls import path
from supplier_offers.views import FilteredOffersView

# =======================================================================
# Supplier Offers API URLs
# =======================================================================
urlpatterns = [
    path("offers/filter/", FilteredOffersView.as_view(), name="filtered-offers"),
]
