from rest_framework.exceptions import ValidationError as DRFValidationError
from rest_framework.generics import ListCreateAPIView
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import IsAuthenticated

from products.selectors import (
    get_active_brands,
    get_active_categories,
    get_active_classifications,
    get_active_products,
)
from products.serializers import (
    BrandSerializer,
    ProductCategorySerializer,
    ProductClassificationSerializer,
    ProductSerializer,
)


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
# Category List & Create API View
# =======================================================================
class CategoryListView(ListCreateAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = ProductCategorySerializer
    pagination_class = StandardResultsPagination

    def get_queryset(self):
        return get_active_categories()


# =======================================================================
# Product Classification / Grouping List & Create API View
# =======================================================================
class ClassificationListView(ListCreateAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = ProductClassificationSerializer
    pagination_class = StandardResultsPagination

    def get_queryset(self):
        return get_active_classifications()


# =======================================================================
# Brand List & Create API View
# =======================================================================
class BrandListView(ListCreateAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = BrandSerializer
    pagination_class = StandardResultsPagination

    def get_queryset(self):
        return get_active_brands()


# =======================================================================
# Product List & Create API View
# =======================================================================
class ProductListView(ListCreateAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = ProductSerializer
    pagination_class = StandardResultsPagination

    def get_queryset(self):
        qp = self.request.query_params
        return get_active_products(
            category_id=_parse_optional_positive_int(qp.get("category_id"), "category_id"),
            classification_id=_parse_optional_positive_int(
                qp.get("classification_id"), "classification_id"
            ),
            brand_id=_parse_optional_positive_int(qp.get("brand_id"), "brand_id"),
            manufacturer_id=_parse_optional_positive_int(
                qp.get("manufacturer_id"), "manufacturer_id"
            ),
            distributor_id=_parse_optional_positive_int(
                qp.get("distributor_id"), "distributor_id"
            ),
            country=qp.get("country"),
            search=qp.get("search"),
        )
