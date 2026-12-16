from rest_framework import serializers
from specifications.models import SpecificationAttribute


# =======================================================================
# Specification Attribute Serializer
# =======================================================================
class SpecificationAttributeSerializer(serializers.ModelSerializer):
    class Meta:
        model = SpecificationAttribute
        fields = [
            "id",
            "category",
            "attribute_name",
            "data_type",
            "unit",
            "is_filterable",
            "is_required",
        ]