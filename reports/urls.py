from django.urls import path
from reports.views import ExportComparisonExcelView, ExportComparisonPdfView

# =======================================================================
# Reports Export API URLs
# =======================================================================
urlpatterns = [
    path(
        "comparisons/<int:comparison_id>/export/excel/",
        ExportComparisonExcelView.as_view(),
        name="export-comparison-excel",
    ),
    path(
        "comparisons/<int:comparison_id>/export/pdf/",
        ExportComparisonPdfView.as_view(),
        name="export-comparison-pdf",
    ),
]