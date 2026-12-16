from comparisons.models import ProductComparison


# =======================================================================
# Fetch Saved Comparison for User
# =======================================================================
def get_saved_comparison_for_user(comparison_id, user):
    return (
        ProductComparison.objects.prefetch_related(
            "items__supplier_offer__supplier_product__supplier"
        )
        .filter(id=comparison_id, created_by=user)
        .first()
    )