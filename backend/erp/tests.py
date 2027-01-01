from django.test import TestCase
from django.core.management import call_command
from django.utils import timezone
from rest_framework.test import APIClient
from erp.models import Department, User, Subject, Mark, SystemConfig, AttendanceRecord, DailyAttendance


class ERPRBACAndWorkflowTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        call_command('seed_demo_data')

    def setUp(self):
        self.client = APIClient()

    def _login(self, identifier, password='password123'):
        res = self.client.post('/api/auth/login/', {'usn': identifier, 'password': password}, format='json')
        self.assertEqual(res.status_code, 200, res.content)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {res.data['access']}")
        return res.data['user']

    def test_registration_accepts_dept_code_and_full_name(self):
        res = self.client.post('/api/auth/register/', {
            'usn': '1DB23CS027',
            'gmail': 'astitvarajfbg@gmail.com',
            'full_name': 'Astitva Raj',
            'password': 'password123',
            'role': 'STUDENT',
            'department': 'CSE',
            'semester': 7,
            'section': 'B',
        }, format='json')
        self.assertEqual(res.status_code, 201, res.content)
        self.assertEqual(res.data['user']['approval_status'], 'PENDING')
        self.assertEqual(res.data['user']['first_name'], 'Astitva')
        self.assertEqual(res.data['user']['last_name'], 'Raj')

        # Pending user cannot log in yet
        login_res = self.client.post('/api/auth/login/', {'usn': '1DB23CS027', 'password': 'password123'}, format='json')
        self.assertEqual(login_res.status_code, 401)

    def test_student_login_by_gmail_and_profile_tamper_rejected(self):
        self._login('1db21cs001@dbit.edu')
        # Valid profile update
        ok = self.client.patch('/api/auth/me/', {'first_name': 'AaravX', 'semester': 5, 'section': 'A'}, format='json')
        self.assertEqual(ok.status_code, 200, ok.content)

        # Tampering protected fields must be rejected (400)
        for field, val in [('role', 'ADMIN'), ('usn', 'ADM999'), ('approval_status', 'REJECTED'), ('gmail', 'hack@evil.com')]:
            bad = self.client.patch('/api/auth/me/', {field: val}, format='json')
            self.assertEqual(bad.status_code, 400, f'Expected 400 for {field}')

    def test_student_receives_403_on_write_and_admin_endpoints(self):
        self._login('1DB21CS001')
        subj = Subject.objects.first()
        self.assertEqual(self.client.get('/api/users/').status_code, 403)
        self.assertEqual(self.client.get('/api/analytics/admin/').status_code, 403)
        self.assertEqual(self.client.get(f'/api/analytics/teacher/?subject={subj.id}').status_code, 403)
        self.assertEqual(self.client.post('/api/marks/bulk_save/', {'marks': []}, format='json').status_code, 403)
        self.assertEqual(self.client.put('/api/system-config/', {'pass_cutoff': 10}, format='json').status_code, 403)
        self.assertEqual(self.client.get('/api/system-logs/').status_code, 403)

        # Can read own results, dashboard, and AI assistant
        self.assertEqual(self.client.get('/api/student/results/').status_code, 200)
        self.assertEqual(self.client.get('/api/analytics/dashboard/').status_code, 200)
        ai = self.client.post('/api/student/ai-assistant/', {'question': 'What is my CGPA?'}, format='json')
        self.assertEqual(ai.status_code, 200)

    def test_teacher_strict_subject_and_section_isolation(self):
        # TCH001 is assigned 21CS51, 21CS52, 21CS53 for Section A only
        self._login('TCH001')
        assigned_subj = Subject.objects.get(code='21CS51')
        unassigned_subj = Subject.objects.get(code='21CS54')

        # Allowed: Section A on 21CS51
        ok = self.client.get(f'/api/analytics/teacher/?subject={assigned_subj.id}&section=A&eval_scope=combined')
        self.assertEqual(ok.status_code, 200, ok.content)
        sections_seen = {s['section'] for s in ok.data['students']}
        self.assertEqual(sections_seen, {'A'})

        # Internal-only mode must hide GPA & percentage
        internal_only = self.client.get(f'/api/analytics/teacher/?subject={assigned_subj.id}&section=A&eval_scope=internal')
        self.assertEqual(internal_only.status_code, 200)
        self.assertIsNone(internal_only.data['students'][0]['percentage'])
        self.assertIsNone(internal_only.data['students'][0]['grade'])

        # Blocked: Section B on 21CS51
        bad_sec = self.client.get(f'/api/analytics/teacher/?subject={assigned_subj.id}&section=B')
        self.assertEqual(bad_sec.status_code, 403)

        # Blocked: Unassigned subject 21CS54
        bad_subj = self.client.get(f'/api/analytics/teacher/?subject={unassigned_subj.id}&section=A')
        self.assertEqual(bad_subj.status_code, 403)

        # Blocked: Admin Department Analytics & SystemConfig
        self.assertEqual(self.client.get('/api/analytics/admin/').status_code, 403)
        self.assertEqual(self.client.put('/api/system-config/', {'pass_cutoff': 30}, format='json').status_code, 403)

    def test_admin_analytics_and_system_config_blocked(self):
        self._login('ADM001')
        dept = Department.objects.get(code='CSE')
        for scope in ('combined', 'internal', 'external'):
            res = self.client.get(f'/api/analytics/admin/?department={dept.id}&semester=5&eval_scope={scope}')
            self.assertEqual(res.status_code, 200, res.content)
            self.assertEqual(res.data['eval_scope'], scope)
            self.assertTrue(len(res.data['semester_trend']) >= 2)

        # Admin can filter users by department
        ise = Department.objects.get(code='ISE')
        cse_users = self.client.get(f'/api/users/?department={dept.id}')
        self.assertEqual(cse_users.status_code, 200)
        self.assertGreater(len(cse_users.data.get('results', cse_users.data)), 0)
        ise_users = self.client.get(f'/api/users/?department={ise.id}')
        self.assertEqual(ise_users.status_code, 200)
        self.assertEqual(len(ise_users.data.get('results', ise_users.data)), 0)

        # Admin cannot alter SystemConfig or view SystemLogs
        self.assertEqual(self.client.put('/api/system-config/', {'pass_cutoff': 30}, format='json').status_code, 403)
        self.assertEqual(self.client.get('/api/system-logs/').status_code, 403)

    def test_developer_exclusive_governance(self):
        self._login('DEV001')
        res = self.client.put('/api/system-config/', {'pass_cutoff': 40.0, 'distinction_cutoff': 75.0}, format='json')
        self.assertEqual(res.status_code, 200)
        logs = self.client.get('/api/system-logs/')
        self.assertEqual(logs.status_code, 200)
        audit = self.client.get('/api/audit-logs/')
        self.assertEqual(audit.status_code, 200)

    def test_marks_bulk_save_publish_whatif_and_queries(self):
        # Teacher bulk saves a mark in Section A -> audit log recorded
        self._login('TCH001')
        subj = Subject.objects.get(code='21CS51')
        stu = User.objects.get(usn='1DB21CS001')
        save_res = self.client.post('/api/marks/bulk_save/', {
            'marks': [{'student_id': str(stu.id), 'subject_id': str(subj.id), 'ia1': 18, 'ia2': 19, 'ia3': 17, 'assignment': 9}]
        }, format='json')
        self.assertEqual(save_res.status_code, 200, save_res.content)

        # Updating only external via bulk_save must persist new total & grade in DB (update_fields fix)
        ext_res = self.client.post('/api/marks/bulk_save/', {
            'marks': [{'student_id': str(stu.id), 'subject_id': str(subj.id), 'external': 80, 'max_external': 100}]
        }, format='json')
        self.assertEqual(ext_res.status_code, 200, ext_res.content)
        db_mark = Mark.objects.get(student=stu, subject=subj)
        # (18 + 19 + 17) / 3 + 9 = 27.0
        self.assertEqual(db_mark.total_internal, 27.0)
        self.assertEqual(db_mark.total, round(db_mark.total_internal + 80, 2))
        self.assertEqual(self.client.get('/api/audit-logs/').status_code, 200)

        # Admin approves pending user & can read/stage marks, and sees attendance reports across sections/subjects
        self._login('ADM001')
        pending = User.objects.get(usn='1DB21CS021')
        app_res = self.client.post(f'/api/users/{pending.id}/approve/', {'action': 'APPROVE'}, format='json')
        self.assertEqual(app_res.status_code, 200)
        pub_res = self.client.post('/api/marks/publish/', {'subject_id': str(subj.id), 'section': 'ALL', 'status': 'PUBLISHED'}, format='json')
        self.assertEqual(pub_res.status_code, 200)
        self.assertGreater(pub_res.data['updated'], 0)

        # Teacher-edited marks are immediately PUBLISHED (no approval needed) & editable later
        self._login('TCH001')
        edit_res = self.client.post('/api/marks/bulk_save/', {
            'marks': [{'student_id': str(stu.id), 'subject_id': str(subj.id), 'external': 88, 'max_external': 100}]
        }, format='json')
        self.assertEqual(edit_res.status_code, 200)
        self.assertEqual(Mark.objects.get(student=stu, subject=subj).publish_status, 'PUBLISHED')

        # Student sees updated mark immediately without admin re-approval
        self._login('1DB21CS001')
        s_res = self.client.get('/api/student/results/')
        self.assertEqual(s_res.status_code, 200)
        sem5 = [s for s in s_res.data['semesters'] if s['semester'] == 5][0]
        subj_row = [x for x in sem5['subjects'] if x['subject_code'] == '21CS51'][0]
        self.assertEqual(subj_row['external'], 88.0)

        # Student runs What-If simulator & raises query
        self._login('1DB21CS001')
        wf = self.client.post('/api/student/whatif/', {
            'simulations': [{'subject_id': str(subj.id), 'ia1': 20, 'ia2': 20, 'ia3': 20, 'assignment': 10, 'external': 90}]
        }, format='json')
        self.assertEqual(wf.status_code, 200, wf.content)
        q = self.client.post('/api/queries/', {'category': 'MARKS_DISCREPANCY', 'subject': str(subj.id), 'title': 'Check IA1', 'description': 'Verify mark'}, format='json')
        self.assertEqual(q.status_code, 201, q.content)

    def test_daily_attendance_marking_isolation_and_student_dashboard_reflection(self):
        subj_assigned = Subject.objects.get(code='21CS51')
        subj_unassigned = Subject.objects.get(code='21CS54')
        stu_a = User.objects.get(usn='1DB21CS001')
        stu_b = User.objects.get(usn='1DB21CS011')  # Section B

        before_rec = AttendanceRecord.objects.get(student=stu_a, subject=subj_assigned)
        before_total = before_rec.total_classes
        before_att = before_rec.attended_classes

        # Teacher TCH001 (21CS51, Sec A) marks today's attendance as ABSENT for stu_a
        self._login('TCH001')
        target_date = timezone.localdate().isoformat()
        res = self.client.post('/api/daily-attendance/mark_daily/', {
            'subject_id': str(subj_assigned.id),
            'section': 'A',
            'date': target_date,
            'records': [{'student_id': str(stu_a.id), 'status': 'ABSENT', 'remarks': 'Sick leave'}],
        }, format='json')
        self.assertEqual(res.status_code, 200, res.content)
        self.assertEqual(res.data['absent_count'], 1)

        after_rec = AttendanceRecord.objects.get(student=stu_a, subject=subj_assigned)
        self.assertEqual(after_rec.total_classes, before_total + 1)
        self.assertEqual(after_rec.attended_classes, before_att)

        # Updating same date to PRESENT must NOT increment total_classes again, only attended_classes
        upd = self.client.post('/api/daily-attendance/mark_daily/', {
            'subject_id': str(subj_assigned.id),
            'section': 'A',
            'date': target_date,
            'records': [{'student_id': str(stu_a.id), 'status': 'PRESENT', 'remarks': 'Corrected'}],
        }, format='json')
        self.assertEqual(upd.status_code, 200, upd.content)
        after_rec.refresh_from_db()
        self.assertEqual(after_rec.total_classes, before_total + 1)
        self.assertEqual(after_rec.attended_classes, before_att + 1)

        # Teacher isolation: cannot mark Sec B or unassigned subject 21CS54
        bad_sec = self.client.post('/api/daily-attendance/mark_daily/', {
            'subject_id': str(subj_assigned.id),
            'section': 'B',
            'date': target_date,
            'records': [{'student_id': str(stu_b.id), 'status': 'PRESENT'}],
        }, format='json')
        self.assertEqual(bad_sec.status_code, 403)

        bad_subj = self.client.post('/api/daily-attendance/mark_daily/', {
            'subject_id': str(subj_unassigned.id),
            'section': 'A',
            'date': target_date,
            'records': [{'student_id': str(stu_a.id), 'status': 'PRESENT'}],
        }, format='json')
        self.assertEqual(bad_subj.status_code, 403)

        # Student receives 403 on mark_daily, and sees reflected attendance on dashboard & daily-attendance list
        self._login('1DB21CS001')
        self.assertEqual(self.client.post('/api/daily-attendance/mark_daily/', {
            'subject_id': str(subj_assigned.id),
            'section': 'A',
            'date': target_date,
            'records': [{'student_id': str(stu_a.id), 'status': 'PRESENT'}],
        }, format='json').status_code, 403)

        dash = self.client.get('/api/analytics/dashboard/')
        self.assertEqual(dash.status_code, 200, dash.content)
        self.assertIn('overall_attendance', dash.data)
        self.assertIn('attendance_summary', dash.data)
        self.assertIn('recent_daily_attendance', dash.data)
        self.assertTrue(any(
            d['date'] == target_date and d['subject_code'] == '21CS51' and d['status'] == 'PRESENT'
            for d in dash.data['recent_daily_attendance']
        ))

        daily_list = self.client.get('/api/daily-attendance/')
        self.assertEqual(daily_list.status_code, 200)
        rows = daily_list.data.get('results', daily_list.data)
        self.assertTrue(all(str(r['student']) == str(stu_a.id) for r in rows))

        # Admin CANNOT mark or edit attendance (403), CAN view full cross-section attendance & subject reports (200)
        self._login('ADM001')
        self.assertEqual(self.client.post('/api/daily-attendance/mark_daily/', {
            'subject_id': str(subj_assigned.id),
            'section': 'A',
            'date': target_date,
            'records': [{'student_id': str(stu_a.id), 'status': 'PRESENT'}],
        }, format='json').status_code, 403)
        self.assertEqual(self.client.post('/api/attendance/bulk_update/', {
            'records': [{'student_id': str(stu_a.id), 'subject_id': str(subj_assigned.id), 'total_classes': 50, 'attended_classes': 45}]
        }, format='json').status_code, 403)
        dept = Department.objects.get(code='CSE')
        adm_rep = self.client.get(f'/api/analytics/admin/?department={dept.id}&section=ALL&subject={subj_assigned.id}')
        self.assertEqual(adm_rep.status_code, 200, adm_rep.content)
        self.assertIn('attendance_kpi', adm_rep.data)
        self.assertIn('attendance_by_section', adm_rep.data)
        self.assertIn('attendance_by_subject', adm_rep.data)
        self.assertIn('student_roster', adm_rep.data)

    def test_events_role_based_visibility_and_rbac(self):
        """Verify Teacher & Admin event audience rules and RBAC enforcement."""
        from datetime import timedelta
        tomorrow = (timezone.localdate() + timedelta(days=1)).isoformat()

        # Teacher 1 (TCH001) creates: Students Only, Admins Only, and Both
        self._login('TCH001')
        res_t_stu = self.client.post('/api/events/', {
            'title': 'Teacher Student Event', 'description': 'For students only',
            'event_date': tomorrow, 'category': 'WORKSHOP',
            'visible_to_students': True, 'visible_to_admins': False, 'visible_to_teachers': True,
        }, format='json')
        self.assertEqual(res_t_stu.status_code, 201, res_t_stu.content)
        self.assertFalse(res_t_stu.data['visible_to_teachers'])  # Teacher cannot target Teachers

        res_t_adm = self.client.post('/api/events/', {
            'title': 'Teacher Admin Event', 'description': 'For admins only',
            'event_date': tomorrow, 'category': 'ACADEMIC',
            'visible_to_students': False, 'visible_to_admins': True,
        }, format='json')
        self.assertEqual(res_t_adm.status_code, 201, res_t_adm.content)

        res_t_both = self.client.post('/api/events/', {
            'title': 'Teacher Both Event', 'description': 'For students and admins',
            'event_date': tomorrow, 'category': 'SEMINAR',
            'visible_to_students': True, 'visible_to_admins': True,
        }, format='json')
        self.assertEqual(res_t_both.status_code, 201, res_t_both.content)

        # Admin creates: Teachers Only, Students Only, and Both
        self._login('ADM001')
        res_a_tch = self.client.post('/api/events/', {
            'title': 'Admin Teacher Event', 'description': 'Faculty meeting',
            'event_date': tomorrow, 'category': 'ACADEMIC',
            'visible_to_students': False, 'visible_to_teachers': True, 'visible_to_admins': True,
        }, format='json')
        self.assertEqual(res_a_tch.status_code, 201, res_a_tch.content)
        self.assertFalse(res_a_tch.data['visible_to_admins'])  # Admin selector targets Students/Teachers

        res_a_stu = self.client.post('/api/events/', {
            'title': 'Admin Student Event', 'description': 'Student orientation',
            'event_date': tomorrow, 'category': 'CULTURAL',
            'visible_to_students': True, 'visible_to_teachers': False,
        }, format='json')
        self.assertEqual(res_a_stu.status_code, 201, res_a_stu.content)

        res_a_both = self.client.post('/api/events/', {
            'title': 'Admin Both Event', 'description': 'Annual Tech Fest',
            'event_date': tomorrow, 'category': 'CULTURAL',
            'visible_to_students': True, 'visible_to_teachers': True,
        }, format='json')
        self.assertEqual(res_a_both.status_code, 201, res_a_both.content)

        # Verify Admin sees Teacher's Admins Only & Both (+ Admin's own), NOT Teacher's Students Only
        adm_events = self.client.get('/api/events/').data
        adm_rows = adm_events.get('results', adm_events)
        adm_titles = {e['title'] for e in adm_rows}
        self.assertIn('Teacher Admin Event', adm_titles)
        self.assertIn('Teacher Both Event', adm_titles)
        self.assertNotIn('Teacher Student Event', adm_titles)

        # Verify Student sees Students Only & Both from both Teacher & Admin, NOT Admins Only or Teachers Only
        self._login('1DB21CS001')
        stu_events = self.client.get('/api/events/').data
        stu_rows = stu_events.get('results', stu_events)
        stu_titles = {e['title'] for e in stu_rows}
        self.assertEqual(stu_titles, {
            'Teacher Student Event', 'Teacher Both Event',
            'Admin Student Event', 'Admin Both Event',
        })
        # Student cannot create or delete events (403)
        self.assertEqual(self.client.post('/api/events/', {
            'title': 'Hack Event', 'description': 'Nope',
            'event_date': tomorrow, 'visible_to_students': True,
        }, format='json').status_code, 403)
        self.assertEqual(self.client.delete(f"/api/events/{res_t_stu.data['id']}/").status_code, 403)

        # Verify TCH002 sees Admin's Teachers Only & Both, NOT Admin Student Event or TCH001's events
        self._login('TCH002')
        t2_events = self.client.get('/api/events/').data
        t2_rows = t2_events.get('results', t2_events)
        t2_titles = {e['title'] for e in t2_rows}
        self.assertEqual(t2_titles, {'Admin Teacher Event', 'Admin Both Event'})
        # TCH001 cannot edit/delete Admin-created event, CAN edit & delete own event
        self._login('TCH001')
        self.assertEqual(
            self.client.patch(f"/api/events/{res_a_both.data['id']}/", {'title': 'Hacked'}, format='json').status_code,
            403,
        )
        self.assertEqual(self.client.delete(f"/api/events/{res_a_both.data['id']}/").status_code, 403)
        self.assertEqual(
            self.client.patch(f"/api/events/{res_t_stu.data['id']}/", {'venue': 'Room 301'}, format='json').status_code,
            200,
        )
        self.assertEqual(self.client.delete(f"/api/events/{res_t_stu.data['id']}/").status_code, 204)

    def test_course_end_survey_creation_submission_and_admin_visibility(self):
        """Verify 5-10 question Course End Survey rules, student submission, and Admin visibility."""
        subj_assigned = Subject.objects.get(code='21CS51')
        subj_unassigned = Subject.objects.get(code='21CS54')

        def make_questions(count):
            return [
                {
                    'text': f'Question {i} effectiveness?',
                    'options': ['Excellent', 'Very Good', 'Good', 'Average', 'Poor'],
                }
                for i in range(1, count + 1)
            ]

        self._login('TCH001')
        # Fewer than 5 questions -> 400
        self.assertEqual(self.client.post('/api/course-surveys/', {
            'subject': str(subj_assigned.id), 'target_section': 'A',
            'title': 'Too Short', 'questions': make_questions(4),
        }, format='json').status_code, 400)

        # More than 10 questions -> 400
        self.assertEqual(self.client.post('/api/course-surveys/', {
            'subject': str(subj_assigned.id), 'target_section': 'A',
            'title': 'Too Long', 'questions': make_questions(11),
        }, format='json').status_code, 400)

        # Unassigned subject -> 400
        self.assertEqual(self.client.post('/api/course-surveys/', {
            'subject': str(subj_unassigned.id), 'target_section': 'A',
            'title': 'Wrong Subject', 'questions': make_questions(5),
        }, format='json').status_code, 400)

        # Valid 6-question survey for assigned subject & Section A -> 201
        res = self.client.post('/api/course-surveys/', {
            'subject': str(subj_assigned.id),
            'target_section': 'A',
            'title': '21CS51 End Survey',
            'description': 'Rate course outcomes',
            'questions': make_questions(6),
        }, format='json')
        self.assertEqual(res.status_code, 201, res.content)
        survey_id = res.data['id']
        self.assertEqual(len(res.data['questions']), 6)

        # Student in Section A attends survey
        self._login('1DB21CS001')
        stu_list = self.client.get('/api/course-surveys/').data
        stu_rows = stu_list.get('results', stu_list)
        self.assertTrue(any(s['id'] == survey_id and s['my_response'] is None for s in stu_rows))

        # Student cannot create a survey (403)
        self.assertEqual(self.client.post('/api/course-surveys/', {
            'subject': str(subj_assigned.id), 'target_section': 'A',
            'title': 'Student Hack', 'questions': make_questions(5),
        }, format='json').status_code, 403)

        answers = {f'q{i}': ('Excellent' if i % 2 == 1 else 'Good') for i in range(1, 7)}
        sub_res = self.client.post(f'/api/course-surveys/{survey_id}/submit/', {
            'answers': answers,
            'comments': 'Great hands-on labs!',
        }, format='json')
        self.assertEqual(sub_res.status_code, 201, sub_res.content)

        # Duplicate submission rejected (400)
        self.assertEqual(self.client.post(f'/api/course-surveys/{survey_id}/submit/', {
            'answers': answers,
        }, format='json').status_code, 400)

        # Student in Section B cannot submit to Section A survey (403)
        stu_b = User.objects.filter(role='STUDENT', section='B').first()
        self.assertIsNotNone(stu_b)
        self._login(stu_b.usn)
        self.assertEqual(self.client.post(f'/api/course-surveys/{survey_id}/submit/', {
            'answers': answers,
        }, format='json').status_code, 403)

        # Admin sees the survey, option analytics, and student submissions (cannot create -> 403)
        self._login('ADM001')
        self.assertEqual(self.client.post('/api/course-surveys/', {
            'subject': str(subj_assigned.id), 'target_section': 'A',
            'title': 'Admin Attempt', 'questions': make_questions(5),
        }, format='json').status_code, 403)

        adm_list = self.client.get('/api/course-surveys/').data
        adm_rows = adm_list.get('results', adm_list)
        target_survey = next(s for s in adm_rows if s['id'] == survey_id)
        self.assertEqual(target_survey['response_count'], 1)
        self.assertEqual(target_survey['analytics']['total_responses'], 1)
        q1_stats = {o['option']: o['count'] for o in target_survey['analytics']['questions'][0]['options']}
        self.assertEqual(q1_stats['Excellent'], 1)

        resp_list = self.client.get(f'/api/course-surveys/{survey_id}/responses/')
        self.assertEqual(resp_list.status_code, 200)
        self.assertEqual(len(resp_list.data), 1)
        self.assertEqual(resp_list.data[0]['student_usn'], '1DB21CS001')
        self.assertEqual(resp_list.data[0]['comments'], 'Great hands-on labs!')

        # Other teacher (TCH002) cannot view/delete TCH001's survey
        self._login('TCH002')
        self.assertEqual(self.client.get(f'/api/course-surveys/{survey_id}/responses/').status_code, 403)
        self.assertEqual(self.client.delete(f'/api/course-surveys/{survey_id}/').status_code, 404)

        # Owner teacher can update & delete
        self._login('TCH001')
        self.assertEqual(
            self.client.patch(f'/api/course-surveys/{survey_id}/', {'is_active': False}, format='json').status_code,
            200,
        )
        self.assertEqual(self.client.delete(f'/api/course-surveys/{survey_id}/').status_code, 204)

    def test_student_section_leaderboard_summing_and_isolation(self):
        """Verify student section leaderboard sums all subject marks and isolates sections."""
        self._login('TCH001')
        self.assertEqual(self.client.get('/api/student/leaderboard/').status_code, 403)

        stu_a = User.objects.get(usn='1DB21CS001')
        self._login(stu_a.usn)
        res = self.client.get('/api/student/leaderboard/')
        self.assertEqual(res.status_code, 200, res.content)
        self.assertEqual(res.data['section'], stu_a.section)

        rows = res.data['leaderboard']
        self.assertGreater(len(rows), 0)
        # Strict section isolation: every entry belongs to stu_a.section
        self.assertTrue(all(r['section'] == stu_a.section for r in rows))
        # Exactly one entry marked is_me
        self.assertEqual(sum(1 for r in rows if r['is_me']), 1)

        # Verify total_marks descending order and summed published marks match DB
        totals = [float(r['total_marks']) for r in rows]
        self.assertEqual(totals, sorted(totals, reverse=True))
        me_row = next(r for r in rows if r['is_me'])
        expected_sum = sum(
            float(m.total if m.total is not None else ((m.total_internal or 0) + (m.external or 0)))
            for m in Mark.objects.filter(student=stu_a, publish_status='PUBLISHED', subject__semester=stu_a.semester)
        )
        self.assertAlmostEqual(float(me_row['total_marks']), round(expected_sum, 2), places=2)
        self.assertEqual(res.data['my_rank'], me_row['rank'])

    def test_notices_pdf_jpg_upload_teacher_and_admin_student_view(self):
        """Verify Teacher & Admin can attach PDF/JPG to notices, Students view them, invalid types rejected."""
        import tempfile
        from django.test import override_settings
        from django.core.files.uploadedfile import SimpleUploadedFile

        with tempfile.TemporaryDirectory() as tmp_media:
            with override_settings(MEDIA_ROOT=tmp_media):
                self._login('TCH001')
                bad_file = SimpleUploadedFile('virus.exe', b'MZ...', content_type='application/octet-stream')
                self.assertEqual(
                    self.client.post('/api/announcements/', {
                        'title': 'Bad File Notice', 'content': 'Should fail',
                        'attachment': bad_file,
                    }, format='multipart').status_code,
                    400,
                )

                jpg_file = SimpleUploadedFile('circular.jpg', b'\xff\xd8\xff\xe0testjpg', content_type='image/jpeg')
                res_t = self.client.post('/api/announcements/', {
                    'title': 'Lab Exam Image Notice', 'content': 'See attached schedule',
                    'priority': 'HIGH', 'attachment': jpg_file,
                }, format='multipart')
                self.assertEqual(res_t.status_code, 201, res_t.content)
                self.assertEqual(res_t.data['attachment_type'], 'IMAGE')
                self.assertTrue(res_t.data['attachment_url'].startswith('/api/media/'))

                self._login('ADM001')
                pdf_file = SimpleUploadedFile('exam_rules.pdf', b'%PDF-1.4\n%test', content_type='application/pdf')
                res_a = self.client.post('/api/announcements/', {
                    'title': 'Exam Rules PDF', 'content': 'Read PDF carefully',
                    'priority': 'URGENT', 'attachment': pdf_file,
                }, format='multipart')
                self.assertEqual(res_a.status_code, 201, res_a.content)
                self.assertEqual(res_a.data['attachment_type'], 'PDF')

                # Student sees both notices + attachments, cannot create or delete
                self._login('1DB21CS001')
                stu_list = self.client.get('/api/announcements/').data
                rows = stu_list.get('results', stu_list)
                titles = {n['title'] for n in rows}
                self.assertIn('Lab Exam Image Notice', titles)
                self.assertIn('Exam Rules PDF', titles)
                self.assertEqual(self.client.delete(f"/api/announcements/{res_t.data['id']}/").status_code, 403)

                # Teacher cannot delete Admin's notice, CAN delete own
                self._login('TCH001')
                self.assertEqual(self.client.delete(f"/api/announcements/{res_a.data['id']}/").status_code, 403)
                self.assertEqual(self.client.delete(f"/api/announcements/{res_t.data['id']}/").status_code, 204)

    def test_bulk_semester_promotion_and_elective_seat_limits(self):
        """Verify Admin bulk semester promotion and student elective selection seat caps."""
        self._login('TCH001')
        self.assertEqual(self.client.post('/api/users/bulk_promote/', {'from_semester': 5}, format='json').status_code, 403)

        self._login('ADM001')
        dept = Department.objects.get(code='CSE')
        dry = self.client.post('/api/users/bulk_promote/', {
            'department': dept.id, 'from_semester': 5, 'section': 'A', 'dry_run': True,
        }, format='json')
        self.assertEqual(dry.status_code, 200)
        self.assertGreater(dry.data['promoted_count'], 0)

        promo = self.client.post('/api/users/bulk_promote/', {
            'department': dept.id, 'from_semester': 5, 'section': 'A', 'dry_run': False,
        }, format='json')
        self.assertEqual(promo.status_code, 200)
        self.assertEqual(promo.data['to_semester'], 6)
        self.assertEqual(User.objects.get(usn='1DB21CS001').semester, 6)

        # Create Elective Selection Window for Sem 6 with seat_limit=1 on first option
        subj_a = Subject.objects.create(code='21CS61', name='Cloud Architecture', department=dept, semester=6, credits=3)
        subj_b = Subject.objects.create(code='21CS62', name='Edge AI Systems', department=dept, semester=6, credits=3)
        grp_res = self.client.post('/api/electives/', {
            'title': 'Sem 6 Professional Elective',
            'elective_type': 'PROFESSIONAL',
            'department': dept.id,
            'semester': 6,
            'is_open': True,
            'options_input': [
                {'subject': str(subj_a.id), 'seat_limit': 1},
                {'subject': str(subj_b.id), 'seat_limit': 10},
            ],
        }, format='json')
        self.assertEqual(grp_res.status_code, 201, grp_res.content)
        grp_id = grp_res.data['id']
        opt_a = next(o for o in grp_res.data['options'] if o['subject_code'] == '21CS61')
        opt_b = next(o for o in grp_res.data['options'] if o['subject_code'] == '21CS62')

        # Student 1 takes last seat on opt_a
        self._login('1DB21CS001')
        sel1 = self.client.post(f'/api/electives/{grp_id}/select/', {'option_id': opt_a['id']}, format='json')
        self.assertEqual(sel1.status_code, 200, sel1.content)

        # Student 2 (promoted in Sec A) gets 400 on full opt_a, succeeds on opt_b
        self._login('1DB21CS002')
        sel_full = self.client.post(f'/api/electives/{grp_id}/select/', {'option_id': opt_a['id']}, format='json')
        self.assertEqual(sel_full.status_code, 400)
        sel2 = self.client.post(f'/api/electives/{grp_id}/select/', {'option_id': opt_b['id']}, format='json')
        self.assertEqual(sel2.status_code, 200)

        # Admin & Teacher can view roster
        self._login('ADM001')
        roster = self.client.get(f'/api/electives/{grp_id}/rosters/')
        self.assertEqual(roster.status_code, 200)
        self.assertEqual(len(roster.data), 2)

    def test_see_hall_ticket_eligibility_cutoffs_and_qr_verification(self):
        """Verify Hall Ticket stays locked until attendance & CIE cutoffs pass, then generates verifiable QR."""
        from datetime import timedelta
        exam_date = (timezone.localdate() + timedelta(days=10)).isoformat()

        dept = Department.objects.get(code='CSE')
        subj = Subject.objects.get(code='21CS51')
        stu = User.objects.get(usn='1DB21CS001')

        # Make attendance & CIE explicitly failing for 21CS51
        AttendanceRecord.objects.update_or_create(
            student=stu, subject=subj, defaults={'total_classes': 40, 'attended_classes': 20}  # 50% < 75%
        )
        Mark.objects.update_or_create(
            student=stu, subject=subj, defaults={'ia1': 5, 'ia2': 5, 'ia3': 5, 'assignment': 2, 'external': 0}  # low CIE
        )

        self._login('ADM001')
        sess = self.client.post('/api/exam-sessions/', {
            'title': 'ODD SEE 2026', 'academic_year': '2026-27', 'department': dept.id, 'semester': 5,
        }, format='json')
        self.assertEqual(sess.status_code, 201, sess.content)
        sess_id = sess.data['id']

        tt = self.client.post(f'/api/exam-sessions/{sess_id}/add_timetable/', {
            'subject': str(subj.id), 'exam_date': exam_date, 'start_time': '09:30 AM', 'end_time': '12:30 PM', 'default_room': 'LH-101',
        }, format='json')
        self.assertEqual(tt.status_code, 201, tt.content)

        # Student sees locked Hall Ticket when cutoffs are unmet (assuming only 21CS51 or any failing subject)
        self._login(stu.usn)
        locked_ht = self.client.get(f'/api/exam-sessions/{sess_id}/hall_ticket/')
        self.assertEqual(locked_ht.status_code, 200)
        self.assertFalse(locked_ht.data['eligible'])
        self.assertIsNone(locked_ht.data['qr_svg'])
        self.assertIsNone(locked_ht.data['verification_token'])

        # Satisfy attendance (>=75%) and CIE (>=40%) for 21CS51 -> Hall Ticket & QR unlocked
        AttendanceRecord.objects.filter(student=stu, subject=subj).update(total_classes=40, attended_classes=36)
        m = Mark.objects.get(student=stu, subject=subj)
        m.ia1, m.ia2, m.assignment = 22, 24, 8
        m.save()

        unlocked_ht = self.client.get(f'/api/exam-sessions/{sess_id}/hall_ticket/')
        self.assertEqual(unlocked_ht.status_code, 200)
        self.assertTrue(unlocked_ht.data['eligible'], unlocked_ht.data)
        self.assertIn('<svg', unlocked_ht.data['qr_svg'])
        token = unlocked_ht.data['verification_token']
        self.assertIsNotNone(token)

        # Teacher/Invigilator verifies QR token cleanly (and phone-scan AllowAny returns full Hall Ticket details)
        self._login('TCH001')
        ver = self.client.get(f'/api/exams/verify/{token}/')
        self.assertEqual(ver.status_code, 200)
        self.assertTrue(ver.data['valid'])
        self.assertEqual(ver.data['student']['usn'], stu.usn)
        self.assertGreater(len(ver.data['subject_checks']), 0)
        self.assertIn('session_title', ver.data)
        self.assertIn('room_number', ver.data)

        # Public QR scan (anonymous client) with full URL/token returns verified Hall Ticket details
        anon_client = APIClient()
        pub_ver = anon_client.get(f'/api/exams/verify/https://dbit.example.com/ht/{token}/')
        self.assertEqual(pub_ver.status_code, 200)
        self.assertTrue(pub_ver.data['valid'])
        self.assertEqual(pub_ver.data['student']['usn'], stu.usn)

        # Teacher can also create an Elective Window, Exam Session, Timetable, Seat Allotment, and generate Hall Ticket
        elec = self.client.post('/api/electives/', {
            'title': 'Teacher Elective Window',
            'elective_type': 'OPEN',
            'department': dept.id,
            'semester': 5,
            'is_open': True,
            'options_input': [{'subject': str(subj.id), 'seat_limit': 30}],
        }, format='json')
        self.assertEqual(elec.status_code, 201, elec.content)

        t_sess = self.client.post('/api/exam-sessions/', {
            'title': 'Teacher SEE Session', 'academic_year': '2026-27',
            'department': dept.id, 'semester': 5,
        }, format='json')
        self.assertEqual(t_sess.status_code, 201, t_sess.content)
        t_sess_id = t_sess.data['id']
        self.assertEqual(self.client.post(f'/api/exam-sessions/{t_sess_id}/add_timetable/', {
            'subject': str(subj.id), 'exam_date': exam_date, 'start_time': '02:00 PM', 'end_time': '05:00 PM', 'default_room': 'LH-202',
        }, format='json').status_code, 201)
        self.assertEqual(self.client.post(f'/api/exam-sessions/{t_sess_id}/auto_allot_seats/', {
            'room_prefix': 'LH-', 'start_room': 202, 'seats_per_room': 30, 'section': 'A',
        }, format='json').status_code, 200)
        t_ht = self.client.get(
            f'/api/exam-sessions/{t_sess_id}/hall_ticket/?student_id={stu.id}',
            HTTP_ORIGIN='http://127.0.0.1:4173',
        )
        self.assertEqual(t_ht.status_code, 200)
        self.assertTrue(t_ht.data['eligible'])
        self.assertIn('<svg', t_ht.data['qr_svg'])
        self.assertNotIn('127.0.0.1', t_ht.data['qr_svg'])

        # Teacher can upload JPG/PDF exam timetable attachment and Student receives its URL
        import tempfile
        from django.test import override_settings
        from django.core.files.uploadedfile import SimpleUploadedFile

        with tempfile.TemporaryDirectory() as tmp_media:
            with override_settings(MEDIA_ROOT=tmp_media):
                self._login('TCH001')
                tt_jpg = SimpleUploadedFile('see_timetable.jpg', b'\xff\xd8\xff\xe0tt', content_type='image/jpeg')
                up_jpg = self.client.patch(f'/api/exam-sessions/{t_sess_id}/', {
                    'timetable_attachment': tt_jpg,
                }, format='multipart')
                self.assertEqual(up_jpg.status_code, 200, up_jpg.content)
                self.assertEqual(up_jpg.data['timetable_attachment_type'], 'IMAGE')
                self.assertTrue(up_jpg.data['timetable_attachment_url'].startswith('/api/media/'))

                # Verify actual media bytes are served via /api/media/ without X-Frame-Options DENY
                dl_jpg = self.client.get(up_jpg.data['timetable_attachment_url'])
                self.assertEqual(dl_jpg.status_code, 200)
                self.assertNotEqual(dl_jpg.headers.get('X-Frame-Options'), 'DENY')
                dl_bytes = b''.join(dl_jpg.streaming_content) if dl_jpg.streaming else dl_jpg.content
                self.assertTrue(dl_bytes.startswith(b'\xff\xd8\xff'))

                tt_pdf = SimpleUploadedFile('see_timetable.pdf', b'%PDF-1.4\n%tt', content_type='application/pdf')
                up_pdf = self.client.patch(f'/api/exam-sessions/{t_sess_id}/', {
                    'timetable_attachment': tt_pdf,
                }, format='multipart')
                self.assertEqual(up_pdf.status_code, 200, up_pdf.content)
                self.assertEqual(up_pdf.data['timetable_attachment_type'], 'PDF')
                dl_pdf = self.client.get(up_pdf.data['timetable_attachment_url'])
                self.assertEqual(dl_pdf.status_code, 200)
                self.assertNotEqual(dl_pdf.headers.get('X-Frame-Options'), 'DENY')

                self._login(stu.usn)
                stu_ht = self.client.get(f'/api/exam-sessions/{t_sess_id}/hall_ticket/')
                self.assertEqual(stu_ht.status_code, 200)
                self.assertEqual(stu_ht.data['session']['timetable_attachment_type'], 'PDF')
                self.assertTrue(stu_ht.data['session']['timetable_attachment_url'].startswith('/api/media/'))

                # Student uploads a JPG Hall Ticket for verification -> Teacher verifies it
                from io import BytesIO
                from PIL import Image
                buf = BytesIO()
                Image.new('RGB', (40, 40), color='blue').save(buf, format='JPEG')
                valid_jpg_bytes = buf.getvalue()

                ht_upload = self.client.post(f'/api/exam-sessions/{t_sess_id}/upload_hall_ticket/', {
                    'file': SimpleUploadedFile('my_hall_ticket.jpg', valid_jpg_bytes, content_type='image/jpeg'),
                }, format='multipart')
                self.assertEqual(ht_upload.status_code, 201, ht_upload.content)
                self.assertEqual(ht_upload.data['verification_status'], 'PENDING')
                seat_id = ht_upload.data['id']

                self._login('TCH001')
                rev = self.client.post(f'/api/exam-sessions/{t_sess_id}/verify_uploaded_ticket/', {
                    'seat_id': seat_id, 'action': 'VERIFY', 'remarks': 'Verified against college records',
                }, format='json')
                self.assertEqual(rev.status_code, 200, rev.content)
                self.assertEqual(rev.data['verification_status'], 'VERIFIED')

                # Direct JPG verification (corrupted HTML-as-JPEG rejected 400; real JPEG + USN passes 200)
                bad_img = self.client.post('/api/exams/verify-file/', {
                    'file': SimpleUploadedFile('fake.jpeg', b'<!doctype html><html></html>', content_type='image/jpeg'),
                    'usn': stu.usn,
                }, format='multipart')
                self.assertEqual(bad_img.status_code, 400)

                ok_img = self.client.post('/api/exams/verify-file/', {
                    'file': SimpleUploadedFile('scan.jpg', valid_jpg_bytes, content_type='image/jpeg'),
                    'usn': stu.usn,
                    'session_id': t_sess_id,
                }, format='multipart')
                self.assertEqual(ok_img.status_code, 200, ok_img.content)
                self.assertTrue(ok_img.data['valid'])
                self.assertEqual(ok_img.data['student']['usn'], stu.usn)

                # Verify ISO-18004 QR encoder format info & Reed-Solomon parity
                from erp.qr import _format_bits, _build_matrix, _encode_data, _rs_remainder, _VERSION_SPECS
                self.assertEqual(_format_bits(0), 0x77c4)
                self.assertEqual(_format_bits(2), 0x7daa)
                qr_payload = f'DBIT|HT|{token}|{stu.usn}'
                v, cws = _encode_data(qr_payload.encode('utf-8'))
                self.assertTrue(all(x == 0 for x in _rs_remainder(cws, _VERSION_SPECS[v][2])))
                grid = _build_matrix(qr_payload)
                coords1 = [(8,0),(8,1),(8,2),(8,3),(8,4),(8,5),(8,7),(8,8),(7,8),(5,8),(4,8),(3,8),(2,8),(1,8),(0,8)]
                fmt_read = 0
                for r, c in coords1:
                    fmt_read = (fmt_read << 1) | (1 if grid[r][c] else 0)
                mask_id = ((fmt_read ^ 0x5412) >> 10) & 0b111
                self.assertEqual(_format_bits(mask_id), fmt_read)

    def test_notifications_unread_badges_for_notices_and_queries(self):
        """New notices and queries trigger unread counts until since timestamp advances."""
        from urllib.parse import quote
        cse = Department.objects.get(code='CSE')
        subj = Subject.objects.filter(department=cse, semester=5).first()
        student = User.objects.filter(role='STUDENT', approval_status='APPROVED', department=cse, semester=5, section='A').first()

        # Baseline server timestamp for student and admin
        self._login(student.usn)
        base_stu = self.client.get('/api/notifications/summary/').data['server_time']

        self._login('ADM001')
        base_adm = self.client.get('/api/notifications/summary/').data['server_time']

        # Admin publishes a notice -> student gets unread_notices >= 1, admin gets 0 (own notice)
        pub = self.client.post('/api/announcements/', {
            'title': 'Exam Form Deadline',
            'content': 'Submit exam forms by Friday.',
            'priority': 'HIGH',
        }, format='json')
        self.assertEqual(pub.status_code, 201, pub.content)

        adm_after_pub = self.client.get(f'/api/notifications/summary/?notices_since={quote(base_adm)}&queries_since={quote(base_adm)}')
        self.assertEqual(adm_after_pub.data['unread_notices'], 0)

        self._login(student.usn)
        stu_notice = self.client.get(f'/api/notifications/summary/?notices_since={quote(base_stu)}&queries_since={quote(base_stu)}')
        self.assertGreaterEqual(stu_notice.data['unread_notices'], 1)
        self.assertEqual(stu_notice.data['unread_queries'], 0)

        # Student creates a query -> student has 0 unread query, admin gets unread_queries >= 1
        q_res = self.client.post('/api/queries/', {
            'subject': str(subj.id),
            'category': 'MARKS_DISCREPANCY',
            'title': 'Check IA1 total',
            'description': 'Please verify question 3 marks.',
        }, format='json')
        self.assertEqual(q_res.status_code, 201, q_res.content)
        qid = q_res.data['id']

        stu_after_q = self.client.get(f'/api/notifications/summary/?notices_since={quote(base_stu)}&queries_since={quote(base_stu)}')
        self.assertEqual(stu_after_q.data['unread_queries'], 0)

        self._login('ADM001')
        adm_q = self.client.get(f'/api/notifications/summary/?notices_since={quote(base_adm)}&queries_since={quote(base_adm)}')
        self.assertGreaterEqual(adm_q.data['unread_queries'], 1)

        # Admin marks queries seen and replies -> student gets unread_queries >= 1
        adm_seen = adm_q.data['server_time']
        rep = self.client.post(f'/api/queries/{qid}/reply/', {
            'message': 'Verified and updated.',
            'status': 'RESOLVED',
        }, format='json')
        self.assertEqual(rep.status_code, 200, rep.content)

        adm_after_rep = self.client.get(f'/api/notifications/summary/?notices_since={quote(adm_seen)}&queries_since={quote(adm_seen)}')
        self.assertEqual(adm_after_rep.data['unread_queries'], 0)

        self._login(student.usn)
        stu_after_rep = self.client.get(f'/api/notifications/summary/?notices_since={quote(stu_notice.data["server_time"])}&queries_since={quote(base_stu)}')
        self.assertEqual(stu_after_rep.data['unread_notices'], 0)
        self.assertGreaterEqual(stu_after_rep.data['unread_queries'], 1)

    def test_cie_uses_avg_of_all_three_ias_plus_components(self):
        """Final CIE applies (IA1+IA2+IA3)/3 reduced to 15 (*0.375) or 25 (/1.6) + assignment + project + lab."""
        self._login('TCH001')
        subj = Subject.objects.get(code='21CS51')
        stu = User.objects.get(usn='1DB21CS002')

        # Unconfigured subject uses direct IA average
        res = self.client.post('/api/marks/bulk_save/', {
            'marks': [{
                'student_id': str(stu.id),
                'subject_id': str(subj.id),
                'ia1': 12,
                'ia2': 28,
                'ia3': 25,
                'assignment': 9,
                'project': 8,
                'lab': 10,
            }]
        }, format='json')
        self.assertEqual(res.status_code, 200, res.content)
        self.assertEqual(Mark.objects.get(student=stu, subject=subj).total_internal, 48.67)

        # Reduce IA to 15 -> ((12+28+25)/3)*0.375 + 9 + 8 + 10 = 35.12
        s15 = self.client.post(f'/api/subjects/{subj.id}/set_ia_scale/', {'ia_reduced_to': 15}, format='json')
        self.assertEqual(s15.status_code, 200, s15.content)
        self.assertEqual(s15.data['ia_reduced_to'], 15)
        self.assertEqual(Mark.objects.get(student=stu, subject=subj).total_internal, 35.12)

        # Reduce IA to 25 -> ((12+28+25)/3)/1.6 + 9 + 8 + 10 = 40.54
        s25 = self.client.post(f'/api/subjects/{subj.id}/set_ia_scale/', {'ia_reduced_to': 25}, format='json')
        self.assertEqual(s25.status_code, 200, s25.content)
        self.assertEqual(s25.data['ia_reduced_to'], 25)
        self.assertEqual(Mark.objects.get(student=stu, subject=subj).total_internal, 40.54)

        # Unassigned subject and students are blocked from changing IA scale
        other_subj = Subject.objects.get(code='21CS54')
        self.assertEqual(self.client.post(f'/api/subjects/{other_subj.id}/set_ia_scale/', {'ia_reduced_to': 15}, format='json').status_code, 404)
        self._login(stu.usn)
        self.assertEqual(self.client.post(f'/api/subjects/{subj.id}/set_ia_scale/', {'ia_reduced_to': 15}, format='json').status_code, 403)

    def test_dbit_pdf_import_extracts_all_pages_and_commits_with_scale(self):
        """Verify DBIT-format 2-page PDF with merged headers, blank T1, and 15/25 reduction commits cleanly."""
        from django.core.files.uploadedfile import SimpleUploadedFile

        def _build_two_page_dbit_pdf():
            # Minimal valid 2-page PDF with bordered table lines + text in DBIT marksheet coordinates
            col_xs = [20, 48, 120, 230, 255, 280, 305, 355, 405, 455, 535, 600, 665, 730]

            def draw_row(cmds, y_top, y_bot, cells):
                cmds.append(f"20 {y_bot} {col_xs[-1] - 20} {y_top - y_bot} re S")
                for x in col_xs[1:-1]:
                    cmds.append(f"{x} {y_bot} m {x} {y_top} l S")
                y_text = (y_top + y_bot) / 2 - 3
                for idx, val in enumerate(cells):
                    if not val:
                        continue
                    safe = str(val).replace('(', '\\(').replace(')', '\\)')
                    cmds.append(f"BT /F1 7 Tf {col_xs[idx] + 3} {y_text} Td ({safe}) Tj ET")

            p1 = [
                "BT /F1 10 Tf 40 770 Td (DON BOSCO INSTITUTE OF TECHNOLOGY, BANGALORE-560074) Tj ET",
                "BT /F1 9 Tf 40 755 Td (SEM : 7B Sub Code: BCS701 Sub Name: Internet of Things) Tj ET",
            ]
            # Two-row merged header
            draw_row(p1, 740, 720, ["", "", "", "T1", "T2", "T3", "", "", "", "Proj", "Theory", "Practi", "Total"])
            draw_row(p1, 720, 700, ["Sl. No.", "USN", "Student Name", "", "", "", "Out of 40 M", "Out of 15 M", "Out of 15 M", "ect+Assign(10)", "Total(25)", "cal(25)", "out of 50"])
            # Row 1: full marks
            draw_row(p1, 700, 682, ["1", "1DB23CS002", "ABHISHEK S TONSE", "40", "35", "34", "36.33", "14", "14", "10", "23.63", "25", "49"])
            # Row 2: blank T1
            draw_row(p1, 682, 664, ["28", "1DB23CS107", "KULAKEERTHI K K", "", "36", "22", "19.33", "7", "8", "10", "17.25", "25", "43"])

            p2 = []
            draw_row(p2, 740, 720, ["", "", "", "T1", "T2", "T3", "", "", "", "Proj", "Theory", "Practi", "Total"])
            draw_row(p2, 720, 700, ["Sl. No.", "USN", "Student Name", "", "", "", "Out of 40 M", "Out of 15 M", "Out of 15 M", "ect+Assign(10)", "Total(25)", "cal(25)", "out of 50"])
            draw_row(p2, 700, 682, ["29", "1DB23CS108", "KUSUMA M", "40", "36", "36", "37.33", "14", "14", "10", "24", "25", "49"])

            s1 = "\n".join(p1).encode('latin-1')
            s2 = "\n".join(p2).encode('latin-1')
            objs = [
                b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
                b"2 0 obj\n<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>\nendobj\n",
                b"3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 792 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 6 0 R >>\nendobj\n",
                b"4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 792 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 7 0 R >>\nendobj\n",
                b"5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
                f"6 0 obj\n<< /Length {len(s1)} >>\nstream\n".encode('latin-1') + s1 + b"\nendstream\nendobj\n",
                f"7 0 obj\n<< /Length {len(s2)} >>\nstream\n".encode('latin-1') + s2 + b"\nendstream\nendobj\n",
            ]
            out = bytearray(b"%PDF-1.4\n")
            offsets = []
            for obj in objs:
                offsets.append(len(out))
                out.extend(obj)
            xref_pos = len(out)
            out.extend(f"xref\n0 {len(objs) + 1}\n0000000000 65535 f \n".encode('latin-1'))
            for off in offsets:
                out.extend(f"{off:010d} 00000 n \n".encode('latin-1'))
            out.extend(f"trailer\n<< /Size {len(objs) + 1} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF".encode('latin-1'))
            return bytes(out)

        cse = Department.objects.get(code='CSE')
        bcs701 = Subject.objects.create(
            code='BCS701', name='Internet of Things', department=cse, semester=7, credits=4,
            max_internal=50, max_external=100, has_assignment=True, has_project=False, has_lab=False,
        )
        self._login('ADM001')
        pdf_bytes = _build_two_page_dbit_pdf()
        res = self.client.post('/api/import/pdf/', {
            'file': SimpleUploadedFile('iot_marks.pdf', pdf_bytes, content_type='application/pdf'),
        }, format='multipart')
        self.assertEqual(res.status_code, 200, res.content)
        self.assertEqual(res.data['subject_code'], 'BCS701')
        self.assertEqual(res.data['subject_name'], 'Internet of Things')
        self.assertEqual(res.data['semester'], 7)
        self.assertEqual(res.data['section'], 'B')
        self.assertEqual(res.data['matched_subject_id'], str(bcs701.id))
        self.assertEqual(res.data['pages_processed'], 2)
        self.assertEqual(len(res.data['students']), 3)

        by_usn = {s['usn']: s for s in res.data['students']}
        self.assertEqual(by_usn['1DB23CS002']['ia1'], 40.0)
        self.assertEqual(by_usn['1DB23CS002']['assignment'], 10.0)
        self.assertEqual(by_usn['1DB23CS002']['lab'], 25.0)
        self.assertIsNone(by_usn['1DB23CS107']['ia1'])
        self.assertEqual(by_usn['1DB23CS107']['ia2'], 36.0)
        self.assertEqual(by_usn['1DB23CS108']['ia3'], 36.0)

        # Pre-register & approve only 2 students; leave 1DB23CS108 unregistered to confirm NO auto-create/auto-approve
        User.objects.create_user(
            username='1DB23CS002', usn='1DB23CS002', gmail='s002@dbit.edu', password='password123',
            first_name='Abhishek', last_name='Tonse', role='STUDENT', approval_status='APPROVED',
            department=cse, semester=7, section='B',
        )
        User.objects.create_user(
            username='1DB23CS107', usn='1DB23CS107', gmail='s107@dbit.edu', password='password123',
            first_name='Kulakeerthi', last_name='K K', role='STUDENT', approval_status='APPROVED',
            department=cse, semester=7, section='B',
        )

        # Commit with IA reduced to 15 (* 0.375)
        commit_res = self.client.post('/api/import/commit/', {
            'subject_id': str(bcs701.id),
            'section': 'B',
            'ia_reduced_to': 15,
            'students': res.data['students'],
        }, format='json')
        self.assertEqual(commit_res.status_code, 200, commit_res.content)
        self.assertEqual(commit_res.data['created'], 2)
        self.assertEqual(commit_res.data['skipped'], 1)
        self.assertEqual(commit_res.data['enrolled'], 0)
        self.assertFalse(User.objects.filter(usn='1DB23CS108').exists())
        bcs701.refresh_from_db()
        self.assertEqual(bcs701.ia_reduced_to, 15)
        self.assertTrue(bcs701.has_lab)
        # (40+35+34)/3 * 0.375 + 10 + 25 = 48.625 -> 48.62
        m1 = Mark.objects.get(student__usn='1DB23CS002', subject=bcs701)
        self.assertEqual(m1.total_internal, 48.62)
        # (0+36+22)/3 * 0.375 + 10 + 25 = 42.25
        m2 = Mark.objects.get(student__usn='1DB23CS107', subject=bcs701)
        self.assertEqual(m2.total_internal, 42.25)
