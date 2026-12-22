import mimetypes
import os

from django.db.models.deletion import ProtectedError
from django.http import FileResponse, Http404
from rest_framework import status
from rest_framework.exceptions import ValidationError as DRFValidationError
from rest_framework.generics import (
    DestroyAPIView,
    GenericAPIView,
    ListCreateAPIView,
    RetrieveUpdateDestroyAPIView,
)
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from common.pagination import StandardResultsPagination
from products.models import ProductDocument, Product
from products.selectors import (
    get_active_brands,
    get_active_categories,
    get_active_classifications,
    get_active_products,
    get_product_documents,
)
from products.serializers import (
    BrandSerializer,
    ProductCategorySerializer,
    ProductClassificationSerializer,
    ProductDocumentSerializer,
    ProductSerializer,
)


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
        try:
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
                min_price=qp.get("min_price"),
                max_price=qp.get("max_price"),
                price_currency=qp.get("price_currency") or "USD",
            )
        except ValueError as exc:
            raise DRFValidationError({"detail": str(exc)}) from exc
        

# =======================================================================
# Product Detail, Update & Delete API View
# =======================================================================
class ProductDetailView(RetrieveUpdateDestroyAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = ProductSerializer

    def get_queryset(self):
        return Product.objects.select_related(
            "category",
            "classification",
            "brand",
            "manufacturer",
            "distributor",
            "point_of_contact",
        ).prefetch_related(
            "attribute_values__attribute",
            "certificates__approval_requirement__authority",
            "documents",
        )

    def destroy(self, request, *args, **kwargs):
        instance = self.get_object()
        try:
            self.perform_destroy(instance)
        except ProtectedError:
            return Response(
                {
                    "detail": (
                        "This product cannot be deleted because it is referenced "
                        "by saved comparisons or tender selections."
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        return Response(status=status.HTTP_204_NO_CONTENT)


# =======================================================================
# Product General Document List & Upload API View
# =======================================================================
class ProductDocumentListCreateView(ListCreateAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = ProductDocumentSerializer
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get_queryset(self):
        product_id = _parse_optional_positive_int(
            self.request.query_params.get("product_id"), "product_id"
        )
        return get_product_documents(product_id=product_id)


# =======================================================================
# Product General Document Delete API View
# =======================================================================
class ProductDocumentDeleteView(DestroyAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = ProductDocumentSerializer
    queryset = ProductDocument.objects.all()
    lookup_url_kwarg = "doc_id"

    def perform_destroy(self, instance):
        if instance.file:
            instance.file.delete(save=False)
        instance.delete()


# =======================================================================
# Product General Document Download / Preview API View
# =======================================================================
class ProductDocumentDownloadView(GenericAPIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, doc_id):
        doc = ProductDocument.objects.filter(id=doc_id).first()
        if not doc or not doc.file:
            raise Http404("Document not found.")
        try:
            file_handle = doc.file.open("rb")
        except FileNotFoundError as exc:
            raise Http404("Document file not found on storage.") from exc

        filename = os.path.basename(doc.file.name)
        guessed_type, _ = mimetypes.guess_type(filename)
        response = FileResponse(
            file_handle,
            content_type=guessed_type or "application/octet-stream",
        )
        response["Content-Disposition"] = f'inline; filename="{filename}"'
        return response
