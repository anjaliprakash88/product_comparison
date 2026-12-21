from django.db.models import Count, Q

from portal_access.models import BuyerPortalAccess


# =======================================================================
# Fetch Buyer Portal Access Records with Optional Filters
# =======================================================================
def get_buyer_portal_access_queryset(
    *,
    country=None,
    source_portal=None,
    request_status=None,
    search=None,
):
    qs = BuyerPortalAccess.objects.annotate(
        tenders_count_val=Count("tenders")
    ).order_by("-requested_at")

    if country and country.strip():
        qs = qs.filter(country__iexact=country.strip())
    if source_portal and source_portal.strip():
        qs = qs.filter(source_portal=source_portal.strip())
    if request_status and request_status.strip():
        qs = qs.filter(request_status=request_status.strip())
    if search and search.strip():
        term = search.strip()
        qs = qs.filter(
            Q(buyer_company__icontains=term)
            | Q(buyer_email__icontains=term)
            | Q(country__icontains=term)
            | Q(state__icontains=term)
            | Q(portal_username__icontains=term)
            | Q(submitted_documents__icontains=term)
        )
    return qs
