from django.urls import path
from accreditations.views import (
    ApprovalAuthorityListCreateView,
    ApprovalRequirementListCreateView,
    CountryListCreateView,
    ProductCertificateListCreateView,
)

# =======================================================================
# Accreditations & Certificates API URLs
# =======================================================================
urlpatterns = [
    path("accreditations/countries/", CountryListCreateView.as_view(), name="country-list"),
    path("accreditations/authorities/", ApprovalAuthorityListCreateView.as_view(), name="authority-list"),
    path("accreditations/requirements/", ApprovalRequirementListCreateView.as_view(), name="requirement-list"),
    path("accreditations/certificates/", ProductCertificateListCreateView.as_view(), name="certificate-list"),
]

