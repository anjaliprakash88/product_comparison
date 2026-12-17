from rest_framework import serializers
from suppliers.models import PointOfContact, Supplier


# =======================================================================
# Point of Contact Serializer
# =======================================================================
class PointOfContactSerializer(serializers.ModelSerializer):
    supplier_name = serializers.CharField(
        source="supplier.supplier_name", read_only=True
    )

    class Meta:
        model = PointOfContact
        fields = [
            "id",
            "supplier",
            "supplier_name",
            "name",
            "email",
            "phone",
            "designation",
            "is_primary",
        ]


# =======================================================================
# Supplier Serializer (Manufacturer / OEM & Distributor)
# =======================================================================
class SupplierSerializer(serializers.ModelSerializer):
    contacts = PointOfContactSerializer(many=True, read_only=True)

    class Meta:
        model = Supplier
        fields = [
            "id",
            "supplier_name",
            "supplier_type",
            "country",
            "contact_details",
            "status",
            "contacts",
        ]

