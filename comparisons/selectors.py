from comparisons.models import ProductComparison
from tenders.models import TenderRequirement


# =======================================================================
# Fetch BOQ Requirement with Specs, Certificates & Candidates for Comparison
# =======================================================================
def get_requirement_for_comparison(requirement_id: int | None) -> TenderRequirement | None:
    if not requirement_id:
        return None
    return (
        TenderRequirement.objects.select_related(
            "tender",
            "category",
            "classification",
        )
        .prefetch_related(
            "specifications__attribute",
            "certificates",
            "candidate_products",
        )
        .filter(pk=requirement_id)
        .first()
    )


# =======================================================================
# Fetch Saved Comparison for User
# =======================================================================
def get_saved_comparison_for_user(comparison_id, user):
    return (
        ProductComparison.objects.select_related("requirement__tender")
        .prefetch_related("items__product")
        .filter(id=comparison_id, created_by=user)
        .first()
    )


# =======================================================================
# Fetch All Saved Comparisons for User
# =======================================================================
def get_user_comparisons(user):
    return (
        ProductComparison.objects.select_related("requirement__tender")
        .prefetch_related("items__product")
        .filter(created_by=user)
        .order_by("-created_at")
    )
