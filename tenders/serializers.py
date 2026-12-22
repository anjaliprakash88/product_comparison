from django.db import transaction
from rest_framework import serializers

from products.models import Product
from suppliers.models import Supplier
from tenders.models import (
    CandidateProduct,
    RequirementCertificate,
    RequirementSpecification,
    Tender,
    TenderDocument,
    TenderProductSelection,
    TenderRequirement,
)
from tenders.services import get_selection_quantity_summary


# =======================================================================
# Bulk Candidate Product Assignment Serializer
# =======================================================================
class BulkCandidateProductSerializer(serializers.Serializer):
    product_ids = serializers.ListField(
        child=serializers.IntegerField(min_value=1),
        min_length=1,
    )
    notes = serializers.CharField(required=False, allow_blank=True, default="")


# =======================================================================
# Quick Create Supplier Product & Link as Candidate Serializer
# =======================================================================
class CreateSupplierProductForRequirementSerializer(serializers.Serializer):
    product_name = serializers.CharField(max_length=255)
    product_code = serializers.CharField(max_length=100)
    description = serializers.CharField(required=False, allow_blank=True, default="")
    classification_id = serializers.IntegerField(required=False, allow_null=True)
    supplier_id = serializers.IntegerField(required=False, allow_null=True)
    manufacturer_name = serializers.CharField(
        required=False,
        allow_blank=True,
        default="",
    )
    model_number = serializers.CharField(required=False, allow_blank=True, default="")
    unit_price = serializers.DecimalField(
        max_digits=14,
        decimal_places=2,
        required=False,
        allow_null=True,
    )
    currency = serializers.CharField(max_length=10, required=False, default="USD")
    delivery_days = serializers.IntegerField(
        min_value=0,
        required=False,
        allow_null=True,
    )
    warranty_period = serializers.CharField(
        max_length=100,
        required=False,
        allow_blank=True,
        default="",
    )
    notes = serializers.CharField(required=False, allow_blank=True, default="")

    def validate_product_name(self, value):
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError("Product name is required.")
        return cleaned

    def validate_product_code(self, value):
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError("Product code / SKU is required.")
        if Product.objects.filter(sku__iexact=cleaned).exists():
            raise serializers.ValidationError(
                f"A product with SKU '{cleaned}' already exists in the catalogue."
            )
        return cleaned

    def validate_supplier_id(self, value):
        if value is not None and not Supplier.objects.filter(pk=value).exists():
            raise serializers.ValidationError("Selected supplier does not exist.")
        return value


# =======================================================================
# Selection Quantity / Notes Partial Update Serializer
# =======================================================================
class SelectionUpdateSerializer(serializers.Serializer):
    selected_quantity = serializers.DecimalField(
        max_digits=12,
        decimal_places=2,
        required=False,
    )
    compliance_notes = serializers.CharField(
        required=False,
        allow_blank=True,
    )


# =======================================================================
# Tender Supporting Document Serializer
# =======================================================================
class TenderDocumentSerializer(serializers.ModelSerializer):
    doc_type_display = serializers.CharField(
        source="get_doc_type_display",
        read_only=True,
    )

    class Meta:
        model = TenderDocument
        fields = [
            "id",
            "doc_type",
            "doc_type_display",
            "title",
            "file",
            "uploaded_at",
        ]
        read_only_fields = ["uploaded_at"]


# =======================================================================
# BOQ Requirement Technical Specification Serializer
# =======================================================================
class RequirementSpecificationSerializer(serializers.ModelSerializer):
    attribute_name = serializers.CharField(source="attribute.name", read_only=True)
    attribute_code = serializers.CharField(source="attribute.code", read_only=True)
    unit = serializers.CharField(source="attribute.unit", read_only=True)

    class Meta:
        model = RequirementSpecification
        fields = [
            "id",
            "attribute",
            "attribute_name",
            "attribute_code",
            "unit",
            "value_text",
            "value_json",
            "is_mandatory",
        ]


# =======================================================================
# BOQ Requirement Certificate Serializer
# =======================================================================
class RequirementCertificateSerializer(serializers.ModelSerializer):
    class Meta:
        model = RequirementCertificate
        fields = [
            "id",
            "approval_requirement",
            "certificate_name",
            "is_mandatory",
        ]


# =======================================================================
# Shortlisted Candidate Product Serializer
# =======================================================================
class CandidateProductSerializer(serializers.ModelSerializer):
    product_name = serializers.CharField(source="product.name", read_only=True)
    product_sku = serializers.CharField(source="product.sku", read_only=True)
    product_code = serializers.CharField(source="product.sku", read_only=True)

    class Meta:
        model = CandidateProduct
        fields = [
            "id",
            "requirement",
            "product",
            "product_name",
            "product_sku",
            "product_code",
            "notes",
            "added_at",
        ]
        read_only_fields = ["requirement", "added_at"]


# =======================================================================
# Final Selected Product & Optional Supplier Offer Serializer
# =======================================================================
class TenderProductSelectionSerializer(serializers.ModelSerializer):
    product_name = serializers.CharField(source="product.name", read_only=True)
    product_sku = serializers.CharField(source="product.sku", read_only=True)
    product_code = serializers.CharField(source="product.sku", read_only=True)
    supplier_name = serializers.SerializerMethodField()
    offer_unit_price = serializers.SerializerMethodField()
    offer_currency = serializers.SerializerMethodField()

    class Meta:
        model = TenderProductSelection
        fields = [
            "id",
            "requirement",
            "product",
            "product_name",
            "product_sku",
            "product_code",
            "supplier_offer",
            "supplier_name",
            "offer_unit_price",
            "offer_currency",
            "selected_quantity",
            "compliance_notes",
            "selected_at",
        ]
        read_only_fields = ["requirement", "selected_at"]

    def get_supplier_name(self, obj: TenderProductSelection) -> str | None:
        if obj.supplier_offer_id:
            return obj.supplier_offer.supplier_product.supplier.supplier_name
        return None

    def get_offer_unit_price(self, obj: TenderProductSelection) -> str | None:
        if obj.supplier_offer_id:
            return str(obj.supplier_offer.unit_price)
        return None

    def get_offer_currency(self, obj: TenderProductSelection) -> str | None:
        if obj.supplier_offer_id:
            return obj.supplier_offer.currency
        return None


# =======================================================================
# Tender BOQ Line-Item Requirement Serializer
# =======================================================================
class TenderRequirementSerializer(serializers.ModelSerializer):
    category_name = serializers.CharField(source="category.name", read_only=True)
    classification_name = serializers.CharField(
        source="classification.name",
        read_only=True,
        allow_null=True,
    )
    specifications = RequirementSpecificationSerializer(many=True, required=False)
    certificates = RequirementCertificateSerializer(many=True, required=False)
    candidate_products = CandidateProductSerializer(many=True, read_only=True)
    selections = TenderProductSelectionSerializer(many=True, read_only=True)
    selection_summary = serializers.SerializerMethodField()

    class Meta:
        model = TenderRequirement
        fields = [
            "id",
            "tender",
            "boq_number",
            "required_product_name",
            "category",
            "category_name",
            "classification",
            "classification_name",
            "quantity",
            "uom",
            "product_summary",
            "delivery_period",
            "warranty",
            "delivery_address",
            "buyer_target_price",
            "standards_notes",
            "specifications",
            "certificates",
            "candidate_products",
            "selections",
            "selection_summary",
        ]
        read_only_fields = ["tender"]

    def get_selection_summary(self, obj: TenderRequirement) -> dict:
        return get_selection_quantity_summary(obj)

    def _replace_nested_specs_and_certs(
        self,
        requirement: TenderRequirement,
        specs_data: list[dict] | None,
        certs_data: list[dict] | None,
    ) -> None:
        if specs_data is not None:
            requirement.specifications.all().delete()
            if specs_data:
                RequirementSpecification.objects.bulk_create(
                    [
                        RequirementSpecification(requirement=requirement, **spec)
                        for spec in specs_data
                    ]
                )
        if certs_data is not None:
            requirement.certificates.all().delete()
            if certs_data:
                RequirementCertificate.objects.bulk_create(
                    [
                        RequirementCertificate(requirement=requirement, **cert)
                        for cert in certs_data
                    ]
                )

    @transaction.atomic
    def create(self, validated_data):
        specs_data = validated_data.pop("specifications", [])
        certs_data = validated_data.pop("certificates", [])
        requirement = TenderRequirement.objects.create(**validated_data)
        self._replace_nested_specs_and_certs(requirement, specs_data, certs_data)
        return requirement

    @transaction.atomic
    def update(self, instance, validated_data):
        specs_data = validated_data.pop("specifications", None)
        certs_data = validated_data.pop("certificates", None)

        for attr, val in validated_data.items():
            setattr(instance, attr, val)
        instance.save()

        self._replace_nested_specs_and_certs(instance, specs_data, certs_data)
        return instance


# =======================================================================
# Unified Tender Master Serializer (Same Workflow for All Tender Types)
# =======================================================================
class TenderSerializer(serializers.ModelSerializer):
    documents = TenderDocumentSerializer(many=True, read_only=True)
    requirements = TenderRequirementSerializer(many=True, required=False)
    buyer_company = serializers.CharField(
        source="buyer_portal.buyer_company",
        read_only=True,
    )
    buyer_country = serializers.CharField(
        source="buyer_portal.country",
        read_only=True,
    )
    buyer_location = serializers.CharField(
        source="buyer_portal.location_display",
        read_only=True,
    )
    tender_type_display = serializers.CharField(
        source="get_tender_type_display",
        read_only=True,
    )
    status_display = serializers.CharField(
        source="get_status_display",
        read_only=True,
    )

    class Meta:
        model = Tender
        fields = [
            "id",
            "buyer_portal",
            "buyer_company",
            "buyer_country",
            "buyer_location",
            "tender_number",
            "tender_type",
            "tender_type_display",
            "title",
            "description",
            "reference_url",
            "issued_date",
            "deadline_date",
            "currency",
            "source_method",
            "status",
            "status_display",
            "documents",
            "requirements",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["created_at", "updated_at"]

    @transaction.atomic
    def create(self, validated_data):
        reqs_data = validated_data.pop("requirements", [])
        request = self.context.get("request")
        if request and request.user.is_authenticated:
            validated_data.setdefault("created_by", request.user)

        tender = Tender.objects.create(**validated_data)
        req_serializer = TenderRequirementSerializer(context=self.context)
        for req in reqs_data:
            req_payload = dict(req)
            req_payload["tender"] = tender
            req_serializer.create(req_payload)
        return tender

    @transaction.atomic
    def update(self, instance, validated_data):
        reqs_data = validated_data.pop("requirements", None)
        for attr, val in validated_data.items():
            setattr(instance, attr, val)
        instance.save()

        if reqs_data is not None:
            req_serializer = TenderRequirementSerializer(context=self.context)
            for req in reqs_data:
                req_payload = dict(req)
                boq_number = req_payload.get("boq_number")
                existing = (
                    instance.requirements.filter(boq_number=boq_number).first()
                    if boq_number
                    else None
                )
                if existing:
                    req_serializer.update(existing, req_payload)
                else:
                    req_payload["tender"] = instance
                    req_serializer.create(req_payload)

        return instance
