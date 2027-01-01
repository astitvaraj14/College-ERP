"""
API Views for the ERP system.
All views enforce 4-role RBAC at the view, serializer, and queryset level.
"""
import json
from datetime import timedelta
from django.db import connection, transaction
from django.db.models import Avg, Q
from django.utils import timezone
from django.utils.dateparse import parse_date, parse_datetime
from rest_framework import viewsets, status, views
from rest_framework.decorators import api_view, permission_classes, action
from rest_framework.exceptions import PermissionDenied
from rest_framework.parsers import MultiPartParser, FormParser, JSONParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework_simplejwt.views import TokenObtainPairView
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer
from rest_framework_simplejwt.exceptions import AuthenticationFailed

from .models import (
    Department, User, Subject, CourseOutcome, COAssessmentMapping,
    AttendanceRecord, DailyAttendance, Mark, MarkAuditLog, StudentQuery, QueryReply,
    Announcement, Event, CourseEndSurvey, CourseEndSurveyResponse,
    ElectiveGroup, ElectiveOption, ElectiveSelection,
    ExamSession, ExamTimetableEntry, ExamSeatAllotment,
    SystemConfig, SystemLog
)
from .serializers import (
    DepartmentSerializer, UserRegistrationSerializer, UserListSerializer,
    UserDetailSerializer, StudentProfileUpdateSerializer, ApprovalSerializer,
    SubjectSerializer, CourseOutcomeSerializer, COAssessmentMappingSerializer,
    AttendanceRecordSerializer, DailyAttendanceSerializer, DailyAttendanceItemSerializer,
    MarkSerializer, MarkBulkEntrySerializer,
    MarkAuditLogSerializer, StudentQuerySerializer, QueryReplySerializer,
    AnnouncementSerializer, EventSerializer,
    CourseEndSurveySerializer, CourseEndSurveyResponseSerializer,
    ElectiveGroupSerializer, ElectiveOptionSerializer, ElectiveSelectionSerializer,
    ExamSessionSerializer, ExamTimetableEntrySerializer, ExamSeatAllotmentSerializer,
    SystemConfigSerializer, SystemLogSerializer, _public_media_url
)
from .permissions import (
    IsApproved, IsDeveloper, IsAdmin, IsTeacher, IsTeacherOrAdmin
)
from .parsers import extract_marks_from_pdf, parse_csv_marks, generate_csv_template
from .qr import generate_qr_svg


def _teacher_has_subject_access(user, subject_id):
    if user.role in ('ADMIN', 'DEVELOPER'):
        return True
    if user.role == 'TEACHER':
        return user.assigned_subjects.filter(id=subject_id).exists()
    return False


def _teacher_has_section_access(user, section):
    if user.role in ('ADMIN', 'DEVELOPER'):
        return True
    if user.role == 'TEACHER':
        sections = [s.upper() for s in (user.assigned_sections or [])]
        if not sections or 'ALL' in sections:
            return True
        return (section or '').upper() in sections
    return False


# ─── Custom JWT: support USN/Employee ID OR Gmail login ───────────────────────
class CustomTokenObtainPairSerializer(TokenObtainPairSerializer):
    username_field = 'usn'

    def validate(self, attrs):
        identifier = (attrs.get('usn') or '').strip()
        password = attrs.get('password') or ''

        # Allow login by USN/Employee ID (case-insensitive) or Gmail
        matched_user = (
            User.objects.filter(usn__iexact=identifier).first()
            or User.objects.filter(gmail__iexact=identifier).first()
        )
        if matched_user:
            attrs['usn'] = matched_user.usn

        data = super().validate(attrs)
        user = self.user
        if user.approval_status != 'APPROVED':
            SystemLog.objects.create(
                level='SECURITY',
                action='Blocked login (unapproved account)',
                details=f'{user.usn} status={user.approval_status}',
                user=user
            )
            raise AuthenticationFailed(
                f'Account is {user.approval_status}. '
                + (f'Reason: {user.rejection_reason}' if user.rejection_reason else 'Please wait for admin approval.')
            )

        SystemLog.objects.create(
            level='INFO',
            action='User login',
            details=f'{user.usn} ({user.role}) logged in',
            user=user
        )
        data['user'] = {
            'id': str(user.id),
            'usn': user.usn,
            'gmail': user.gmail,
            'first_name': user.first_name,
            'last_name': user.last_name,
            'role': user.role,
            'department': str(user.department_id) if user.department_id else None,
            'department_name': user.department.name if user.department else '',
            'semester': user.semester,
            'section': user.section,
            'assigned_sections': user.assigned_sections,
            'approval_status': user.approval_status,
        }
        return data


class CustomTokenObtainPairView(TokenObtainPairView):
    serializer_class = CustomTokenObtainPairSerializer


# ─── Registration ─────────────────────────────────────────────────────────────
@api_view(['POST'])
@permission_classes([AllowAny])
def register(request):
    """Public registration endpoint for Students and Teachers."""
    serializer = UserRegistrationSerializer(data=request.data)
    if serializer.is_valid():
        role = serializer.validated_data.get('role', 'STUDENT')
        try:
            cfg = SystemConfig.objects.first()
            if cfg:
                if role == 'STUDENT' and not cfg.allow_student_self_registration:
                    return Response(
                        {'error': 'Student self-registration is currently disabled.'},
                        status=status.HTTP_403_FORBIDDEN
                    )
                if role == 'TEACHER' and not cfg.allow_teacher_self_registration:
                    return Response(
                        {'error': 'Teacher self-registration is currently disabled.'},
                        status=status.HTTP_403_FORBIDDEN
                    )
        except Exception:
            pass

        user = serializer.save()
        SystemLog.objects.create(
            level='INFO',
            action=f'New {role} registration',
            details=f'{user.usn} ({user.gmail}) registered as {role}',
            user=user
        )
        return Response({
            'message': 'Registration successful. Your account is pending admin approval.',
            'user': UserListSerializer(user).data
        }, status=status.HTTP_201_CREATED)
    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


# ─── Me / Profile ────────────────────────────────────────────────────────────
@api_view(['GET', 'PATCH'])
@permission_classes([IsAuthenticated])
def me(request):
    """Get or update current user profile."""
    user = request.user
    if request.method == 'GET':
        return Response(UserDetailSerializer(user).data)

    if user.role == 'STUDENT':
        serializer = StudentProfileUpdateSerializer(user, data=request.data, partial=True)
    else:
        serializer = UserDetailSerializer(user, data=request.data, partial=True)

    if serializer.is_valid():
        serializer.save()
        return Response(UserDetailSerializer(user).data)
    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


# ─── Department ViewSet ──────────────────────────────────────────────────────
class DepartmentViewSet(viewsets.ModelViewSet):
    queryset = Department.objects.all()
    serializer_class = DepartmentSerializer

    def get_permissions(self):
        if self.action in ('list', 'retrieve'):
            return [AllowAny()]
        return [IsAdmin()]


# ─── User Management (Admin + scoped Teacher student list) ───────────────────
class UserViewSet(viewsets.ModelViewSet):
    serializer_class = UserListSerializer

    def get_permissions(self):
        if self.action == 'list':
            return [IsTeacherOrAdmin()]
        if self.action == 'retrieve':
            return [IsAdmin()]
        return [IsAdmin()]

    def get_queryset(self):
        user = self.request.user
        qs = User.objects.select_related('department').all()

        if user.role == 'TEACHER':
            # Strict isolation: teachers only see APPROVED students in their assigned subjects' depts/semesters & sections
            assigned_subjects = user.assigned_subjects.all()
            if not assigned_subjects.exists():
                return qs.none()
            subj_q = Q()
            for s in assigned_subjects:
                subj_q |= Q(department=s.department, semester=s.semester)
            qs = qs.filter(role='STUDENT', approval_status='APPROVED').filter(subj_q)
            sections = [s.upper() for s in (user.assigned_sections or [])]
            if not sections:
                return qs.none()
            if 'ALL' not in sections:
                qs = qs.filter(section__in=sections)

        role = self.request.query_params.get('role')
        approval = self.request.query_params.get('approval_status')
        dept = self.request.query_params.get('department')
        semester = self.request.query_params.get('semester')
        section = (self.request.query_params.get('section') or '').upper()
        search = self.request.query_params.get('search')

        if role:
            qs = qs.filter(role=role)
        if approval:
            qs = qs.filter(approval_status=approval)
        if dept:
            qs = qs.filter(department_id=dept)
        if semester:
            qs = qs.filter(semester=semester)
        if section:
            qs = qs.filter(section__iexact=section)
        if search:
            qs = qs.filter(
                Q(usn__icontains=search) |
                Q(first_name__icontains=search) |
                Q(last_name__icontains=search) |
                Q(gmail__icontains=search)
            )
        return qs

    def get_serializer_class(self):
        if self.action in ('retrieve', 'update', 'partial_update'):
            return UserDetailSerializer
        return UserListSerializer

    @action(detail=True, methods=['post'], permission_classes=[IsAdmin])
    def approve(self, request, pk=None):
        """Approve or reject a user registration."""
        user = self.get_object()
        serializer = ApprovalSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

        action_type = serializer.validated_data['action']
        reason = serializer.validated_data.get('reason', '')

        if action_type == 'APPROVE':
            user.approval_status = 'APPROVED'
            user.rejection_reason = ''
        else:
            user.approval_status = 'REJECTED'
            user.rejection_reason = reason

        user.save()
        SystemLog.objects.create(
            level='INFO',
            action=f'User {action_type.lower()}d',
            details=f'{user.usn} was {action_type.lower()}d by {request.user.usn}. {reason}',
            user=request.user
        )
        return Response(UserDetailSerializer(user).data)

    @action(detail=True, methods=['post'], permission_classes=[IsAdmin])
    def assign_subjects(self, request, pk=None):
        """Assign subjects and sections to a teacher."""
        teacher = self.get_object()
        if teacher.role != 'TEACHER':
            return Response({'error': 'User is not a teacher.'}, status=status.HTTP_400_BAD_REQUEST)

        subject_ids = request.data.get('subject_ids', [])
        sections = request.data.get('sections', [])

        if subject_ids is not None:
            teacher.assigned_subjects.set(subject_ids)
        if sections is not None:
            teacher.assigned_sections = sections

        teacher.save()
        return Response(UserDetailSerializer(teacher).data)

    @action(detail=False, methods=['post'], permission_classes=[IsAdmin])
    def bulk_promote(self, request):
        """
        One-click bulk semester promotion (Sem N -> Sem N+1) for approved students.
        Supports dry_run preview before applying.
        """
        try:
            from_sem = int(request.data.get('from_semester'))
        except (TypeError, ValueError):
            return Response({'error': 'from_semester (1-7) is required.'}, status=status.HTTP_400_BAD_REQUEST)

        if from_sem < 1 or from_sem > 7:
            return Response(
                {'error': 'from_semester must be between 1 and 7 (cannot promote beyond Semester 8).'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        dept_id = request.data.get('department')
        section = (request.data.get('section') or 'ALL').upper()
        dry_run = bool(request.data.get('dry_run', False))

        qs = User.objects.filter(
            role='STUDENT',
            approval_status='APPROVED',
            semester=from_sem,
        ).select_related('department').order_by('usn')
        if dept_id:
            qs = qs.filter(department_id=dept_id)
        if section and section != 'ALL':
            qs = qs.filter(section=section)

        target_students = list(qs)
        to_sem = from_sem + 1
        preview = [
            {
                'id': str(s.id),
                'usn': s.usn,
                'full_name': s.full_name,
                'department_code': s.department.code if s.department else '',
                'section': s.section,
                'from_semester': s.semester,
                'to_semester': to_sem,
            }
            for s in target_students
        ]

        if dry_run:
            return Response({
                'dry_run': True,
                'from_semester': from_sem,
                'to_semester': to_sem,
                'promoted_count': len(target_students),
                'students': preview,
            })

        with transaction.atomic():
            updated = qs.update(semester=to_sem)
            SystemLog.objects.create(
                level='INFO',
                action='BULK_SEMESTER_PROMOTION',
                details=f'{request.user.usn} promoted {updated} student(s) from Sem {from_sem} to Sem {to_sem} (dept={dept_id or "ALL"}, sec={section}).',
                user=request.user,
            )

        return Response({
            'dry_run': False,
            'from_semester': from_sem,
            'to_semester': to_sem,
            'promoted_count': updated,
            'students': preview,
        })


# ─── Subject ViewSet ─────────────────────────────────────────────────────────
class SubjectViewSet(viewsets.ModelViewSet):
    serializer_class = SubjectSerializer

    def get_permissions(self):
        if self.action in ('list', 'retrieve'):
            return [IsAuthenticated(), IsApproved()]
        if self.action == 'set_ia_scale':
            return [IsTeacherOrAdmin()]
        return [IsAdmin()]

    def get_queryset(self):
        user = self.request.user
        qs = Subject.objects.select_related('department').all()

        if user.role == 'TEACHER':
            if self.request.query_params.get('scope') == 'department' and user.department_id:
                qs = Subject.objects.select_related('department').filter(department_id=user.department_id)
            else:
                qs = user.assigned_subjects.select_related('department').all()
        elif user.role == 'STUDENT' and user.department_id:
            qs = qs.filter(department_id=user.department_id)

        dept = self.request.query_params.get('department')
        semester = self.request.query_params.get('semester')
        if dept:
            qs = qs.filter(department_id=dept)
        if semester:
            qs = qs.filter(semester=semester)
        return qs

    @action(detail=True, methods=['post'], permission_classes=[IsTeacherOrAdmin])
    def set_ia_scale(self, request, pk=None):
        """Set whether (IA1+IA2+IA3)/3 is reduced to 15 (*0.375) or 25 (/1.6) and recompute marks."""
        subj = self.get_object()
        if not _teacher_has_subject_access(request.user, subj.id):
            return Response({'error': 'Forbidden: unassigned subject.'}, status=status.HTTP_403_FORBIDDEN)

        raw_scale = request.data.get('ia_reduced_to')
        if raw_scale in (None, '', 'null'):
            scale = None
        else:
            try:
                scale = int(raw_scale)
            except (TypeError, ValueError):
                return Response({'error': 'ia_reduced_to must be 15 or 25.'}, status=status.HTTP_400_BAD_REQUEST)
            if scale not in (15, 25):
                return Response({'error': 'ia_reduced_to must be 15 or 25.'}, status=status.HTTP_400_BAD_REQUEST)

        subj.ia_reduced_to = scale
        subj.save(update_fields=['ia_reduced_to'])
        for m in Mark.objects.filter(subject=subj).select_related('subject'):
            m.save()
        return Response(SubjectSerializer(subj).data)


# ─── Course Outcome ViewSet ──────────────────────────────────────────────────
class CourseOutcomeViewSet(viewsets.ModelViewSet):
    serializer_class = CourseOutcomeSerializer

    def get_permissions(self):
        if self.action in ('list', 'retrieve'):
            return [IsAuthenticated(), IsApproved()]
        return [IsTeacherOrAdmin()]

    def get_queryset(self):
        user = self.request.user
        qs = CourseOutcome.objects.select_related('subject').all()
        if user.role == 'TEACHER':
            qs = qs.filter(subject__in=user.assigned_subjects.all())
        subject = self.request.query_params.get('subject')
        if subject:
            qs = qs.filter(subject_id=subject)
        return qs

    def perform_create(self, serializer):
        subj = serializer.validated_data['subject']
        if not _teacher_has_subject_access(self.request.user, subj.id):
            from rest_framework.exceptions import PermissionDenied
            raise PermissionDenied('You are not assigned to this subject.')
        serializer.save()


class COAssessmentMappingViewSet(viewsets.ModelViewSet):
    serializer_class = COAssessmentMappingSerializer

    def get_permissions(self):
        if self.action in ('list', 'retrieve'):
            return [IsAuthenticated(), IsApproved()]
        return [IsTeacherOrAdmin()]

    def get_queryset(self):
        user = self.request.user
        qs = COAssessmentMapping.objects.select_related('course_outcome', 'course_outcome__subject').all()
        if user.role == 'TEACHER':
            qs = qs.filter(course_outcome__subject__in=user.assigned_subjects.all())
        subject = self.request.query_params.get('subject')
        co = self.request.query_params.get('course_outcome')
        if subject:
            qs = qs.filter(course_outcome__subject_id=subject)
        if co:
            qs = qs.filter(course_outcome_id=co)
        return qs


# ─── Attendance ViewSet (Only TEACHER can mark/modify; Admin/Student read-only) ─
class AttendanceViewSet(viewsets.ModelViewSet):
    serializer_class = AttendanceRecordSerializer

    def get_permissions(self):
        if self.action in ('list', 'retrieve'):
            return [IsAuthenticated(), IsApproved()]
        return [IsTeacher()]

    def get_queryset(self):
        user = self.request.user
        qs = AttendanceRecord.objects.select_related('student', 'subject').all()

        if user.role == 'STUDENT':
            qs = qs.filter(student=user)
        elif user.role == 'TEACHER':
            assigned_subject_ids = user.assigned_subjects.values_list('id', flat=True)
            assigned_sections = [s.upper() for s in (user.assigned_sections or [])]
            qs = qs.filter(subject_id__in=assigned_subject_ids)
            if assigned_sections and 'ALL' not in assigned_sections:
                qs = qs.filter(student__section__in=assigned_sections)

        subject = self.request.query_params.get('subject')
        section = self.request.query_params.get('section')
        if subject:
            qs = qs.filter(subject_id=subject)
        if section:
            qs = qs.filter(student__section=section)
        return qs

    @action(detail=False, methods=['post'], permission_classes=[IsTeacher])
    def bulk_update(self, request):
        """Bulk update attendance for a subject/section (Teacher only)."""
        records = request.data.get('records', [])
        updated = []
        for rec in records:
            subj_id = rec.get('subject_id')
            stud_id = rec.get('student_id')
            if not _teacher_has_subject_access(request.user, subj_id):
                return Response({'error': 'Forbidden: unassigned subject.'}, status=status.HTTP_403_FORBIDDEN)
            student = User.objects.filter(id=stud_id).first()
            if student and not _teacher_has_section_access(request.user, student.section):
                return Response({'error': 'Forbidden: unassigned section.'}, status=status.HTTP_403_FORBIDDEN)
            try:
                att, _ = AttendanceRecord.objects.update_or_create(
                    student_id=stud_id,
                    subject_id=subj_id,
                    defaults={
                        'total_classes': rec.get('total_classes', 0),
                        'attended_classes': rec.get('attended_classes', 0),
                    }
                )
                updated.append(AttendanceRecordSerializer(att).data)
            except Exception as e:
                return Response({'error': str(e)}, status=status.HTTP_400_BAD_REQUEST)
        return Response({'updated': len(updated), 'records': updated})


# ─── Daily Attendance ViewSet (Only TEACHER can mark/modify; Admin reads all) ─
class DailyAttendanceViewSet(viewsets.ModelViewSet):
    serializer_class = DailyAttendanceSerializer

    def get_permissions(self):
        if self.action in ('list', 'retrieve'):
            return [IsAuthenticated(), IsApproved()]
        return [IsTeacher()]

    def get_queryset(self):
        user = self.request.user
        qs = DailyAttendance.objects.select_related('student', 'subject', 'marked_by').all()

        subject = self.request.query_params.get('subject')
        section = (self.request.query_params.get('section') or '').upper()
        date_str = self.request.query_params.get('date')
        status_filter = self.request.query_params.get('status')

        if user.role == 'STUDENT':
            qs = qs.filter(student=user)
        elif user.role == 'TEACHER':
            if subject and not _teacher_has_subject_access(user, subject):
                raise PermissionDenied('You are not assigned to this subject.')
            if section and section != 'ALL' and not _teacher_has_section_access(user, section):
                raise PermissionDenied(f'You are not assigned to section {section}.')
            assigned_subject_ids = user.assigned_subjects.values_list('id', flat=True)
            assigned_sections = [s.upper() for s in (user.assigned_sections or [])]
            qs = qs.filter(subject_id__in=assigned_subject_ids)
            if assigned_sections and 'ALL' not in assigned_sections:
                qs = qs.filter(student__section__in=assigned_sections)
            elif not assigned_sections:
                qs = qs.none()

        if subject:
            qs = qs.filter(subject_id=subject)
        if section and section != 'ALL':
            qs = qs.filter(student__section=section)
        if date_str:
            qs = qs.filter(date=date_str)
        if status_filter:
            qs = qs.filter(status=status_filter.upper())
        return qs

    @action(detail=False, methods=['post'], permission_classes=[IsTeacher])
    def mark_daily(self, request):
        """
        Mark or update daily attendance for students of a particular subject & section on a date.
        Automatically syncs cumulative AttendanceRecord totals via exact delta.
        """
        subject_id = request.data.get('subject_id')
        section = (request.data.get('section') or '').upper()
        date_str = request.data.get('date')
        records = request.data.get('records', [])

        if not subject_id:
            return Response({'error': 'subject_id is required.'}, status=status.HTTP_400_BAD_REQUEST)
        if not records:
            return Response({'error': 'records list is required.'}, status=status.HTTP_400_BAD_REQUEST)

        att_date = parse_date(date_str) if date_str else timezone.localdate()
        if not att_date:
            return Response({'error': 'Invalid date format. Expected YYYY-MM-DD.'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            subject = Subject.objects.get(id=subject_id)
        except Subject.DoesNotExist:
            return Response({'error': 'Subject not found.'}, status=status.HTTP_404_NOT_FOUND)

        if not _teacher_has_subject_access(request.user, subject.id):
            return Response({'error': 'Forbidden: unassigned subject.'}, status=status.HTTP_403_FORBIDDEN)
        if section and section != 'ALL' and not _teacher_has_section_access(request.user, section):
            return Response({'error': f'Forbidden: unassigned section {section}.'}, status=status.HTTP_403_FORBIDDEN)

        saved_records = []
        counts = {'PRESENT': 0, 'ABSENT': 0, 'LATE': 0}

        with transaction.atomic():
            for rec in records:
                ser = DailyAttendanceItemSerializer(data=rec)
                if not ser.is_valid():
                    return Response({'error': f'Invalid attendance record: {ser.errors}'}, status=status.HTTP_400_BAD_REQUEST)

                data = ser.validated_data
                student = User.objects.filter(id=data['student_id'], role='STUDENT').first()
                if not student:
                    return Response({'error': f"Student {data['student_id']} not found."}, status=status.HTTP_404_NOT_FOUND)

                if not _teacher_has_section_access(request.user, student.section):
                    return Response({'error': f'Forbidden: student {student.usn} is in unassigned section {student.section}.'}, status=status.HTTP_403_FORBIDDEN)
                if section and section != 'ALL' and (student.section or '').upper() != section:
                    return Response({'error': f'Student {student.usn} does not belong to section {section}.'}, status=status.HTTP_400_BAD_REQUEST)

                existing = DailyAttendance.objects.filter(
                    student=student, subject=subject, date=att_date
                ).first()
                was_attended = existing.counts_as_attended if existing else False

                daily, _ = DailyAttendance.objects.update_or_create(
                    student=student,
                    subject=subject,
                    date=att_date,
                    defaults={
                        'status': data['status'],
                        'remarks': data.get('remarks', ''),
                        'marked_by': request.user,
                    }
                )
                is_attended = daily.counts_as_attended
                counts[daily.status] += 1

                att_rec, _ = AttendanceRecord.objects.get_or_create(
                    student=student,
                    subject=subject,
                    defaults={'total_classes': 0, 'attended_classes': 0}
                )
                if existing is None:
                    att_rec.total_classes += 1
                    if is_attended:
                        att_rec.attended_classes += 1
                else:
                    if not was_attended and is_attended:
                        att_rec.attended_classes += 1
                    elif was_attended and not is_attended and att_rec.attended_classes > 0:
                        att_rec.attended_classes -= 1
                att_rec.save()

                saved_records.append(DailyAttendanceSerializer(daily).data)

        SystemLog.objects.create(
            level='INFO',
            action='Daily attendance marked',
            details=f'{subject.code} Sec {section or "ALL"} on {att_date}: {counts}',
            user=request.user
        )

        return Response({
            'date': str(att_date),
            'subject_id': str(subject.id),
            'section': section or 'ALL',
            'marked_count': len(saved_records),
            'present_count': counts['PRESENT'],
            'absent_count': counts['ABSENT'],
            'late_count': counts['LATE'],
            'records': saved_records,
        })


# ─── Mark ViewSet ────────────────────────────────────────────────────────────
class MarkViewSet(viewsets.ModelViewSet):
    serializer_class = MarkSerializer

    def get_permissions(self):
        if self.action in ('list', 'retrieve'):
            return [IsAuthenticated(), IsApproved()]
        return [IsTeacherOrAdmin()]

    def get_queryset(self):
        user = self.request.user
        qs = Mark.objects.select_related('student', 'subject').all()

        if user.role == 'STUDENT':
            qs = qs.filter(student=user, publish_status='PUBLISHED')
        elif user.role == 'TEACHER':
            assigned_subject_ids = user.assigned_subjects.values_list('id', flat=True)
            assigned_sections = [s.upper() for s in (user.assigned_sections or [])]
            qs = qs.filter(subject_id__in=assigned_subject_ids)
            if assigned_sections and 'ALL' not in assigned_sections:
                qs = qs.filter(student__section__in=assigned_sections)

        subject = self.request.query_params.get('subject')
        student = self.request.query_params.get('student')
        section = self.request.query_params.get('section')
        semester = self.request.query_params.get('semester')
        publish_status = self.request.query_params.get('publish_status')

        if subject:
            qs = qs.filter(subject_id=subject)
        if student:
            qs = qs.filter(student_id=student)
        if section:
            qs = qs.filter(student__section=section)
        if semester:
            qs = qs.filter(subject__semester=semester)
        if publish_status:
            qs = qs.filter(publish_status=publish_status)

        return qs

    def perform_create(self, serializer):
        from rest_framework.exceptions import PermissionDenied
        subj = serializer.validated_data['subject']
        stud = serializer.validated_data['student']
        if not _teacher_has_subject_access(self.request.user, subj.id) or not _teacher_has_section_access(self.request.user, stud.section):
            raise PermissionDenied('You can only enter marks for your assigned subjects and sections.')
        mark = serializer.save(publish_status=serializer.validated_data.get('publish_status', 'PUBLISHED'))
        MarkAuditLog.objects.create(
            student=mark.student,
            subject=mark.subject,
            action='CREATE',
            new_marks={
                'ia1': mark.ia1, 'ia2': mark.ia2, 'ia3': mark.ia3,
                'assignment': mark.assignment, 'project': mark.project,
                'lab': mark.lab, 'external': mark.external,
            },
            changed_by=self.request.user,
            description='Mark created'
        )

    def perform_update(self, serializer):
        old = Mark.objects.get(pk=serializer.instance.pk)
        old_marks = {
            'ia1': old.ia1, 'ia2': old.ia2, 'ia3': old.ia3,
            'assignment': old.assignment, 'project': old.project,
            'lab': old.lab, 'external': old.external,
        }
        mark = serializer.save(publish_status=serializer.validated_data.get('publish_status', 'PUBLISHED'))
        new_marks = {
            'ia1': mark.ia1, 'ia2': mark.ia2, 'ia3': mark.ia3,
            'assignment': mark.assignment, 'project': mark.project,
            'lab': mark.lab, 'external': mark.external,
        }
        if old_marks != new_marks:
            MarkAuditLog.objects.create(
                student=mark.student,
                subject=mark.subject,
                action='UPDATE',
                old_marks=old_marks,
                new_marks=new_marks,
                changed_by=self.request.user,
                description='Mark updated'
            )

    @action(detail=False, methods=['post'], permission_classes=[IsTeacherOrAdmin])
    def bulk_save(self, request):
        """Atomic batch save for marks entry grid."""
        entries = request.data.get('marks', [])
        if not entries:
            return Response({'error': 'No marks data provided.'}, status=status.HTTP_400_BAD_REQUEST)

        ia_reduced_to = request.data.get('ia_reduced_to')
        if ia_reduced_to not in (None, '', 'null'):
            try:
                ia_reduced_to = int(ia_reduced_to)
            except (TypeError, ValueError):
                return Response({'error': 'ia_reduced_to must be 15 or 25.'}, status=status.HTTP_400_BAD_REQUEST)
            if ia_reduced_to not in (15, 25):
                return Response({'error': 'ia_reduced_to must be 15 or 25.'}, status=status.HTTP_400_BAD_REQUEST)
            subj_ids = {str(e.get('subject_id')) for e in entries if e.get('subject_id')}
            for sid in subj_ids:
                if not _teacher_has_subject_access(request.user, sid):
                    return Response({'error': 'Forbidden: unassigned subject.'}, status=status.HTTP_403_FORBIDDEN)
            Subject.objects.filter(id__in=subj_ids).update(ia_reduced_to=ia_reduced_to)

        results = []
        for entry in entries:
            ser = MarkBulkEntrySerializer(data=entry)
            if not ser.is_valid():
                return Response({'error': f'Invalid entry: {ser.errors}'}, status=status.HTTP_400_BAD_REQUEST)

            data = ser.validated_data
            student_id = data.pop('student_id')
            subject_id = data.pop('subject_id')

            if not _teacher_has_subject_access(request.user, subject_id):
                return Response({'error': 'Forbidden: unassigned subject.'}, status=status.HTTP_403_FORBIDDEN)
            student = User.objects.filter(id=student_id).first()
            if student and not _teacher_has_section_access(request.user, student.section):
                return Response({'error': 'Forbidden: unassigned section.'}, status=status.HTTP_403_FORBIDDEN)

            existing = Mark.objects.filter(student_id=student_id, subject_id=subject_id).first()
            old_marks = None
            if existing:
                old_marks = {
                    'ia1': existing.ia1, 'ia2': existing.ia2, 'ia3': existing.ia3,
                    'assignment': existing.assignment, 'project': existing.project,
                    'lab': existing.lab, 'external': existing.external,
                }

            data['publish_status'] = 'PUBLISHED'
            mark, created = Mark.objects.update_or_create(
                student_id=student_id,
                subject_id=subject_id,
                defaults=data
            )

            action_type = 'CREATE' if created else 'UPDATE'
            MarkAuditLog.objects.create(
                student_id=student_id,
                subject_id=subject_id,
                action=action_type,
                old_marks=old_marks,
                new_marks=data,
                changed_by=request.user,
                description=f'Bulk {action_type.lower()}'
            )
            results.append(MarkSerializer(mark).data)

        return Response({'saved': len(results), 'marks': results})

    @action(detail=False, methods=['post'], permission_classes=[IsAdmin])
    def publish(self, request):
        """Change publish status for marks of a subject/semester/section."""
        subject_id = request.data.get('subject_id')
        new_status = request.data.get('status')
        section = request.data.get('section')

        if new_status not in ('DRAFT', 'VERIFIED', 'PUBLISHED'):
            return Response({'error': 'Invalid status.'}, status=status.HTTP_400_BAD_REQUEST)

        qs = Mark.objects.all()
        if subject_id and str(subject_id).upper() != 'ALL':
            qs = qs.filter(subject_id=subject_id)
        if section and section.upper() != 'ALL':
            qs = qs.filter(student__section=section.upper())

        count = qs.update(publish_status=new_status)
        SystemLog.objects.create(
            level='INFO',
            action=f'Marks publish status changed to {new_status}',
            details=f'Subject {subject_id}, Section {section or "ALL"}, {count} records updated',
            user=request.user
        )
        return Response({'updated': count, 'status': new_status})


# ─── PDF / CSV Import ────────────────────────────────────────────────────────
def _annotate_import_diff(result, matched_subj):
    usns = [s['usn'].upper() for s in result.get('students', []) if s.get('usn')]
    existing_users = {u.usn.upper(): u for u in User.objects.filter(usn__in=usns, role='STUDENT')}
    existing_marks = set()
    if matched_subj and existing_users:
        existing_marks = set(
            Mark.objects.filter(subject=matched_subj, student_id__in=[u.id for u in existing_users.values()])
            .values_list('student_id', flat=True)
        )
    for s in result.get('students', []):
        u = existing_users.get((s.get('usn') or '').upper())
        if not u:
            s['change_type'] = 'UNREGISTERED'
        elif u.approval_status != 'APPROVED':
            s['change_type'] = 'PENDING_APPROVAL'
        elif u.id in existing_marks:
            s['change_type'] = 'UPDATE'
        else:
            s['change_type'] = 'NEW_MARK'


@api_view(['POST'])
@permission_classes([IsTeacherOrAdmin])
def import_marks_pdf(request):
    """Upload and extract marks from a multi-page DBIT marksheet PDF."""
    file = request.FILES.get('file')
    if not file:
        return Response({'error': 'No file uploaded.'}, status=status.HTTP_400_BAD_REQUEST)

    try:
        result = extract_marks_from_pdf(file.read())

        matched_subj = None
        if result.get('subject_code'):
            qs = Subject.objects.filter(code__iexact=result['subject_code'])
            if request.user.role == 'TEACHER':
                qs = qs.filter(id__in=request.user.assigned_subjects.values_list('id', flat=True))
            matched_subj = qs.first()
        if not matched_subj and request.data.get('subject_id'):
            cand = Subject.objects.filter(id=request.data.get('subject_id')).first()
            if cand and _teacher_has_subject_access(request.user, cand.id):
                matched_subj = cand

        if matched_subj:
            result['matched_subject_id'] = str(matched_subj.id)
            result['matched_subject_code'] = matched_subj.code
            result['matched_subject_name'] = matched_subj.name
            result['ia_reduced_to'] = matched_subj.ia_reduced_to
            result['max_internal'] = matched_subj.max_internal

        _annotate_import_diff(result, matched_subj)
        return Response(result)
    except Exception as e:
        return Response({'error': str(e)}, status=status.HTTP_400_BAD_REQUEST)


@api_view(['POST'])
@permission_classes([IsTeacherOrAdmin])
def import_marks_csv(request):
    """Upload and parse marks from a CSV file."""
    file = request.FILES.get('file')
    dry_run = request.data.get('dry_run', 'false').lower() == 'true'

    if not file:
        return Response({'error': 'No file uploaded.'}, status=status.HTTP_400_BAD_REQUEST)

    try:
        content = file.read().decode('utf-8')
        result = parse_csv_marks(content, dry_run=dry_run)
        matched_subj = None
        if request.data.get('subject_id'):
            cand = Subject.objects.filter(id=request.data.get('subject_id')).first()
            if cand and _teacher_has_subject_access(request.user, cand.id):
                matched_subj = cand
        _annotate_import_diff(result, matched_subj)
        return Response(result)
    except Exception as e:
        return Response({'error': str(e)}, status=status.HTTP_400_BAD_REQUEST)


@api_view(['POST'])
@permission_classes([IsTeacherOrAdmin])
def commit_imported_marks(request):
    """Commit previewed imported marks to the database."""
    subject_id = request.data.get('subject_id')
    students_data = request.data.get('students', [])
    default_section = request.data.get('section', 'A')

    if not subject_id or not students_data:
        return Response({'error': 'subject_id and students are required.'}, status=status.HTTP_400_BAD_REQUEST)

    try:
        subject = Subject.objects.get(id=subject_id)
    except Subject.DoesNotExist:
        return Response({'error': 'Subject not found.'}, status=status.HTTP_404_NOT_FOUND)

    if not _teacher_has_subject_access(request.user, subject.id):
        return Response({'error': 'Forbidden: unassigned subject.'}, status=status.HTTP_403_FORBIDDEN)

    raw_scale = request.data.get('ia_reduced_to')
    if raw_scale not in (None, '', 'null'):
        try:
            scale = int(raw_scale)
        except (TypeError, ValueError):
            return Response({'error': 'ia_reduced_to must be 15 or 25.'}, status=status.HTTP_400_BAD_REQUEST)
        if scale not in (15, 25):
            return Response({'error': 'ia_reduced_to must be 15 or 25.'}, status=status.HTTP_400_BAD_REQUEST)
        subject.ia_reduced_to = scale

    has_assign_data = any(s.get('assignment') is not None for s in students_data)
    has_lab_data = any(s.get('lab') is not None for s in students_data)
    subj_changed = raw_scale not in (None, '', 'null')
    if has_assign_data and not subject.has_assignment:
        subject.has_assignment = True
        subj_changed = True
    if has_lab_data and not subject.has_lab:
        subject.has_lab = True
        subj_changed = True
    if subj_changed:
        subject.save()

    created_count = 0
    updated_count = 0
    skipped_count = 0
    errors = []

    for s in students_data:
        usn = s.get('usn', '').strip().upper()
        if not usn:
            continue

        # Never auto-create or auto-approve students from marksheet imports;
        # students must register themselves and be approved by Admin first.
        student = User.objects.filter(usn__iexact=usn, role='STUDENT').first()
        if not student:
            skipped_count += 1
            errors.append(f'{usn}: skipped (not registered yet)')
            continue
        if student.approval_status != 'APPROVED':
            skipped_count += 1
            errors.append(f'{usn}: skipped (approval status is {student.approval_status})')
            continue

        if not _teacher_has_section_access(request.user, student.section):
            errors.append(f'{usn}: skipped (section {student.section} not assigned)')
            continue

        mark_data = {}
        for field in ['ia1', 'ia2', 'ia3', 'assignment', 'project', 'lab', 'practical', 'external']:
            if field in s and s[field] is not None:
                mark_data[field] = s[field]

        existing = Mark.objects.filter(student=student, subject=subject).first()
        old_marks = None
        if existing:
            old_marks = {
                'ia1': existing.ia1, 'ia2': existing.ia2, 'ia3': existing.ia3,
                'assignment': existing.assignment, 'project': existing.project,
                'lab': existing.lab, 'external': existing.external,
            }

        mark_data['publish_status'] = 'PUBLISHED'
        mark, created = Mark.objects.update_or_create(
            student=student,
            subject=subject,
            defaults=mark_data
        )

        MarkAuditLog.objects.create(
            student=student,
            subject=subject,
            action='IMPORT',
            old_marks=old_marks,
            new_marks=mark_data,
            changed_by=request.user,
            description='Imported from PDF/CSV'
        )

        if created:
            created_count += 1
        else:
            updated_count += 1

    return Response({
        'created': created_count,
        'updated': updated_count,
        'skipped': skipped_count,
        'enrolled': 0,
        'errors': errors,
    })


@api_view(['GET'])
@permission_classes([IsTeacherOrAdmin])
def csv_template(request):
    """Download CSV template for marks upload."""
    from django.http import HttpResponse
    content = generate_csv_template()
    response = HttpResponse(content, content_type='text/csv')
    response['Content-Disposition'] = 'attachment; filename="marks_template.csv"'
    return response


# ─── Mark Audit Log ──────────────────────────────────────────────────────────
class MarkAuditLogViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = MarkAuditLogSerializer
    permission_classes = [IsTeacherOrAdmin]

    def get_queryset(self):
        user = self.request.user
        qs = MarkAuditLog.objects.select_related('student', 'subject', 'changed_by').all()
        if user.role == 'TEACHER':
            qs = qs.filter(subject__in=user.assigned_subjects.all())
            sections = [s.upper() for s in (user.assigned_sections or [])]
            if sections and 'ALL' not in sections:
                qs = qs.filter(student__section__in=sections)
        subject = self.request.query_params.get('subject')
        student = self.request.query_params.get('student')
        if subject:
            qs = qs.filter(subject_id=subject)
        if student:
            qs = qs.filter(student_id=student)
        return qs


# ─── Student Query ───────────────────────────────────────────────────────────
class StudentQueryViewSet(viewsets.ModelViewSet):
    serializer_class = StudentQuerySerializer

    def get_permissions(self):
        if self.action in ('list', 'retrieve', 'create'):
            return [IsAuthenticated(), IsApproved()]
        return [IsTeacherOrAdmin()]

    def get_queryset(self):
        user = self.request.user
        qs = StudentQuery.objects.select_related('student', 'subject').prefetch_related('replies').all()
        if user.role == 'STUDENT':
            qs = qs.filter(student=user)
        elif user.role == 'TEACHER':
            assigned_subject_ids = user.assigned_subjects.values_list('id', flat=True)
            sections = [s.upper() for s in (user.assigned_sections or [])]
            qs = qs.filter(subject_id__in=assigned_subject_ids)
            if sections and 'ALL' not in sections:
                qs = qs.filter(student__section__in=sections)
        return qs

    def perform_create(self, serializer):
        serializer.save(student=self.request.user)

    @action(detail=True, methods=['post'], permission_classes=[IsTeacherOrAdmin])
    def reply(self, request, pk=None):
        """Add a reply to a student query."""
        query = self.get_object()
        message = request.data.get('message', '')
        new_status = request.data.get('status')

        if not message:
            return Response({'error': 'Message is required.'}, status=status.HTTP_400_BAD_REQUEST)

        QueryReply.objects.create(
            query=query,
            replied_by=request.user,
            message=message
        )

        if new_status and new_status in dict(StudentQuery.Status.choices):
            query.status = new_status
            query.save()
        else:
            query.save(update_fields=['updated_at'])

        return Response(StudentQuerySerializer(query).data)


# ─── Announcement ────────────────────────────────────────────────────────────
class AnnouncementViewSet(viewsets.ModelViewSet):
    serializer_class = AnnouncementSerializer
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get_permissions(self):
        if self.action in ('list', 'retrieve'):
            return [IsAuthenticated(), IsApproved()]
        return [IsTeacherOrAdmin()]

    def get_queryset(self):
        user = self.request.user
        qs = Announcement.objects.filter(is_active=True).select_related('created_by', 'department')
        if user.role == 'STUDENT':
            qs = qs.filter(
                Q(department=user.department) | Q(department__isnull=True),
                Q(target_semester=user.semester) | Q(target_semester__isnull=True),
                Q(target_section=user.section) | Q(target_section=''),
            )
        return qs

    def perform_create(self, serializer):
        notice = serializer.save(created_by=self.request.user)
        SystemLog.objects.create(
            level='INFO',
            action='NOTICE_PUBLISHED',
            details=f'{self.request.user.usn} ({self.request.user.role}) published notice "{notice.title}"',
            user=self.request.user,
        )

    def perform_update(self, serializer):
        instance = self.get_object()
        if self.request.user.role == 'TEACHER' and instance.created_by_id != self.request.user.id:
            raise PermissionDenied('Teachers can only edit notices they published.')
        serializer.save()

    def perform_destroy(self, instance):
        if self.request.user.role == 'TEACHER' and instance.created_by_id != self.request.user.id:
            raise PermissionDenied('Teachers can only delete notices they published.')
        instance.delete()


# ─── System Config (DEVELOPER only) ─────────────────────────────────────────
class SystemConfigView(views.APIView):
    def get_permissions(self):
        if self.request.method == 'GET':
            return [IsAuthenticated()]
        return [IsDeveloper()]

    def get(self, request):
        config = SystemConfig.objects.first()
        if not config:
            config = SystemConfig.objects.create()
        return Response(SystemConfigSerializer(config).data)

    def put(self, request):
        config = SystemConfig.objects.first()
        if not config:
            config = SystemConfig.objects.create()
        serializer = SystemConfigSerializer(config, data=request.data, partial=True)
        if serializer.is_valid():
            serializer.save()
            SystemLog.objects.create(
                level='SECURITY',
                action='System config updated',
                details=json.dumps(request.data),
                user=request.user
            )
            return Response(serializer.data)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


# ─── System Log (DEVELOPER only) ────────────────────────────────────────────
class SystemLogViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = SystemLog.objects.all()
    serializer_class = SystemLogSerializer
    permission_classes = [IsDeveloper]

    def get_queryset(self):
        qs = SystemLog.objects.all()
        level = self.request.query_params.get('level')
        if level:
            qs = qs.filter(level=level)
        return qs


def _get_cutoffs():
    try:
        cfg = SystemConfig.objects.first()
        if cfg:
            return (
                cfg.pass_cutoff, cfg.average_cutoff, cfg.above_average_cutoff,
                cfg.distinction_cutoff, cfg.min_attendance_percentage, cfg.min_cie_marks_percentage
            )
    except Exception:
        pass
    return 40.0, 50.0, 60.0, 75.0, 75.0, 40.0


# ─── Analytics: Teacher Subject-Wise Analysis ────────────────────────────────
@api_view(['GET'])
@permission_classes([IsTeacherOrAdmin])
def teacher_subject_analysis(request):
    """
    Deep-dive analytics for a teacher's assigned subject and section.
    Enforces strict section & subject isolation for TEACHER role.
    """
    subject_id = request.query_params.get('subject')
    section = (request.query_params.get('section') or '').upper()
    eval_scope = request.query_params.get('eval_scope', 'combined')

    if not subject_id:
        return Response({'error': 'subject is required.'}, status=status.HTTP_400_BAD_REQUEST)

    try:
        subject = Subject.objects.get(id=subject_id)
    except Subject.DoesNotExist:
        return Response({'error': 'Subject not found.'}, status=status.HTTP_404_NOT_FOUND)

    user = request.user
    if user.role == 'TEACHER':
        if not _teacher_has_subject_access(user, subject_id):
            return Response({'error': 'You are not assigned to this subject.'}, status=status.HTTP_403_FORBIDDEN)
        if section and section != 'ALL' and not _teacher_has_section_access(user, section):
            return Response({'error': f'You are not assigned to section {section}.'}, status=status.HTTP_403_FORBIDDEN)

    marks_qs = Mark.objects.filter(subject=subject).select_related('student')
    if user.role == 'TEACHER':
        assigned_sections = [s.upper() for s in (user.assigned_sections or [])]
        if assigned_sections and 'ALL' not in assigned_sections:
            marks_qs = marks_qs.filter(student__section__in=assigned_sections)
    if section and section != 'ALL':
        marks_qs = marks_qs.filter(student__section=section)

    marks_list = list(marks_qs)
    total_students = len(marks_list)

    if total_students == 0:
        return Response({
            'subject': SubjectSerializer(subject).data,
            'section': section,
            'eval_scope': eval_scope,
            'kpi': {'total': 0, 'appeared': 0, 'absent': 0, 'pass_percentage': 0, 'average_score': 0, 'highest': 0, 'lowest': 0, 'at_risk': 0},
            'tiers': {'distinction': 0, 'above_average': 0, 'average': 0, 'failed': 0},
            'component_averages': {},
            'co_attainment': [],
            'students': [],
        })

    pass_pct, avg_pct, above_avg_pct, distinction_pct, min_att_pct, min_cie_pct = _get_cutoffs()
    max_total = subject.max_internal + subject.max_external

    # Pre-fetch attendance
    att_map = {
        a.student_id: a.percentage
        for a in AttendanceRecord.objects.filter(subject=subject)
    }

    scores = []
    tiers = {'distinction': 0, 'above_average': 0, 'average': 0, 'failed': 0}
    absent_count = 0
    students_data = []

    for m in marks_list:
        if eval_scope == 'internal':
            score = m.total_internal or 0
            max_score = subject.max_internal or 50
        elif eval_scope == 'external':
            score = m.external or 0
            max_score = m.max_external or subject.max_external or 100
        else:
            score = m.total or 0
            max_score = max_total or 150

        pct = min(100.0, (score / max_score * 100)) if max_score > 0 else 0

        if score == 0 and m.external is None and m.ia1 is None:
            absent_count += 1
        else:
            scores.append(pct)

        if pct >= distinction_pct:
            tiers['distinction'] += 1
            tier_label = 'Distinction'
        elif pct >= above_avg_pct:
            tiers['above_average'] += 1
            tier_label = 'Above Average'
        elif pct >= pass_pct:
            tiers['average'] += 1
            tier_label = 'Average'
        else:
            tiers['failed'] += 1
            tier_label = 'Failed'

        att_pct = att_map.get(m.student_id)
        cie_pct = ((m.total_internal or 0) / (subject.max_internal or 50) * 100) if (subject.max_internal or 50) > 0 else 0
        cie_eligible = cie_pct >= min_cie_pct
        att_eligible = att_pct is None or att_pct >= min_att_pct

        students_data.append({
            'id': str(m.student.id),
            'usn': m.student.usn,
            'name': m.student.full_name,
            'section': m.student.section,
            'ia1': m.ia1, 'ia2': m.ia2, 'ia3': m.ia3,
            'assignment': m.assignment, 'project': m.project,
            'lab': m.lab, 'practical': m.practical,
            'external': None if eval_scope == 'internal' else m.external,
            'total_internal': m.total_internal,
            'total': m.total_internal if eval_scope == 'internal' else (m.external if eval_scope == 'external' else m.total),
            'grade': None if eval_scope == 'internal' else m.grade,
            'is_pass': pct >= pass_pct if eval_scope != 'combined' else m.is_pass,
            'percentage': None if eval_scope == 'internal' else round(pct, 2),
            'scope_percentage': round(pct, 2),
            'tier': tier_label,
            'attendance_pct': att_pct,
            'cie_eligible': cie_eligible,
            'attendance_eligible': att_eligible,
            'publish_status': m.publish_status,
        })

    component_avgs = {}
    for field in ['ia1', 'ia2', 'ia3', 'assignment', 'project', 'lab', 'external']:
        vals = [getattr(m, field) for m in marks_list if getattr(m, field) is not None]
        component_avgs[field] = round(sum(vals) / len(vals), 2) if vals else 0

    avg_score = round(sum(scores) / len(scores), 2) if scores else 0
    pass_count = tiers['distinction'] + tiers['above_average'] + tiers['average']

    kpi = {
        'total': total_students,
        'appeared': total_students - absent_count,
        'absent': absent_count,
        'pass_percentage': round(pass_count / total_students * 100, 2) if total_students > 0 else 0,
        'average_score': avg_score,
        'highest': round(max(scores), 2) if scores else 0,
        'lowest': round(min(scores), 2) if scores else 0,
        'at_risk': tiers['failed'],
    }

    co_attainment = _compute_co_attainment(subject, marks_list)

    return Response({
        'subject': SubjectSerializer(subject).data,
        'section': section,
        'eval_scope': eval_scope,
        'kpi': kpi,
        'tiers': tiers,
        'component_averages': component_avgs,
        'co_attainment': co_attainment,
        'students': students_data,
    })


def _compute_co_attainment(subject, marks_list):
    """Compute CO attainment for a subject based on marks."""
    cos = CourseOutcome.objects.filter(subject=subject).prefetch_related('assessment_mappings')
    if not cos.exists():
        return []

    result = []
    for co in cos:
        mappings = co.assessment_mappings.all()
        if not mappings:
            result.append({
                'co_number': co.co_number,
                'description': co.description,
                'bloom_level': co.bloom_level,
                'target': co.target_percentage,
                'attainment': 0,
                'level': 0,
                'students_above_target': 0,
                'total_students': len(marks_list),
            })
            continue

        above_target = 0
        for mark in marks_list:
            co_score = 0
            co_max = 0
            for mapping in mappings:
                field = mapping.assessment_type.lower()
                val = getattr(mark, field, None)
                if val is not None:
                    co_score += val * mapping.weightage
                    co_max += mapping.max_marks * mapping.weightage

            if co_max > 0:
                pct = (co_score / co_max) * 100
                if pct >= co.target_percentage:
                    above_target += 1

        attainment = round(above_target / len(marks_list) * 100, 2) if marks_list else 0

        level = 0
        if attainment >= 70:
            level = 3
        elif attainment >= 60:
            level = 2
        elif attainment >= 40:
            level = 1

        result.append({
            'co_number': co.co_number,
            'description': co.description,
            'bloom_level': co.bloom_level,
            'target': co.target_percentage,
            'attainment': attainment,
            'level': level,
            'students_above_target': above_target,
            'total_students': len(marks_list),
        })

    return result


# ─── Analytics: Admin Department Analysis ────────────────────────────────────
@api_view(['GET'])
@permission_classes([IsAdmin])
def admin_department_analysis(request):
    """
    Overall department result & attendance analysis for Admin/HoD.
    Supports department, semester, section (ALL/A/B/C/D), subject (ALL/id), and eval_scope.
    """
    dept_id = request.query_params.get('department')
    semester = request.query_params.get('semester')
    section = (request.query_params.get('section') or '').upper()
    subject_id = request.query_params.get('subject')
    eval_scope = request.query_params.get('eval_scope', 'combined')

    if not dept_id:
        return Response({'error': 'department is required.'}, status=status.HTTP_400_BAD_REQUEST)

    try:
        dept = Department.objects.get(id=dept_id)
    except Department.DoesNotExist:
        return Response({'error': 'Department not found.'}, status=status.HTTP_404_NOT_FOUND)

    marks_qs = Mark.objects.filter(subject__department=dept).select_related('student', 'subject')
    att_qs = AttendanceRecord.objects.filter(subject__department=dept).select_related('student', 'subject')
    daily_qs = DailyAttendance.objects.filter(subject__department=dept)

    if semester:
        marks_qs = marks_qs.filter(subject__semester=int(semester))
        att_qs = att_qs.filter(subject__semester=int(semester))
        daily_qs = daily_qs.filter(subject__semester=int(semester))
    if section and section != 'ALL':
        marks_qs = marks_qs.filter(student__section=section)
        att_qs = att_qs.filter(student__section=section)
        daily_qs = daily_qs.filter(student__section=section)
    if subject_id and str(subject_id).upper() != 'ALL':
        marks_qs = marks_qs.filter(subject_id=subject_id)
        att_qs = att_qs.filter(subject_id=subject_id)
        daily_qs = daily_qs.filter(subject_id=subject_id)

    marks_list = list(marks_qs)
    att_list = list(att_qs)
    pass_pct, avg_pct, above_avg_pct, distinction_pct, min_att_pct, _ = _get_cutoffs()

    def _scope_metrics(m):
        if eval_scope == 'internal':
            score = m.total_internal or 0
            max_s = m.subject.max_internal or 50
        elif eval_scope == 'external':
            score = m.external or 0
            max_s = m.max_external or m.subject.max_external or 100
        else:
            score = m.total or 0
            max_s = (m.subject.max_internal or 50) + (m.max_external or m.subject.max_external or 100)
        pct = min(100.0, (score / max_s * 100)) if max_s > 0 else 0
        passed = pct >= pass_pct if eval_scope != 'combined' else m.is_pass
        return score, pct, passed

    # Attendance lookup map: (student_id, subject_id) -> AttendanceRecord
    att_pair_map = {(a.student_id, a.subject_id): a for a in att_list}

    student_ids = set()
    tiers = {'distinction': 0, 'above_average': 0, 'average': 0, 'failed': 0}
    total_grade_points = []
    backlogs = {}
    student_subjects_map = {}
    student_roster = []

    for m in marks_list:
        sid = str(m.student_id)
        student_ids.add(sid)
        sc, pct, passed = _scope_metrics(m)

        if pct >= distinction_pct:
            tiers['distinction'] += 1
        elif pct >= above_avg_pct:
            tiers['above_average'] += 1
        elif pct >= pass_pct:
            tiers['average'] += 1
        else:
            tiers['failed'] += 1

        if m.grade_point is not None:
            total_grade_points.append(m.grade_point)

        if not passed:
            backlogs[sid] = backlogs.get(sid, 0) + 1

        att_rec = att_pair_map.get((m.student_id, m.subject_id))
        student_subjects_map.setdefault(sid, []).append({
            'code': m.subject.code,
            'name': m.subject.name,
            'total_internal': m.total_internal,
            'external': m.external,
            'total': m.total,
            'grade': m.grade,
            'percentage': round(pct, 2),
            'is_pass': passed,
            'attendance_pct': att_rec.percentage if att_rec else None,
        })

        student_roster.append({
            'student_id': sid,
            'usn': m.student.usn,
            'name': m.student.full_name,
            'section': m.student.section,
            'semester': m.subject.semester,
            'subject_id': str(m.subject_id),
            'subject_code': m.subject.code,
            'subject_name': m.subject.name,
            'ia1': m.ia1, 'ia2': m.ia2, 'ia3': m.ia3,
            'assignment': m.assignment, 'project': m.project, 'lab': m.lab,
            'total_internal': m.total_internal,
            'external': m.external,
            'total': m.total,
            'grade': m.grade,
            'percentage': round(pct, 2),
            'is_pass': passed,
            'attended_classes': att_rec.attended_classes if att_rec else None,
            'total_classes': att_rec.total_classes if att_rec else None,
            'attendance_pct': att_rec.percentage if att_rec else None,
            'attendance_eligible': (att_rec.percentage >= min_att_pct) if att_rec else True,
        })

    # Include students who have attendance records without marks yet in roster
    seen_pairs = {(r['student_id'], r['subject_id']) for r in student_roster}
    for a in att_list:
        sid = str(a.student_id)
        student_ids.add(sid)
        if (sid, str(a.subject_id)) not in seen_pairs:
            student_roster.append({
                'student_id': sid,
                'usn': a.student.usn,
                'name': a.student.full_name,
                'section': a.student.section,
                'semester': a.subject.semester,
                'subject_id': str(a.subject_id),
                'subject_code': a.subject.code,
                'subject_name': a.subject.name,
                'ia1': None, 'ia2': None, 'ia3': None,
                'assignment': None, 'project': None, 'lab': None,
                'total_internal': None, 'external': None, 'total': None, 'grade': '—',
                'percentage': None, 'is_pass': None,
                'attended_classes': a.attended_classes,
                'total_classes': a.total_classes,
                'attendance_pct': a.percentage,
                'attendance_eligible': a.percentage >= min_att_pct,
            })

    total_enrolled = len(student_ids)
    pass_count = tiers['distinction'] + tiers['above_average'] + tiers['average']
    total_marks = len(marks_list)
    overall_pass_pct = round(pass_count / total_marks * 100, 2) if total_marks > 0 else 0
    mean_sgpa = round(sum(total_grade_points) / len(total_grade_points), 2) if total_grade_points else 0

    subjects = Subject.objects.filter(department=dept)
    if semester:
        subjects = subjects.filter(semester=int(semester))
    if subject_id and str(subject_id).upper() != 'ALL':
        subjects = subjects.filter(id=subject_id)

    subject_analysis = []
    attendance_by_subject = []
    for subj in subjects:
        s_marks = [m for m in marks_list if m.subject_id == subj.id]
        if s_marks:
            metrics = [_scope_metrics(m) for m in s_marks]
            s_pass = sum(1 for _, _, p in metrics if p)
            s_total = len(s_marks)
            s_avg = round(sum(sc for sc, _, _ in metrics) / s_total, 2)
            co_list = _compute_co_attainment(subj, s_marks)
            avg_co = round(sum(c['attainment'] for c in co_list) / len(co_list), 1) if co_list else 0
            subject_analysis.append({
                'subject_id': str(subj.id),
                'subject_code': subj.code,
                'subject_name': subj.name,
                'semester': subj.semester,
                'total_students': s_total,
                'pass_count': s_pass,
                'fail_count': s_total - s_pass,
                'pass_percentage': round(s_pass / s_total * 100, 2) if s_total > 0 else 0,
                'mean_marks': s_avg,
                'avg_co_attainment': avg_co,
            })

        s_att = [a for a in att_list if a.subject_id == subj.id]
        if s_att:
            mean_att = round(sum(a.percentage for a in s_att) / len(s_att), 2)
            below_75 = sum(1 for a in s_att if a.percentage < min_att_pct)
            max_classes = max((a.total_classes for a in s_att), default=0)
            attendance_by_subject.append({
                'subject_id': str(subj.id),
                'subject_code': subj.code,
                'subject_name': subj.name,
                'semester': subj.semester,
                'total_students': len(s_att),
                'mean_attendance': mean_att,
                'below_75_count': below_75,
                'total_classes': max_classes,
            })

    subject_analysis.sort(key=lambda x: x['pass_percentage'])
    attendance_by_subject.sort(key=lambda x: x['mean_attendance'])

    section_comparison = {}
    attendance_by_section = {}
    for sec in ['A', 'B', 'C', 'D']:
        sec_marks = [m for m in marks_list if m.student.section == sec]
        if sec_marks:
            sec_pass = 0
            sec_tiers = {'distinction': 0, 'above_average': 0, 'average': 0, 'failed': 0}
            for m in sec_marks:
                _, p, passed = _scope_metrics(m)
                if passed:
                    sec_pass += 1
                if p >= distinction_pct:
                    sec_tiers['distinction'] += 1
                elif p >= above_avg_pct:
                    sec_tiers['above_average'] += 1
                elif p >= pass_pct:
                    sec_tiers['average'] += 1
                else:
                    sec_tiers['failed'] += 1

            section_comparison[sec] = {
                'total': len(sec_marks),
                'pass_percentage': round(sec_pass / len(sec_marks) * 100, 2),
                'tiers': sec_tiers,
            }

        sec_att = [a for a in att_list if a.student.section == sec]
        if sec_att:
            attendance_by_section[sec] = {
                'total_records': len(sec_att),
                'mean_pct': round(sum(a.percentage for a in sec_att) / len(sec_att), 2),
                'at_risk': sum(1 for a in sec_att if a.percentage < min_att_pct),
            }

    overall_att_pct = round(sum(a.percentage for a in att_list) / len(att_list), 2) if att_list else 0
    att_eligible_cnt = sum(1 for a in att_list if a.percentage >= min_att_pct)
    att_risk_cnt = sum(1 for a in att_list if a.percentage < min_att_pct)

    student_sgpa = {}
    student_names = {}
    for m in marks_list:
        sid = str(m.student_id)
        if sid not in student_sgpa:
            student_sgpa[sid] = []
            student_names[sid] = {
                'usn': m.student.usn,
                'name': m.student.full_name,
                'section': m.student.section,
            }
        sc, pct, _ = _scope_metrics(m)
        if eval_scope == 'combined' and m.grade_point is not None:
            student_sgpa[sid].append((m.grade_point, m.subject.credits, pct))
        else:
            student_sgpa[sid].append((round(pct / 10, 2), m.subject.credits, pct))

    toppers = []
    for sid, gp_list in student_sgpa.items():
        if not gp_list:
            continue
        total_credits = sum(c for _, c, _ in gp_list)
        weighted_sum = sum(gp * c for gp, c, _ in gp_list)
        avg_student_pct = round(sum(p for _, _, p in gp_list) / len(gp_list), 2)
        sgpa = round(weighted_sum / total_credits, 2) if total_credits > 0 else 0
        info = student_names[sid]
        toppers.append({
            'student_id': sid,
            'usn': info['usn'],
            'name': info['name'],
            'section': info['section'],
            'sgpa': sgpa,
            'percentage': avg_student_pct,
            'subjects': student_subjects_map.get(sid, []),
        })
    toppers.sort(key=lambda x: (x['sgpa'], x['percentage']), reverse=True)

    # Attendance risk per student (respecting filters)
    low_att_students = {}
    for att in att_list:
        if att.percentage < min_att_pct:
            sid = str(att.student_id)
            low_att_students[sid] = low_att_students.get(sid, 0) + 1
            if sid not in student_names:
                student_names[sid] = {
                    'usn': att.student.usn,
                    'name': att.student.full_name,
                    'section': att.student.section,
                }

    backlog_ids = set(backlogs.keys()) | set(low_att_students.keys())
    backlog_list = []
    for sid in backlog_ids:
        info = student_names.get(sid, {})
        backlog_list.append({
            'student_id': sid,
            'usn': info.get('usn', ''),
            'name': info.get('name', ''),
            'section': info.get('section', ''),
            'failed_subjects': backlogs.get(sid, 0),
            'low_attendance_subjects': low_att_students.get(sid, 0),
            'subjects': student_subjects_map.get(sid, []),
        })
    backlog_list.sort(key=lambda x: (x['failed_subjects'], x['low_attendance_subjects']), reverse=True)

    # Multi-semester trend across department
    dept_all_marks = Mark.objects.filter(subject__department=dept).select_related('subject', 'student')
    if section and section != 'ALL':
        dept_all_marks = dept_all_marks.filter(student__section=section)
    sem_buckets = {}
    for m in dept_all_marks:
        sem_num = m.subject.semester
        if sem_num not in sem_buckets:
            sem_buckets[sem_num] = {'total': 0, 'pass': 0, 'gps': []}
        sem_buckets[sem_num]['total'] += 1
        if m.is_pass:
            sem_buckets[sem_num]['pass'] += 1
        if m.grade_point is not None:
            sem_buckets[sem_num]['gps'].append(m.grade_point)

    semester_trend = []
    for sem_num in sorted(sem_buckets.keys()):
        b = sem_buckets[sem_num]
        semester_trend.append({
            'semester': f'Sem {sem_num}',
            'pass_percentage': round(b['pass'] / b['total'] * 100, 2) if b['total'] else 0,
            'mean_sgpa': round(sum(b['gps']) / len(b['gps']), 2) if b['gps'] else 0,
        })

    pending_marks = Mark.objects.filter(
        subject__department=dept, publish_status__in=['DRAFT', 'VERIFIED']
    ).count()
    pending_approvals = User.objects.filter(approval_status='PENDING').count()

    return Response({
        'department': DepartmentSerializer(dept).data,
        'semester': semester,
        'section': section or 'ALL',
        'subject': subject_id or 'ALL',
        'eval_scope': eval_scope,
        'kpi': {
            'total_enrolled': total_enrolled,
            'overall_pass_percentage': overall_pass_pct,
            'mean_sgpa': mean_sgpa,
            'distinction_count': tiers['distinction'],
            'total_backlogs': len(backlogs),
            'pending_marks': pending_marks,
            'pending_approvals': pending_approvals,
            'overall_attendance_pct': overall_att_pct,
        },
        'attendance_kpi': {
            'overall_attendance_pct': overall_att_pct,
            'total_records': len(att_list),
            'eligible_count': att_eligible_cnt,
            'at_risk_count': att_risk_cnt,
            'total_daily_logs': daily_qs.count(),
        },
        'attendance_by_section': attendance_by_section,
        'attendance_by_subject': attendance_by_subject,
        'student_roster': student_roster,
        'tiers': tiers,
        'subject_analysis': subject_analysis,
        'section_comparison': section_comparison,
        'semester_trend': semester_trend,
        'toppers': toppers[:10],
        'backlog_list': backlog_list,
    })


# ─── Student: Results & SGPA/CGPA ───────────────────────────────────────────
@api_view(['GET'])
@permission_classes([IsAuthenticated, IsApproved])
def student_results(request):
    """Get semester-wise results, section/class averages, and provisional transcript data."""
    user = request.user
    if user.role != 'STUDENT':
        return Response({'error': 'Only students can access their results.'}, status=status.HTTP_403_FORBIDDEN)

    marks = Mark.objects.filter(
        student=user, publish_status='PUBLISHED'
    ).select_related('subject').order_by('subject__semester', 'subject__code')

    # Precompute aggregated class & section averages per subject without leaking individual records
    subject_ids = [m.subject_id for m in marks]
    class_avgs = dict(
        Mark.objects.filter(subject_id__in=subject_ids, publish_status='PUBLISHED')
        .values('subject_id')
        .annotate(avg_total=Avg('total'))
        .values_list('subject_id', 'avg_total')
    )
    section_avgs = dict(
        Mark.objects.filter(subject_id__in=subject_ids, publish_status='PUBLISHED', student__section=user.section)
        .values('subject_id')
        .annotate(avg_total=Avg('total'))
        .values_list('subject_id', 'avg_total')
    )

    semesters = {}
    for m in marks:
        sem = m.subject.semester
        if sem not in semesters:
            semesters[sem] = {'subjects': [], 'total_credits': 0, 'weighted_gp': 0}
        m_data = MarkSerializer(m).data
        m_data['class_average'] = round(class_avgs.get(m.subject_id) or 0, 2)
        m_data['section_average'] = round(section_avgs.get(m.subject_id) or 0, 2)
        semesters[sem]['subjects'].append(m_data)
        if m.grade_point is not None:
            semesters[sem]['total_credits'] += m.subject.credits
            semesters[sem]['weighted_gp'] += m.grade_point * m.subject.credits

    result = []
    total_all_credits = 0
    total_all_weighted = 0
    for sem in sorted(semesters.keys()):
        data = semesters[sem]
        tc = data['total_credits']
        sgpa = round(data['weighted_gp'] / tc, 2) if tc > 0 else 0
        total_all_credits += tc
        total_all_weighted += data['weighted_gp']
        running_cgpa = round(total_all_weighted / total_all_credits, 2) if total_all_credits > 0 else 0
        result.append({
            'semester': sem,
            'sgpa': sgpa,
            'cumulative_cgpa': running_cgpa,
            'subjects': data['subjects'],
            'total_credits': tc,
        })

    cgpa = round(total_all_weighted / total_all_credits, 2) if total_all_credits > 0 else 0
    unpublished_count = Mark.objects.filter(student=user).exclude(publish_status='PUBLISHED').count()

    return Response({
        'student': UserListSerializer(user).data,
        'semesters': result,
        'cgpa': cgpa,
        'total_credits': total_all_credits,
        'unpublished_count': unpublished_count,
        'generated_at': timezone.now().isoformat(),
    })


@api_view(['GET'])
@permission_classes([IsAuthenticated, IsApproved])
def student_section_leaderboard(request):
    """
    Section-level leaderboard for a student, strictly scoped to their own department & section.
    Ranks students by summing marks across all published subjects in that section (and semester).
    """
    user = request.user
    if user.role != 'STUDENT':
        return Response({'error': 'Only students can access their section leaderboard.'}, status=status.HTTP_403_FORBIDDEN)

    if not user.department_id or not user.section:
        return Response({
            'department': user.department.code if user.department else '',
            'section': user.section or '',
            'semester': user.semester,
            'my_rank': None,
            'my_total_marks': 0,
            'total_students': 0,
            'leaderboard': [],
        })

    sem_param = request.query_params.get('semester')
    if sem_param and sem_param.upper() == 'ALL':
        target_semester = None
    elif sem_param:
        try:
            target_semester = int(sem_param)
        except ValueError:
            return Response({'error': 'Invalid semester parameter.'}, status=status.HTTP_400_BAD_REQUEST)
    else:
        target_semester = user.semester

    section_students = User.objects.filter(
        role='STUDENT',
        approval_status='APPROVED',
        department_id=user.department_id,
        section=user.section.upper(),
    )
    if target_semester is not None:
        section_students = section_students.filter(semester=target_semester)
    section_students = list(section_students.order_by('usn'))

    student_ids = [s.id for s in section_students]
    marks_qs = Mark.objects.filter(
        student_id__in=student_ids,
        publish_status='PUBLISHED',
    ).select_related('subject')
    if target_semester is not None:
        marks_qs = marks_qs.filter(subject__semester=target_semester)

    agg = {
        s.id: {
            'student': s,
            'total_marks': 0.0,
            'max_marks': 0,
            'subjects_count': 0,
            'total_credits': 0,
            'weighted_gp': 0.0,
        }
        for s in section_students
    }

    for m in marks_qs:
        bucket = agg.get(m.student_id)
        if not bucket:
            continue
        mark_val = m.total if m.total is not None else ((m.total_internal or 0) + (m.external or 0))
        bucket['total_marks'] += float(mark_val or 0)
        bucket['max_marks'] += int((m.subject.max_internal or 0) + (m.subject.max_external or 0))
        bucket['subjects_count'] += 1
        if m.grade_point is not None:
            bucket['total_credits'] += m.subject.credits
            bucket['weighted_gp'] += float(m.grade_point) * m.subject.credits

    rows = []
    for item in agg.values():
        s = item['student']
        total_marks = round(item['total_marks'], 2)
        if float(total_marks).is_integer():
            total_marks = int(total_marks)
        max_marks = item['max_marks']
        pct = round((item['total_marks'] / max_marks) * 100, 2) if max_marks > 0 else 0.0
        sgpa = round(item['weighted_gp'] / item['total_credits'], 2) if item['total_credits'] > 0 else 0.0
        rows.append({
            'student_id': str(s.id),
            'usn': s.usn,
            'full_name': s.full_name,
            'section': s.section,
            'semester': s.semester,
            'subjects_count': item['subjects_count'],
            'total_marks': total_marks,
            'max_marks': max_marks,
            'percentage': pct,
            'sgpa': sgpa,
            'is_me': s.id == user.id,
        })

    rows.sort(key=lambda r: (-float(r['total_marks']), -float(r['sgpa']), r['usn']))

    prev_score = None
    prev_rank = 0
    my_entry = None
    for idx, row in enumerate(rows, start=1):
        score_key = float(row['total_marks'])
        if prev_score is not None and score_key == prev_score:
            row['rank'] = prev_rank
        else:
            row['rank'] = idx
            prev_rank = idx
            prev_score = score_key
        if row['is_me']:
            my_entry = row

    available_semesters = sorted(
        set(
            Mark.objects.filter(student_id__in=student_ids, publish_status='PUBLISHED')
            .values_list('subject__semester', flat=True)
        )
    )
    if user.semester and user.semester not in available_semesters:
        available_semesters.append(user.semester)
        available_semesters.sort()

    return Response({
        'department_code': user.department.code,
        'department_name': user.department.name,
        'section': user.section.upper(),
        'semester': target_semester if target_semester is not None else 'ALL',
        'available_semesters': available_semesters,
        'my_rank': my_entry['rank'] if my_entry else None,
        'my_total_marks': my_entry['total_marks'] if my_entry else 0,
        'total_students': len(rows),
        'top_score': rows[0]['total_marks'] if rows else 0,
        'leaderboard': rows,
    })


# ─── Student: What-If Simulator ──────────────────────────────────────────────
@api_view(['POST'])
@permission_classes([IsAuthenticated, IsApproved])
def whatif_simulator(request):
    """Simulate target marks/grades for upcoming exams."""
    user = request.user
    if user.role != 'STUDENT':
        return Response({'error': 'Only students can use the simulator.'}, status=status.HTTP_403_FORBIDDEN)

    simulations = request.data.get('simulations', [])
    if not simulations:
        return Response({'error': 'No simulation data.'}, status=status.HTTP_400_BAD_REQUEST)

    existing_marks = Mark.objects.filter(
        student=user, publish_status='PUBLISHED'
    ).select_related('subject')

    total_credits = 0
    total_weighted = 0
    for m in existing_marks:
        if m.grade_point is not None:
            total_credits += m.subject.credits
            total_weighted += m.grade_point * m.subject.credits

    sim_results = []
    sim_credits = 0
    sim_weighted = 0

    for sim in simulations:
        try:
            subject = Subject.objects.get(id=sim['subject_id'])
        except Subject.DoesNotExist:
            continue

        temp_mark = Mark(student=user, subject=subject)
        for field in ['ia1', 'ia2', 'ia3', 'assignment', 'project', 'lab', 'practical', 'external']:
            if field in sim:
                setattr(temp_mark, field, sim[field])
        temp_mark.max_external = sim.get('max_external', subject.max_external)
        temp_mark.compute_total_and_grade()

        sim_results.append({
            'subject_code': subject.code,
            'subject_name': subject.name,
            'credits': subject.credits,
            'total': temp_mark.total,
            'grade': temp_mark.grade,
            'grade_point': temp_mark.grade_point,
            'is_pass': temp_mark.is_pass,
        })

        if temp_mark.grade_point is not None:
            sim_credits += subject.credits
            sim_weighted += temp_mark.grade_point * subject.credits

    proj_sgpa = round(sim_weighted / sim_credits, 2) if sim_credits > 0 else 0
    proj_cgpa = round((total_weighted + sim_weighted) / (total_credits + sim_credits), 2) if (total_credits + sim_credits) > 0 else 0

    return Response({
        'simulations': sim_results,
        'projected_sgpa': proj_sgpa,
        'projected_cgpa': proj_cgpa,
        'current_cgpa': round(total_weighted / total_credits, 2) if total_credits > 0 else 0,
    })


# ─── Student: AI Academic Assistant ──────────────────────────────────────────
@api_view(['POST'])
@permission_classes([IsAuthenticated, IsApproved])
def ai_assistant(request):
    """Privacy-safe AI assistant scoped strictly to the student's own academic records."""
    user = request.user
    if user.role != 'STUDENT':
        return Response({'error': 'Only students can use the AI assistant.'}, status=status.HTTP_403_FORBIDDEN)

    question = request.data.get('question', '').strip()
    if not question:
        return Response({'error': 'Question is required.'}, status=status.HTTP_400_BAD_REQUEST)

    marks = Mark.objects.filter(student=user, publish_status='PUBLISHED').select_related('subject')
    attendance = AttendanceRecord.objects.filter(student=user).select_related('subject')

    context_parts = [f"Student: {user.full_name} (USN: {user.usn})"]
    context_parts.append(f"Department: {user.department.name if user.department else 'N/A'}")
    context_parts.append(f"Semester: {user.semester}, Section: {user.section}")

    context_parts.append("\n--- Academic Records ---")
    for m in marks:
        context_parts.append(
            f"{m.subject.code} ({m.subject.name}): "
            f"IA1={m.ia1}, IA2={m.ia2}, IA3={m.ia3}, CIE={m.total_internal}, "
            f"Ext={m.external}, Total={m.total}, Grade={m.grade}, Pass={m.is_pass}"
        )

    context_parts.append("\n--- Attendance ---")
    for a in attendance:
        context_parts.append(f"{a.subject.code}: {a.attended_classes}/{a.total_classes} ({a.percentage}%)")

    context = "\n".join(context_parts)

    from django.conf import settings
    if settings.GEMINI_API_KEY:
        answer = _gemini_answer(question, context, settings.GEMINI_API_KEY)
    else:
        answer = _local_smart_answer(question, context, marks, attendance)

    return Response({'question': question, 'answer': answer})


def _gemini_answer(question, context, api_key):
    try:
        import urllib.request
        prompt = (
            "You are an academic assistant for a college student. "
            "Answer questions ONLY based on the provided academic data. "
            "Be helpful, specific, and concise.\n\n"
            f"Student Data:\n{context}\n\n"
            f"Question: {question}"
        )
        body = json.dumps({"contents": [{"parts": [{"text": prompt}]}]}).encode()
        req = urllib.request.Request(
            f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key={api_key}",
            data=body,
            headers={"Content-Type": "application/json"},
            method="POST"
        )
        with urllib.request.urlopen(req, timeout=15) as resp:
            data = json.loads(resp.read())
            return data['candidates'][0]['content']['parts'][0]['text']
    except Exception as e:
        return _local_smart_answer(question, "", None, None, error=str(e))


def _local_smart_answer(question, context, marks=None, attendance=None, error=None):
    """Zero-cost local fallback parser for common academic questions."""
    q = question.lower()
    parts = []

    if error:
        parts.append(f"(AI service unavailable: {error}. Using local analysis.)\n")

    if marks:
        marks_list = list(marks)
        for m in marks_list:
            if m.subject.code.lower() in q or m.subject.name.lower() in q:
                parts.append(
                    f"{m.subject.code} ({m.subject.name}): CIE={m.total_internal}, "
                    f"External={m.external}, Total={m.total}, Grade={m.grade} ({'Pass' if m.is_pass else 'Fail'})."
                )

        if any(kw in q for kw in ['sgpa', 'cgpa', 'gpa', 'grade point']):
            total_credits = sum(m.subject.credits for m in marks_list if m.grade_point)
            weighted = sum(m.grade_point * m.subject.credits for m in marks_list if m.grade_point)
            cgpa = round(weighted / total_credits, 2) if total_credits > 0 else 0
            parts.append(f"Your current CGPA is {cgpa} across {total_credits} credits.")

        if any(kw in q for kw in ['best', 'highest', 'top', 'strongest']):
            best = max(marks_list, key=lambda m: m.total or 0)
            parts.append(f"Your highest score is in {best.subject.name}: {best.total} ({best.grade}).")

        if any(kw in q for kw in ['weak', 'lowest', 'worst', 'improve']):
            worst = min(marks_list, key=lambda m: m.total or 0)
            parts.append(f"Your lowest score is in {worst.subject.name}: {worst.total} ({worst.grade}). Focus on improving here.")

        if any(kw in q for kw in ['fail', 'backlog', 'failed']):
            failed = [m for m in marks_list if not m.is_pass]
            if failed:
                names = ', '.join(m.subject.name for m in failed)
                parts.append(f"You have backlogs in: {names}.")
            else:
                parts.append("You have no backlogs. All subjects passed!")

        if any(kw in q for kw in ['pass', 'passing', 'cleared']):
            passed = [m for m in marks_list if m.is_pass]
            parts.append(f"You have passed {len(passed)} out of {len(marks_list)} subjects.")

    if attendance:
        att_list = list(attendance)
        if any(kw in q for kw in ['attendance', 'absent', 'present', 'eligible']):
            for a in att_list:
                status_msg = "Eligible (>=75%)" if a.percentage >= 75 else "At Risk (<75%)"
                parts.append(f"{a.subject.code}: {a.percentage}% ({a.attended_classes}/{a.total_classes}) — {status_msg}")

    if not parts:
        parts.append(
            "I can help you with questions about your SGPA/CGPA, grades, "
            "attendance, backlogs, specific subject codes, strongest/weakest subjects, and eligibility."
        )

    return "\n".join(parts)


def _visible_events_for_user(user):
    """Return active Event queryset visible to the given user based on role & targeting."""
    qs = Event.objects.filter(is_active=True).select_related('created_by', 'department')
    if user.role == 'DEVELOPER':
        return qs
    if user.role == 'ADMIN':
        return qs.filter(
            Q(visible_to_admins=True) | Q(created_by__role__in=['ADMIN', 'DEVELOPER'])
        )
    if user.role == 'TEACHER':
        qs = qs.filter(Q(visible_to_teachers=True) | Q(created_by=user))
        if user.department_id:
            qs = qs.filter(Q(department__isnull=True) | Q(department_id=user.department_id) | Q(created_by=user))
        return qs
    # STUDENT
    qs = qs.filter(visible_to_students=True)
    if user.department_id:
        qs = qs.filter(Q(department__isnull=True) | Q(department_id=user.department_id))
    else:
        qs = qs.filter(department__isnull=True)
    if user.semester:
        qs = qs.filter(Q(target_semester__isnull=True) | Q(target_semester=user.semester))
    else:
        qs = qs.filter(target_semester__isnull=True)
    if user.section:
        qs = qs.filter(Q(target_section='') | Q(target_section=user.section.upper()))
    else:
        qs = qs.filter(target_section='')
    return qs


class EventViewSet(viewsets.ModelViewSet):
    serializer_class = EventSerializer

    def get_permissions(self):
        if self.action in ['create', 'update', 'partial_update', 'destroy']:
            return [IsTeacherOrAdmin()]
        return [IsAuthenticated(), IsApproved()]

    def get_queryset(self):
        qs = _visible_events_for_user(self.request.user)
        category = self.request.query_params.get('category')
        if category and category != 'ALL':
            qs = qs.filter(category=category.upper())
        scope = self.request.query_params.get('scope')
        today = timezone.localdate()
        if scope == 'upcoming':
            qs = qs.filter(event_date__gte=today)
        elif scope == 'past':
            qs = qs.filter(event_date__lt=today)
        return qs

    def perform_create(self, serializer):
        event = serializer.save(created_by=self.request.user)
        SystemLog.objects.create(
            level='INFO',
            action='EVENT_CREATED',
            details=f'{self.request.user.role} created event "{event.title}" ({serializer.data.get("audience_label", "")})',
            user=self.request.user,
        )

    def perform_update(self, serializer):
        instance = self.get_object()
        if self.request.user.role == 'TEACHER' and instance.created_by_id != self.request.user.id:
            raise PermissionDenied('Teachers can only edit events they created.')
        event = serializer.save()
        SystemLog.objects.create(
            level='INFO',
            action='EVENT_UPDATED',
            details=f'{self.request.user.role} updated event "{event.title}" ({serializer.data.get("audience_label", "")})',
            user=self.request.user,
        )

    def perform_destroy(self, instance):
        if self.request.user.role == 'TEACHER' and instance.created_by_id != self.request.user.id:
            raise PermissionDenied('Teachers can only delete events they created.')
        SystemLog.objects.create(
            level='INFO',
            action='EVENT_DELETED',
            details=f'{self.request.user.role} deleted event "{instance.title}"',
            user=self.request.user,
        )
        instance.delete()


# ─── Course End Survey ViewSet ────────────────────────────────────────────────
def _student_eligible_for_survey_qs(user):
    sec = (user.section or '').upper()
    qs = CourseEndSurvey.objects.select_related('subject', 'subject__department', 'created_by').filter(
        Q(subject__department_id=user.department_id, subject__semester=user.semester)
        | Q(subject__marks__student=user)
        | Q(subject__attendance_records__student=user)
    )
    if sec:
        qs = qs.filter(Q(target_section='ALL') | Q(target_section='') | Q(target_section=sec))
    else:
        qs = qs.filter(Q(target_section='ALL') | Q(target_section=''))
    return qs.distinct()


class CourseEndSurveyViewSet(viewsets.ModelViewSet):
    serializer_class = CourseEndSurveySerializer

    def get_permissions(self):
        if self.action in ['create', 'update', 'partial_update', 'destroy']:
            return [IsTeacher()]
        if self.action == 'responses':
            return [IsTeacherOrAdmin()]
        return [IsAuthenticated(), IsApproved()]

    def get_queryset(self):
        user = self.request.user
        qs = CourseEndSurvey.objects.select_related('subject', 'subject__department', 'created_by').all()

        if user.role == 'TEACHER':
            qs = qs.filter(created_by=user)
        elif user.role == 'STUDENT':
            qs = _student_eligible_for_survey_qs(user).filter(
                Q(is_active=True) | Q(responses__student=user)
            ).distinct()
        else:
            # ADMIN / DEVELOPER see all surveys
            dept = self.request.query_params.get('department')
            sem = self.request.query_params.get('semester')
            if dept:
                qs = qs.filter(subject__department_id=dept)
            if sem:
                qs = qs.filter(subject__semester=sem)

        subject = self.request.query_params.get('subject')
        section = (self.request.query_params.get('section') or '').upper()
        if subject:
            qs = qs.filter(subject_id=subject)
        if section and section != 'ALL':
            qs = qs.filter(Q(target_section=section) | Q(target_section='ALL'))
        return qs

    def perform_create(self, serializer):
        survey = serializer.save(created_by=self.request.user)
        SystemLog.objects.create(
            level='INFO',
            action='SURVEY_CREATED',
            details=f'{self.request.user.usn} created course end survey "{survey.title}" ({survey.subject.code})',
            user=self.request.user,
        )

    def perform_update(self, serializer):
        instance = self.get_object()
        if instance.created_by_id != self.request.user.id:
            raise PermissionDenied('You can only edit surveys you created.')
        survey = serializer.save()
        SystemLog.objects.create(
            level='INFO',
            action='SURVEY_UPDATED',
            details=f'{self.request.user.usn} updated course end survey "{survey.title}"',
            user=self.request.user,
        )

    def perform_destroy(self, instance):
        if instance.created_by_id != self.request.user.id:
            raise PermissionDenied('You can only delete surveys you created.')
        SystemLog.objects.create(
            level='INFO',
            action='SURVEY_DELETED',
            details=f'{self.request.user.usn} deleted course end survey "{instance.title}"',
            user=self.request.user,
        )
        instance.delete()

    @action(detail=True, methods=['post'], permission_classes=[IsAuthenticated, IsApproved])
    def submit(self, request, pk=None):
        """Allow an eligible student to submit their responses to this Course End Survey."""
        if request.user.role != 'STUDENT':
            return Response(
                {'error': 'Only students can attend and submit Course End Surveys.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        survey = CourseEndSurvey.objects.select_related('subject').filter(id=pk).first()
        if not survey:
            return Response({'error': 'Survey not found.'}, status=status.HTTP_404_NOT_FOUND)
        if not survey.is_active:
            return Response({'error': 'This survey is currently closed.'}, status=status.HTTP_400_BAD_REQUEST)

        if not _student_eligible_for_survey_qs(request.user).filter(id=survey.id).exists():
            return Response(
                {'error': 'You are not eligible for this survey (subject/section mismatch).'},
                status=status.HTTP_403_FORBIDDEN,
            )

        if CourseEndSurveyResponse.objects.filter(survey=survey, student=request.user).exists():
            return Response(
                {'error': 'You have already submitted your response for this survey.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        answers = request.data.get('answers')
        if not isinstance(answers, dict):
            return Response({'error': 'answers must be an object mapping question id to selected option.'}, status=status.HTTP_400_BAD_REQUEST)

        cleaned_answers = {}
        for q in (survey.questions or []):
            qid = q.get('id')
            allowed = q.get('options', [])
            chosen = answers.get(qid)
            if not chosen or chosen not in allowed:
                return Response(
                    {'error': f'Please select a valid option for question "{q.get("text", qid)}".'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            cleaned_answers[qid] = chosen

        comments = (request.data.get('comments') or '').strip()
        resp = CourseEndSurveyResponse.objects.create(
            survey=survey,
            student=request.user,
            answers=cleaned_answers,
            comments=comments,
        )
        return Response(CourseEndSurveyResponseSerializer(resp).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['get'], permission_classes=[IsTeacherOrAdmin])
    def responses(self, request, pk=None):
        """Return individual student responses & comments for Teacher (owner) or Admin/Developer."""
        survey = CourseEndSurvey.objects.filter(id=pk).first()
        if not survey:
            return Response({'error': 'Survey not found.'}, status=status.HTTP_404_NOT_FOUND)
        if request.user.role == 'TEACHER' and survey.created_by_id != request.user.id:
            raise PermissionDenied('You can only view responses for surveys you created.')
        qs = survey.responses.select_related('student').all()
        return Response(CourseEndSurveyResponseSerializer(qs, many=True).data)


# ─── Elective Selection ViewSet ───────────────────────────────────────────────
class ElectiveGroupViewSet(viewsets.ModelViewSet):
    serializer_class = ElectiveGroupSerializer

    def get_permissions(self):
        if self.action in ('create', 'update', 'partial_update', 'destroy', 'rosters'):
            return [IsTeacherOrAdmin()]
        return [IsAuthenticated(), IsApproved()]

    def get_queryset(self):
        user = self.request.user
        qs = ElectiveGroup.objects.select_related('department', 'created_by').prefetch_related('options__subject').all()
        if user.role == 'STUDENT':
            qs = qs.filter(semester=user.semester).filter(
                Q(department_id=user.department_id) | Q(department__isnull=True)
            ).filter(
                Q(is_open=True) | Q(selections__student=user)
            ).distinct()
        elif user.role == 'TEACHER' and user.department_id:
            qs = qs.filter(Q(department_id=user.department_id) | Q(department__isnull=True) | Q(created_by=user)).distinct()
        else:
            dept = self.request.query_params.get('department')
            sem = self.request.query_params.get('semester')
            if dept:
                qs = qs.filter(department_id=dept)
            if sem:
                qs = qs.filter(semester=sem)
        return qs

    def perform_create(self, serializer):
        group = serializer.save(created_by=self.request.user)
        SystemLog.objects.create(
            level='INFO',
            action='ELECTIVE_GROUP_CREATED',
            details=f'{self.request.user.usn} created elective group "{group.title}" (Sem {group.semester})',
            user=self.request.user,
        )

    def perform_update(self, serializer):
        instance = self.get_object()
        if self.request.user.role == 'TEACHER' and instance.created_by_id != self.request.user.id:
            raise PermissionDenied('Teachers can only edit elective windows they created.')
        serializer.save()

    def perform_destroy(self, instance):
        if self.request.user.role == 'TEACHER' and instance.created_by_id != self.request.user.id:
            raise PermissionDenied('Teachers can only delete elective windows they created.')
        instance.delete()

    @action(detail=True, methods=['post'], permission_classes=[IsAuthenticated, IsApproved])
    def select(self, request, pk=None):
        """Allow an eligible student to select/switch an elective option within its seat limit."""
        if request.user.role != 'STUDENT':
            return Response({'error': 'Only students can select electives.'}, status=status.HTTP_403_FORBIDDEN)

        option_id = request.data.get('option_id')
        if not option_id:
            return Response({'error': 'option_id is required.'}, status=status.HTTP_400_BAD_REQUEST)

        with transaction.atomic():
            option = (
                ElectiveOption.objects.select_for_update()
                .select_related('group', 'subject')
                .filter(id=option_id, group_id=pk)
                .first()
            )
            if not option:
                return Response({'error': 'Elective option not found for this group.'}, status=status.HTTP_404_NOT_FOUND)

            group = option.group
            if not group.is_open:
                return Response({'error': 'Elective selection window is currently closed.'}, status=status.HTTP_400_BAD_REQUEST)

            if request.user.semester != group.semester:
                return Response({'error': f'This elective window is for Semester {group.semester}.'}, status=status.HTTP_403_FORBIDDEN)
            if group.department_id and request.user.department_id != group.department_id:
                return Response({'error': 'This elective is restricted to another department.'}, status=status.HTTP_403_FORBIDDEN)

            existing = ElectiveSelection.objects.filter(group=group, student=request.user).first()
            if existing and str(existing.option_id) == str(option.id):
                return Response(ElectiveGroupSerializer(group, context={'request': request}).data)

            seats_taken = ElectiveSelection.objects.filter(option=option).count()
            if seats_taken >= option.seat_limit:
                return Response(
                    {'error': f'Seat limit ({option.seat_limit}) reached for {option.subject.code} – {option.subject.name}.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            ElectiveSelection.objects.update_or_create(
                group=group,
                student=request.user,
                defaults={'option': option},
            )

        return Response(ElectiveGroupSerializer(group, context={'request': request}).data)

    @action(detail=True, methods=['get'], permission_classes=[IsTeacherOrAdmin])
    def rosters(self, request, pk=None):
        """Return student selection roster for an elective group."""
        group = ElectiveGroup.objects.filter(id=pk).first()
        if not group:
            return Response({'error': 'Elective group not found.'}, status=status.HTTP_404_NOT_FOUND)
        qs = group.selections.select_related('student', 'student__department', 'option__subject').order_by('option__subject__code', 'student__usn')
        return Response(ElectiveSelectionSerializer(qs, many=True).data)


# ─── SEE Exam Timetable & Hall Ticket ViewSet ────────────────────────────────
def _evaluate_hall_ticket(student, session):
    """Evaluate attendance + CIE eligibility for all session subjects relevant to student."""
    _, _, _, _, min_att_pct, min_cie_pct = _get_cutoffs()
    entries = list(
        session.timetable.select_related('subject', 'subject__department')
        .filter(subject__department_id=student.department_id, subject__semester=student.semester)
        .order_by('exam_date', 'start_time', 'subject__code')
    )
    if not entries:
        return {
            'eligible': False,
            'blocked_reason': 'No exam timetable entries published for your department and semester in this session.',
            'min_attendance_threshold': min_att_pct,
            'min_cie_threshold': min_cie_pct,
            'subject_checks': [],
        }

    att_map = {
        a.subject_id: a
        for a in AttendanceRecord.objects.filter(student=student, subject_id__in=[e.subject_id for e in entries])
    }
    mark_map = {
        m.subject_id: m
        for m in Mark.objects.filter(student=student, subject_id__in=[e.subject_id for e in entries])
    }

    subject_checks = []
    deficiencies = []
    for entry in entries:
        subj = entry.subject
        att = att_map.get(subj.id)
        att_pct = round(att.percentage, 1) if (att and att.total_classes > 0) else 0.0
        att_ok = att_pct >= min_att_pct

        mark = mark_map.get(subj.id)
        cie_score = float(mark.total_internal) if (mark and mark.total_internal is not None) else 0.0
        cie_max = float(subj.max_internal or 50)
        cie_pct = round((cie_score / cie_max) * 100, 1) if cie_max > 0 else 0.0
        cie_ok = cie_pct >= min_cie_pct

        sub_ok = att_ok and cie_ok
        if not att_ok:
            deficiencies.append(f'{subj.code}: Attendance {att_pct}% < {min_att_pct}%')
        if not cie_ok:
            deficiencies.append(f'{subj.code}: CIE {cie_pct}% < {min_cie_pct}%')

        subject_checks.append({
            'entry_id': str(entry.id),
            'subject_id': str(subj.id),
            'subject_code': subj.code,
            'subject_name': subj.name,
            'exam_date': entry.exam_date.isoformat(),
            'start_time': entry.start_time,
            'end_time': entry.end_time,
            'default_room': entry.default_room,
            'attendance_pct': att_pct,
            'attendance_ok': att_ok,
            'cie_score': cie_score,
            'cie_max': cie_max,
            'cie_pct': cie_pct,
            'cie_ok': cie_ok,
            'subject_eligible': sub_ok,
        })

    eligible = len(deficiencies) == 0
    return {
        'eligible': eligible,
        'blocked_reason': '' if eligible else 'Hall Ticket locked due to unmet Attendance or CIE eligibility cutoffs.',
        'deficiencies': deficiencies,
        'min_attendance_threshold': min_att_pct,
        'min_cie_threshold': min_cie_pct,
        'subject_checks': subject_checks,
    }


def _extract_origin_from_request(request):
    """Return a non-local origin (e.g. tunnel/production/LAN IP); omit 127.0.0.1/localhost so QR never encodes unreachable local links."""
    if not request:
        return ''
    from urllib.parse import urlsplit
    raw = (request.headers.get('Origin') or '').strip().rstrip('/')
    if not raw:
        referer = (request.headers.get('Referer') or '').strip()
        if referer:
            parts = urlsplit(referer)
            if parts.scheme and parts.netloc:
                raw = f'{parts.scheme}://{parts.netloc}'
    if not raw:
        return ''
    parts = urlsplit(raw)
    if parts.hostname in ('127.0.0.1', 'localhost'):
        return ''
    return raw


def _build_hall_ticket_payload(student, session, request=None):
    eval_data = _evaluate_hall_ticket(student, session)
    seat = ExamSeatAllotment.objects.filter(session=session, student=student).first()

    payload = {
        'session': {
            'id': str(session.id),
            'title': session.title,
            'academic_year': session.academic_year,
            'instructions': session.instructions,
            'semester': session.semester,
            'department_code': session.department.code if session.department else '',
            'timetable_attachment_url': _public_media_url(session.timetable_attachment),
            'timetable_attachment_name': session.timetable_attachment_name,
            'timetable_attachment_type': session.timetable_attachment_type,
        },
        'student': {
            'id': str(student.id),
            'usn': student.usn,
            'full_name': student.full_name,
            'department_code': student.department.code if student.department else '',
            'department_name': student.department.name if student.department else '',
            'semester': student.semester,
            'section': student.section,
        },
        **eval_data,
        'room_number': seat.room_number if seat else None,
        'seat_number': seat.seat_number if seat else None,
        'verification_token': None,
        'verify_url': None,
        'qr_svg': None,
        'uploaded_hall_ticket_url': _public_media_url(seat.uploaded_hall_ticket) if seat else '',
        'uploaded_hall_ticket_name': seat.uploaded_hall_ticket_name if seat else '',
        'uploaded_hall_ticket_type': seat.uploaded_hall_ticket_type if seat else '',
        'verification_status': seat.verification_status if seat else 'NOT_UPLOADED',
        'verified_by_name': seat.verified_by.full_name if (seat and seat.verified_by) else '',
        'verified_at': seat.verified_at.isoformat() if (seat and seat.verified_at) else None,
        'verification_remarks': seat.verification_remarks if seat else '',
    }

    if eval_data['eligible']:
        if not seat:
            default_room = next((s['default_room'] for s in eval_data['subject_checks'] if s['default_room']), 'Main Exam Block')
            seat = ExamSeatAllotment.objects.create(
                session=session,
                student=student,
                room_number=default_room,
                seat_number=f'{student.section or "X"}-{student.usn[-3:]}',
            )
        payload['room_number'] = seat.room_number
        payload['seat_number'] = seat.seat_number
        payload['verification_token'] = str(seat.verification_token)
        origin = _extract_origin_from_request(request)
        candidate_url = f'{origin}/ht/{seat.verification_token}' if origin else ''
        payload['verify_url'] = candidate_url or f'/ht/{seat.verification_token}'
        if candidate_url and len(candidate_url.encode('utf-8')) <= 134:
            qr_text = candidate_url
        else:
            short_name = (student.full_name or '')[:22]
            short_exam = (session.title or '')[:24]
            qr_text = (
                f'DBIT VERIFIED\n'
                f'USN:{student.usn}\n'
                f'Name:{short_name}\n'
                f'Seat:{seat.room_number}/{seat.seat_number}\n'
                f'Exam:{short_exam}\n'
                f'ID:{seat.verification_token}'
            )
            if len(qr_text.encode('utf-8')) > 134:
                qr_text = f'DBIT|HT|{seat.verification_token}|{student.usn}'
        payload['qr_svg'] = generate_qr_svg(qr_text)

    return payload


class ExamSessionViewSet(viewsets.ModelViewSet):
    serializer_class = ExamSessionSerializer
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get_permissions(self):
        if self.action in ('create', 'update', 'partial_update', 'destroy', 'add_timetable', 'delete_timetable', 'allot_seat', 'auto_allot_seats', 'seats'):
            return [IsTeacherOrAdmin()]
        return [IsAuthenticated(), IsApproved()]

    def get_queryset(self):
        user = self.request.user
        qs = ExamSession.objects.select_related('department', 'created_by').prefetch_related('timetable__subject__department').all()
        if user.role == 'STUDENT':
            qs = qs.filter(is_published=True).filter(
                Q(department_id=user.department_id) | Q(department__isnull=True)
            ).filter(
                Q(semester=user.semester) | Q(semester__isnull=True)
            )
        elif user.role == 'TEACHER' and user.department_id:
            qs = qs.filter(Q(department_id=user.department_id) | Q(department__isnull=True) | Q(created_by=user)).distinct()
        else:
            dept = self.request.query_params.get('department')
            sem = self.request.query_params.get('semester')
            if dept:
                qs = qs.filter(department_id=dept)
            if sem:
                qs = qs.filter(semester=sem)
        return qs

    def perform_create(self, serializer):
        sess = serializer.save(created_by=self.request.user)
        SystemLog.objects.create(
            level='INFO',
            action='EXAM_SESSION_CREATED',
            details=f'{self.request.user.usn} created exam session "{sess.title}"',
            user=self.request.user,
        )

    def perform_update(self, serializer):
        instance = self.get_object()
        if self.request.user.role == 'TEACHER' and instance.created_by_id != self.request.user.id:
            raise PermissionDenied('Teachers can only edit exam sessions they created.')
        serializer.save()

    def perform_destroy(self, instance):
        if self.request.user.role == 'TEACHER' and instance.created_by_id != self.request.user.id:
            raise PermissionDenied('Teachers can only delete exam sessions they created.')
        instance.delete()

    @action(detail=True, methods=['post'], permission_classes=[IsTeacherOrAdmin])
    def add_timetable(self, request, pk=None):
        """Add or update a subject exam date/time slot in this session."""
        session = self.get_object()
        if request.user.role == 'TEACHER' and session.created_by_id != request.user.id:
            raise PermissionDenied('Teachers can only edit timetable for exam sessions they created.')
        subject_id = request.data.get('subject')
        exam_date = parse_date(request.data.get('exam_date') or '')
        start_time = (request.data.get('start_time') or '09:30 AM').strip()
        end_time = (request.data.get('end_time') or '12:30 PM').strip()
        default_room = (request.data.get('default_room') or '').strip()

        if not subject_id or not exam_date:
            return Response({'error': 'subject and valid exam_date (YYYY-MM-DD) are required.'}, status=status.HTTP_400_BAD_REQUEST)
        subj = Subject.objects.filter(id=subject_id).first()
        if not subj:
            return Response({'error': 'Subject not found.'}, status=status.HTTP_404_NOT_FOUND)

        entry, _ = ExamTimetableEntry.objects.update_or_create(
            session=session,
            subject=subj,
            defaults={
                'exam_date': exam_date,
                'start_time': start_time,
                'end_time': end_time,
                'default_room': default_room,
            },
        )
        return Response(ExamTimetableEntrySerializer(entry).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['delete'], url_path='timetable/(?P<entry_id>[^/.]+)', permission_classes=[IsTeacherOrAdmin])
    def delete_timetable(self, request, pk=None, entry_id=None):
        session = self.get_object()
        if request.user.role == 'TEACHER' and session.created_by_id != request.user.id:
            raise PermissionDenied('Teachers can only modify exam sessions they created.')
        entry = ExamTimetableEntry.objects.filter(id=entry_id, session=session).first()
        if not entry:
            return Response({'error': 'Timetable entry not found.'}, status=status.HTTP_404_NOT_FOUND)
        entry.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=['post'], permission_classes=[IsTeacherOrAdmin])
    def allot_seat(self, request, pk=None):
        """Manually assign/update room & seat number for a student in this session."""
        session = self.get_object()
        if request.user.role == 'TEACHER' and session.created_by_id != request.user.id:
            raise PermissionDenied('Teachers can only allot seats for exam sessions they created.')
        student_id = request.data.get('student_id')
        room_number = (request.data.get('room_number') or '').strip()
        seat_number = (request.data.get('seat_number') or '').strip()
        if not student_id or not room_number or not seat_number:
            return Response({'error': 'student_id, room_number, and seat_number are required.'}, status=status.HTTP_400_BAD_REQUEST)
        student = User.objects.filter(id=student_id, role='STUDENT').first()
        if not student:
            return Response({'error': 'Student not found.'}, status=status.HTTP_404_NOT_FOUND)
        seat, _ = ExamSeatAllotment.objects.update_or_create(
            session=session, student=student,
            defaults={'room_number': room_number, 'seat_number': seat_number},
        )
        return Response(ExamSeatAllotmentSerializer(seat).data)

    @action(detail=True, methods=['post'], permission_classes=[IsTeacherOrAdmin])
    def auto_allot_seats(self, request, pk=None):
        """Auto-assign sequential rooms and seats to all approved students matching the session."""
        session = self.get_object()
        if request.user.role == 'TEACHER' and session.created_by_id != request.user.id:
            raise PermissionDenied('Teachers can only allot seats for exam sessions they created.')
        room_prefix = (request.data.get('room_prefix') or 'LH-').strip()
        try:
            start_room = int(request.data.get('start_room', 101))
            seats_per_room = max(1, int(request.data.get('seats_per_room', 30)))
        except (TypeError, ValueError):
            return Response({'error': 'start_room and seats_per_room must be integers.'}, status=status.HTTP_400_BAD_REQUEST)
        section = (request.data.get('section') or 'ALL').upper()

        students_qs = User.objects.filter(role='STUDENT', approval_status='APPROVED').order_by('usn')
        if session.department_id:
            students_qs = students_qs.filter(department_id=session.department_id)
        if session.semester:
            students_qs = students_qs.filter(semester=session.semester)
        if section and section != 'ALL':
            students_qs = students_qs.filter(section=section)

        allotted = []
        with transaction.atomic():
            for idx, stu in enumerate(students_qs):
                room_idx = idx // seats_per_room
                seat_idx = (idx % seats_per_room) + 1
                room_label = f'{room_prefix}{start_room + room_idx}'
                seat_label = f'S-{seat_idx:02d}'
                seat, _ = ExamSeatAllotment.objects.update_or_create(
                    session=session, student=stu,
                    defaults={'room_number': room_label, 'seat_number': seat_label},
                )
                allotted.append(seat)

        return Response({
            'allotted_count': len(allotted),
            'seats': ExamSeatAllotmentSerializer(allotted, many=True).data,
        })

    @action(detail=True, methods=['get'], permission_classes=[IsTeacherOrAdmin])
    def seats(self, request, pk=None):
        session = self.get_object()
        qs = session.seat_allotments.select_related('student', 'student__department').order_by('room_number', 'seat_number', 'student__usn')
        return Response(ExamSeatAllotmentSerializer(qs, many=True).data)

    @action(detail=True, methods=['get'], permission_classes=[IsAuthenticated, IsApproved])
    def hall_ticket(self, request, pk=None):
        """Return printable Hall Ticket + QR code if student satisfies attendance & CIE cutoffs."""
        session = self.get_object()
        if request.user.role == 'STUDENT':
            student = request.user
        else:
            student_id = request.query_params.get('student_id')
            if not student_id:
                return Response({'error': 'student_id query parameter is required.'}, status=status.HTTP_400_BAD_REQUEST)
            student = User.objects.filter(id=student_id, role='STUDENT').first()
            if not student:
                return Response({'error': 'Student not found.'}, status=status.HTTP_404_NOT_FOUND)

        return Response(_build_hall_ticket_payload(student, session, request=request))

    @action(detail=True, methods=['post'], permission_classes=[IsAuthenticated, IsApproved], parser_classes=[MultiPartParser, FormParser])
    def upload_hall_ticket(self, request, pk=None):
        """Allow student (or Teacher/Admin for a student) to upload a PDF or JPG Hall Ticket for verification."""
        session = self.get_object()
        uploaded = request.FILES.get('file')
        if not uploaded:
            return Response({'error': 'Please attach a PDF or JPG Hall Ticket file.'}, status=status.HTTP_400_BAD_REQUEST)

        fname = (uploaded.name or '').lower()
        if not any(fname.endswith(ext) for ext in ('.pdf', '.jpg', '.jpeg', '.png', '.webp')):
            return Response({'error': 'Only PDF, JPG, JPEG, PNG, or WEBP files are allowed.'}, status=status.HTTP_400_BAD_REQUEST)
        if uploaded.size > 10 * 1024 * 1024:
            return Response({'error': 'File size must not exceed 10 MB.'}, status=status.HTTP_400_BAD_REQUEST)

        if request.user.role == 'STUDENT':
            student = request.user
        else:
            student_id = request.data.get('student_id')
            student = User.objects.filter(id=student_id, role='STUDENT').first() if student_id else None
            if not student:
                return Response({'error': 'Valid student_id is required.'}, status=status.HTTP_400_BAD_REQUEST)

        seat, _ = ExamSeatAllotment.objects.get_or_create(
            session=session,
            student=student,
            defaults={
                'room_number': 'Pending Allotment',
                'seat_number': f'{student.section or "X"}-{student.usn[-3:]}',
            },
        )
        seat.uploaded_hall_ticket = uploaded
        seat.uploaded_hall_ticket_name = uploaded.name
        seat.uploaded_hall_ticket_type = 'PDF' if fname.endswith('.pdf') else 'IMAGE'
        seat.verification_status = 'PENDING'
        seat.verified_by = None
        seat.verified_at = None
        seat.verification_remarks = ''
        seat.save()

        SystemLog.objects.create(
            level='INFO',
            action='HALL_TICKET_UPLOADED',
            details=f'{student.usn} Hall Ticket uploaded ({uploaded.name}) for session "{session.title}"',
            user=request.user,
        )
        return Response(ExamSeatAllotmentSerializer(seat).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['post'], permission_classes=[IsTeacherOrAdmin])
    def verify_uploaded_ticket(self, request, pk=None):
        """Teacher or Admin verifies or rejects a student-uploaded JPG/PDF Hall Ticket."""
        session = self.get_object()
        seat_id = request.data.get('seat_id')
        action_type = (request.data.get('action') or '').upper()
        remarks = (request.data.get('remarks') or '').strip()

        if action_type not in ('VERIFY', 'REJECT'):
            return Response({'error': 'action must be VERIFY or REJECT.'}, status=status.HTTP_400_BAD_REQUEST)
        seat = ExamSeatAllotment.objects.filter(id=seat_id, session=session).select_related('student').first()
        if not seat:
            return Response({'error': 'Seat / Hall Ticket record not found.'}, status=status.HTTP_404_NOT_FOUND)
        if not seat.uploaded_hall_ticket:
            return Response({'error': 'No uploaded Hall Ticket file found for this student.'}, status=status.HTTP_400_BAD_REQUEST)

        seat.verification_status = 'VERIFIED' if action_type == 'VERIFY' else 'REJECTED'
        seat.verified_by = request.user
        seat.verified_at = timezone.now()
        seat.verification_remarks = remarks
        seat.save()

        SystemLog.objects.create(
            level='INFO',
            action=f'HALL_TICKET_{seat.verification_status}',
            details=f'{request.user.usn} marked {seat.student.usn} Hall Ticket as {seat.verification_status}. {remarks}',
            user=request.user,
        )
        return Response(ExamSeatAllotmentSerializer(seat).data)


def _format_verified_hall_ticket_response(seat, match_source='', extra=None):
    eval_data = _evaluate_hall_ticket(seat.student, seat.session)
    data = {
        'valid': eval_data['eligible'],
        'match_source': match_source or 'QR Verification Token',
        'verification_token': str(seat.verification_token),
        'room_number': seat.room_number,
        'seat_number': seat.seat_number,
        'session_title': seat.session.title,
        'academic_year': seat.session.academic_year,
        'instructions': seat.session.instructions,
        'uploaded_hall_ticket_status': seat.verification_status,
        'verified_at': timezone.now().isoformat(),
        'student': {
            'usn': seat.student.usn,
            'full_name': seat.student.full_name,
            'department_code': seat.student.department.code if seat.student.department else '',
            'department_name': seat.student.department.name if seat.student.department else '',
            'semester': seat.student.semester,
            'section': seat.student.section,
        },
        **eval_data,
    }
    if extra:
        data.update(extra)
    return data


@api_view(['POST'])
@permission_classes([IsTeacherOrAdmin])
def verify_hall_ticket_file(request):
    """
    Verify an uploaded JPG or PDF Hall Ticket file directly.
    For PDFs, extracts any embedded QR/verification UUID token or USN via pypdf.
    For JPG/PNG images, validates the image and matches via optional USN / session.
    """
    import re
    from io import BytesIO
    from PIL import Image
    from pypdf import PdfReader

    uploaded = request.FILES.get('file')
    if not uploaded:
        return Response({'valid': False, 'error': 'Please upload a PDF or JPG Hall Ticket file.'}, status=status.HTTP_400_BAD_REQUEST)

    fname = (uploaded.name or '').lower()
    is_pdf = fname.endswith('.pdf')
    is_img = any(fname.endswith(ext) for ext in ('.jpg', '.jpeg', '.png', '.webp'))
    if not (is_pdf or is_img):
        return Response({'valid': False, 'error': 'Only PDF, JPG, JPEG, PNG, or WEBP files are supported.'}, status=status.HTTP_400_BAD_REQUEST)
    if uploaded.size > 10 * 1024 * 1024:
        return Response({'valid': False, 'error': 'File size must not exceed 10 MB.'}, status=status.HTTP_400_BAD_REQUEST)

    raw_bytes = uploaded.read()
    manual_usn = (request.data.get('usn') or '').strip().upper() or None
    extracted_token = None
    extracted_usn = manual_usn
    session_id = request.data.get('session_id') or None
    found_uuids = []
    found_usns = []

    if is_pdf:
        try:
            reader = PdfReader(BytesIO(raw_bytes))
            extracted_text = '\n'.join((page.extract_text() or '') for page in reader.pages)
        except Exception:
            return Response({'valid': False, 'error': 'Could not read PDF file. Ensure it is a valid PDF.'}, status=status.HTTP_400_BAD_REQUEST)

        found_uuids = re.findall(r'[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}', extracted_text)
        found_usns = list(dict.fromkeys(re.findall(r'\b\d[A-Z]{2}\d{2}[A-Z]{2,3}\d{3}\b', extracted_text.upper())))
        if not extracted_usn and found_usns:
            extracted_usn = found_usns[0]
    else:
        try:
            img = Image.open(BytesIO(raw_bytes))
            img.verify()
        except Exception:
            return Response({'valid': False, 'error': 'Uploaded image appears corrupted or invalid.'}, status=status.HTTP_400_BAD_REQUEST)

    seat = None
    match_source = ''
    if found_uuids:
        uuid_qs = ExamSeatAllotment.objects.select_related('student', 'student__department', 'session', 'session__department').filter(verification_token__in=found_uuids)
        if manual_usn:
            seat = uuid_qs.filter(student__usn__iexact=manual_usn).first()
        else:
            seat = uuid_qs.first()
        if seat:
            extracted_token = str(seat.verification_token)
            match_source = 'PDF Verification Token'

    if not seat and extracted_usn:
        stu = User.objects.filter(usn__iexact=extracted_usn, role='STUDENT').first()
        if not stu and found_usns and not manual_usn:
            stu = User.objects.filter(usn__in=found_usns, role='STUDENT').first()
        if stu:
            seat_qs = ExamSeatAllotment.objects.select_related('student', 'student__department', 'session', 'session__department').filter(student=stu)
            if session_id:
                seat_qs = seat_qs.filter(session_id=session_id)
            seat = seat_qs.order_by('-updated_at').first()
            if seat:
                match_source = 'USN + Seat Record'
            elif session_id:
                sess = ExamSession.objects.filter(id=session_id).first()
                if sess:
                    eval_data = _evaluate_hall_ticket(stu, sess)
                    return Response({
                        'valid': eval_data['eligible'],
                        'match_source': 'USN + Live Cutoff Check',
                        'file_type': 'PDF' if is_pdf else 'IMAGE',
                        'file_name': uploaded.name,
                        'extracted_token': extracted_token,
                        'extracted_usn': stu.usn,
                        'session_title': sess.title,
                        'academic_year': sess.academic_year,
                        'room_number': None,
                        'seat_number': None,
                        'student': {
                            'usn': stu.usn,
                            'full_name': stu.full_name,
                            'department_code': stu.department.code if stu.department else '',
                            'semester': stu.semester,
                            'section': stu.section,
                        },
                        **eval_data,
                    })

    if not seat:
        hint = (
            'Enter the student USN alongside the JPG image to cross-check live eligibility and seat allotment.'
            if is_img else
            'No matching verification token or student USN was found inside this PDF. Enter the USN or verify an allotted student.'
        )
        return Response({
            'valid': False,
            'file_type': 'PDF' if is_pdf else 'IMAGE',
            'file_name': uploaded.name,
            'extracted_token': extracted_token,
            'extracted_usn': extracted_usn,
            'error': hint,
        }, status=status.HTTP_404_NOT_FOUND)

    return Response(_format_verified_hall_ticket_response(
        seat,
        match_source=match_source,
        extra={
            'file_type': 'PDF' if is_pdf else 'IMAGE',
            'file_name': uploaded.name,
            'extracted_token': extracted_token,
            'extracted_usn': seat.student.usn,
        },
    ))


@api_view(['GET'])
@permission_classes([AllowAny])
def verify_hall_ticket(request, token):
    """Verify a Hall Ticket QR token (accepts UUID, full URL, or DBIT|HT|<uuid>|<usn>)."""
    import re
    raw = (token or '').strip()
    uuid_match = re.search(r'[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}', raw)
    if uuid_match:
        raw = uuid_match.group(0)
    try:
        seat = ExamSeatAllotment.objects.select_related('student', 'student__department', 'session', 'session__department').filter(verification_token=raw).first()
    except Exception:
        seat = None

    if not seat:
        return Response({'valid': False, 'error': 'Invalid or unknown Hall Ticket token.'}, status=status.HTTP_404_NOT_FOUND)

    return Response(_format_verified_hall_ticket_response(seat, match_source='QR Verification Scan'))


# ─── Dashboard summary endpoints ─────────────────────────────────────────────
@api_view(['GET'])
@permission_classes([IsAuthenticated, IsApproved])
def dashboard_summary(request):
    """Role-specific dashboard summary stats."""
    user = request.user

    if user.role == 'DEVELOPER':
        return Response({
            'total_users': User.objects.count(),
            'pending_approvals': User.objects.filter(approval_status='PENDING').count(),
            'total_departments': Department.objects.count(),
            'total_subjects': Subject.objects.count(),
            'recent_logs': SystemLogSerializer(SystemLog.objects.all()[:10], many=True).data,
        })

    if user.role == 'ADMIN':
        dept = user.department
        return Response({
            'total_students': User.objects.filter(role='STUDENT', approval_status='APPROVED', **({'department': dept} if dept else {})).count(),
            'total_teachers': User.objects.filter(role='TEACHER', approval_status='APPROVED', **({'department': dept} if dept else {})).count(),
            'pending_approvals': User.objects.filter(approval_status='PENDING').count(),
            'total_subjects': Subject.objects.filter(**({'department': dept} if dept else {})).count(),
            'pending_marks': Mark.objects.filter(publish_status='DRAFT').count(),
            'open_queries': StudentQuery.objects.filter(status__in=['OPEN', 'IN_REVIEW']).count(),
            'recent_announcements': AnnouncementSerializer(
                Announcement.objects.filter(is_active=True)[:5], many=True
            ).data,
            'upcoming_events': EventSerializer(
                _visible_events_for_user(user).filter(event_date__gte=timezone.localdate())[:5], many=True
            ).data,
        })

    if user.role == 'TEACHER':
        assigned_subjects = user.assigned_subjects.all()
        subject_ids = [s.id for s in assigned_subjects]
        marks_qs = Mark.objects.filter(subject_id__in=subject_ids)
        sections = [s.upper() for s in (user.assigned_sections or [])]
        if sections and 'ALL' not in sections:
            marks_qs = marks_qs.filter(student__section__in=sections)
        return Response({
            'assigned_subjects': SubjectSerializer(assigned_subjects, many=True).data,
            'assigned_sections': user.assigned_sections,
            'total_students': marks_qs.values('student').distinct().count(),
            'pending_marks': marks_qs.filter(publish_status='DRAFT').count(),
            'open_queries': StudentQuery.objects.filter(subject_id__in=subject_ids, status__in=['OPEN', 'IN_REVIEW']).count(),
            'upcoming_events': EventSerializer(
                _visible_events_for_user(user).filter(event_date__gte=timezone.localdate())[:5], many=True
            ).data,
        })

    if user.role == 'STUDENT':
        marks = Mark.objects.filter(student=user, publish_status='PUBLISHED').select_related('subject')
        attendance = AttendanceRecord.objects.filter(student=user).select_related('subject')
        daily_logs = DailyAttendance.objects.filter(student=user).select_related('subject', 'marked_by')[:20]
        _, _, _, _, min_att_pct, min_cie_pct = _get_cutoffs()

        total_credits = 0
        weighted_gp = 0
        for m in marks:
            if m.grade_point is not None:
                total_credits += m.subject.credits
                weighted_gp += m.grade_point * m.subject.credits
        cgpa = round(weighted_gp / total_credits, 2) if total_credits > 0 else 0

        total_classes_held = sum(a.total_classes for a in attendance)
        total_classes_attended = sum(a.attended_classes for a in attendance)
        overall_attendance = round((total_classes_attended / total_classes_held) * 100, 1) if total_classes_held > 0 else 0

        low_att = [
            {'subject': a.subject.code, 'subject_name': a.subject.name, 'percentage': a.percentage}
            for a in attendance if a.percentage < min_att_pct
        ]
        low_cie = [
            {'subject': m.subject.code, 'cie_pct': round((m.total_internal or 0) / (m.subject.max_internal or 50) * 100, 1)}
            for m in marks
            if ((m.total_internal or 0) / (m.subject.max_internal or 50) * 100) < min_cie_pct
        ]

        return Response({
            'cgpa': cgpa,
            'total_subjects': marks.count(),
            'unpublished_marks_count': Mark.objects.filter(student=user).exclude(publish_status='PUBLISHED').count(),
            'passed': marks.filter(is_pass=True).count(),
            'failed': marks.filter(is_pass=False).count(),
            'overall_attendance': overall_attendance,
            'total_classes_held': total_classes_held,
            'total_classes_attended': total_classes_attended,
            'min_attendance_threshold': min_att_pct,
            'attendance_summary': AttendanceRecordSerializer(attendance, many=True).data,
            'recent_daily_attendance': DailyAttendanceSerializer(daily_logs, many=True).data,
            'low_attendance': low_att,
            'low_cie': low_cie,
            'open_queries': StudentQuery.objects.filter(student=user, status__in=['OPEN', 'IN_REVIEW']).count(),
            'pending_surveys_count': _student_eligible_for_survey_qs(user).filter(is_active=True).exclude(responses__student=user).count(),
            'announcements': AnnouncementSerializer(
                Announcement.objects.filter(is_active=True).filter(
                    Q(department=user.department) | Q(department__isnull=True),
                    Q(target_semester=user.semester) | Q(target_semester__isnull=True),
                )[:5], many=True
            ).data,
            'upcoming_events': EventSerializer(
                _visible_events_for_user(user).filter(event_date__gte=timezone.localdate())[:5], many=True
            ).data,
        })

    return Response({})


@api_view(['GET'])
@permission_classes([AllowAny])
def health_check(request):
    """Lightweight health & keep-alive endpoint for Render and external uptime monitors."""
    db_ok = True
    try:
        connection.ensure_connection()
    except Exception:
        db_ok = False
    return Response(
        {
            'status': 'ok' if db_ok else 'degraded',
            'database': 'connected' if db_ok else 'error',
            'timestamp': timezone.now().isoformat(),
        },
        status=status.HTTP_200_OK if db_ok else status.HTTP_503_SERVICE_UNAVAILABLE,
    )


def _parse_since_timestamp(raw_val, default_dt):
    if raw_val:
        dt = parse_datetime(str(raw_val).strip())
        if dt is not None:
            if timezone.is_naive(dt):
                dt = timezone.make_aware(dt, timezone.get_current_timezone())
            return dt
    return default_dt


@api_view(['GET'])
@permission_classes([IsAuthenticated, IsApproved])
def notifications_summary(request):
    """Lightweight unread notification counts for Notices & Queries scoped by role."""
    user = request.user
    now = timezone.now()
    default_since = now - timedelta(days=7)
    notices_since = _parse_since_timestamp(request.query_params.get('notices_since'), default_since)
    queries_since = _parse_since_timestamp(request.query_params.get('queries_since'), default_since)

    notices_qs = Announcement.objects.filter(is_active=True).exclude(created_by=user)
    if user.role == 'STUDENT':
        notices_qs = notices_qs.filter(
            Q(department=user.department) | Q(department__isnull=True),
            Q(target_semester=user.semester) | Q(target_semester__isnull=True),
            Q(target_section=user.section) | Q(target_section=''),
        )
    unread_notices = notices_qs.filter(created_at__gt=notices_since).count()

    queries_qs = StudentQuery.objects.all()
    if user.role == 'STUDENT':
        queries_qs = queries_qs.filter(student=user)
        unread_queries = (
            queries_qs.filter(
                (Q(replies__created_at__gt=queries_since) & ~Q(replies__replied_by=user))
                | (Q(updated_at__gt=queries_since) & ~Q(status=StudentQuery.Status.OPEN))
            )
            .distinct()
            .count()
        )
    elif user.role == 'TEACHER':
        assigned_subject_ids = user.assigned_subjects.values_list('id', flat=True)
        sections = [s.upper() for s in (user.assigned_sections or [])]
        queries_qs = queries_qs.filter(subject_id__in=assigned_subject_ids)
        if sections and 'ALL' not in sections:
            queries_qs = queries_qs.filter(student__section__in=sections)
        unread_queries = queries_qs.filter(created_at__gt=queries_since).count()
    else:
        unread_queries = queries_qs.filter(created_at__gt=queries_since).count()

    open_queries = queries_qs.filter(
        status__in=[StudentQuery.Status.OPEN, StudentQuery.Status.IN_REVIEW]
    ).count()

    return Response({
        'unread_notices': unread_notices,
        'unread_queries': unread_queries,
        'open_queries': open_queries,
        'server_time': now.isoformat(),
    })
