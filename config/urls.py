from django.conf import settings
from django.conf.urls.static import static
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
    path("api/", include("google_integration.urls")),
    path("api/", include("portal_access.urls")),
    path("api/", include("tenders.urls")),
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
