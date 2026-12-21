from django.core.exceptions import ValidationError as DjangoValidationError
from django.http import Http404
from rest_framework import status
from rest_framework.generics import GenericAPIView, ListAPIView
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from comparisons.selectors import (
    get_requirement_for_comparison,
    get_user_comparisons,
)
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
# Resolve Optional BOQ Requirement Helper
# =======================================================================
def _resolve_optional_requirement(requirement_id: int | None):
    if not requirement_id:
        return None
    requirement = get_requirement_for_comparison(requirement_id)
    if requirement is None:
        raise Http404("Tender BOQ requirement not found.")
    return requirement


# =======================================================================
# Saved Product Comparisons List API View
# =======================================================================
class SavedComparisonListView(ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = ProductComparisonSerializer

    def get_queryset(self):
        return get_user_comparisons(self.request.user)


# =======================================================================
# Side-by-Side Product Comparison Matrix API View
# =======================================================================
class CompareProductsView(GenericAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = CompareProductsRequestSerializer

    def post(self, request):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        requirement = _resolve_optional_requirement(
            serializer.validated_data.get("requirement_id")
        )

        try:
            products = validate_products_for_comparison(
                serializer.validated_data.get("product_ids"),
                requirement=requirement,
            )
            matrix = build_comparison_matrix(
                products,
                requirement=requirement,
            )
        except DjangoValidationError as exc:
            return Response(
                {"detail": exc.messages},
                status=status.HTTP_400_BAD_REQUEST,
            )

        return Response(matrix, status=status.HTTP_200_OK)


# =======================================================================
# Save Comparison Snapshot API View
# =======================================================================
class SaveComparisonView(GenericAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = SaveComparisonRequestSerializer

    def post(self, request):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        requirement = _resolve_optional_requirement(
            serializer.validated_data.get("requirement_id")
        )

        try:
            comparison, matrix = save_comparison_snapshot(
                user=request.user,
                title=serializer.validated_data["title"],
                product_ids=serializer.validated_data.get("product_ids"),
                requirement=requirement,
            )
        except DjangoValidationError as exc:
            return Response(
                {"detail": exc.messages},
                status=status.HTTP_400_BAD_REQUEST,
            )

        response_data = {
            "comparison_id": comparison.id,
            "title": comparison.title,
            "requirement_id": comparison.requirement_id,
            "created_at": comparison.created_at,
            "matrix": matrix,
        }
        if "requirement_baseline" in matrix:
            response_data["requirement_baseline"] = matrix[
                "requirement_baseline"
            ]

        return Response(response_data, status=status.HTTP_201_CREATED)
