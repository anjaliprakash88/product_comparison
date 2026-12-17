from django.db import transaction
from rest_framework import serializers

from accreditations.models import ProductCertificate
from products.models import Brand, Product, ProductCategory, ProductClassification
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
            "delivery_days",
            "warranty_period",
            "is_exclusive",
            "status",
            "specifications",
            "certificates",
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
