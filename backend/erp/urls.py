"""URL configuration for the ERP API."""
from django.urls import path, include
from rest_framework.routers import DefaultRouter
from rest_framework_simplejwt.views import TokenRefreshView

from . import views

router = DefaultRouter()
router.register(r'departments', views.DepartmentViewSet, basename='department')
router.register(r'users', views.UserViewSet, basename='user')
router.register(r'subjects', views.SubjectViewSet, basename='subject')
router.register(r'course-outcomes', views.CourseOutcomeViewSet, basename='courseoutcome')
router.register(r'co-mappings', views.COAssessmentMappingViewSet, basename='comapping')
router.register(r'attendance', views.AttendanceViewSet, basename='attendance')
router.register(r'daily-attendance', views.DailyAttendanceViewSet, basename='dailyattendance')
router.register(r'marks', views.MarkViewSet, basename='mark')
router.register(r'audit-logs', views.MarkAuditLogViewSet, basename='auditlog')
router.register(r'queries', views.StudentQueryViewSet, basename='studentquery')
router.register(r'announcements', views.AnnouncementViewSet, basename='announcement')
router.register(r'events', views.EventViewSet, basename='event')
router.register(r'course-surveys', views.CourseEndSurveyViewSet, basename='coursesurvey')
router.register(r'electives', views.ElectiveGroupViewSet, basename='electivegroup')
router.register(r'exam-sessions', views.ExamSessionViewSet, basename='examsession')
router.register(r'system-logs', views.SystemLogViewSet, basename='systemlog')

urlpatterns = [
    # Health & Notifications
    path('health/', views.health_check, name='health_check'),
    path('notifications/summary/', views.notifications_summary, name='notifications_summary'),

    # Auth
    path('auth/login/', views.CustomTokenObtainPairView.as_view(), name='token_obtain'),
    path('auth/refresh/', TokenRefreshView.as_view(), name='token_refresh'),
    path('auth/register/', views.register, name='register'),
    path('auth/me/', views.me, name='me'),

    # Import / Export
    path('import/pdf/', views.import_marks_pdf, name='import_pdf'),
    path('import/csv/', views.import_marks_csv, name='import_csv'),
    path('import/commit/', views.commit_imported_marks, name='import_commit'),
    path('import/csv-template/', views.csv_template, name='csv_template'),

    # Analytics
    path('analytics/teacher/', views.teacher_subject_analysis, name='teacher_analysis'),
    path('analytics/admin/', views.admin_department_analysis, name='admin_analysis'),
    path('analytics/dashboard/', views.dashboard_summary, name='dashboard_summary'),

    # Student-specific
    path('student/results/', views.student_results, name='student_results'),
    path('student/leaderboard/', views.student_section_leaderboard, name='student_leaderboard'),
    path('student/whatif/', views.whatif_simulator, name='whatif_simulator'),
    path('student/ai-assistant/', views.ai_assistant, name='ai_assistant'),

    # Exam Hall Ticket QR & File verification
    path('exams/verify/<path:token>/', views.verify_hall_ticket, name='verify_hall_ticket'),
    path('exams/verify-file/', views.verify_hall_ticket_file, name='verify_hall_ticket_file'),

    # System Config
    path('system-config/', views.SystemConfigView.as_view(), name='system_config'),

    # Router
    path('', include(router.urls)),
]
