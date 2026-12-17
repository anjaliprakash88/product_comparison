from rest_framework.generics import ListCreateAPIView
from rest_framework.permissions import IsAuthenticated

from accreditations.selectors import (
    get_approval_authorities,
    get_approval_requirements,
    get_certificates_for_product,
    get_countries,
)
from accreditations.serializers import (
    ApprovalAuthoritySerializer,
    ApprovalRequirementSerializer,
    CountrySerializer,
    ProductCertificateSerializer,
)


# =======================================================================
# Country List & Create API View
# =======================================================================
class CountryListCreateView(ListCreateAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = CountrySerializer

    def get_queryset(self):
        return get_countries()


# =======================================================================
# Approval Authority List & Create API View
# =======================================================================
class ApprovalAuthorityListCreateView(ListCreateAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = ApprovalAuthoritySerializer

    def get_queryset(self):
        country_id = self.request.query_params.get("country_id")
        return get_approval_authorities(country_id=country_id)


# =======================================================================
# Approval Requirement List & Create API View
# =======================================================================
class ApprovalRequirementListCreateView(ListCreateAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = ApprovalRequirementSerializer

    def get_queryset(self):
        category_id = self.request.query_params.get("category_id")
        country_id = self.request.query_params.get("country_id")
        return get_approval_requirements(category_id=category_id, country_id=country_id)


# =======================================================================
# Product Certificate List & Create API View
# =======================================================================
class ProductCertificateListCreateView(ListCreateAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = ProductCertificateSerializer

    def get_queryset(self):
        product_id = self.request.query_params.get("product_id")
        return get_certificates_for_product(product_id=product_id)
