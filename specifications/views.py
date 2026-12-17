from rest_framework.exceptions import ValidationError as DRFValidationError
from rest_framework.generics import ListCreateAPIView
from rest_framework.permissions import IsAuthenticated

from specifications.models import CategoryAttribute, ProductAttributeValue
from specifications.selectors import (
    get_filterable_attributes_for_category,
    get_specifications_for_product,
)
from specifications.serializers import (
    CategoryAttributeSerializer,
    ProductAttributeValueSerializer,
)


# =======================================================================
# Category Filter Attributes API View
# =======================================================================
class CategoryFilterAttributesView(ListCreateAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = CategoryAttributeSerializer

    def get_queryset(self):
        category_id = self.kwargs.get("category_id")
        if category_id is None or int(category_id) < 1:
            raise DRFValidationError({"detail": "Invalid category_id."})
        return get_filterable_attributes_for_category(int(category_id))

    def perform_create(self, serializer):
        serializer.save(category_id=int(self.kwargs["category_id"]))


# =======================================================================
# Category Attributes List & Create API View
# =======================================================================
class CategoryAttributeListCreateView(ListCreateAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = CategoryAttributeSerializer
    queryset = CategoryAttribute.objects.filter(is_active=True)


# =======================================================================
# Product Specifications List & Upsert API View
# =======================================================================
class ProductSpecificationsView(ListCreateAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = ProductAttributeValueSerializer

    def get_queryset(self):
        return get_specifications_for_product(int(self.kwargs["product_id"]))

    def perform_create(self, serializer):
        product_id = int(self.kwargs["product_id"])
        attribute = serializer.validated_data["attribute"]
        instance, _ = ProductAttributeValue.objects.update_or_create(
            product_id=product_id,
            attribute=attribute,
            defaults={
                "value_text": serializer.validated_data.get("value_text", ""),
                "value_json": serializer.validated_data.get("value_json"),
            },
        )
        serializer.instance = instance
