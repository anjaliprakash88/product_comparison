import mimetypes
import os

from django.core.exceptions import ValidationError as DjangoValidationError
from django.http import FileResponse, Http404
from django.shortcuts import get_object_or_404
from rest_framework import generics, status
from rest_framework.exceptions import ValidationError as DRFValidationError
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from common.pagination import StandardResultsPagination
from tenders.models import (
    Tender,
    TenderDocument,
    TenderProductSelection,
    TenderRequirement,
)
from tenders.selectors import (
    get_category_requirement_template,
    get_tender_queryset,
    get_tender_requirements_queryset,
    search_catalogue_for_requirement,
)
from tenders.serializers import (
    BulkCandidateProductSerializer,
    CandidateProductSerializer,
    CreateSupplierProductForRequirementSerializer,
    SelectionUpdateSerializer,
    TenderDocumentSerializer,
    TenderProductSelectionSerializer,
    TenderRequirementSerializer,
    TenderSerializer,
)
from tenders.services import (
    add_candidate_product,
    add_candidate_products_bulk,
    build_tender_compliance_sheet,
    build_tender_response_package,
    create_supplier_product_and_candidate,
    delete_selection,
    get_selection_quantity_summary,
    remove_candidate_product,
    select_product_for_requirement,
    sync_tender_selection_status,
    update_selection,
)


# =======================================================================
# Optional Integer Query Parameter Parser Helper
# =======================================================================
def _parse_optional_int(raw_value: str | None, param_name: str) -> int | None:
    if raw_value is None or raw_value == "":
        return None
    try:
        val = int(raw_value)
    except (TypeError, ValueError) as exc:
        raise DRFValidationError(
            {param_name: f"'{param_name}' must be a valid positive integer."}
        ) from exc
    if val < 1:
        raise DRFValidationError(
            {param_name: f"'{param_name}' must be greater than zero."}
        )
    return val


# =======================================================================
# Tender List & Create API View
# =======================================================================
class TenderListCreateView(generics.ListCreateAPIView):
    serializer_class = TenderSerializer
    permission_classes = [IsAuthenticated]
    pagination_class = StandardResultsPagination

    def get_queryset(self):
        qp = self.request.query_params
        return get_tender_queryset(
            status=qp.get("status"),
            tender_type=qp.get("tender_type"),
            buyer_portal_id=_parse_optional_int(
                qp.get("buyer_portal"), "buyer_portal"
            ),
            search=qp.get("search"),
        )

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)


# =======================================================================
# Tender Retrieve, Update & Delete API View
# =======================================================================
class TenderDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = TenderSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return get_tender_queryset()


# =======================================================================
# Tender Supporting Document Multipart Upload API View
# =======================================================================
class TenderDocumentUploadView(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request, pk: int):
        tender = get_object_or_404(Tender, pk=pk)
        files = request.FILES.getlist("files") or (
            [request.FILES["file"]] if "file" in request.FILES else []
        )
        if not files:
            return Response(
                {"detail": "Upload at least one file using 'files' or 'file'."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        doc_type = (request.data.get("doc_type") or "other").strip()
        title = request.data.get("title", "")
        created = []
        for uploaded_file in files:
            serializer = TenderDocumentSerializer(
                data={
                    "doc_type": doc_type,
                    "title": title or uploaded_file.name,
                    "file": uploaded_file,
                }
            )
            serializer.is_valid(raise_exception=True)
            created.append(serializer.save(tender=tender))

        return Response(
            TenderDocumentSerializer(created, many=True).data,
            status=status.HTTP_201_CREATED,
        )


# =======================================================================
# Tender Supporting Document Download / Preview API View
# =======================================================================
class TenderDocumentDownloadView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, pk: int, doc_id: int):
        doc = TenderDocument.objects.filter(pk=doc_id, tender_id=pk).first()
        if not doc or not doc.file:
            raise Http404("Tender document not found.")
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


# =======================================================================
# Tender Supporting Document Delete API View
# =======================================================================
class TenderDocumentDeleteView(APIView):
    permission_classes = [IsAuthenticated]

    def delete(self, request, pk: int, doc_id: int):
        doc = get_object_or_404(TenderDocument, pk=doc_id, tender_id=pk)
        if doc.file:
            doc.file.delete(save=False)
        doc.delete()
        return Response({"deleted": True}, status=status.HTTP_200_OK)


# =======================================================================
# Tender BOQ Requirements List & Create API View
# =======================================================================
class TenderRequirementListCreateView(generics.ListCreateAPIView):
    serializer_class = TenderRequirementSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return get_tender_requirements_queryset(tender_id=self.kwargs["pk"])

    def perform_create(self, serializer):
        tender = get_object_or_404(Tender, pk=self.kwargs["pk"])
        requirement = serializer.save(tender=tender)
        sync_tender_selection_status(requirement.tender)


# =======================================================================
# Single Tender BOQ Requirement Retrieve, Update & Delete API View
# =======================================================================
class TenderRequirementDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = TenderRequirementSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return get_tender_requirements_queryset()

    def perform_update(self, serializer):
        requirement = serializer.save()
        sync_tender_selection_status(requirement.tender)

    def perform_destroy(self, instance):
        tender = instance.tender
        instance.delete()
        sync_tender_selection_status(tender)


# =======================================================================
# Dynamic Category Technical & Approval Template API View
# =======================================================================
class CategoryRequirementTemplateView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, category_id: int):
        country_id = _parse_optional_int(
            request.query_params.get("country_id"),
            "country_id",
        )
        data = get_category_requirement_template(
            category_id=category_id,
            country_id=country_id,
        )
        return Response(
            {
                "category_id": category_id,
                "attributes": [
                    {
                        "id": a.id,
                        "name": a.name,
                        "code": a.code,
                        "unit": a.unit,
                        "data_type": a.data_type,
                        "input_type": a.data_type,
                        "options": a.options,
                        "is_required": a.is_required,
                    }
                    for a in data["attributes"]
                ],
                "certificates": [
                    {
                        "id": c.id,
                        "name": c.name,
                        "approval_code": c.approval_code,
                        "authority_name": c.authority.name if c.authority_id else "",
                        "country_name": c.country.name if c.country_id else "",
                        "is_mandatory": c.is_mandatory,
                    }
                    for c in data["certificates"]
                ],
            },
            status=status.HTTP_200_OK,
        )


# =======================================================================
# Catalogue Product Search for BOQ Candidate Sourcing API View
# =======================================================================
class RequirementCandidateSearchView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, pk: int):
        requirement = get_object_or_404(TenderRequirement, pk=pk)
        qp = request.query_params
        products, candidate_ids, selected_ids = search_catalogue_for_requirement(
            requirement,
            search=qp.get("search"),
            category_id=_parse_optional_int(
                qp.get("category_id"), "category_id"
            ),
            classification_id=_parse_optional_int(
                qp.get("classification_id"), "classification_id"
            ),
        )

        results = [
            {
                "id": p.id,
                "product_name": p.name,
                "product_sku": p.sku,
                "product_code": p.sku,
                "brand_name": p.brand.name if p.brand else None,
                "manufacturer_name": (
                    p.manufacturer.supplier_name if p.manufacturer else None
                ),
                "unit_price": (
                    str(p.unit_price) if p.unit_price is not None else None
                ),
                "currency": p.currency,
                "is_candidate": p.id in candidate_ids,
                "is_selected": p.id in selected_ids,
            }
            for p in products
        ]

        return Response(
            {
                "requirement_id": requirement.id,
                "boq_number": requirement.boq_number,
                "count": len(results),
                "results": results,
            },
            status=status.HTTP_200_OK,
        )


# =======================================================================
# Shortlisted Candidate Products List & Create API View
# =======================================================================
class CandidateProductListCreateView(generics.ListCreateAPIView):
    serializer_class = CandidateProductSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        requirement = get_object_or_404(TenderRequirement, pk=self.kwargs["pk"])
        return requirement.candidate_products.select_related("product").order_by(
            "added_at", "id"
        )

    def post(self, request, pk: int):
        requirement = get_object_or_404(
            TenderRequirement.objects.select_related("tender", "category"),
            pk=pk,
        )
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            candidate = add_candidate_product(
                requirement=requirement,
                product=serializer.validated_data["product"],
                notes=serializer.validated_data.get("notes", ""),
            )
        except DjangoValidationError as exc:
            return Response(
                {"detail": exc.messages},
                status=status.HTTP_400_BAD_REQUEST,
            )

        return Response(
            CandidateProductSerializer(candidate).data,
            status=status.HTTP_201_CREATED,
        )


# =======================================================================
# Bulk Add Candidate Products API View
# =======================================================================
class RequirementBulkCandidateView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk: int):
        requirement = get_object_or_404(
            TenderRequirement.objects.select_related("tender", "category"),
            pk=pk,
        )
        serializer = BulkCandidateProductSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            candidates = add_candidate_products_bulk(
                requirement=requirement,
                product_ids=serializer.validated_data["product_ids"],
                notes=serializer.validated_data.get("notes", ""),
            )
        except DjangoValidationError as exc:
            return Response(
                {"detail": exc.messages},
                status=status.HTTP_400_BAD_REQUEST,
            )

        return Response(
            CandidateProductSerializer(candidates, many=True).data,
            status=status.HTTP_201_CREATED,
        )


# =======================================================================
# Remove Candidate Product from BOQ Requirement API View
# =======================================================================
class RequirementCandidateRemoveView(APIView):
    permission_classes = [IsAuthenticated]

    def delete(self, request, pk: int, product_id: int):
        requirement = get_object_or_404(
            TenderRequirement.objects.select_related("tender"),
            pk=pk,
        )
        try:
            remove_candidate_product(requirement, product_id)
        except DjangoValidationError as exc:
            return Response(
                {"detail": exc.messages},
                status=status.HTTP_400_BAD_REQUEST,
            )
        return Response({"deleted": True}, status=status.HTTP_200_OK)


# =======================================================================
# Quick Create Supplier Product & Link as Candidate API View
# =======================================================================
class RequirementCreateSupplierProductView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk: int):
        requirement = get_object_or_404(
            TenderRequirement.objects.select_related("tender", "category"),
            pk=pk,
        )
        serializer = CreateSupplierProductForRequirementSerializer(
            data=request.data
        )
        serializer.is_valid(raise_exception=True)

        try:
            product, candidate = create_supplier_product_and_candidate(
                requirement=requirement,
                data=serializer.validated_data,
            )
        except DjangoValidationError as exc:
            return Response(
                {"detail": exc.messages},
                status=status.HTTP_400_BAD_REQUEST,
            )

        return Response(
            {
                "product_id": product.id,
                "product_name": product.name,
                "product_sku": product.sku,
                "product_code": product.sku,
                "candidate": CandidateProductSerializer(candidate).data,
            },
            status=status.HTTP_201_CREATED,
        )


# =======================================================================
# BOQ Requirement Product Selections List & Create API View
# =======================================================================
class RequirementSelectionListCreateView(generics.ListCreateAPIView):
    serializer_class = TenderProductSelectionSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return (
            TenderProductSelection.objects.filter(
                requirement_id=self.kwargs["pk"]
            )
            .select_related("product", "selected_by")
            .order_by("-selected_at", "-id")
        )

    def post(self, request, pk: int):
        requirement = get_object_or_404(
            TenderRequirement.objects.select_related("tender", "category"),
            pk=pk,
        )
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            selection = select_product_for_requirement(
                requirement=requirement,
                product=serializer.validated_data["product"],
                selected_quantity=serializer.validated_data[
                    "selected_quantity"
                ],
                supplier_offer=serializer.validated_data.get("supplier_offer"),
                compliance_notes=serializer.validated_data.get(
                    "compliance_notes", ""
                ),
                user=request.user,
            )
        except DjangoValidationError as exc:
            return Response(
                {"detail": exc.messages},
                status=status.HTTP_400_BAD_REQUEST,
            )

        return Response(
            {
                "selection": TenderProductSelectionSerializer(selection).data,
                "summary": get_selection_quantity_summary(requirement),
            },
            status=status.HTTP_201_CREATED,
        )


# =======================================================================
# Single Selection Quantity Update & Delete API View
# =======================================================================
class SelectionDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request, pk: int):
        selection = get_object_or_404(
            TenderProductSelection.objects.select_related(
                "requirement__tender",
                "product",
            ),
            pk=pk,
        )
        serializer = SelectionUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            updated = update_selection(
                selection,
                selected_quantity=serializer.validated_data.get(
                    "selected_quantity"
                ),
                compliance_notes=serializer.validated_data.get(
                    "compliance_notes"
                ),
            )
        except DjangoValidationError as exc:
            return Response(
                {"detail": exc.messages},
                status=status.HTTP_400_BAD_REQUEST,
            )

        return Response(
            {
                "selection": TenderProductSelectionSerializer(updated).data,
                "summary": get_selection_quantity_summary(updated.requirement),
            },
            status=status.HTTP_200_OK,
        )

    def delete(self, request, pk: int):
        selection = get_object_or_404(
            TenderProductSelection.objects.select_related("requirement__tender"),
            pk=pk,
        )
        requirement = selection.requirement
        delete_selection(selection)
        return Response(
            {
                "deleted": True,
                "summary": get_selection_quantity_summary(requirement),
            },
            status=status.HTTP_200_OK,
        )


# =======================================================================
# Tender-Wide Product Selections Overview API View
# =======================================================================
class TenderSelectionsOverviewView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, pk: int):
        tender = get_object_or_404(
            Tender.objects.prefetch_related("requirements__selections__product"),
            pk=pk,
        )
        items = [
            {
                "requirement_id": req.id,
                "boq_number": req.boq_number,
                "required_product_name": req.required_product_name,
                "summary": get_selection_quantity_summary(req),
                "selections": TenderProductSelectionSerializer(
                    req.selections.all(), many=True
                ).data,
            }
            for req in tender.requirements.all().order_by("boq_number", "id")
        ]
        return Response(
            {
                "tender_id": tender.id,
                "tender_number": tender.tender_number,
                "status": tender.status,
                "items": items,
            },
            status=status.HTTP_200_OK,
        )


# =======================================================================
# Tender BOQ Compliance Sheet API View
# =======================================================================
class TenderComplianceSheetView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, pk: int):
        tender = get_object_or_404(get_tender_queryset(), pk=pk)
        return Response(
            build_tender_compliance_sheet(tender),
            status=status.HTTP_200_OK,
        )


# =======================================================================
# Final Tender Submission Response Package API View
# =======================================================================
class TenderResponsePackageView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, pk: int):
        tender = get_object_or_404(get_tender_queryset(), pk=pk)
        package = build_tender_response_package(
            tender,
            build_uri=request.build_absolute_uri,
        )
        return Response(package, status=status.HTTP_200_OK)
