from django.contrib import admin
from django.urls import include, path

# =======================================================================
# Root URL Configuration
# =======================================================================
urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/", include("products.urls")),
    path("api/", include("suppliers.urls")),
    path("api/", include("specifications.urls")),
    path("api/", include("accreditations.urls")),
    path("api/", include("supplier_offers.urls")),
    path("api/", include("comparisons.urls")),
    path("api/", include("reports.urls")),
]
