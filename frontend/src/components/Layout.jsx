import { Outlet, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useState, useEffect } from 'react';
import {
  LayoutDashboard, Users, BookOpen, GraduationCap,
  BarChart3, FileText, Bell, Settings, LogOut, Menu, X, Shield,
  Upload, Calendar, CalendarDays, ClipboardCheck, MessageSquare, Brain, Target,
  Building2, CheckCircle, FileBarChart, PenLine, ExternalLink, Download, Layers, Ticket
} from 'lucide-react';

const navByRole = {
  DEVELOPER: [
    { to: '/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
    { to: '/system-config', icon: Settings, label: 'System Config' },
    { to: '/system-logs', icon: Shield, label: 'System Logs' },
    { to: '/audit-logs', icon: FileText, label: 'Audit Logs' },
    { to: '/users', icon: Users, label: 'Users' },
    { to: '/approvals', icon: CheckCircle, label: 'Approvals' },
    { to: '/departments', icon: Building2, label: 'Departments' },
    { to: '/subjects', icon: BookOpen, label: 'Subjects' },
    { to: '/electives', icon: Layers, label: 'Electives' },
    { to: '/exams', icon: Ticket, label: 'Exams & Hall Ticket' },
    { to: '/admin-analytics', icon: BarChart3, label: 'Dept Analytics' },
    { to: '/announcements', icon: Bell, label: 'Notices' },
    { to: '/events', icon: CalendarDays, label: 'Events' },
    { to: '/course-surveys', icon: ClipboardCheck, label: 'Course Surveys' },
  ],
  ADMIN: [
    { to: '/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
    { to: '/approvals', icon: CheckCircle, label: 'Approvals' },
    { to: '/users', icon: Users, label: 'Users' },
    { to: '/departments', icon: Building2, label: 'Departments' },
    { to: '/subjects', icon: BookOpen, label: 'Subjects' },
    { to: '/electives', icon: Layers, label: 'Electives' },
    { to: '/exams', icon: Ticket, label: 'Exams & Hall Ticket' },
    { to: '/marks-entry', icon: PenLine, label: 'Internal Marks' },
    { to: '/external-marks', icon: ExternalLink, label: 'External Marks' },
    { to: '/import-marks', icon: Upload, label: 'Import Marks' },
    { to: '/mark-publishing', icon: FileBarChart, label: 'Result Status' },
    { to: '/admin-analytics', icon: BarChart3, label: 'Dept & Attendance' },
    { to: '/teacher-analytics', icon: Target, label: 'Subject Analytics' },
    { to: '/co-management', icon: Target, label: 'CO/OBE' },
    { to: '/course-surveys', icon: ClipboardCheck, label: 'Course Surveys' },
    { to: '/query-management', icon: MessageSquare, label: 'Queries' },
    { to: '/announcements', icon: Bell, label: 'Notices' },
    { to: '/events', icon: CalendarDays, label: 'Events' },
    { to: '/audit-logs', icon: FileText, label: 'Audit Logs' },
  ],
  TEACHER: [
    { to: '/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
    { to: '/marks-entry', icon: PenLine, label: 'Internal Marks' },
    { to: '/external-marks', icon: ExternalLink, label: 'External Marks' },
    { to: '/import-marks', icon: Upload, label: 'Import Marks' },
    { to: '/attendance-entry', icon: Calendar, label: 'Attendance' },
    { to: '/teacher-analytics', icon: BarChart3, label: 'Subject Analytics' },
    { to: '/co-management', icon: Target, label: 'CO/OBE' },
    { to: '/course-surveys', icon: ClipboardCheck, label: 'Course Surveys' },
    { to: '/electives', icon: Layers, label: 'Electives' },
    { to: '/exams', icon: Ticket, label: 'Exams & Hall Ticket' },
    { to: '/query-management', icon: MessageSquare, label: 'Queries' },
    { to: '/announcements', icon: Bell, label: 'Notices' },
    { to: '/events', icon: CalendarDays, label: 'Events' },
  ],
  STUDENT: [
    { to: '/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
    { to: '/results', icon: GraduationCap, label: 'My Results' },
    { to: '/exams', icon: Ticket, label: 'Exam & Hall Ticket' },
    { to: '/electives', icon: Layers, label: 'Electives' },
    { to: '/attendance', icon: Calendar, label: 'Attendance' },
    { to: '/what-if', icon: Target, label: 'What-If Simulator' },
    { to: '/course-surveys', icon: ClipboardCheck, label: 'Course Surveys' },
    { to: '/queries', icon: MessageSquare, label: 'Queries' },
    { to: '/announcements', icon: Bell, label: 'Notices' },
    { to: '/events', icon: CalendarDays, label: 'Events' },
    { to: '/ai-assistant', icon: Brain, label: 'AI Assistant' },
  ],
};

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [installPrompt, setInstallPrompt] = useState(null);
  const links = navByRole[user?.role] || [];

  useEffect(() => {
    const handler = (e) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleInstall = async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  };

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const roleBadgeColor = {
    DEVELOPER: 'bg-purple-100 text-purple-800',
    ADMIN: 'bg-blue-100 text-blue-800',
    TEACHER: 'bg-emerald-100 text-emerald-800',
    STUDENT: 'bg-amber-100 text-amber-800',
  };

  return (
    <div className="flex h-screen overflow-hidden bg-slate-50">
      <aside className={`fixed inset-y-0 left-0 z-50 w-64 bg-white border-r border-slate-200 flex flex-col transform transition-transform lg:translate-x-0 lg:static lg:inset-auto no-print ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="flex items-center justify-between h-16 px-4 border-b border-slate-200 shrink-0">
          <div className="flex items-center gap-2.5">
            <img
              src="/dbit-logo.png"
              alt="DBIT Logo"
              className="w-10 h-10 rounded-xl object-contain bg-white border border-slate-200 p-0.5 shrink-0"
            />
            <div>
              <h1 className="text-sm font-bold text-slate-800 leading-tight">DBIT ERP</h1>
              <p className="text-[10px] text-slate-500">Autonomous System</p>
            </div>
          </div>
          <button onClick={() => setSidebarOpen(false)} className="lg:hidden p-1 rounded hover:bg-slate-100">
            <X size={20} />
          </button>
        </div>

        <div className="px-4 py-3 border-b border-slate-100 shrink-0">
          <p className="text-sm font-semibold text-slate-800 truncate">{user?.first_name} {user?.last_name}</p>
          <p className="text-xs text-slate-500 font-mono truncate">{user?.usn}</p>
          <span className={`inline-block mt-1.5 text-[10px] font-semibold px-2 py-0.5 rounded-full ${roleBadgeColor[user?.role]}`}>
            {user?.role}
          </span>
        </div>

        <nav className="flex-1 overflow-y-auto py-2 px-2 space-y-0.5">
          {links.map(({ to, icon: Icon, label }) => (
            <NavLink
              key={to}
              to={to}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2 rounded-xl text-sm transition-colors ${
                  isActive
                    ? 'bg-blue-50 text-blue-700 font-semibold'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`
              }
            >
              <Icon size={17} />
              {label}
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-slate-200 p-2 shrink-0 space-y-0.5">
          {installPrompt && (
            <button onClick={handleInstall} className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm text-blue-700 bg-blue-50 hover:bg-blue-100 font-medium">
              <Download size={17} /> Install App
            </button>
          )}
          <NavLink to="/profile" onClick={() => setSidebarOpen(false)}
            className="flex items-center gap-3 px-3 py-2 rounded-xl text-sm text-slate-600 hover:bg-slate-50">
            <Settings size={17} /> Profile
          </NavLink>
          <button onClick={handleLogout} className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm text-red-600 hover:bg-red-50">
            <LogOut size={17} /> Logout
          </button>
        </div>
      </aside>

      {sidebarOpen && <div className="fixed inset-0 bg-black/30 z-40 lg:hidden" onClick={() => setSidebarOpen(false)} />}

      <div className="flex-1 flex flex-col overflow-hidden">
        <header className="h-14 bg-white border-b border-slate-200 flex items-center px-4 lg:px-6 gap-4 no-print shrink-0">
          <button onClick={() => setSidebarOpen(true)} className="lg:hidden p-1.5 rounded-lg hover:bg-slate-100">
            <Menu size={20} />
          </button>
          <div className="flex-1" />
          <span className="text-xs font-medium text-slate-500 hidden sm:block">{user?.department_name}</span>
        </header>
        <main className="flex-1 overflow-y-auto p-4 lg:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
