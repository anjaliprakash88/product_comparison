from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import status
from rest_framework.generics import GenericAPIView
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from comparisons.serializers import (
    CompareOffersRequestSerializer,
    SaveComparisonRequestSerializer,
)
from comparisons.services import (
    build_comparison_matrix,
    save_comparison_snapshot,
    validate_offers_for_comparison,
)


# =======================================================================
# Compare Offers API View
# =======================================================================
class CompareOffersView(GenericAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = CompareOffersRequestSerializer

    def post(self, request):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            offers = validate_offers_for_comparison(serializer.validated_data["offer_ids"])
            matrix = build_comparison_matrix(offers)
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
                comparison_name=serializer.validated_data["comparison_name"],
                product_id=serializer.validated_data.get("product_id"),
                offer_ids=serializer.validated_data["offer_ids"],
            )
        except DjangoValidationError as exc:
            return Response(
                {"detail": exc.messages}, status=status.HTTP_400_BAD_REQUEST
            )

        return Response(
            {
                "comparison_id": comparison.id,
                "comparison_name": comparison.comparison_name,
                "status": comparison.status,
                "matrix": matrix,
            },
            status=status.HTTP_201_CREATED,
        )