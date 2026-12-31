from django.contrib import admin
from .models import (
    Department, User, Subject, CourseOutcome, COAssessmentMapping,
    AttendanceRecord, DailyAttendance, Mark, MarkAuditLog, StudentQuery, QueryReply,
    Announcement, Event, CourseEndSurvey, CourseEndSurveyResponse,
    ElectiveGroup, ElectiveOption, ElectiveSelection,
    ExamSession, ExamTimetableEntry, ExamSeatAllotment,
    SystemConfig, SystemLog
)

@admin.register(Department)
class DepartmentAdmin(admin.ModelAdmin):
    list_display = ['code', 'name', 'created_at']
    search_fields = ['code', 'name']

@admin.register(User)
class UserAdmin(admin.ModelAdmin):
    list_display = ['usn', 'full_name', 'role', 'approval_status', 'department', 'semester', 'section']
    list_filter = ['role', 'approval_status', 'department', 'semester', 'section']
    search_fields = ['usn', 'gmail', 'first_name', 'last_name']

@admin.register(Subject)
class SubjectAdmin(admin.ModelAdmin):
    list_display = ['code', 'name', 'department', 'semester', 'credits']
    list_filter = ['department', 'semester']
    search_fields = ['code', 'name']

@admin.register(CourseOutcome)
class CourseOutcomeAdmin(admin.ModelAdmin):
    list_display = ['subject', 'co_number', 'bloom_level', 'target_percentage']
    list_filter = ['bloom_level']

@admin.register(COAssessmentMapping)
class COAssessmentMappingAdmin(admin.ModelAdmin):
    list_display = ['course_outcome', 'assessment_type', 'max_marks', 'weightage']

@admin.register(AttendanceRecord)
class AttendanceRecordAdmin(admin.ModelAdmin):
    list_display = ['student', 'subject', 'total_classes', 'attended_classes', 'percentage']
    list_filter = ['subject']

@admin.register(DailyAttendance)
class DailyAttendanceAdmin(admin.ModelAdmin):
    list_display = ['date', 'student', 'subject', 'status', 'marked_by', 'updated_at']
    list_filter = ['date', 'status', 'subject']
    search_fields = ['student__usn', 'subject__code']

@admin.register(Mark)
class MarkAdmin(admin.ModelAdmin):
    list_display = ['student', 'subject', 'ia1', 'ia2', 'ia3', 'external', 'total', 'grade', 'is_pass', 'publish_status']
    list_filter = ['publish_status', 'is_pass', 'subject']
    search_fields = ['student__usn']

@admin.register(MarkAuditLog)
class MarkAuditLogAdmin(admin.ModelAdmin):
    list_display = ['student', 'subject', 'action', 'changed_by', 'changed_at']
    list_filter = ['action']

@admin.register(StudentQuery)
class StudentQueryAdmin(admin.ModelAdmin):
    list_display = ['title', 'student', 'category', 'status', 'created_at']
    list_filter = ['category', 'status']

@admin.register(QueryReply)
class QueryReplyAdmin(admin.ModelAdmin):
    list_display = ['query', 'replied_by', 'created_at']

@admin.register(Announcement)
class AnnouncementAdmin(admin.ModelAdmin):
    list_display = ['title', 'priority', 'department', 'created_by', 'is_active', 'created_at']
    list_filter = ['priority', 'is_active']

@admin.register(Event)
class EventAdmin(admin.ModelAdmin):
    list_display = ['title', 'category', 'event_date', 'visible_to_students', 'visible_to_teachers', 'visible_to_admins', 'created_by']
    list_filter = ['category', 'visible_to_students', 'visible_to_teachers', 'visible_to_admins', 'event_date']
    search_fields = ['title', 'venue', 'description']

@admin.register(CourseEndSurvey)
class CourseEndSurveyAdmin(admin.ModelAdmin):
    list_display = ['title', 'subject', 'target_section', 'is_active', 'created_by', 'created_at']
    list_filter = ['is_active', 'target_section', 'subject']

@admin.register(CourseEndSurveyResponse)
class CourseEndSurveyResponseAdmin(admin.ModelAdmin):
    list_display = ['survey', 'student', 'submitted_at']

@admin.register(ElectiveGroup)
class ElectiveGroupAdmin(admin.ModelAdmin):
    list_display = ['title', 'elective_type', 'department', 'semester', 'is_open']

@admin.register(ElectiveOption)
class ElectiveOptionAdmin(admin.ModelAdmin):
    list_display = ['group', 'subject', 'seat_limit']

@admin.register(ElectiveSelection)
class ElectiveSelectionAdmin(admin.ModelAdmin):
    list_display = ['group', 'option', 'student', 'selected_at']

@admin.register(ExamSession)
class ExamSessionAdmin(admin.ModelAdmin):
    list_display = ['title', 'academic_year', 'department', 'semester', 'is_published']

@admin.register(ExamTimetableEntry)
class ExamTimetableEntryAdmin(admin.ModelAdmin):
    list_display = ['session', 'subject', 'exam_date', 'start_time', 'default_room']

@admin.register(ExamSeatAllotment)
class ExamSeatAllotmentAdmin(admin.ModelAdmin):
    list_display = ['session', 'student', 'room_number', 'seat_number', 'verification_token']

@admin.register(SystemConfig)
class SystemConfigAdmin(admin.ModelAdmin):
    list_display = ['pass_cutoff', 'distinction_cutoff', 'min_attendance_percentage', 'updated_at']

@admin.register(SystemLog)
class SystemLogAdmin(admin.ModelAdmin):
    list_display = ['level', 'action', 'user', 'created_at']
    list_filter = ['level']
