from rest_framework.exceptions import ValidationError as DRFValidationError
from rest_framework.generics import ListAPIView
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import IsAuthenticated

from products.selectors import get_active_categories, get_active_products
from products.serializers import ProductCategorySerializer, ProductSerializer


# =======================================================================
# Standard Results Pagination
# =======================================================================
class StandardResultsPagination(PageNumberPagination):
    page_size = 20
    page_size_query_param = "page_size"
    max_page_size = 100


# =======================================================================
# Optional Positive Integer Query Param Parser
# =======================================================================
def _parse_optional_positive_int(raw_value, field_name):
    if raw_value in (None, ""):
        return None
    try:
        parsed = int(raw_value)
    except (TypeError, ValueError) as exc:
        raise DRFValidationError({field_name: "Must be a valid integer."}) from exc
    if parsed < 1:
        raise DRFValidationError({field_name: "Must be a positive integer."})
    return parsed


# =======================================================================
# Category List API View
# =======================================================================
class CategoryListView(ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = ProductCategorySerializer
    pagination_class = StandardResultsPagination

    def get_queryset(self):
        return get_active_categories()


# =======================================================================
# Product List API View
# =======================================================================
class ProductListView(ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = ProductSerializer
    pagination_class = StandardResultsPagination

    def get_queryset(self):
        raw_category_id = self.request.query_params.get("category_id")
        category_id = _parse_optional_positive_int(raw_category_id, "category_id")
        search = self.request.query_params.get("search")
        return get_active_products(category_id=category_id, search=search)