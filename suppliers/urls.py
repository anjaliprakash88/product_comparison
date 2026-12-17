from django.urls import path
from suppliers.views import PointOfContactListCreateView, SupplierListCreateView

# =======================================================================
# Suppliers & Contacts API URLs
# =======================================================================
urlpatterns = [
    path("suppliers/", SupplierListCreateView.as_view(), name="supplier-list"),
    path("contacts/", PointOfContactListCreateView.as_view(), name="contact-list"),
]

