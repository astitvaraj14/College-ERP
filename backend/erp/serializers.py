"""
Serializers for the Autonomous DBIT ERP API.
Enforces field-level RBAC and flexible registration inputs (UUID or dept code, full_name or first/last).
"""
import uuid
from rest_framework import serializers
from django.contrib.auth.hashers import make_password
from .models import (
    Department, User, Subject, CourseOutcome, COAssessmentMapping,
    AttendanceRecord, DailyAttendance, Mark, MarkAuditLog, StudentQuery, QueryReply,
    Announcement, Event, CourseEndSurvey, CourseEndSurveyResponse,
    ElectiveGroup, ElectiveOption, ElectiveSelection,
    ExamSession, ExamTimetableEntry, ExamSeatAllotment,
    SystemConfig, SystemLog
)


# ─── Department ────────────────────────────────────────────────────────────────
class DepartmentSerializer(serializers.ModelSerializer):
    class Meta:
        model = Department
        fields = '__all__'


# ─── User Serializers ──────────────────────────────────────────────────────────
class UserRegistrationSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, min_length=6)
    department = serializers.CharField(required=False, allow_blank=True, allow_null=True)
    name = serializers.CharField(write_only=True, required=False, allow_blank=True)
    full_name = serializers.CharField(write_only=True, required=False, allow_blank=True)
    first_name = serializers.CharField(required=False, allow_blank=True, default='')
    last_name = serializers.CharField(required=False, allow_blank=True, default='')

    class Meta:
        model = User
        fields = [
            'id', 'usn', 'gmail', 'password', 'first_name', 'last_name',
            'name', 'full_name', 'role', 'department', 'semester', 'section'
        ]
        read_only_fields = ['id']

    def validate_role(self, value):
        if value == 'DEVELOPER':
            raise serializers.ValidationError('Cannot register as DEVELOPER.')
        if value not in ('STUDENT', 'TEACHER'):
            raise serializers.ValidationError('Self-registration is allowed only for STUDENT or TEACHER.')
        return value

    def validate_usn(self, value):
        usn = value.strip().upper()
        if User.objects.filter(usn__iexact=usn).exists():
            raise serializers.ValidationError('An account with this USN / Employee ID already exists.')
        return usn

    def validate_gmail(self, value):
        gmail = value.strip().lower()
        if User.objects.filter(gmail__iexact=gmail).exists():
            raise serializers.ValidationError('An account with this Gmail already exists.')
        return gmail

    def validate_department(self, value):
        if not value:
            return None
        val = str(value).strip()
        # Support UUID primary key OR department code / name (e.g. "CSE")
        try:
            uuid.UUID(val)
            dept = Department.objects.filter(id=val).first()
        except ValueError:
            dept = (
                Department.objects.filter(code__iexact=val).first()
                or Department.objects.filter(name__iexact=val).first()
            )
        if not dept:
            raise serializers.ValidationError(f'Department "{val}" not found.')
        return dept

    def validate(self, attrs):
        # Support single `name` / `full_name` OR `first_name` + `last_name`
        full = (attrs.pop('full_name', '') or attrs.pop('name', '') or '').strip()
        if full and not attrs.get('first_name'):
            parts = full.split(None, 1)
            attrs['first_name'] = parts[0]
            attrs['last_name'] = parts[1] if len(parts) > 1 else ''

        if not (attrs.get('first_name') or '').strip():
            raise serializers.ValidationError({'first_name': 'Name is required.'})

        role = attrs.get('role', 'STUDENT')
        if not attrs.get('department'):
            raise serializers.ValidationError({'department': 'Department is required.'})
        if role == 'STUDENT':
            if not attrs.get('semester'):
                raise serializers.ValidationError({'semester': 'Semester (1-8) is required for students.'})
            if not attrs.get('section'):
                raise serializers.ValidationError({'section': 'Section (A-D) is required for students.'})
        return attrs

    def create(self, validated_data):
        validated_data['username'] = validated_data['usn']
        validated_data['email'] = validated_data['gmail']
        validated_data['password'] = make_password(validated_data['password'])
        validated_data['approval_status'] = 'PENDING'
        return super().create(validated_data)


class UserListSerializer(serializers.ModelSerializer):
    department_name = serializers.CharField(source='department.name', read_only=True, default='')
    department_code = serializers.CharField(source='department.code', read_only=True, default='')
    full_name = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            'id', 'usn', 'gmail', 'first_name', 'last_name', 'full_name',
            'role', 'approval_status', 'rejection_reason',
            'department', 'department_name', 'department_code',
            'semester', 'section', 'assigned_sections', 'date_joined'
        ]

    def get_full_name(self, obj):
        return obj.full_name


class UserDetailSerializer(serializers.ModelSerializer):
    department_name = serializers.CharField(source='department.name', read_only=True, default='')
    department_code = serializers.CharField(source='department.code', read_only=True, default='')
    full_name = serializers.SerializerMethodField()
    assigned_subjects_detail = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            'id', 'usn', 'gmail', 'first_name', 'last_name', 'full_name',
            'role', 'approval_status', 'rejection_reason',
            'department', 'department_name', 'department_code',
            'semester', 'section', 'assigned_subjects', 'assigned_subjects_detail',
            'assigned_sections', 'date_joined'
        ]
        read_only_fields = ['id', 'usn', 'role', 'approval_status', 'date_joined']

    def get_full_name(self, obj):
        return obj.full_name

    def get_assigned_subjects_detail(self, obj):
        return [{'id': str(s.id), 'code': s.code, 'name': s.name} for s in obj.assigned_subjects.all()]


class StudentProfileUpdateSerializer(serializers.ModelSerializer):
    """Students can ONLY edit basic profile fields (name, semester, section)."""
    name = serializers.CharField(write_only=True, required=False, allow_blank=True)

    PROTECTED_FIELDS = {
        'usn', 'gmail', 'email', 'username', 'role', 'approval_status',
        'rejection_reason', 'attendance', 'marks', 'department',
        'assigned_subjects', 'assigned_sections', 'is_staff', 'is_superuser'
    }

    class Meta:
        model = User
        fields = ['first_name', 'last_name', 'name', 'semester', 'section']

    def validate(self, attrs):
        # Explicitly reject attempts to tamper with protected fields in request payload
        raw = getattr(self, 'initial_data', {}) or {}
        attempted = [k for k in raw.keys() if k in self.PROTECTED_FIELDS]
        if attempted:
            raise serializers.ValidationError(
                {k: 'Students are not allowed to modify this field.' for k in attempted}
            )

        name = (attrs.pop('name', '') or '').strip()
        if name:
            parts = name.split(None, 1)
            attrs['first_name'] = parts[0]
            attrs['last_name'] = parts[1] if len(parts) > 1 else ''
        return attrs


class ApprovalSerializer(serializers.Serializer):
    action = serializers.ChoiceField(choices=['APPROVE', 'REJECT'])
    reason = serializers.CharField(required=False, default='', allow_blank=True)


# ─── Subject ───────────────────────────────────────────────────────────────────
class SubjectSerializer(serializers.ModelSerializer):
    department_name = serializers.CharField(source='department.name', read_only=True, default='')
    department_code = serializers.CharField(source='department.code', read_only=True, default='')

    class Meta:
        model = Subject
        fields = '__all__'


# ─── Course Outcome ────────────────────────────────────────────────────────────
class CourseOutcomeSerializer(serializers.ModelSerializer):
    subject_code = serializers.CharField(source='subject.code', read_only=True)

    class Meta:
        model = CourseOutcome
        fields = '__all__'


class COAssessmentMappingSerializer(serializers.ModelSerializer):
    co_number = serializers.CharField(source='course_outcome.co_number', read_only=True)

    class Meta:
        model = COAssessmentMapping
        fields = '__all__'


# ─── Attendance ────────────────────────────────────────────────────────────────
class AttendanceRecordSerializer(serializers.ModelSerializer):
    student_usn = serializers.CharField(source='student.usn', read_only=True)
    student_name = serializers.SerializerMethodField()
    student_section = serializers.CharField(source='student.section', read_only=True)
    subject_code = serializers.CharField(source='subject.code', read_only=True)
    subject_name = serializers.CharField(source='subject.name', read_only=True)
    percentage = serializers.FloatField(read_only=True)
    eligibility_status = serializers.SerializerMethodField()

    class Meta:
        model = AttendanceRecord
        fields = '__all__'

    def get_student_name(self, obj):
        return obj.student.full_name

    def get_eligibility_status(self, obj):
        cfg = SystemConfig.objects.first()
        min_att = cfg.min_attendance_percentage if cfg else 75.0
        pct = obj.percentage
        if pct < min_att:
            return 'DETENTION_RISK'
        if pct < 85.0:
            return 'WARNING'
        return 'ELIGIBLE'


class DailyAttendanceSerializer(serializers.ModelSerializer):
    student_usn = serializers.CharField(source='student.usn', read_only=True)
    student_name = serializers.SerializerMethodField()
    student_section = serializers.CharField(source='student.section', read_only=True)
    subject_code = serializers.CharField(source='subject.code', read_only=True)
    subject_name = serializers.CharField(source='subject.name', read_only=True)
    marked_by_name = serializers.SerializerMethodField()

    class Meta:
        model = DailyAttendance
        fields = '__all__'
        read_only_fields = ['id', 'marked_by', 'created_at', 'updated_at']

    def get_student_name(self, obj):
        return obj.student.full_name

    def get_marked_by_name(self, obj):
        return obj.marked_by.full_name if obj.marked_by else ''


class DailyAttendanceItemSerializer(serializers.Serializer):
    student_id = serializers.UUIDField()
    status = serializers.ChoiceField(choices=['PRESENT', 'ABSENT', 'LATE'])
    remarks = serializers.CharField(required=False, default='', allow_blank=True)


# ─── Mark ──────────────────────────────────────────────────────────────────────
class MarkSerializer(serializers.ModelSerializer):
    student_usn = serializers.CharField(source='student.usn', read_only=True)
    student_name = serializers.SerializerMethodField()
    student_section = serializers.CharField(source='student.section', read_only=True)
    subject_code = serializers.CharField(source='subject.code', read_only=True)
    subject_name = serializers.CharField(source='subject.name', read_only=True)
    subject_credits = serializers.IntegerField(source='subject.credits', read_only=True)
    max_internal = serializers.IntegerField(source='subject.max_internal', read_only=True)
    cie_eligible = serializers.SerializerMethodField()

    class Meta:
        model = Mark
        fields = '__all__'
        read_only_fields = [
            'id', 'total_internal', 'total', 'grade', 'grade_point', 'is_pass',
            'created_at', 'updated_at'
        ]

    def get_student_name(self, obj):
        return obj.student.full_name

    def get_cie_eligible(self, obj):
        cfg = SystemConfig.objects.first()
        min_cie = cfg.min_cie_marks_percentage if cfg else 40.0
        max_int = obj.subject.max_internal or 50
        pct = ((obj.total_internal or 0) / max_int * 100) if max_int > 0 else 0
        return pct >= min_cie


class MarkBulkEntrySerializer(serializers.Serializer):
    """For batch saving marks from the marks entry grid."""
    student_id = serializers.UUIDField()
    subject_id = serializers.UUIDField()
    ia1 = serializers.FloatField(required=False, allow_null=True)
    ia2 = serializers.FloatField(required=False, allow_null=True)
    ia3 = serializers.FloatField(required=False, allow_null=True)
    assignment = serializers.FloatField(required=False, allow_null=True)
    project = serializers.FloatField(required=False, allow_null=True)
    lab = serializers.FloatField(required=False, allow_null=True)
    practical = serializers.FloatField(required=False, allow_null=True)
    external = serializers.FloatField(required=False, allow_null=True)
    max_external = serializers.FloatField(required=False, allow_null=True)
    external_remarks = serializers.CharField(required=False, default='', allow_blank=True)


# ─── Mark Audit Log ───────────────────────────────────────────────────────────
class MarkAuditLogSerializer(serializers.ModelSerializer):
    student_usn = serializers.CharField(source='student.usn', read_only=True, default='')
    subject_code = serializers.CharField(source='subject.code', read_only=True, default='')
    changed_by_name = serializers.SerializerMethodField()

    class Meta:
        model = MarkAuditLog
        fields = '__all__'

    def get_changed_by_name(self, obj):
        return obj.changed_by.full_name if obj.changed_by else ''


# ─── Student Query ─────────────────────────────────────────────────────────────
class QueryReplySerializer(serializers.ModelSerializer):
    replied_by_name = serializers.SerializerMethodField()
    replied_by_role = serializers.CharField(source='replied_by.role', read_only=True, default='')

    class Meta:
        model = QueryReply
        fields = '__all__'
        read_only_fields = ['id', 'replied_by', 'created_at']

    def get_replied_by_name(self, obj):
        return obj.replied_by.full_name if obj.replied_by else ''


class StudentQuerySerializer(serializers.ModelSerializer):
    student_usn = serializers.CharField(source='student.usn', read_only=True)
    student_name = serializers.SerializerMethodField()
    subject_code = serializers.CharField(source='subject.code', read_only=True, default='')
    replies = QueryReplySerializer(many=True, read_only=True)

    class Meta:
        model = StudentQuery
        fields = '__all__'
        read_only_fields = ['id', 'student', 'created_at', 'updated_at']

    def get_student_name(self, obj):
        return obj.student.full_name


def _validate_pdf_or_image_file(value):
    """Validate uploaded PDF/JPG/PNG/WEBP file up to 10 MB and return type metadata."""
    if not value:
        return value
    name = (value.name or '').lower()
    allowed_exts = ('.pdf', '.jpg', '.jpeg', '.png', '.webp')
    if not any(name.endswith(ext) for ext in allowed_exts):
        raise serializers.ValidationError('Only PDF, JPG, JPEG, PNG, or WEBP files are allowed.')
    if value.size > 10 * 1024 * 1024:
        raise serializers.ValidationError('File size must not exceed 10 MB.')
    return value


def _public_media_url(file_field):
    """Route uploaded media URLs under /api/media/... so all /api proxies serve them reliably."""
    if not file_field:
        return ''
    url = file_field.url
    if url.startswith('/media/'):
        return f'/api{url}'
    return url


# ─── Announcement ─────────────────────────────────────────────────────────────
class AnnouncementSerializer(serializers.ModelSerializer):
    created_by_name = serializers.SerializerMethodField()
    created_by_role = serializers.CharField(source='created_by.role', read_only=True, default='')
    department_code = serializers.CharField(source='department.code', read_only=True, default='')
    attachment_url = serializers.SerializerMethodField()

    class Meta:
        model = Announcement
        fields = '__all__'
        read_only_fields = ['id', 'created_by', 'attachment_name', 'attachment_type', 'created_at']

    def get_created_by_name(self, obj):
        return obj.created_by.full_name if obj.created_by else ''

    def get_attachment_url(self, obj):
        return _public_media_url(obj.attachment)

    def validate_attachment(self, value):
        return _validate_pdf_or_image_file(value)

    def create(self, validated_data):
        # DRF MultiPart/FormParser treats omitted BooleanFields as False; ensure notices default to active
        if 'is_active' not in self.initial_data:
            validated_data['is_active'] = True
        att = validated_data.get('attachment')
        if att:
            validated_data['attachment_name'] = att.name
            validated_data['attachment_type'] = 'PDF' if att.name.lower().endswith('.pdf') else 'IMAGE'
        return super().create(validated_data)

    def update(self, instance, validated_data):
        att = validated_data.get('attachment')
        if att:
            validated_data['attachment_name'] = att.name
            validated_data['attachment_type'] = 'PDF' if att.name.lower().endswith('.pdf') else 'IMAGE'
        return super().update(instance, validated_data)


# ─── System Config ────────────────────────────────────────────────────────────
class SystemConfigSerializer(serializers.ModelSerializer):
    class Meta:
        model = SystemConfig
        fields = '__all__'


# ─── System Log ───────────────────────────────────────────────────────────────
class SystemLogSerializer(serializers.ModelSerializer):
    user_name = serializers.SerializerMethodField()

    class Meta:
        model = SystemLog
        fields = '__all__'

    def get_user_name(self, obj):
        return obj.user.full_name if obj.user else ''


# ─── Event ────────────────────────────────────────────────────────────────────
class EventSerializer(serializers.ModelSerializer):
    created_by_name = serializers.SerializerMethodField()
    created_by_role = serializers.CharField(source='created_by.role', read_only=True, default='')
    department_code = serializers.CharField(source='department.code', read_only=True, default='')
    department_name = serializers.CharField(source='department.name', read_only=True, default='')
    audience_label = serializers.SerializerMethodField()

    class Meta:
        model = Event
        fields = '__all__'
        read_only_fields = ['id', 'created_by', 'created_at', 'updated_at']

    def get_created_by_name(self, obj):
        return obj.created_by.full_name if obj.created_by else ''

    def get_audience_label(self, obj):
        targets = []
        if obj.visible_to_students:
            targets.append('Students')
        if obj.visible_to_teachers:
            targets.append('Teachers')
        if obj.visible_to_admins:
            targets.append('Admins')
        return ' & '.join(targets) if targets else 'None'

    def validate(self, attrs):
        request = self.context.get('request')
        role = getattr(getattr(request, 'user', None), 'role', None)

        vis_students = attrs.get('visible_to_students', getattr(self.instance, 'visible_to_students', False))
        vis_teachers = attrs.get('visible_to_teachers', getattr(self.instance, 'visible_to_teachers', False))
        vis_admins = attrs.get('visible_to_admins', getattr(self.instance, 'visible_to_admins', False))

        if role == 'TEACHER':
            # Teacher sets visibility for Student, Admin, or Both
            attrs['visible_to_teachers'] = False
            if not (vis_students or vis_admins):
                raise serializers.ValidationError(
                    'Teacher must set event visibility to Student, Admin, or Both.'
                )
        elif role in ('ADMIN', 'DEVELOPER'):
            # Admin sets visibility for Teacher, Student, or Both
            attrs['visible_to_admins'] = False
            if not (vis_students or vis_teachers):
                raise serializers.ValidationError(
                    'Admin must set event visibility to Teacher, Student, or Both.'
                )
        return attrs


# ─── Course End Survey ────────────────────────────────────────────────────────
class CourseEndSurveyResponseSerializer(serializers.ModelSerializer):
    student_usn = serializers.CharField(source='student.usn', read_only=True)
    student_name = serializers.SerializerMethodField()
    student_section = serializers.CharField(source='student.section', read_only=True)

    class Meta:
        model = CourseEndSurveyResponse
        fields = ['id', 'survey', 'student', 'student_usn', 'student_name', 'student_section', 'answers', 'comments', 'submitted_at']
        read_only_fields = ['id', 'survey', 'student', 'submitted_at']

    def get_student_name(self, obj):
        return obj.student.full_name


class CourseEndSurveySerializer(serializers.ModelSerializer):
    subject_code = serializers.CharField(source='subject.code', read_only=True)
    subject_name = serializers.CharField(source='subject.name', read_only=True)
    subject_semester = serializers.IntegerField(source='subject.semester', read_only=True)
    department_id = serializers.IntegerField(source='subject.department_id', read_only=True)
    department_code = serializers.CharField(source='subject.department.code', read_only=True)
    department_name = serializers.CharField(source='subject.department.name', read_only=True)
    created_by_name = serializers.SerializerMethodField()
    response_count = serializers.SerializerMethodField()
    eligible_student_count = serializers.SerializerMethodField()
    my_response = serializers.SerializerMethodField()
    analytics = serializers.SerializerMethodField()

    class Meta:
        model = CourseEndSurvey
        fields = [
            'id', 'subject', 'subject_code', 'subject_name', 'subject_semester',
            'department_id', 'department_code', 'department_name',
            'title', 'description', 'target_section', 'questions',
            'created_by', 'created_by_name', 'is_active',
            'created_at', 'updated_at',
            'response_count', 'eligible_student_count', 'my_response', 'analytics',
        ]
        read_only_fields = ['id', 'created_by', 'created_at', 'updated_at']

    def get_created_by_name(self, obj):
        return obj.created_by.full_name if obj.created_by else ''

    def _eligible_students_qs(self, obj):
        qs = User.objects.filter(
            role='STUDENT',
            approval_status='APPROVED',
            department_id=obj.subject.department_id,
            semester=obj.subject.semester,
        )
        sec = (obj.target_section or 'ALL').upper()
        if sec and sec != 'ALL':
            qs = qs.filter(section=sec)
        return qs

    def get_response_count(self, obj):
        return obj.responses.count()

    def get_eligible_student_count(self, obj):
        return self._eligible_students_qs(obj).count()

    def get_my_response(self, obj):
        request = self.context.get('request')
        user = getattr(request, 'user', None)
        if not user or not user.is_authenticated or user.role != 'STUDENT':
            return None
        resp = obj.responses.filter(student=user).first()
        return CourseEndSurveyResponseSerializer(resp).data if resp else None

    def get_analytics(self, obj):
        request = self.context.get('request')
        user = getattr(request, 'user', None)
        if not user or not user.is_authenticated or user.role == 'STUDENT':
            return None

        responses = list(obj.responses.all())
        total = len(responses)
        question_stats = []
        for q in (obj.questions or []):
            qid = q.get('id')
            options = q.get('options', [])
            counts = {opt: 0 for opt in options}
            for r in responses:
                ans = (r.answers or {}).get(qid)
                if ans in counts:
                    counts[ans] += 1
            option_breakdown = [
                {
                    'option': opt,
                    'count': counts[opt],
                    'percentage': round((counts[opt] / total) * 100, 1) if total > 0 else 0.0,
                }
                for opt in options
            ]
            question_stats.append({
                'id': qid,
                'text': q.get('text', ''),
                'options': option_breakdown,
                'total_answers': sum(counts.values()),
            })
        return {
            'total_responses': total,
            'questions': question_stats,
        }

    def validate_questions(self, value):
        if not isinstance(value, list) or not (5 <= len(value) <= 10):
            raise serializers.ValidationError('A Course End Survey must contain between 5 and 10 questions.')

        normalized = []
        for idx, item in enumerate(value, start=1):
            if not isinstance(item, dict):
                raise serializers.ValidationError(f'Question {idx} must be an object.')
            text = (item.get('text') or '').strip()
            if not text:
                raise serializers.ValidationError(f'Question {idx} text cannot be empty.')
            raw_opts = item.get('options')
            if not isinstance(raw_opts, list):
                raise serializers.ValidationError(f'Question {idx} must include an options list.')
            clean_opts = []
            seen = set()
            for opt in raw_opts:
                s = str(opt or '').strip()
                if s and s.lower() not in seen:
                    seen.add(s.lower())
                    clean_opts.append(s)
            if len(clean_opts) < 2 or len(clean_opts) > 8:
                raise serializers.ValidationError(
                    f'Question {idx} must have between 2 and 8 distinct non-empty options.'
                )
            normalized.append({
                'id': f'q{idx}',
                'text': text,
                'options': clean_opts,
            })
        return normalized

    def validate(self, attrs):
        request = self.context.get('request')
        user = getattr(request, 'user', None)
        subject = attrs.get('subject', getattr(self.instance, 'subject', None))
        target_section = (attrs.get('target_section', getattr(self.instance, 'target_section', 'ALL')) or 'ALL').upper()
        if target_section not in ('A', 'B', 'C', 'D', 'ALL'):
            raise serializers.ValidationError({'target_section': 'Section must be A, B, C, D, or ALL.'})
        attrs['target_section'] = target_section

        if user and user.role == 'TEACHER':
            if not subject or not user.assigned_subjects.filter(id=subject.id).exists():
                raise serializers.ValidationError({'subject': 'You can only create surveys for your assigned subjects.'})
            assigned_sections = [s.upper() for s in (user.assigned_sections or [])]
            if not assigned_sections:
                raise serializers.ValidationError({'target_section': 'No sections assigned to your account. Contact Admin.'})
            if 'ALL' not in assigned_sections and target_section not in assigned_sections:
                raise serializers.ValidationError({
                    'target_section': f'You can only create surveys for your assigned section(s): {", ".join(assigned_sections)}.'
                })
        return attrs


# ─── Elective Selection ──────────────────────────────────────────────────────
class ElectiveOptionSerializer(serializers.ModelSerializer):
    subject_code = serializers.CharField(source='subject.code', read_only=True)
    subject_name = serializers.CharField(source='subject.name', read_only=True)
    subject_credits = serializers.IntegerField(source='subject.credits', read_only=True)
    subject_semester = serializers.IntegerField(source='subject.semester', read_only=True)
    department_code = serializers.CharField(source='subject.department.code', read_only=True)
    seats_taken = serializers.SerializerMethodField()
    seats_remaining = serializers.SerializerMethodField()

    class Meta:
        model = ElectiveOption
        fields = [
            'id', 'group', 'subject', 'subject_code', 'subject_name',
            'subject_credits', 'subject_semester', 'department_code',
            'seat_limit', 'seats_taken', 'seats_remaining',
        ]
        read_only_fields = ['id', 'group']

    def get_seats_taken(self, obj):
        return obj.selections.count()

    def get_seats_remaining(self, obj):
        return max(0, obj.seat_limit - obj.selections.count())


class ElectiveSelectionSerializer(serializers.ModelSerializer):
    student_usn = serializers.CharField(source='student.usn', read_only=True)
    student_name = serializers.SerializerMethodField()
    student_section = serializers.CharField(source='student.section', read_only=True)
    department_code = serializers.CharField(source='student.department.code', read_only=True, default='')
    subject_code = serializers.CharField(source='option.subject.code', read_only=True)
    subject_name = serializers.CharField(source='option.subject.name', read_only=True)

    class Meta:
        model = ElectiveSelection
        fields = [
            'id', 'group', 'option', 'student', 'student_usn', 'student_name',
            'student_section', 'department_code', 'subject_code', 'subject_name', 'selected_at',
        ]

    def get_student_name(self, obj):
        return obj.student.full_name


class ElectiveGroupSerializer(serializers.ModelSerializer):
    department_code = serializers.CharField(source='department.code', read_only=True, default='')
    department_name = serializers.CharField(source='department.name', read_only=True, default='')
    created_by_name = serializers.SerializerMethodField()
    options = ElectiveOptionSerializer(many=True, read_only=True)
    options_input = serializers.ListField(write_only=True, required=False)
    my_selection = serializers.SerializerMethodField()
    total_selected = serializers.SerializerMethodField()

    class Meta:
        model = ElectiveGroup
        fields = [
            'id', 'title', 'description', 'elective_type', 'department',
            'department_code', 'department_name', 'semester', 'is_open',
            'created_by', 'created_by_name', 'created_at', 'updated_at',
            'options', 'options_input', 'my_selection', 'total_selected',
        ]
        read_only_fields = ['id', 'created_by', 'created_at', 'updated_at']

    def get_created_by_name(self, obj):
        return obj.created_by.full_name if obj.created_by else ''

    def get_total_selected(self, obj):
        return obj.selections.count()

    def get_my_selection(self, obj):
        request = self.context.get('request')
        user = getattr(request, 'user', None)
        if not user or not user.is_authenticated or user.role != 'STUDENT':
            return None
        sel = obj.selections.select_related('option__subject').filter(student=user).first()
        return ElectiveSelectionSerializer(sel).data if sel else None

    def _sync_options(self, group, options_input):
        if options_input is None:
            return
        seen_subj = set()
        for item in options_input:
            subj_id = item.get('subject')
            if not subj_id or str(subj_id) in seen_subj:
                continue
            seen_subj.add(str(subj_id))
            seat_limit = max(1, int(item.get('seat_limit') or 60))
            ElectiveOption.objects.update_or_create(
                group=group, subject_id=subj_id, defaults={'seat_limit': seat_limit}
            )
        # Remove options omitted on update (only if no selections block or allow cleanup)
        if seen_subj:
            group.options.exclude(subject_id__in=list(seen_subj)).delete()

    def create(self, validated_data):
        options_input = validated_data.pop('options_input', [])
        group = super().create(validated_data)
        self._sync_options(group, options_input)
        return group

    def update(self, instance, validated_data):
        options_input = validated_data.pop('options_input', None)
        group = super().update(instance, validated_data)
        if options_input is not None:
            self._sync_options(group, options_input)
        return group


# ─── SEE Exam Timetable & Hall Ticket ─────────────────────────────────────────
class ExamTimetableEntrySerializer(serializers.ModelSerializer):
    subject_code = serializers.CharField(source='subject.code', read_only=True)
    subject_name = serializers.CharField(source='subject.name', read_only=True)
    subject_semester = serializers.IntegerField(source='subject.semester', read_only=True)
    subject_credits = serializers.IntegerField(source='subject.credits', read_only=True)
    department_code = serializers.CharField(source='subject.department.code', read_only=True)

    class Meta:
        model = ExamTimetableEntry
        fields = [
            'id', 'session', 'subject', 'subject_code', 'subject_name',
            'subject_semester', 'subject_credits', 'department_code',
            'exam_date', 'start_time', 'end_time', 'default_room',
        ]
        read_only_fields = ['id', 'session']


class ExamSeatAllotmentSerializer(serializers.ModelSerializer):
    student_usn = serializers.CharField(source='student.usn', read_only=True)
    student_name = serializers.SerializerMethodField()
    student_section = serializers.CharField(source='student.section', read_only=True)
    student_semester = serializers.IntegerField(source='student.semester', read_only=True)
    department_code = serializers.CharField(source='student.department.code', read_only=True, default='')
    uploaded_hall_ticket_url = serializers.SerializerMethodField()
    verified_by_name = serializers.SerializerMethodField()

    class Meta:
        model = ExamSeatAllotment
        fields = [
            'id', 'session', 'student', 'student_usn', 'student_name',
            'student_section', 'student_semester', 'department_code',
            'room_number', 'seat_number', 'verification_token',
            'uploaded_hall_ticket_url', 'uploaded_hall_ticket_name',
            'uploaded_hall_ticket_type', 'verification_status',
            'verified_by', 'verified_by_name', 'verified_at',
            'verification_remarks', 'updated_at',
        ]
        read_only_fields = [
            'id', 'session', 'verification_token', 'uploaded_hall_ticket_name',
            'uploaded_hall_ticket_type', 'verified_by', 'verified_at', 'updated_at',
        ]

    def get_student_name(self, obj):
        return obj.student.full_name

    def get_uploaded_hall_ticket_url(self, obj):
        return _public_media_url(obj.uploaded_hall_ticket)

    def get_verified_by_name(self, obj):
        return obj.verified_by.full_name if obj.verified_by else ''


class ExamSessionSerializer(serializers.ModelSerializer):
    department_code = serializers.CharField(source='department.code', read_only=True, default='')
    department_name = serializers.CharField(source='department.name', read_only=True, default='')
    created_by_name = serializers.SerializerMethodField()
    timetable = ExamTimetableEntrySerializer(many=True, read_only=True)
    seat_count = serializers.SerializerMethodField()
    timetable_attachment_url = serializers.SerializerMethodField()

    class Meta:
        model = ExamSession
        fields = [
            'id', 'title', 'academic_year', 'department', 'department_code',
            'department_name', 'semester', 'instructions', 'is_published',
            'timetable_attachment', 'timetable_attachment_url',
            'timetable_attachment_name', 'timetable_attachment_type',
            'created_by', 'created_by_name', 'created_at', 'updated_at',
            'timetable', 'seat_count',
        ]
        read_only_fields = ['id', 'created_by', 'timetable_attachment_name', 'timetable_attachment_type', 'created_at', 'updated_at']

    def get_created_by_name(self, obj):
        return obj.created_by.full_name if obj.created_by else ''

    def get_seat_count(self, obj):
        return obj.seat_allotments.count()

    def get_timetable_attachment_url(self, obj):
        return _public_media_url(obj.timetable_attachment)

    def validate_timetable_attachment(self, value):
        return _validate_pdf_or_image_file(value)

    def create(self, validated_data):
        if 'is_published' not in self.initial_data:
            validated_data['is_published'] = True
        att = validated_data.get('timetable_attachment')
        if att:
            validated_data['timetable_attachment_name'] = att.name
            validated_data['timetable_attachment_type'] = 'PDF' if att.name.lower().endswith('.pdf') else 'IMAGE'
        return super().create(validated_data)

    def update(self, instance, validated_data):
        if 'timetable_attachment' in validated_data:
            att = validated_data.get('timetable_attachment')
            if att:
                validated_data['timetable_attachment_name'] = att.name
                validated_data['timetable_attachment_type'] = 'PDF' if att.name.lower().endswith('.pdf') else 'IMAGE'
            else:
                validated_data['timetable_attachment_name'] = ''
                validated_data['timetable_attachment_type'] = ''
        return super().update(instance, validated_data)
