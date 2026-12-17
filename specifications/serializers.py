from rest_framework import serializers
from specifications.models import CategoryAttribute, ProductAttributeValue


# =======================================================================
# Category Attribute Serializer
# =======================================================================
class CategoryAttributeSerializer(serializers.ModelSerializer):
    attribute_name = serializers.CharField(source="name", read_only=True)

    class Meta:
        model = CategoryAttribute
        fields = [
            "id",
            "category",
            "name",
            "attribute_name",
            "code",
            "data_type",
            "unit",
            "options",
            "is_required",
            "is_active",
            "display_order",
        ]


# =======================================================================
# Product Attribute Value Serializer
# =======================================================================
class ProductAttributeValueSerializer(serializers.ModelSerializer):
    attribute_name = serializers.CharField(source="attribute.name", read_only=True)
    attribute_code = serializers.CharField(source="attribute.code", read_only=True)
    unit = serializers.CharField(source="attribute.unit", read_only=True)

    class Meta:
        model = ProductAttributeValue
        fields = [
            "id",
            "product",
            "attribute",
            "attribute_name",
            "attribute_code",
            "unit",
            "value_text",
            "value_json",
        ]
