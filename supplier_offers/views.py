from rest_framework import status
from rest_framework.generics import GenericAPIView
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from common.pagination import StandardResultsPagination
from supplier_offers.selectors import get_filtered_offers
from supplier_offers.serializers import (
    OfferFilterRequestSerializer,
    SupplierOfferItemSerializer,
)


# =======================================================================
# Filtered Supplier Offers API View
# =======================================================================
class FilteredOffersView(GenericAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = OfferFilterRequestSerializer
    pagination_class = StandardResultsPagination

    def post(self, request):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            queryset = get_filtered_offers(serializer.validated_data)
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        page = self.paginate_queryset(queryset)
        items = page if page is not None else queryset
        serialized_items = SupplierOfferItemSerializer(items, many=True).data

        if page is not None:
            response = self.get_paginated_response(serialized_items)
            response.data["applied_filters"] = serializer.validated_data
            return response

        return Response(
            {
                "count": len(serialized_items),
                "applied_filters": serializer.validated_data,
                "results": serialized_items,
            },
            status=status.HTTP_200_OK,
        )
