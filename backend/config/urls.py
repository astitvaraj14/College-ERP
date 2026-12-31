from django.contrib import admin
from django.urls import path, include, re_path
from django.conf import settings
from django.views.decorators.clickjacking import xframe_options_exempt
from django.views.static import serve


@xframe_options_exempt
def serve_media(request, path):
    return serve(request, path, document_root=settings.MEDIA_ROOT)


urlpatterns = [
    path('admin/', admin.site.urls),
    re_path(r'^api/media/(?P<path>.*)$', serve_media),
    re_path(r'^media/(?P<path>.*)$', serve_media),
    path('api/', include('erp.urls')),
]
