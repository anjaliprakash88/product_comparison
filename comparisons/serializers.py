from rest_framework import serializers
from comparisons.models import ComparisonItem, ProductComparison


# =======================================================================
# Compare Products Request Serializer
# =======================================================================
class CompareProductsRequestSerializer(serializers.Serializer):
    product_ids = serializers.ListField(
        child=serializers.IntegerField(min_value=1),
        min_length=2,
    )


# =======================================================================
# Save Comparison Request Serializer
# =======================================================================
class SaveComparisonRequestSerializer(serializers.Serializer):
    title = serializers.CharField(max_length=200)
    product_ids = serializers.ListField(
        child=serializers.IntegerField(min_value=1),
        min_length=2,
    )


# =======================================================================
# Saved Comparison Item Serializer
# =======================================================================
class ComparisonItemSerializer(serializers.ModelSerializer):
    product_name = serializers.CharField(source="product.name", read_only=True)
    product_sku = serializers.CharField(source="product.sku", read_only=True)

    class Meta:
        model = ComparisonItem
        fields = ["id", "product", "product_name", "product_sku", "position", "snapshot"]


# =======================================================================
# Saved Comparison List Serializer
# =======================================================================
class ProductComparisonSerializer(serializers.ModelSerializer):
    items = ComparisonItemSerializer(many=True, read_only=True)

    class Meta:
        model = ProductComparison
        fields = ["id", "title", "created_at", "items"]
