from rest_framework import serializers


# =======================================================================
# Compare Offers Request Serializer
# =======================================================================
class CompareOffersRequestSerializer(serializers.Serializer):
    offer_ids = serializers.ListField(child=serializers.IntegerField(min_value=1),min_length=2)


# =======================================================================
# Save Comparison Request Serializer
# =======================================================================
class SaveComparisonRequestSerializer(serializers.Serializer):
    comparison_name = serializers.CharField(max_length=255)
    product_id      = serializers.IntegerField(required=False, allow_null=True)
    offer_ids       = serializers.ListField(child=serializers.IntegerField(min_value=1),min_length=2,)