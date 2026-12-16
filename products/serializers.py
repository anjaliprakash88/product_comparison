from rest_framework import serializers
from products.models import Product, ProductCategory


# =======================================================================
# Product Category Serializer
# =======================================================================
class ProductCategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = ProductCategory
        fields = ["id", "name", "description", "is_active"]


# =======================================================================
# Product Serializer
# =======================================================================
class ProductSerializer(serializers.ModelSerializer):
    category_name = serializers.CharField(source="category.name", read_only=True)

    class Meta:
        model = Product
        fields = [
            "id",
            "category",
            "category_name",
            "product_name",
            "product_code",
            "description",
            "brand",
            "is_exclusive",
            "status",
        ]