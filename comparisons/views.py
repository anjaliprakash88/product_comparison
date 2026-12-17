from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import status
from rest_framework.generics import GenericAPIView, ListAPIView
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from comparisons.selectors import get_user_comparisons
from comparisons.serializers import (
    CompareProductsRequestSerializer,
    ProductComparisonSerializer,
    SaveComparisonRequestSerializer,
)
from comparisons.services import (
    build_comparison_matrix,
    save_comparison_snapshot,
    validate_products_for_comparison,
)


# =======================================================================
# Saved Comparisons List API View
# =======================================================================
class SavedComparisonListView(ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = ProductComparisonSerializer

    def get_queryset(self):
        return get_user_comparisons(self.request.user)


# =======================================================================
# Compare Products API View
# =======================================================================
class CompareProductsView(GenericAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = CompareProductsRequestSerializer

    def post(self, request):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            products = validate_products_for_comparison(
                serializer.validated_data["product_ids"]
            )
            matrix = build_comparison_matrix(products)
        except DjangoValidationError as exc:
            return Response(
                {"detail": exc.messages}, status=status.HTTP_400_BAD_REQUEST
            )

        return Response(matrix, status=status.HTTP_200_OK)


# =======================================================================
# Save Comparison API View
# =======================================================================
class SaveComparisonView(GenericAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = SaveComparisonRequestSerializer

    def post(self, request):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            comparison, matrix = save_comparison_snapshot(
                user=request.user,
                title=serializer.validated_data["title"],
                product_ids=serializer.validated_data["product_ids"],
            )
        except DjangoValidationError as exc:
            return Response(
                {"detail": exc.messages}, status=status.HTTP_400_BAD_REQUEST
            )

        return Response(
            {
                "comparison_id": comparison.id,
                "title": comparison.title,
                "created_at": comparison.created_at,
                "matrix": matrix,
            },
            status=status.HTTP_201_CREATED,
        )
