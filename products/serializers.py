import os
from django.db import transaction
from rest_framework import serializers

from accreditations.models import ProductCertificate
from common.utils import USD_TO_AED_RATE, convert_price, format_price_with_aed
from products.models import (
    Brand,
    Product,
    ProductCategory,
    ProductClassification,
    ProductDocument,
)
from specifications.models import CategoryAttribute, ProductAttributeValue


# =======================================================================
# Product Category Serializer
# =======================================================================
class ProductCategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = ProductCategory
        fields = ["id", "name", "code", "description", "is_active"]


# =======================================================================
# Product Classification / Grouping Serializer
# =======================================================================
class ProductClassificationSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProductClassification
        fields = ["id", "name", "code", "description", "is_active"]


# =======================================================================
# Brand Serializer
# =======================================================================
class BrandSerializer(serializers.ModelSerializer):
    class Meta:
        model = Brand
        fields = ["id", "name", "country", "description", "is_active"]


# =======================================================================
# Inline Product Specification Input / Output Serializer
# =======================================================================
class ProductSpecificationInlineSerializer(serializers.Serializer):
    attribute = serializers.PrimaryKeyRelatedField(
        queryset=CategoryAttribute.objects.all()
    )
    attribute_name = serializers.CharField(source="attribute.name", read_only=True)
    attribute_code = serializers.CharField(source="attribute.code", read_only=True)
    unit = serializers.CharField(source="attribute.unit", read_only=True)
    value_text = serializers.CharField(required=False, allow_blank=True, default="")
    value_json = serializers.JSONField(required=False, allow_null=True, default=None)


# =======================================================================
# Inline Product Certificate Input / Output Serializer
# =======================================================================
class ProductCertificateInlineSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProductCertificate
        fields = [
            "id",
            "approval_requirement",
            "certificate_name",
            "certificate_number",
            "issued_by",
            "issue_date",
            "expiry_date",
        ]


# =======================================================================
# Product General Document Serializer
# =======================================================================
class ProductDocumentSerializer(serializers.ModelSerializer):
    document_type_display = serializers.CharField(
        source="get_document_type_display", read_only=True
    )
    filename = serializers.SerializerMethodField()

    class Meta:
        model = ProductDocument
        fields = [
            "id",
            "product",
            "title",
            "document_type",
            "document_type_display",
            "file",
            "filename",
            "uploaded_at",
        ]

    def get_filename(self, obj):
        if not obj.file:
            return ""
        return os.path.basename(obj.file.name)


# =======================================================================
# Product Master Serializer (Read & Nested Create)
# =======================================================================
class ProductSerializer(serializers.ModelSerializer):
    category_name = serializers.CharField(source="category.name", read_only=True)
    category_code = serializers.CharField(source="category.code", read_only=True)
    classification_name = serializers.CharField(
        source="classification.name", read_only=True, default=None
    )
    brand_name = serializers.CharField(
        source="brand.name", read_only=True, default=None
    )
    manufacturer_name = serializers.CharField(
        source="manufacturer.supplier_name", read_only=True, default=None
    )
    distributor_name = serializers.CharField(
        source="distributor.supplier_name", read_only=True, default=None
    )
    contact_name = serializers.CharField(
        source="point_of_contact.name", read_only=True, default=None
    )
    contact_email = serializers.CharField(
        source="point_of_contact.email", read_only=True, default=None
    )
    contact_phone = serializers.CharField(
        source="point_of_contact.phone", read_only=True, default=None
    )
    specifications = ProductSpecificationInlineSerializer(
        source="attribute_values", many=True, required=False
    )
    certificates = ProductCertificateInlineSerializer(many=True, required=False)
    documents = ProductDocumentSerializer(many=True, read_only=True)
    unit_price_usd = serializers.SerializerMethodField()
    unit_price_aed = serializers.SerializerMethodField()
    unit_price_display = serializers.SerializerMethodField()
    usd_to_aed_rate = serializers.SerializerMethodField()

    class Meta:
        model = Product
        fields = [
            "id",
            "category",
            "category_name",
            "category_code",
            "classification",
            "classification_name",
            "brand",
            "brand_name",
            "manufacturer",
            "manufacturer_name",
            "distributor",
            "distributor_name",
            "point_of_contact",
            "contact_name",
            "contact_email",
            "contact_phone",
            "name",
            "sku",
            "country_of_origin",
            "description",
            "unit_price",
            "currency",
            "unit_price_usd",
            "unit_price_aed",
            "unit_price_display",
            "usd_to_aed_rate",
            "delivery_days",
            "warranty_period",
            "is_exclusive",
            "status",
            "specifications",
            "certificates",
            "documents",
        ]

    @transaction.atomic
    def create(self, validated_data):
        specs_data = validated_data.pop("attribute_values", [])
        certs_data = validated_data.pop("certificates", [])
        product = Product.objects.create(**validated_data)

        for spec in specs_data:
            ProductAttributeValue.objects.update_or_create(
                product=product,
                attribute=spec["attribute"],
                defaults={
                    "value_text": spec.get("value_text", ""),
                    "value_json": spec.get("value_json"),
                },
            )

        for cert in certs_data:
            ProductCertificate.objects.create(product=product, **cert)

        return product

    @transaction.atomic
    def update(self, instance, validated_data):
        specs_data = validated_data.pop("attribute_values", None)
        certs_data = validated_data.pop("certificates", None)

        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        instance.save()

        if specs_data is not None:
            kept_attr_ids = []
            for spec in specs_data:
                attr_obj = spec["attribute"]
                kept_attr_ids.append(attr_obj.id)
                ProductAttributeValue.objects.update_or_create(
                    product=instance,
                    attribute=attr_obj,
                    defaults={
                        "value_text": spec.get("value_text", ""),
                        "value_json": spec.get("value_json"),
                    },
                )
            instance.attribute_values.exclude(attribute_id__in=kept_attr_ids).delete()

        if certs_data is not None:
            instance.certificates.all().delete()
            for cert in certs_data:
                ProductCertificate.objects.create(product=instance, **cert)

        return instance

    def get_unit_price_usd(self, obj):
        if obj.unit_price is None:
            return None
        curr = (obj.currency or "USD").upper()
        if curr in ("USD", "AED"):
            return str(convert_price(obj.unit_price, curr, "USD"))
        return str(obj.unit_price)

    def get_unit_price_aed(self, obj):
        if obj.unit_price is None:
            return None
        curr = (obj.currency or "USD").upper()
        if curr in ("USD", "AED"):
            return str(convert_price(obj.unit_price, curr, "AED"))
        return None

    def get_unit_price_display(self, obj):
        return format_price_with_aed(obj.unit_price, obj.currency)

    def get_usd_to_aed_rate(self, obj):
        return str(USD_TO_AED_RATE)
