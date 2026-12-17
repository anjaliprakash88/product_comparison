from comparisons.models import ProductComparison


# =======================================================================
# Fetch Saved Comparison for User
# =======================================================================
def get_saved_comparison_for_user(comparison_id, user):
    return (
        ProductComparison.objects.prefetch_related("items__product")
        .filter(id=comparison_id, created_by=user)
        .first()
    )


# =======================================================================
# Fetch All Saved Comparisons for User
# =======================================================================
def get_user_comparisons(user):
    return (
        ProductComparison.objects.prefetch_related("items__product")
        .filter(created_by=user)
        .order_by("-created_at")
    )
