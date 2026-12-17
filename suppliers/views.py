from rest_framework.generics import ListCreateAPIView
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import IsAuthenticated

from suppliers.selectors import get_active_suppliers, get_points_of_contact
from suppliers.serializers import PointOfContactSerializer, SupplierSerializer


# =======================================================================
# Supplier Pagination
# =======================================================================
class SupplierPagination(PageNumberPagination):
    page_size = 50
    page_size_query_param = "page_size"
    max_page_size = 100


# =======================================================================
# Supplier List & Create API View (Manufacturer / Distributor)
# =======================================================================
class SupplierListCreateView(ListCreateAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = SupplierSerializer
    pagination_class = SupplierPagination

    def get_queryset(self):
        supplier_type = self.request.query_params.get("supplier_type")
        country = self.request.query_params.get("country")
        return get_active_suppliers(supplier_type=supplier_type, country=country)


# =======================================================================
# Point of Contact List & Create API View
# =======================================================================
class PointOfContactListCreateView(ListCreateAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = PointOfContactSerializer
    pagination_class = SupplierPagination

    def get_queryset(self):
        supplier_id = self.request.query_params.get("supplier_id")
        return get_points_of_contact(supplier_id=supplier_id)
