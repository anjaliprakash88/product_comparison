from rest_framework import serializers

from portal_access.models import BuyerPortalAccess


# =======================================================================
# Buyer Portal Access Serializer
# =======================================================================
class BuyerPortalAccessSerializer(serializers.ModelSerializer):
    emirate = serializers.ChoiceField(
        choices=BuyerPortalAccess.Emirate.choices,
        required=False,
        allow_blank=True,
    )
    state_display = serializers.CharField(read_only=True)
    location_display = serializers.CharField(read_only=True)
    emirate_display = serializers.CharField(source="state_display", read_only=True)
    source_portal_display = serializers.CharField(
        source="get_source_portal_display", read_only=True
    )
    request_status_display = serializers.CharField(
        source="get_request_status_display", read_only=True
    )
    tenders_count = serializers.SerializerMethodField()

    class Meta:
        model = BuyerPortalAccess
        fields = [
            "id",
            "country",
            "state",
            "state_display",
            "location_display",
            "emirate",
            "emirate_display",
            "buyer_company",
            "source_portal",
            "source_portal_display",
            "buyer_email",
            "submitted_documents",
            "request_status",
            "request_status_display",
            "portal_url",
            "portal_username",
            "portal_credentials_notes",
            "gmail_message_id",
            "gmail_thread_id",
            "email_sent_from",
            "email_sent_at",
            "reply_received",
            "reply_message_id",
            "reply_from",
            "reply_subject",
            "reply_snippet",
            "reply_body",
            "reply_received_at",
            "last_reply_checked_at",
            "tenders_count",
            "requested_at",
            "approved_at",
            "updated_at",
        ]
        read_only_fields = [
            "gmail_message_id",
            "gmail_thread_id",
            "email_sent_from",
            "email_sent_at",
            "reply_received",
            "reply_message_id",
            "reply_from",
            "reply_subject",
            "reply_snippet",
            "reply_body",
            "reply_received_at",
            "last_reply_checked_at",
            "tenders_count",
            "requested_at",
            "approved_at",
            "updated_at",
        ]

    def get_tenders_count(self, obj: BuyerPortalAccess) -> int:
        annotated = getattr(obj, "tenders_count_val", None)
        if annotated is not None:
            return int(annotated)
        return obj.tenders.count()

    def validate(self, attrs):
        instance = self.instance
        raw_country = attrs.get("country", instance.country if instance else "UAE")
        country_clean = (raw_country or "").strip()
        if not country_clean:
            raise serializers.ValidationError({"country": "Country is required."})

        raw_state = attrs.get("state", instance.state if instance else "")
        raw_emirate = attrs.get("emirate", instance.emirate if instance else "")

        if BuyerPortalAccess._is_uae(country_clean):
            attrs["country"] = "UAE"
            normalized_code = BuyerPortalAccess._normalize_emirate_code(
                raw_state
            ) or BuyerPortalAccess._normalize_emirate_code(raw_emirate)
            if not normalized_code:
                raise serializers.ValidationError(
                    {"state": "Emirate is required when Country is UAE."}
                )
            attrs["state"] = normalized_code
            attrs["emirate"] = normalized_code
        else:
            attrs["country"] = country_clean
            cleaned_state = (raw_state or "").strip()
            if not cleaned_state:
                raise serializers.ValidationError(
                    {"state": "State is required when Country is not UAE."}
                )
            attrs["state"] = cleaned_state
            attrs["emirate"] = ""

        return attrs
