from rest_framework import serializers
from accreditations.models import (
    ApprovalAuthority,
    ApprovalRequirement,
    Country,
    ProductCertificate,
)


# =======================================================================
# Country Serializer
# =======================================================================
class CountrySerializer(serializers.ModelSerializer):
    class Meta:
        model = Country
        fields = ["id", "name", "code"]


# =======================================================================
# Approval Authority Serializer
# =======================================================================
class ApprovalAuthoritySerializer(serializers.ModelSerializer):
    country_name = serializers.CharField(source="country.name", read_only=True)

    class Meta:
        model = ApprovalAuthority
        fields = ["id", "country", "country_name", "name", "code", "description", "is_active"]


# =======================================================================
# Approval Requirement Serializer
# =======================================================================
class ApprovalRequirementSerializer(serializers.ModelSerializer):
    category_name = serializers.CharField(source="category.name", read_only=True)
    country_name = serializers.CharField(source="country.name", read_only=True)
    authority_name = serializers.CharField(source="authority.name", read_only=True)

    class Meta:
        model = ApprovalRequirement
        fields = [
            "id",
            "category",
            "category_name",
            "country",
            "country_name",
            "authority",
            "authority_name",
            "name",
            "approval_code",
            "description",
            "is_mandatory",
            "is_active",
        ]


# =======================================================================
# Product Certificate Serializer
# =======================================================================
class ProductCertificateSerializer(serializers.ModelSerializer):
    product_sku = serializers.CharField(source="product.sku", read_only=True)
    requirement_name = serializers.CharField(
        source="approval_requirement.name", read_only=True, default=None
    )

    class Meta:
        model = ProductCertificate
        fields = [
            "id",
            "product",
            "product_sku",
            "approval_requirement",
            "requirement_name",
            "certificate_name",
            "certificate_number",
            "issued_by",
            "issue_date",
            "expiry_date",
            "document",
        ]

