from specifications.models import SpecificationAttribute


# =======================================================================
# Fetch Filterable Attributes for Category
# =======================================================================
def get_filterable_attributes_for_category(category_id):
    return SpecificationAttribute.objects.filter(
        category_id=category_id,
        is_filterable=True,
    ).order_by("attribute_name")