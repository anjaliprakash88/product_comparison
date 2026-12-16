from rest_framework.exceptions import ValidationError as DRFValidationError
from rest_framework.generics import ListAPIView
from rest_framework.permissions import IsAuthenticated

from specifications.selectors import get_filterable_attributes_for_category
from specifications.serializers import SpecificationAttributeSerializer


# =======================================================================
# Category Filter Attributes API View
# =======================================================================
class CategoryFilterAttributesView(ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = SpecificationAttributeSerializer

    def get_queryset(self):
        category_id = self.kwargs.get("category_id")
        if category_id is None or int(category_id) < 1:
            raise DRFValidationError({"detail": "Invalid category_id."})
        return get_filterable_attributes_for_category(int(category_id))