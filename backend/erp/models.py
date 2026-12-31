"""
Database models for Autonomous DBIT ERP.
Covers: Department, User (4-role RBAC), Subject, CourseOutcome,
AttendanceRecord, Mark, MarkAuditLog, StudentQuery, QueryReply,
Announcement, SystemConfig, SystemLog.
"""
from django.db import models
from django.contrib.auth.models import AbstractUser
from django.core.validators import MinValueValidator, MaxValueValidator
import uuid


# ─── Department ────────────────────────────────────────────────────────────────
class Department(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=200, unique=True)
    code = models.CharField(max_length=20, unique=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['name']

    def __str__(self):
        return f"{self.code} – {self.name}"


# ─── User (Custom, 4-Role RBAC) ───────────────────────────────────────────────
class User(AbstractUser):
    class Role(models.TextChoices):
        DEVELOPER = 'DEVELOPER', 'Developer'
        ADMIN = 'ADMIN', 'Admin'
        TEACHER = 'TEACHER', 'Teacher'
        STUDENT = 'STUDENT', 'Student'

    class ApprovalStatus(models.TextChoices):
        PENDING = 'PENDING', 'Pending Approval'
        APPROVED = 'APPROVED', 'Approved'
        REJECTED = 'REJECTED', 'Rejected'

    class Section(models.TextChoices):
        A = 'A', 'Section A'
        B = 'B', 'Section B'
        C = 'C', 'Section C'
        D = 'D', 'Section D'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    role = models.CharField(max_length=20, choices=Role.choices, default=Role.STUDENT)
    approval_status = models.CharField(
        max_length=20, choices=ApprovalStatus.choices, default=ApprovalStatus.PENDING
    )
    rejection_reason = models.TextField(blank=True, default='')
    gmail = models.EmailField(unique=True)
    usn = models.CharField(max_length=30, unique=True, help_text='USN for students, Employee ID for teachers')
    department = models.ForeignKey(
        Department, on_delete=models.SET_NULL, null=True, blank=True, related_name='users'
    )
    semester = models.PositiveIntegerField(
        null=True, blank=True,
        validators=[MinValueValidator(1), MaxValueValidator(8)]
    )
    section = models.CharField(max_length=1, choices=Section.choices, blank=True, default='')

    # Teacher-specific
    assigned_subjects = models.ManyToManyField(
        'Subject', blank=True, related_name='assigned_teachers'
    )
    assigned_sections = models.JSONField(
        default=list, blank=True,
        help_text='List of sections this teacher is assigned to, e.g. ["A","B"]'
    )

    USERNAME_FIELD = 'usn'
    REQUIRED_FIELDS = ['gmail', 'first_name', 'last_name']

    class Meta:
        ordering = ['usn']

    def __str__(self):
        return f"{self.usn} ({self.get_role_display()})"

    @property
    def full_name(self):
        return f"{self.first_name} {self.last_name}".strip()


# ─── Subject ───────────────────────────────────────────────────────────────────
class Subject(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    code = models.CharField(max_length=20)
    name = models.CharField(max_length=200)
    department = models.ForeignKey(Department, on_delete=models.CASCADE, related_name='subjects')
    semester = models.PositiveIntegerField(validators=[MinValueValidator(1), MaxValueValidator(8)])
    credits = models.PositiveIntegerField(default=4)
    max_internal = models.PositiveIntegerField(default=50, help_text='Max CIE marks')
    max_external = models.PositiveIntegerField(default=100, help_text='Max SEE marks')
    has_assignment = models.BooleanField(default=True)
    has_project = models.BooleanField(default=False)
    has_lab = models.BooleanField(default=False)
    has_practical = models.BooleanField(default=False)
    ia_reduced_to = models.PositiveSmallIntegerField(
        null=True,
        blank=True,
        choices=[(15, 'Reduced to 15 (* 0.375)'), (25, 'Reduced to 25 (/ 1.6)')],
        default=None,
        help_text='Reduce (IA1+IA2+IA3)/3 to 15 (*0.375) or 25 (/1.6) before adding optional components',
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ['code', 'department']
        ordering = ['semester', 'code']

    def __str__(self):
        return f"{self.code} – {self.name}"


# ─── Course Outcome ────────────────────────────────────────────────────────────
class CourseOutcome(models.Model):
    class BloomLevel(models.TextChoices):
        REMEMBER = 'REMEMBER', 'Remember'
        UNDERSTAND = 'UNDERSTAND', 'Understand'
        APPLY = 'APPLY', 'Apply'
        ANALYZE = 'ANALYZE', 'Analyze'
        EVALUATE = 'EVALUATE', 'Evaluate'
        CREATE = 'CREATE', 'Create'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    subject = models.ForeignKey(Subject, on_delete=models.CASCADE, related_name='course_outcomes')
    co_number = models.CharField(max_length=10, help_text='e.g. CO1, CO2')
    description = models.TextField()
    bloom_level = models.CharField(max_length=20, choices=BloomLevel.choices, default=BloomLevel.UNDERSTAND)
    target_percentage = models.FloatField(default=60.0, help_text='Target % for attainment')

    class Meta:
        unique_together = ['subject', 'co_number']
        ordering = ['co_number']

    def __str__(self):
        return f"{self.subject.code} – {self.co_number}"


# ─── CO Assessment Mapping ────────────────────────────────────────────────────
class COAssessmentMapping(models.Model):
    """Maps assessment types to course outcomes with weightage."""
    class AssessmentType(models.TextChoices):
        IA1 = 'IA1', 'IA-1'
        IA2 = 'IA2', 'IA-2'
        IA3 = 'IA3', 'IA-3'
        ASSIGNMENT = 'ASSIGNMENT', 'Assignment'
        PROJECT = 'PROJECT', 'Project'
        LAB = 'LAB', 'Lab'
        PRACTICAL = 'PRACTICAL', 'Practical'
        EXTERNAL = 'EXTERNAL', 'External'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    course_outcome = models.ForeignKey(CourseOutcome, on_delete=models.CASCADE, related_name='assessment_mappings')
    assessment_type = models.CharField(max_length=20, choices=AssessmentType.choices)
    max_marks = models.PositiveIntegerField(default=20)
    weightage = models.FloatField(default=1.0)

    class Meta:
        unique_together = ['course_outcome', 'assessment_type']

    def __str__(self):
        return f"{self.course_outcome} ← {self.get_assessment_type_display()}"


# ─── Attendance Record ────────────────────────────────────────────────────────
class AttendanceRecord(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    student = models.ForeignKey(User, on_delete=models.CASCADE, related_name='attendance_records')
    subject = models.ForeignKey(Subject, on_delete=models.CASCADE, related_name='attendance_records')
    total_classes = models.PositiveIntegerField(default=0)
    attended_classes = models.PositiveIntegerField(default=0)
    last_updated = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = ['student', 'subject']
        ordering = ['student__usn', 'subject__code']

    @property
    def percentage(self):
        if self.total_classes == 0:
            return 0.0
        return round((self.attended_classes / self.total_classes) * 100, 2)

    def __str__(self):
        return f"{self.student.usn} – {self.subject.code}: {self.percentage}%"


# ─── Daily Attendance Log ─────────────────────────────────────────────────────
class DailyAttendance(models.Model):
    class Status(models.TextChoices):
        PRESENT = 'PRESENT', 'Present'
        ABSENT = 'ABSENT', 'Absent'
        LATE = 'LATE', 'Late'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    student = models.ForeignKey(User, on_delete=models.CASCADE, related_name='daily_attendance')
    subject = models.ForeignKey(Subject, on_delete=models.CASCADE, related_name='daily_attendance')
    date = models.DateField()
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PRESENT)
    remarks = models.CharField(max_length=200, blank=True, default='')
    marked_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name='marked_attendance')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = ['student', 'subject', 'date']
        ordering = ['-date', 'student__usn', 'subject__code']

    @property
    def counts_as_attended(self):
        return self.status in (self.Status.PRESENT, self.Status.LATE)

    def __str__(self):
        return f"{self.date} | {self.student.usn} | {self.subject.code} = {self.status}"


# ─── Mark ──────────────────────────────────────────────────────────────────────
class Mark(models.Model):
    class PublishStatus(models.TextChoices):
        DRAFT = 'DRAFT', 'Draft'
        VERIFIED = 'VERIFIED', 'Verified'
        PUBLISHED = 'PUBLISHED', 'Published'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    student = models.ForeignKey(User, on_delete=models.CASCADE, related_name='marks')
    subject = models.ForeignKey(Subject, on_delete=models.CASCADE, related_name='marks')

    # Internal assessments
    ia1 = models.FloatField(null=True, blank=True, help_text='IA-1 marks')
    ia2 = models.FloatField(null=True, blank=True, help_text='IA-2 marks')
    ia3 = models.FloatField(null=True, blank=True, help_text='IA-3 marks')
    assignment = models.FloatField(null=True, blank=True)
    project = models.FloatField(null=True, blank=True)
    lab = models.FloatField(null=True, blank=True)
    practical = models.FloatField(null=True, blank=True)

    # External
    external = models.FloatField(null=True, blank=True, help_text='SEE marks')
    max_external = models.FloatField(null=True, blank=True, default=100)
    external_remarks = models.CharField(max_length=200, blank=True, default='')

    # Computed / status
    total_internal = models.FloatField(null=True, blank=True)
    total = models.FloatField(null=True, blank=True)
    grade = models.CharField(max_length=5, blank=True, default='')
    grade_point = models.FloatField(null=True, blank=True)
    is_pass = models.BooleanField(default=False)
    publish_status = models.CharField(
        max_length=20, choices=PublishStatus.choices, default=PublishStatus.PUBLISHED
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = ['student', 'subject']
        ordering = ['student__usn', 'subject__code']

    def compute_internal(self):
        """
        Compute CIE score as average of all 3 IAs ((IA1 + IA2 + IA3) / 3),
        reduced to 15 (* 0.375) or 25 (/ 1.6) when configured on the Subject,
        plus included optional components (Assignment, Project, Lab, Practical),
        capped at subject.max_internal.
        """
        ia_avg = ((self.ia1 or 0) + (self.ia2 or 0) + (self.ia3 or 0)) / 3.0
        reduced_to = getattr(self.subject, 'ia_reduced_to', None)
        if reduced_to == 15:
            ia_score = ia_avg * 0.375
        elif reduced_to == 25:
            ia_score = ia_avg / 1.6
        else:
            ia_score = ia_avg
        total = ia_score
        for field in ['assignment', 'project', 'lab', 'practical']:
            val = getattr(self, field)
            if val is not None:
                total += val
        max_int = self.subject.max_internal or 50
        self.total_internal = round(min(total, float(max_int)), 2)
        return self.total_internal

    def compute_total_and_grade(self):
        """Calculate total, grade, grade_point, pass/fail using SystemConfig cutoffs."""
        self.compute_internal()
        ext = self.external or 0
        self.total = (self.total_internal or 0) + ext

        # Get system cutoffs
        try:
            cfg = SystemConfig.objects.first()
            pass_cutoff = cfg.pass_cutoff if cfg else 40
            avg_cutoff = cfg.average_cutoff if cfg else 50
            above_avg_cutoff = cfg.above_average_cutoff if cfg else 60
            distinction_cutoff = cfg.distinction_cutoff if cfg else 75
        except Exception:
            pass_cutoff, avg_cutoff, above_avg_cutoff, distinction_cutoff = 40, 50, 60, 75

        max_total = (self.subject.max_internal or 50) + (self.max_external or self.subject.max_external or 100)
        pct = (self.total / max_total * 100) if max_total > 0 else 0

        if pct >= distinction_cutoff:
            self.grade, self.grade_point, self.is_pass = 'O', 10.0, True
        elif pct >= above_avg_cutoff:
            self.grade, self.grade_point, self.is_pass = 'A+', 9.0, True
        elif pct >= avg_cutoff:
            self.grade, self.grade_point, self.is_pass = 'A', 8.0, True
        elif pct >= pass_cutoff:
            self.grade, self.grade_point, self.is_pass = 'B+', 7.0, True
        elif pct >= (pass_cutoff - 5):
            self.grade, self.grade_point, self.is_pass = 'B', 6.0, True
        elif pct >= (pass_cutoff - 10):
            self.grade, self.grade_point, self.is_pass = 'C', 5.0, True
        else:
            self.grade, self.grade_point, self.is_pass = 'F', 0.0, False

    def save(self, *args, **kwargs):
        self.compute_total_and_grade()
        if kwargs.get('update_fields') is not None:
            kwargs['update_fields'] = set(kwargs['update_fields']) | {
                'total_internal', 'total', 'grade', 'grade_point', 'is_pass'
            }
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.student.usn} – {self.subject.code}: {self.total}"


# ─── Mark Audit Log ───────────────────────────────────────────────────────────
class MarkAuditLog(models.Model):
    class Action(models.TextChoices):
        CREATE = 'CREATE', 'Created'
        UPDATE = 'UPDATE', 'Updated'
        DELETE = 'DELETE', 'Deleted'
        IMPORT = 'IMPORT', 'Imported'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    student = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, related_name='mark_audit_logs')
    subject = models.ForeignKey(Subject, on_delete=models.SET_NULL, null=True)
    assessment_type = models.CharField(max_length=30, blank=True, default='')
    action = models.CharField(max_length=20, choices=Action.choices)
    old_marks = models.JSONField(null=True, blank=True)
    new_marks = models.JSONField(null=True, blank=True)
    changed_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, related_name='audit_changes')
    changed_at = models.DateTimeField(auto_now_add=True)
    description = models.TextField(blank=True, default='')

    class Meta:
        ordering = ['-changed_at']

    def __str__(self):
        return f"{self.action} – {self.student} – {self.changed_at}"


# ─── Student Query ─────────────────────────────────────────────────────────────
class StudentQuery(models.Model):
    class Category(models.TextChoices):
        MARKS_DISCREPANCY = 'MARKS_DISCREPANCY', 'Marks Discrepancy'
        ATTENDANCE = 'ATTENDANCE', 'Attendance'
        PROFILE = 'PROFILE', 'Profile'
        ENROLLMENT = 'ENROLLMENT', 'Enrollment'
        OTHER = 'OTHER', 'Other'

    class Status(models.TextChoices):
        OPEN = 'OPEN', 'Open'
        IN_REVIEW = 'IN_REVIEW', 'In Review'
        RESOLVED = 'RESOLVED', 'Resolved'
        CLOSED = 'CLOSED', 'Closed'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    student = models.ForeignKey(User, on_delete=models.CASCADE, related_name='queries')
    subject = models.ForeignKey(Subject, on_delete=models.SET_NULL, null=True, blank=True)
    category = models.CharField(max_length=30, choices=Category.choices, default=Category.OTHER)
    title = models.CharField(max_length=300)
    description = models.TextField()
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.OPEN)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        verbose_name_plural = 'Student queries'

    def __str__(self):
        return f"[{self.get_status_display()}] {self.title}"


# ─── Query Reply ───────────────────────────────────────────────────────────────
class QueryReply(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    query = models.ForeignKey(StudentQuery, on_delete=models.CASCADE, related_name='replies')
    replied_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True)
    message = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['created_at']
        verbose_name_plural = 'Query replies'

    def __str__(self):
        return f"Reply to {self.query.title} by {self.replied_by}"


# ─── Announcement ─────────────────────────────────────────────────────────────
class Announcement(models.Model):
    class Priority(models.TextChoices):
        LOW = 'LOW', 'Low'
        MEDIUM = 'MEDIUM', 'Medium'
        HIGH = 'HIGH', 'High'
        URGENT = 'URGENT', 'Urgent'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    title = models.CharField(max_length=300)
    content = models.TextField()
    priority = models.CharField(max_length=10, choices=Priority.choices, default=Priority.MEDIUM)
    department = models.ForeignKey(Department, on_delete=models.SET_NULL, null=True, blank=True)
    target_semester = models.PositiveIntegerField(null=True, blank=True)
    target_section = models.CharField(max_length=1, blank=True, default='')
    created_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True)
    attachment = models.FileField(upload_to='notices/%Y/%m/', null=True, blank=True)
    attachment_name = models.CharField(max_length=255, blank=True, default='')
    attachment_type = models.CharField(max_length=20, blank=True, default='')
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return self.title


# ─── System Config ─────────────────────────────────────────────────────────────
class SystemConfig(models.Model):
    """Singleton system-wide configuration. Only DEVELOPER can modify."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    # Grading cutoffs (percentage)
    pass_cutoff = models.FloatField(default=40.0)
    average_cutoff = models.FloatField(default=50.0)
    above_average_cutoff = models.FloatField(default=60.0)
    distinction_cutoff = models.FloatField(default=75.0)

    # Eligibility thresholds
    min_attendance_percentage = models.FloatField(default=75.0)
    min_cie_marks_percentage = models.FloatField(default=40.0)
    co_attainment_target = models.FloatField(default=60.0)

    # Feature flags
    allow_student_self_registration = models.BooleanField(default=True)
    allow_teacher_self_registration = models.BooleanField(default=True)
    enable_ai_assistant = models.BooleanField(default=True)
    enable_what_if_simulator = models.BooleanField(default=True)
    enable_co_attainment = models.BooleanField(default=True)

    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = 'System Configuration'
        verbose_name_plural = 'System Configuration'

    def save(self, *args, **kwargs):
        # Enforce singleton
        if not self.pk and SystemConfig.objects.exists():
            existing = SystemConfig.objects.first()
            self.pk = existing.pk
        super().save(*args, **kwargs)

    def __str__(self):
        return 'System Configuration'


# ─── System Log ────────────────────────────────────────────────────────────────
class SystemLog(models.Model):
    class Level(models.TextChoices):
        INFO = 'INFO', 'Info'
        WARNING = 'WARNING', 'Warning'
        ERROR = 'ERROR', 'Error'
        SECURITY = 'SECURITY', 'Security'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    level = models.CharField(max_length=20, choices=Level.choices, default=Level.INFO)
    action = models.CharField(max_length=200)
    details = models.TextField(blank=True, default='')
    user = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f"[{self.level}] {self.action} – {self.created_at}"


# ─── Event ────────────────────────────────────────────────────────────────────
class Event(models.Model):
    class Category(models.TextChoices):
        ACADEMIC = 'ACADEMIC', 'Academic'
        WORKSHOP = 'WORKSHOP', 'Workshop'
        SEMINAR = 'SEMINAR', 'Seminar'
        CULTURAL = 'CULTURAL', 'Cultural'
        SPORTS = 'SPORTS', 'Sports'
        EXAM = 'EXAM', 'Exam'
        OTHER = 'OTHER', 'Other'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    title = models.CharField(max_length=300)
    description = models.TextField(blank=True, default='')
    event_date = models.DateField()
    event_time = models.CharField(max_length=50, blank=True, default='')
    venue = models.CharField(max_length=200, blank=True, default='')
    category = models.CharField(max_length=20, choices=Category.choices, default=Category.ACADEMIC)

    # Role visibility criteria
    visible_to_students = models.BooleanField(default=True)
    visible_to_teachers = models.BooleanField(default=False)
    visible_to_admins = models.BooleanField(default=False)

    # Optional audience scoping
    department = models.ForeignKey(Department, on_delete=models.SET_NULL, null=True, blank=True)
    target_semester = models.PositiveIntegerField(null=True, blank=True)
    target_section = models.CharField(max_length=1, blank=True, default='')

    created_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, related_name='created_events')
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['event_date', '-created_at']

    def __str__(self):
        return f"{self.title} ({self.event_date})"


# ─── Course End Survey ────────────────────────────────────────────────────────
class CourseEndSurvey(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    subject = models.ForeignKey(Subject, on_delete=models.CASCADE, related_name='course_surveys')
    title = models.CharField(max_length=250)
    description = models.TextField(blank=True, default='')
    target_section = models.CharField(
        max_length=3, blank=True, default='ALL',
        help_text='Section A/B/C/D or ALL'
    )
    questions = models.JSONField(
        default=list,
        help_text='5-10 questions, each with id, text, and options list'
    )
    created_by = models.ForeignKey(
        User, on_delete=models.SET_NULL, null=True, related_name='created_surveys'
    )
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.subject.code} – {self.title}"


class CourseEndSurveyResponse(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    survey = models.ForeignKey(CourseEndSurvey, on_delete=models.CASCADE, related_name='responses')
    student = models.ForeignKey(User, on_delete=models.CASCADE, related_name='survey_responses')
    answers = models.JSONField(
        default=dict,
        help_text='Mapping of question id -> selected option string'
    )
    comments = models.TextField(blank=True, default='')
    submitted_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ['survey', 'student']
        ordering = ['-submitted_at']

    def __str__(self):
        return f"{self.student.usn} -> {self.survey.title}"


# ─── Elective Selection ──────────────────────────────────────────────────────
class ElectiveGroup(models.Model):
    class ElectiveType(models.TextChoices):
        PROFESSIONAL = 'PROFESSIONAL', 'Professional Elective'
        OPEN = 'OPEN', 'Open Elective'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    title = models.CharField(max_length=250)
    description = models.TextField(blank=True, default='')
    elective_type = models.CharField(max_length=20, choices=ElectiveType.choices, default=ElectiveType.PROFESSIONAL)
    department = models.ForeignKey(
        Department, on_delete=models.SET_NULL, null=True, blank=True,
        help_text='Leave blank for college-wide Open Electives'
    )
    semester = models.PositiveIntegerField(validators=[MinValueValidator(1), MaxValueValidator(8)])
    is_open = models.BooleanField(default=True)
    created_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, related_name='created_elective_groups')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['semester', '-created_at']

    def __str__(self):
        return f"{self.title} (Sem {self.semester})"


class ElectiveOption(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    group = models.ForeignKey(ElectiveGroup, on_delete=models.CASCADE, related_name='options')
    subject = models.ForeignKey(Subject, on_delete=models.CASCADE, related_name='elective_options')
    seat_limit = models.PositiveIntegerField(default=60, validators=[MinValueValidator(1)])

    class Meta:
        unique_together = ['group', 'subject']
        ordering = ['subject__code']

    def __str__(self):
        return f"{self.group.title} -> {self.subject.code} (Cap {self.seat_limit})"


class ElectiveSelection(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    group = models.ForeignKey(ElectiveGroup, on_delete=models.CASCADE, related_name='selections')
    option = models.ForeignKey(ElectiveOption, on_delete=models.CASCADE, related_name='selections')
    student = models.ForeignKey(User, on_delete=models.CASCADE, related_name='elective_selections')
    selected_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = ['group', 'student']
        ordering = ['-selected_at']

    def __str__(self):
        return f"{self.student.usn} -> {self.option.subject.code}"


# ─── SEE Exam Timetable & Hall Ticket ─────────────────────────────────────────
class ExamSession(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    title = models.CharField(max_length=250)
    academic_year = models.CharField(max_length=30, default='2026-27')
    department = models.ForeignKey(Department, on_delete=models.SET_NULL, null=True, blank=True)
    semester = models.PositiveIntegerField(null=True, blank=True, validators=[MinValueValidator(1), MaxValueValidator(8)])
    instructions = models.TextField(
        blank=True,
        default='Bring your College ID Card along with this Hall Ticket. Report to the exam hall 20 minutes prior to commencement.'
    )
    timetable_attachment = models.FileField(upload_to='exam_timetables/%Y/%m/', null=True, blank=True)
    timetable_attachment_name = models.CharField(max_length=255, blank=True, default='')
    timetable_attachment_type = models.CharField(max_length=20, blank=True, default='')
    is_published = models.BooleanField(default=True)
    created_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, related_name='created_exam_sessions')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.title} ({self.academic_year})"


class ExamTimetableEntry(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    session = models.ForeignKey(ExamSession, on_delete=models.CASCADE, related_name='timetable')
    subject = models.ForeignKey(Subject, on_delete=models.CASCADE, related_name='exam_entries')
    exam_date = models.DateField()
    start_time = models.CharField(max_length=30, default='09:30 AM')
    end_time = models.CharField(max_length=30, default='12:30 PM')
    default_room = models.CharField(max_length=100, blank=True, default='')

    class Meta:
        unique_together = ['session', 'subject']
        ordering = ['exam_date', 'start_time', 'subject__code']

    def __str__(self):
        return f"{self.session.title} – {self.subject.code} ({self.exam_date})"


class ExamSeatAllotment(models.Model):
    class VerificationStatus(models.TextChoices):
        NOT_UPLOADED = 'NOT_UPLOADED', 'Not Uploaded'
        PENDING = 'PENDING', 'Pending Verification'
        VERIFIED = 'VERIFIED', 'Verified'
        REJECTED = 'REJECTED', 'Rejected'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    session = models.ForeignKey(ExamSession, on_delete=models.CASCADE, related_name='seat_allotments')
    student = models.ForeignKey(User, on_delete=models.CASCADE, related_name='exam_seats')
    room_number = models.CharField(max_length=100, default='Main Exam Block')
    seat_number = models.CharField(max_length=50)
    verification_token = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    uploaded_hall_ticket = models.FileField(upload_to='hall_tickets/%Y/%m/', null=True, blank=True)
    uploaded_hall_ticket_name = models.CharField(max_length=255, blank=True, default='')
    uploaded_hall_ticket_type = models.CharField(max_length=20, blank=True, default='')
    verification_status = models.CharField(
        max_length=20, choices=VerificationStatus.choices, default=VerificationStatus.NOT_UPLOADED
    )
    verified_by = models.ForeignKey(
        User, on_delete=models.SET_NULL, null=True, blank=True, related_name='verified_hall_tickets'
    )
    verified_at = models.DateTimeField(null=True, blank=True)
    verification_remarks = models.CharField(max_length=300, blank=True, default='')
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = ['session', 'student']
        ordering = ['room_number', 'seat_number']

    def __str__(self):
        return f"{self.student.usn} – {self.room_number} / {self.seat_number}"
