from rest_framework import serializers
from accreditations.services import summarize_product_certificates
from supplier_offers.models import SupplierOffer


# =======================================================================
# Offer Filter Request Serializer
# =======================================================================
class OfferFilterRequestSerializer(serializers.Serializer):
    category_id = serializers.IntegerField(required=False, allow_null=True)
    classification_id = serializers.IntegerField(required=False, allow_null=True)
    brand_id = serializers.IntegerField(required=False, allow_null=True)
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
    certification_status = serializers.ChoiceField(
        choices=["valid", "expired"], required=False, allow_null=True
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
        source="supplier_product.product.name", read_only=True
    )
    product_sku = serializers.CharField(
        source="supplier_product.product.sku", read_only=True
    )
    classification_name = serializers.CharField(
        source="supplier_product.product.classification.name",
        read_only=True,
        default=None,
    )
    brand_name = serializers.CharField(
        source="supplier_product.product.brand.name", read_only=True, default=None
    )
    manufacturer_name = serializers.CharField(
        source="supplier_product.product.manufacturer.supplier_name",
        read_only=True,
        default=None,
    )
    country = serializers.CharField(
        source="supplier_product.product.country_of_origin", read_only=True
    )
    model_number = serializers.CharField(
        source="supplier_product.model_number", read_only=True
    )
    certificates_summary = serializers.SerializerMethodField()

    class Meta:
        model = SupplierOffer
        fields = [
            "id",
            "product_id",
            "product_name",
            "product_sku",
            "classification_name",
            "brand_name",
            "manufacturer_name",
            "country",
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
            "certificates_summary",
        ]

    def get_certificates_summary(self, obj):
        return summarize_product_certificates(obj.supplier_product.product)
