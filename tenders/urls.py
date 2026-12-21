from django.urls import path

from tenders.views import (
    CandidateProductListCreateView,
    CategoryRequirementTemplateView,
    RequirementBulkCandidateView,
    RequirementCandidateRemoveView,
    RequirementCandidateSearchView,
    RequirementCreateSupplierProductView,
    RequirementSelectionListCreateView,
    SelectionDetailView,
    TenderComplianceSheetView,
    TenderDetailView,
    TenderDocumentUploadView,
    TenderListCreateView,
    TenderRequirementDetailView,
    TenderRequirementListCreateView,
    TenderResponsePackageView,
    TenderSelectionsOverviewView,
)

# =======================================================================
# Tenders & BOQ Sourcing API URLs
# =======================================================================
urlpatterns = [
    path("tenders/", TenderListCreateView.as_view(), name="tender-list"),
    path("tenders/<int:pk>/", TenderDetailView.as_view(), name="tender-detail"),
    path(
        "tenders/<int:pk>/documents/",
        TenderDocumentUploadView.as_view(),
        name="tender-documents",
    ),
    path(
        "tenders/<int:pk>/requirements/",
        TenderRequirementListCreateView.as_view(),
        name="tender-requirements",
    ),
    path(
        "tenders/<int:pk>/selections/",
        TenderSelectionsOverviewView.as_view(),
        name="tender-selections-overview",
    ),
    path(
        "tenders/<int:pk>/compliance-sheet/",
        TenderComplianceSheetView.as_view(),
        name="tender-compliance-sheet",
    ),
    path(
        "tenders/<int:pk>/response-package/",
        TenderResponsePackageView.as_view(),
        name="tender-response-package",
    ),
    path(
        "categories/<int:category_id>/requirement-template/",
        CategoryRequirementTemplateView.as_view(),
        name="category-requirement-template",
    ),
    path(
        "requirements/<int:pk>/",
        TenderRequirementDetailView.as_view(),
        name="tender-requirement-detail",
    ),
    path(
        "requirements/<int:pk>/candidate-products/",
        RequirementCandidateSearchView.as_view(),
        name="requirement-candidate-search",
    ),
    path(
        "requirements/<int:pk>/candidates/",
        CandidateProductListCreateView.as_view(),
        name="requirement-candidates",
    ),
    path(
        "requirements/<int:pk>/candidates/bulk/",
        RequirementBulkCandidateView.as_view(),
        name="requirement-candidates-bulk",
    ),
    path(
        "requirements/<int:pk>/candidates/<int:product_id>/",
        RequirementCandidateRemoveView.as_view(),
        name="requirement-candidate-remove",
    ),
    path(
        "requirements/<int:pk>/supplier-products/",
        RequirementCreateSupplierProductView.as_view(),
        name="requirement-create-supplier-product",
    ),
    path(
        "requirements/<int:pk>/selections/",
        RequirementSelectionListCreateView.as_view(),
        name="requirement-selections",
    ),
    path(
        "selections/<int:pk>/",
        SelectionDetailView.as_view(),
        name="selection-detail",
    ),
]
