from rest_framework import serializers
from supplier_offers.models import SupplierOffer


# =======================================================================
# Offer Filter Request Serializer
# =======================================================================
class OfferFilterRequestSerializer(serializers.Serializer):
    category_id = serializers.IntegerField(required=False, allow_null=True)
    product_id = serializers.IntegerField(required=False, allow_null=True)
    search = serializers.CharField(required=False, allow_blank=True)
    currency = serializers.CharField(required=False, allow_blank=True)
    min_price = serializers.DecimalField(
        max_digits=14, decimal_places=2, required=False, allow_null=True
    )
    max_price = serializers.DecimalField(
        max_digits=14, decimal_places=2, required=False, allow_null=True
    )
    max_moq = serializers.IntegerField(min_value=1, required=False, allow_null=True)
    max_delivery_days = serializers.IntegerField(
        min_value=0, required=False, allow_null=True
    )
    stock_availability = serializers.CharField(required=False, allow_blank=True)
    supplier_type = serializers.CharField(required=False, allow_blank=True)
    supplier_ids = serializers.ListField(
        child=serializers.IntegerField(min_value=1), required=False
    )
    country = serializers.CharField(required=False, allow_blank=True)
    specifications = serializers.DictField(
        child=serializers.ListField(child=serializers.CharField()),
        required=False,
    )
    accreditation_type_id = serializers.IntegerField(required=False, allow_null=True)
    certification_status = serializers.ChoiceField(
        choices=["valid", "expired", "pending"], required=False, allow_null=True
    )
    mandatory_only = serializers.BooleanField(required=False, default=False)
    sort_by = serializers.CharField(required=False, default="unit_price")


# =======================================================================
# Supplier Offer Item Serializer
# =======================================================================
class SupplierOfferItemSerializer(serializers.ModelSerializer):
    supplier_name = serializers.CharField(
        source="supplier_product.supplier.supplier_name", read_only=True
    )
    supplier_type = serializers.CharField(
        source="supplier_product.supplier.supplier_type", read_only=True
    )
    product_id = serializers.IntegerField(
        source="supplier_product.product_id", read_only=True
    )
    product_name = serializers.CharField(
        source="supplier_product.product.product_name", read_only=True
    )
    model_number = serializers.CharField(
        source="supplier_product.model_number", read_only=True
    )

    class Meta:
        model = SupplierOffer
        fields = [
            "id",
            "product_id",
            "product_name",
            "supplier_name",
            "supplier_type",
            "model_number",
            "unit_price",
            "currency",
            "unit_of_measure",
            "minimum_order_quantity",
            "delivery_days",
            "warranty_period",
            "stock_availability",
            "valid_until",
            "offer_status",
        ]