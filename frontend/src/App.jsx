import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './contexts/AuthContext';
import Layout from './components/Layout';
import Login from './pages/Login';
import Register from './pages/Register';
import Dashboard from './pages/Dashboard';
import Profile from './pages/Profile';
import Events from './pages/Events';
import CourseSurveys from './pages/CourseSurveys';
import Electives from './pages/Electives';
import ExamsHallTicket from './pages/ExamsHallTicket';
import VerifyHallTicketPage from './pages/VerifyHallTicketPage';
// Admin pages
import UserManagement from './pages/admin/UserManagement';
import SubjectManagement from './pages/admin/SubjectManagement';
import DepartmentManagement from './pages/admin/DepartmentManagement';
import Approvals from './pages/admin/Approvals';
import AdminAnalytics from './pages/admin/AdminAnalytics';
import AnnouncementManager from './pages/admin/AnnouncementManager';
import MarkPublishing from './pages/admin/MarkPublishing';
// Teacher pages
import MarksEntry from './pages/teacher/MarksEntry';
import ExternalMarksEntry from './pages/teacher/ExternalMarksEntry';
import ImportMarks from './pages/teacher/ImportMarks';
import AttendanceEntry from './pages/teacher/AttendanceEntry';
import TeacherAnalytics from './pages/teacher/TeacherAnalytics';
import COManagement from './pages/teacher/COManagement';
import QueryManagement from './pages/teacher/QueryManagement';
// Student pages
import StudentResults from './pages/student/StudentResults';
import StudentAttendance from './pages/student/StudentAttendance';
import WhatIfSimulator from './pages/student/WhatIfSimulator';
import StudentQueries from './pages/student/StudentQueries';
import AIAssistant from './pages/student/AIAssistant';
// Developer pages
import SystemConfigPage from './pages/developer/SystemConfig';
import SystemLogs from './pages/developer/SystemLogs';
import AuditLogs from './pages/developer/AuditLogs';

function ProtectedRoute({ children, roles }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/dashboard" replace />;
  return children;
}

export default function App() {
  const { user } = useAuth();

  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to="/dashboard" /> : <Login />} />
      <Route path="/register" element={user ? <Navigate to="/dashboard" /> : <Register />} />
      <Route path="/ht/:token" element={<VerifyHallTicketPage />} />
      <Route path="/verify-hall-ticket/:token" element={<VerifyHallTicketPage />} />

      <Route path="/" element={<ProtectedRoute><Layout /></ProtectedRoute>}>
        <Route index element={<Navigate to="/dashboard" replace />} />
        <Route path="dashboard" element={<Dashboard />} />
        <Route path="profile" element={<Profile />} />
        <Route path="events" element={<Events />} />
        <Route path="course-surveys" element={<CourseSurveys />} />
        <Route path="announcements" element={<AnnouncementManager />} />
        <Route path="electives" element={<Electives />} />
        <Route path="exams" element={<ExamsHallTicket />} />

        {/* Admin / Developer routes */}
        <Route path="users" element={<ProtectedRoute roles={['ADMIN','DEVELOPER']}><UserManagement /></ProtectedRoute>} />
        <Route path="approvals" element={<ProtectedRoute roles={['ADMIN','DEVELOPER']}><Approvals /></ProtectedRoute>} />
        <Route path="departments" element={<ProtectedRoute roles={['ADMIN','DEVELOPER']}><DepartmentManagement /></ProtectedRoute>} />
        <Route path="subjects" element={<ProtectedRoute roles={['ADMIN','DEVELOPER']}><SubjectManagement /></ProtectedRoute>} />
        <Route path="admin-analytics" element={<ProtectedRoute roles={['ADMIN','DEVELOPER']}><AdminAnalytics /></ProtectedRoute>} />
        <Route path="mark-publishing" element={<ProtectedRoute roles={['ADMIN','DEVELOPER']}><MarkPublishing /></ProtectedRoute>} />

        {/* Teacher routes */}
        <Route path="marks-entry" element={<ProtectedRoute roles={['TEACHER','ADMIN','DEVELOPER']}><MarksEntry /></ProtectedRoute>} />
        <Route path="external-marks" element={<ProtectedRoute roles={['TEACHER','ADMIN','DEVELOPER']}><ExternalMarksEntry /></ProtectedRoute>} />
        <Route path="import-marks" element={<ProtectedRoute roles={['TEACHER','ADMIN','DEVELOPER']}><ImportMarks /></ProtectedRoute>} />
        <Route path="attendance-entry" element={<ProtectedRoute roles={['TEACHER']}><AttendanceEntry /></ProtectedRoute>} />
        <Route path="teacher-analytics" element={<ProtectedRoute roles={['TEACHER','ADMIN','DEVELOPER']}><TeacherAnalytics /></ProtectedRoute>} />
        <Route path="co-management" element={<ProtectedRoute roles={['TEACHER','ADMIN','DEVELOPER']}><COManagement /></ProtectedRoute>} />
        <Route path="query-management" element={<ProtectedRoute roles={['TEACHER','ADMIN','DEVELOPER']}><QueryManagement /></ProtectedRoute>} />

        {/* Student routes */}
        <Route path="results" element={<ProtectedRoute roles={['STUDENT']}><StudentResults /></ProtectedRoute>} />
        <Route path="attendance" element={<ProtectedRoute roles={['STUDENT']}><StudentAttendance /></ProtectedRoute>} />
        <Route path="what-if" element={<ProtectedRoute roles={['STUDENT']}><WhatIfSimulator /></ProtectedRoute>} />
        <Route path="queries" element={<ProtectedRoute roles={['STUDENT']}><StudentQueries /></ProtectedRoute>} />
        <Route path="ai-assistant" element={<ProtectedRoute roles={['STUDENT']}><AIAssistant /></ProtectedRoute>} />

        {/* Developer routes */}
        <Route path="system-config" element={<ProtectedRoute roles={['DEVELOPER']}><SystemConfigPage /></ProtectedRoute>} />
        <Route path="system-logs" element={<ProtectedRoute roles={['DEVELOPER']}><SystemLogs /></ProtectedRoute>} />
        <Route path="audit-logs" element={<ProtectedRoute roles={['DEVELOPER','ADMIN']}><AuditLogs /></ProtectedRoute>} />
      </Route>

      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}
