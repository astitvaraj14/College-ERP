"""
Seed demo data: 1 DEVELOPER, 1 ADMIN, 2 TEACHERS, 20 APPROVED students across A & B,
3 PENDING student registrations, multi-semester marks (Sem 3, Sem 4, Sem 5),
attendance, CO mappings, queries, announcements, and audit logs.
"""
import random
from datetime import timedelta
from django.utils import timezone
from django.core.management.base import BaseCommand
from django.contrib.auth.hashers import make_password
from erp.models import (
    Department, User, Subject, CourseOutcome, COAssessmentMapping,
    AttendanceRecord, DailyAttendance, Mark, MarkAuditLog, StudentQuery, QueryReply,
    Announcement, SystemConfig, SystemLog
)


class Command(BaseCommand):
    help = 'Seed database with demo data for Autonomous DBIT ERP'

    def handle(self, *args, **options):
        random.seed(42)
        self.stdout.write('🌱 Seeding demo data...\n')

        SystemConfig.objects.get_or_create(
            defaults={
                'pass_cutoff': 40.0,
                'average_cutoff': 50.0,
                'above_average_cutoff': 60.0,
                'distinction_cutoff': 75.0,
                'min_attendance_percentage': 75.0,
                'min_cie_marks_percentage': 40.0,
                'co_attainment_target': 60.0,
            }
        )

        cse, _ = Department.objects.get_or_create(code='CSE', defaults={'name': 'Computer Science & Engineering'})
        ise, _ = Department.objects.get_or_create(code='ISE', defaults={'name': 'Information Science & Engineering'})
        ece, _ = Department.objects.get_or_create(code='ECE', defaults={'name': 'Electronics & Communication Engineering'})

        pwd = make_password('password123')

        dev, _ = User.objects.get_or_create(usn='DEV001', defaults={
            'username': 'DEV001', 'gmail': 'developer@dbit.edu',
            'first_name': 'System', 'last_name': 'Developer',
            'role': 'DEVELOPER', 'approval_status': 'APPROVED',
            'password': pwd, 'is_staff': True, 'is_superuser': True,
        })

        admin_user, _ = User.objects.get_or_create(usn='ADM001', defaults={
            'username': 'ADM001', 'gmail': 'admin@dbit.edu',
            'first_name': 'College', 'last_name': 'Admin',
            'role': 'ADMIN', 'approval_status': 'APPROVED',
            'department': cse, 'password': pwd, 'is_staff': True,
        })

        # Subjects across Sem 3, Sem 4, and Sem 5 for multi-semester trends
        subjects_data = [
            # Sem 3
            ('21CS32', 'Data Structures & Applications', 3, 4, True, False, False),
            ('21CS33', 'Analog & Digital Electronics', 3, 4, True, False, True),
            # Sem 4
            ('21CS42', 'Design & Analysis Foundations', 4, 4, True, False, False),
            ('21CS43', 'Microcontrollers & Embedded Systems', 4, 4, True, False, True),
            # Sem 5 (current active sem)
            ('21CS51', 'Analysis & Design of Algorithms', 5, 4, True, False, False),
            ('21CS52', 'Operating Systems', 5, 4, True, False, False),
            ('21CS53', 'Database Management System', 5, 4, True, False, True),
            ('21CS54', 'Computer Networks', 5, 3, True, False, False),
            ('21CSL55', 'DBMS Lab', 5, 1, False, False, True),
            ('21CS56', 'Software Engineering', 5, 3, True, True, False),
        ]

        subject_objs = []
        for code, name, sem, credits, has_assign, has_proj, has_lab in subjects_data:
            subj, _ = Subject.objects.get_or_create(
                code=code, department=cse,
                defaults={
                    'name': name, 'semester': sem, 'credits': credits,
                    'has_assignment': has_assign, 'has_project': has_proj,
                    'has_lab': has_lab, 'max_internal': 50, 'max_external': 100,
                }
            )
            subject_objs.append(subj)

        sem5_subjects = [s for s in subject_objs if s.semester == 5]

        # Teachers: Teacher 1 has Section A only on first 3 Sem 5 subjects; Teacher 2 has Section A & B on last 3 Sem 5 subjects
        teacher1, _ = User.objects.get_or_create(usn='TCH001', defaults={
            'username': 'TCH001', 'gmail': 'teacher1@dbit.edu',
            'first_name': 'Priya', 'last_name': 'Sharma',
            'role': 'TEACHER', 'approval_status': 'APPROVED',
            'department': cse, 'password': pwd,
            'assigned_sections': ['A'],
        })
        teacher1.assigned_sections = ['A']
        teacher1.save()
        teacher1.assigned_subjects.set([sem5_subjects[0], sem5_subjects[1], sem5_subjects[2]])

        teacher2, _ = User.objects.get_or_create(usn='TCH002', defaults={
            'username': 'TCH002', 'gmail': 'teacher2@dbit.edu',
            'first_name': 'Rahul', 'last_name': 'Kumar',
            'role': 'TEACHER', 'approval_status': 'APPROVED',
            'department': cse, 'password': pwd,
            'assigned_sections': ['A', 'B'],
        })
        teacher2.assigned_sections = ['A', 'B']
        teacher2.save()
        teacher2.assigned_subjects.set([sem5_subjects[3], sem5_subjects[4], sem5_subjects[5]])

        first_names = [
            'Aarav', 'Diya', 'Ishaan', 'Ananya', 'Vihaan',
            'Mira', 'Kabir', 'Saanvi', 'Arjun', 'Aisha',
            'Rehan', 'Tara', 'Rohan', 'Nisha', 'Karan',
            'Pooja', 'Vikram', 'Sneha', 'Aditya', 'Kavya',
        ]
        last_names = [
            'Patel', 'Reddy', 'Nair', 'Gupta', 'Singh',
            'Das', 'Joshi', 'Rao', 'Verma', 'Iyer',
            'Khan', 'Pillai', 'Menon', 'Sharma', 'Mishra',
            'Hegde', 'Shetty', 'Bhat', 'Kulkarni', 'Desai',
        ]

        students = []
        for i in range(20):
            sec = 'A' if i < 10 else 'B'
            usn = f'1DB21CS{i+1:03d}'
            student, _ = User.objects.get_or_create(usn=usn, defaults={
                'username': usn, 'gmail': f'{usn.lower()}@dbit.edu',
                'first_name': first_names[i], 'last_name': last_names[i],
                'role': 'STUDENT', 'approval_status': 'APPROVED',
                'department': cse, 'semester': 5, 'section': sec,
                'password': pwd,
            })
            students.append(student)

        for i in range(3):
            usn = f'1DB21CS{21+i:03d}'
            User.objects.get_or_create(usn=usn, defaults={
                'username': usn, 'gmail': f'{usn.lower()}@dbit.edu',
                'first_name': f'Pending{i+1}', 'last_name': 'Student',
                'role': 'STUDENT', 'approval_status': 'PENDING',
                'department': cse, 'semester': 5, 'section': 'A',
                'password': pwd,
            })

        # Course Outcomes & Mappings
        bloom_levels = ['REMEMBER', 'UNDERSTAND', 'APPLY', 'ANALYZE', 'EVALUATE', 'CREATE']
        for subj in sem5_subjects:
            for j in range(1, 5):
                co, _ = CourseOutcome.objects.get_or_create(
                    subject=subj, co_number=f'CO{j}',
                    defaults={
                        'description': f'Course Outcome {j} for {subj.name}',
                        'bloom_level': bloom_levels[min(j - 1, 5)],
                        'target_percentage': 60.0,
                    }
                )
                if j <= 3:
                    COAssessmentMapping.objects.get_or_create(
                        course_outcome=co, assessment_type=f'IA{j}',
                        defaults={'max_marks': 20, 'weightage': 1.0}
                    )
                COAssessmentMapping.objects.get_or_create(
                    course_outcome=co, assessment_type='EXTERNAL',
                    defaults={'max_marks': 100, 'weightage': 1.0}
                )

        # Realistic distribution spanning Distinction, Above Average, Average, Failed
        profiles = (
            [('distinction', 16, 19)] * 4 +
            [('above_avg', 12, 16)] * 6 +
            [('average', 9, 13)] * 6 +
            [('failed', 2, 7)] * 4
        )
        # Interleave so both Section A and B have all tiers
        interleaved = [
            profiles[0], profiles[4], profiles[5], profiles[10], profiles[11],
            profiles[12], profiles[16], profiles[17], profiles[1], profiles[6],
            profiles[2], profiles[3], profiles[7], profiles[8], profiles[9],
            profiles[13], profiles[14], profiles[15], profiles[18], profiles[19],
        ]

        for idx, student in enumerate(students):
            profile_name, ia_low, ia_high = interleaved[idx]
            for subj in subject_objs:
                ia1 = random.randint(ia_low, ia_high)
                ia2 = random.randint(ia_low, ia_high)
                ia3 = random.randint(ia_low, ia_high)
                assign = random.randint(max(3, ia_low // 2), 10) if subj.has_assignment else None
                proj = random.randint(max(3, ia_low // 2), 10) if subj.has_project else None
                lab_marks = random.randint(ia_low, min(ia_high + 5, 25)) if subj.has_lab else None

                if profile_name == 'distinction':
                    ext = random.randint(72, 95)
                elif profile_name == 'above_avg':
                    ext = random.randint(56, 74)
                elif profile_name == 'average':
                    ext = random.randint(40, 56)
                else:
                    ext = random.randint(12, 34)

                mark, created = Mark.objects.get_or_create(
                    student=student, subject=subj,
                    defaults={
                        'ia1': ia1, 'ia2': ia2, 'ia3': ia3,
                        'assignment': assign, 'project': proj,
                        'lab': lab_marks, 'external': ext,
                        'publish_status': 'PUBLISHED',
                    }
                )
                if created:
                    MarkAuditLog.objects.create(
                        student=student, subject=subj, assessment_type='IA1,IA2,IA3,EXTERNAL',
                        action='CREATE',
                        new_marks={'ia1': ia1, 'ia2': ia2, 'ia3': ia3, 'external': ext},
                        changed_by=admin_user, description='Seeded demo data'
                    )
                else:
                    # Re-save to ensure updated compute_internal formula applies
                    mark.save()

        # Attendance for Sem 5 subjects
        for idx, student in enumerate(students):
            for subj in sem5_subjects:
                total = random.randint(40, 50)
                if idx in (6, 18):  # Ensure realistic low-attendance detention watchlist cases
                    attended = random.randint(int(total * 0.52), int(total * 0.70))
                else:
                    attended = random.randint(int(total * 0.76), total)
                AttendanceRecord.objects.get_or_create(
                    student=student, subject=subj,
                    defaults={'total_classes': total, 'attended_classes': attended}
                )

        # Sample daily attendance logs for the past 3 days (non-today so today stays fresh for testing)
        today = timezone.localdate()
        for day_offset in (1, 2, 3):
            log_date = today - timedelta(days=day_offset)
            for idx, student in enumerate(students):
                for s_idx, subj in enumerate(sem5_subjects[:3]):
                    marker = teacher1
                    is_absent = (idx in (6, 18) and day_offset in (1, 2)) or (random.random() < 0.12)
                    DailyAttendance.objects.get_or_create(
                        student=student,
                        subject=subj,
                        date=log_date,
                        defaults={
                            'status': 'ABSENT' if is_absent else 'PRESENT',
                            'marked_by': marker,
                            'remarks': 'Medical' if (idx == 6 and day_offset == 1) else '',
                        }
                    )

        # Sample queries
        queries_data = [
            (students[2], sem5_subjects[0], 'MARKS_DISCREPANCY', 'IA-2 marks verification',
             'I believe my IA-2 marks for ADA need re-check against my answer booklet.', 'OPEN'),
            (students[6], sem5_subjects[1], 'ATTENDANCE', 'Medical leave attendance adjustment',
             'Submitted medical certificate for 4 days absence in Operating Systems.', 'IN_REVIEW'),
            (students[8], None, 'PROFILE', 'Name spelling correction',
             'Please verify middle initial on provisional grade card.', 'RESOLVED'),
        ]
        for student, subj, cat, title, desc, q_status in queries_data:
            query, _ = StudentQuery.objects.get_or_create(
                student=student, title=title,
                defaults={
                    'subject': subj, 'category': cat,
                    'description': desc, 'status': q_status,
                }
            )
            if q_status in ('IN_REVIEW', 'RESOLVED'):
                QueryReply.objects.get_or_create(
                    query=query, replied_by=admin_user,
                    defaults={'message': f'Status updated to {q_status}. Verified by Examination Cell.'}
                )

        Announcement.objects.get_or_create(
            title='Semester End Examination (SEE) Hall Ticket & Eligibility Notice',
            defaults={
                'content': 'Students below 75% attendance or 40% CIE cutoff must meet their HoD before hall ticket generation.',
                'priority': 'HIGH', 'department': cse,
                'target_semester': 5, 'created_by': admin_user,
            }
        )
        Announcement.objects.get_or_create(
            title='Provisional Grade Cards Published for 5th Semester',
            defaults={
                'content': 'Students can download their verified provisional semester grade cards from the Results portal.',
                'priority': 'MEDIUM', 'department': cse,
                'target_semester': 5, 'created_by': admin_user,
            }
        )

        SystemLog.objects.get_or_create(
            action='System initialized',
            defaults={'level': 'INFO', 'details': 'Demo data seeded', 'user': dev}
        )

        self.stdout.write(self.style.SUCCESS('\n🎉 Demo data seeding complete!'))
        self.stdout.write('\n📋 Login credentials (password: password123):')
        self.stdout.write('   DEVELOPER: DEV001')
        self.stdout.write('   ADMIN:     ADM001')
        self.stdout.write('   TEACHER 1: TCH001 (21CS51, 21CS52, 21CS53 – Section A)')
        self.stdout.write('   TEACHER 2: TCH002 (21CS54, 21CSL55, 21CS56 – Sections A & B)')
        self.stdout.write('   STUDENTS:  1DB21CS001 – 1DB21CS020')
        self.stdout.write('   PENDING:   1DB21CS021 – 1DB21CS023')
