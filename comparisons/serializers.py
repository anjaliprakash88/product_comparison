from rest_framework import serializers

from comparisons.models import ComparisonItem, ProductComparison


# =======================================================================
# Compare Products Request Serializer
# =======================================================================
class CompareProductsRequestSerializer(serializers.Serializer):
    product_ids = serializers.ListField(
        child=serializers.IntegerField(min_value=1),
        min_length=1,
        required=False,
    )
    requirement_id = serializers.IntegerField(
        min_value=1,
        required=False,
        allow_null=True,
    )

    def validate(self, attrs):
        product_ids = attrs.get("product_ids")
        requirement_id = attrs.get("requirement_id")
        if not product_ids and not requirement_id:
            raise serializers.ValidationError(
                "Provide 'product_ids' (at least 2) or a 'requirement_id'."
            )
        if not requirement_id and product_ids and len(product_ids) < 2:
            raise serializers.ValidationError(
                "Select at least two products for comparison."
            )
        return attrs


# =======================================================================
# Save Comparison Request Serializer
# =======================================================================
class SaveComparisonRequestSerializer(serializers.Serializer):
    title = serializers.CharField(max_length=200)
    product_ids = serializers.ListField(
        child=serializers.IntegerField(min_value=1),
        min_length=1,
        required=False,
    )
    requirement_id = serializers.IntegerField(
        min_value=1,
        required=False,
        allow_null=True,
    )

    def validate(self, attrs):
        product_ids = attrs.get("product_ids")
        requirement_id = attrs.get("requirement_id")
        if not product_ids and not requirement_id:
            raise serializers.ValidationError(
                "Provide 'product_ids' (at least 2) or a 'requirement_id'."
            )
        if not requirement_id and product_ids and len(product_ids) < 2:
            raise serializers.ValidationError(
                "Select at least two products for comparison."
            )
        return attrs


# =======================================================================
# Saved Comparison Item Serializer
# =======================================================================
class ComparisonItemSerializer(serializers.ModelSerializer):
    product_name = serializers.CharField(source="product.name", read_only=True)
    product_sku = serializers.CharField(source="product.sku", read_only=True)
    product_code = serializers.CharField(source="product.sku", read_only=True)

    class Meta:
        model = ComparisonItem
        fields = [
            "id",
            "product",
            "product_name",
            "product_sku",
            "product_code",
            "position",
            "snapshot",
        ]


# =======================================================================
# Saved Comparison List Serializer
# =======================================================================
class ProductComparisonSerializer(serializers.ModelSerializer):
    items = ComparisonItemSerializer(many=True, read_only=True)

    class Meta:
        model = ProductComparison
        fields = [
            "id",
            "title",
            "requirement",
            "requirement_baseline",
            "created_at",
            "items",
        ]
