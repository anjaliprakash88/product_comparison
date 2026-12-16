from django.http import Http404, HttpResponse
from rest_framework.generics import GenericAPIView
from rest_framework.permissions import IsAuthenticated

from comparisons.selectors import get_saved_comparison_for_user
from reports.services import generate_comparison_excel, generate_comparison_pdf


# =======================================================================
# Export Comparison Excel API View
# =======================================================================
class ExportComparisonExcelView(GenericAPIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, comparison_id):
        comparison = get_saved_comparison_for_user(comparison_id, request.user)
        if not comparison:
            raise Http404("Saved comparison not found.")

        excel_buffer = generate_comparison_excel(comparison)
        response = HttpResponse(
            excel_buffer.getvalue(),
            content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        )
        response["Content-Disposition"] = (
            f'attachment; filename="comparison_{comparison.id}.xlsx"'
        )
        return response


# =======================================================================
# Export Comparison PDF API View
# =======================================================================
class ExportComparisonPdfView(GenericAPIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, comparison_id):
        comparison = get_saved_comparison_for_user(comparison_id, request.user)
        if not comparison:
            raise Http404("Saved comparison not found.")

        pdf_bytes = generate_comparison_pdf(comparison)
        response = HttpResponse(pdf_bytes, content_type="application/pdf")
        response["Content-Disposition"] = (
            f'attachment; filename="comparison_{comparison.id}.pdf"'
        )
        return response