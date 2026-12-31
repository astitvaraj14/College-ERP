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
    <div className="flex h-[100dvh] w-full overflow-hidden bg-slate-50">
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-72 sm:w-64 h-[100dvh] max-h-[100dvh] overflow-hidden bg-white border-r border-slate-200 flex flex-col transform transition-transform duration-200 ease-out lg:translate-x-0 lg:static lg:inset-auto no-print ${
          sidebarOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full'
        }`}
      >
        <div className="safe-pt border-b border-slate-200 shrink-0 bg-white">
          <div className="flex items-center justify-between h-16 px-4">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src="/dbit-logo.png"
                alt="DBIT Logo"
                className="w-10 h-10 rounded-xl object-contain bg-white border border-slate-200 p-0.5 shrink-0"
              />
              <div className="min-w-0">
                <h1 className="text-sm font-bold text-slate-800 leading-tight truncate">DBIT ERP</h1>
                <p className="text-[10px] text-slate-500 truncate">Autonomous System</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              aria-label="Close navigation menu"
              className="lg:hidden p-2 -mr-1 rounded-xl text-slate-500 hover:bg-slate-100 active:bg-slate-200"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        <div className="px-4 py-3 border-b border-slate-100 shrink-0 bg-slate-50/50">
          <p className="text-sm font-semibold text-slate-800 truncate">{user?.first_name} {user?.last_name}</p>
          <p className="text-xs text-slate-500 font-mono truncate">{user?.usn}</p>
          <span className={`inline-block mt-1.5 text-[10px] font-semibold px-2 py-0.5 rounded-full ${roleBadgeColor[user?.role]}`}>
            {user?.role}
          </span>
        </div>

        <nav className="flex-1 min-h-0 overflow-y-auto ios-scroll py-2 px-2.5 space-y-1">
          {links.map(({ to, icon: Icon, label }) => (
            <NavLink
              key={to}
              to={to}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 lg:py-2 rounded-xl text-[15px] lg:text-sm transition-colors ${
                  isActive
                    ? 'bg-blue-50 text-blue-700 font-semibold'
                    : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900 active:bg-slate-100'
                }`
              }
            >
              <Icon size={18} className="shrink-0" />
              <span className="truncate">{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-slate-200 p-2.5 pb-[calc(0.625rem+var(--safe-area-bottom))] shrink-0 space-y-1 bg-white">
          {installPrompt && (
            <button onClick={handleInstall} className="w-full flex items-center gap-3 px-3 py-2.5 lg:py-2 rounded-xl text-sm text-blue-700 bg-blue-50 hover:bg-blue-100 font-medium">
              <Download size={17} /> Install App
            </button>
          )}
          <NavLink to="/profile" onClick={() => setSidebarOpen(false)}
            className="flex items-center gap-3 px-3 py-2.5 lg:py-2 rounded-xl text-[15px] lg:text-sm text-slate-600 hover:bg-slate-50">
            <Settings size={17} /> Profile
          </NavLink>
          <button onClick={handleLogout} className="w-full flex items-center gap-3 px-3 py-2.5 lg:py-2 rounded-xl text-[15px] lg:text-sm text-red-600 hover:bg-red-50">
            <LogOut size={17} /> Logout
          </button>
        </div>
      </aside>

      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/40 z-40 lg:hidden touch-none"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
        <header className="safe-pt bg-white border-b border-slate-200 no-print shrink-0">
          <div className="h-14 flex items-center px-3.5 lg:px-6 gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 active:bg-slate-200 text-xs font-semibold"
            >
              <Menu size={18} />
              <span>Menu</span>
            </button>
            <div className="flex items-center gap-2 lg:hidden min-w-0">
              <img src="/dbit-logo.png" alt="DBIT" className="w-7 h-7 rounded-lg object-contain border border-slate-200 p-0.5 shrink-0" />
              <span className="text-sm font-bold text-slate-800 truncate">DBIT ERP</span>
            </div>
            <div className="flex-1" />
            <span className="text-xs font-medium text-slate-500 hidden sm:block truncate">{user?.department_name}</span>
          </div>
        </header>
        <main className="flex-1 min-h-0 overflow-y-auto ios-scroll p-3.5 sm:p-4 lg:p-6 pb-[calc(1.5rem+var(--safe-area-bottom))]">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
