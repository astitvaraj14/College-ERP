import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { analyticsAPI } from '../api';
import { useRealtimeSync } from '../hooks/useRealtimeSync';
import toast from 'react-hot-toast';
import {
  Users, BookOpen, GraduationCap, AlertTriangle, Bell,
  BarChart3, ClipboardList, CheckCircle, MessageSquare, TrendingUp,
  ArrowRight, Shield, Settings, PenLine, Target, Brain, WifiOff, Calendar, CalendarDays, Clock, XCircle
} from 'lucide-react';

function UpcomingEventsSection({ events, canCreate = false }) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5">
      <div className="flex items-center justify-between mb-3">
        <h3 className="font-semibold text-slate-800 flex items-center gap-2">
          <CalendarDays size={16} className="text-blue-600" /> Upcoming Events
        </h3>
        <Link to="/events" className="text-xs font-medium text-blue-600 hover:underline flex items-center gap-1">
          {canCreate ? 'Manage Events' : 'View All Events'} <ArrowRight size={12} />
        </Link>
      </div>
      {!events?.length ? (
        <p className="text-xs text-slate-400 py-3">No upcoming events scheduled for your role.</p>
      ) : (
        <div className="divide-y divide-slate-100">
          {events.map((ev) => (
            <div key={ev.id} className="py-2.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-800 truncate">{ev.title}</p>
                <p className="text-xs text-slate-500">
                  {ev.event_date}{ev.event_time ? ` • ${ev.event_time}` : ''}{ev.venue ? ` • ${ev.venue}` : ''} • {ev.audience_label}
                </p>
              </div>
              <span className="shrink-0 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700">
                {ev.category}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function KPICard({ icon: Icon, label, value, color = 'blue', sub, to }) {
  const colors = {
    blue: 'bg-blue-50 text-blue-600 ring-blue-100',
    green: 'bg-emerald-50 text-emerald-600 ring-emerald-100',
    amber: 'bg-amber-50 text-amber-600 ring-amber-100',
    red: 'bg-red-50 text-red-600 ring-red-100',
    purple: 'bg-purple-50 text-purple-600 ring-purple-100',
    indigo: 'bg-indigo-50 text-indigo-600 ring-indigo-100',
  };
  const card = (
    <div className="bg-white rounded-2xl border border-slate-200/80 p-4 hover:shadow-md hover:border-blue-200 transition-all">
      <div className="flex items-center gap-3.5">
        <div className={`w-11 h-11 rounded-xl flex items-center justify-center ring-4 ${colors[color]}`}>
          <Icon size={20} />
        </div>
        <div className="min-w-0">
          <p className="text-2xl font-bold text-slate-800 tracking-tight">{value ?? '—'}</p>
          <p className="text-xs font-medium text-slate-500 truncate">{label}</p>
          {sub && <p className="text-[11px] text-slate-400 mt-0.5 truncate">{sub}</p>}
        </div>
      </div>
    </div>
  );
  return to ? <Link to={to} className="block">{card}</Link> : card;
}

export default function Dashboard() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);

  const loadDashboard = useCallback((silent = false) => {
    if (!silent) setLoading(true);
    analyticsAPI.dashboard()
      .then((r) => {
        setData(r.data);
        setOffline(false);
        localStorage.setItem(`cached_dashboard_${user?.id}`, JSON.stringify(r.data));
      })
      .catch(() => {
        const cached = localStorage.getItem(`cached_dashboard_${user?.id}`);
        if (cached) {
          setData(JSON.parse(cached));
          setOffline(true);
        } else if (!silent) {
          toast.error('Failed to load dashboard');
        }
      })
      .finally(() => { if (!silent) setLoading(false); });
  }, [user?.id]);

  useEffect(() => {
    loadDashboard(false);
  }, [loadDashboard]);

  useRealtimeSync(loadDashboard, [user?.id], { intervalMs: 4000 });

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full" />
      </div>
    );
  }
  if (!data) return <p className="text-slate-500">No data available.</p>;

  return (
    <div className="space-y-6">
      {/* Hero Banner */}
      <div className="bg-gradient-to-r from-blue-800 via-blue-700 to-indigo-800 rounded-2xl p-6 text-white shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-wider text-blue-200 font-semibold">
            {user.role} Portal • {user.department_name || 'Autonomous DBIT'}
          </p>
          <h1 className="text-2xl font-bold mt-1">Welcome back, {user.first_name}!</h1>
          <p className="text-sm text-blue-100 mt-1">
            {user.role === 'STUDENT' ? `USN: ${user.usn} • Semester ${user.semester} • Section ${user.section}` :
             user.role === 'TEACHER' ? `Employee ID: ${user.usn} • Assigned Sections: ${(user.assigned_sections || []).join(', ') || 'None'}` :
             user.role === 'ADMIN' ? 'Examination & Department Authority Dashboard' :
             'System Governance & Security Control'}
          </p>
        </div>
        {offline ? (
          <span className="inline-flex items-center gap-1.5 bg-amber-500/20 border border-amber-300/40 text-amber-100 px-3 py-1.5 rounded-full text-xs font-semibold">
            <WifiOff size={14} /> Offline Snapshot Mode
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 bg-emerald-400/20 border border-emerald-300/40 text-emerald-100 px-3 py-1.5 rounded-full text-xs font-semibold">
            <span className="w-2 h-2 rounded-full bg-emerald-300 animate-pulse" /> Live Sync
          </span>
        )}
      </div>

      {/* DEVELOPER */}
      {user.role === 'DEVELOPER' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <KPICard icon={Users} label="Total Users" value={data.total_users} color="blue" to="/users" />
            <KPICard icon={CheckCircle} label="Pending Approvals" value={data.pending_approvals} color="amber" to="/approvals" />
            <KPICard icon={BookOpen} label="Departments" value={data.total_departments} color="green" to="/departments" />
            <KPICard icon={ClipboardList} label="Subjects" value={data.total_subjects} color="purple" to="/subjects" />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Link to="/system-config" className="bg-white rounded-2xl border border-slate-200 p-5 hover:border-purple-300 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <Settings className="text-purple-600" size={24} />
                <div>
                  <p className="font-semibold text-slate-800">System Governance Config</p>
                  <p className="text-xs text-slate-500">Edit grading cutoffs, eligibility &amp; feature flags</p>
                </div>
              </div>
              <ArrowRight size={18} className="text-slate-400" />
            </Link>
            <Link to="/system-logs" className="bg-white rounded-2xl border border-slate-200 p-5 hover:border-purple-300 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <Shield className="text-purple-600" size={24} />
                <div>
                  <p className="font-semibold text-slate-800">Security &amp; Activity Logs</p>
                  <p className="text-xs text-slate-500">Inspect immutable system audit trail</p>
                </div>
              </div>
              <ArrowRight size={18} className="text-slate-400" />
            </Link>
          </div>
        </div>
      )}

      {/* ADMIN */}
      {user.role === 'ADMIN' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
            <KPICard icon={GraduationCap} label="Students" value={data.total_students} color="blue" to="/users" />
            <KPICard icon={Users} label="Faculty" value={data.total_teachers} color="green" to="/users" />
            <KPICard icon={CheckCircle} label="Pending Approvals" value={data.pending_approvals} color="amber" to="/approvals" />
            <KPICard icon={BookOpen} label="Subjects" value={data.total_subjects} color="purple" to="/subjects" />
            <KPICard icon={ClipboardList} label="Unpublished Marks" value={data.pending_marks} color="red" to="/mark-publishing" />
            <KPICard icon={MessageSquare} label="Open Queries" value={data.open_queries} color="indigo" to="/query-management" />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Link to="/admin-analytics" className="bg-white rounded-2xl border border-slate-200 p-5 hover:border-blue-300 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <BarChart3 className="text-blue-600" size={22} />
                <div>
                  <p className="font-semibold text-slate-800">Department Analytics</p>
                  <p className="text-xs text-slate-500">Pass matrix, toppers &amp; backlogs</p>
                </div>
              </div>
              <ArrowRight size={16} className="text-slate-400" />
            </Link>
            <Link to="/approvals" className="bg-white rounded-2xl border border-slate-200 p-5 hover:border-blue-300 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <CheckCircle className="text-emerald-600" size={22} />
                <div>
                  <p className="font-semibold text-slate-800">Verify Registrations</p>
                  <p className="text-xs text-slate-500">Review pending USN/ID requests</p>
                </div>
              </div>
              <ArrowRight size={16} className="text-slate-400" />
            </Link>
            <Link to="/mark-publishing" className="bg-white rounded-2xl border border-slate-200 p-5 hover:border-blue-300 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <TrendingUp className="text-indigo-600" size={22} />
                <div>
                  <p className="font-semibold text-slate-800">Publish Results</p>
                  <p className="text-xs text-slate-500">DRAFT → VERIFIED → PUBLISHED</p>
                </div>
              </div>
              <ArrowRight size={16} className="text-slate-400" />
            </Link>
          </div>

          {data.recent_announcements?.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 p-5">
              <h3 className="font-semibold text-slate-800 mb-3 flex items-center gap-2"><Bell size={16} className="text-blue-600" /> Recent Announcements</h3>
              {data.recent_announcements.map((a) => (
                <div key={a.id} className="border-b border-slate-100 last:border-0 py-2.5">
                  <p className="text-sm font-medium text-slate-800">{a.title}</p>
                  <p className="text-xs text-slate-500">{a.priority} • {new Date(a.created_at).toLocaleDateString()}</p>
                </div>
              ))}
            </div>
          )}

          <UpcomingEventsSection events={data.upcoming_events} canCreate />
        </div>
      )}

      {/* TEACHER */}
      {user.role === 'TEACHER' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <KPICard icon={BookOpen} label="Assigned Subjects" value={data.assigned_subjects?.length} color="blue" />
            <KPICard icon={GraduationCap} label="Section Students" value={data.total_students} color="green" />
            <KPICard icon={ClipboardList} label="Draft Marks" value={data.pending_marks} color="amber" to="/marks-entry" />
            <KPICard icon={MessageSquare} label="Open Queries" value={data.open_queries} color="red" to="/query-management" />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Link to="/marks-entry" className="bg-white rounded-2xl border border-slate-200 p-5 hover:border-blue-300 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <PenLine className="text-blue-600" size={22} />
                <div>
                  <p className="font-semibold text-slate-800">Internal Marks (CIE)</p>
                  <p className="text-xs text-slate-500">IA-1, IA-2, IA-3, Assign, Lab</p>
                </div>
              </div>
              <ArrowRight size={16} className="text-slate-400" />
            </Link>
            <Link to="/teacher-analytics" className="bg-white rounded-2xl border border-slate-200 p-5 hover:border-blue-300 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <BarChart3 className="text-emerald-600" size={22} />
                <div>
                  <p className="font-semibold text-slate-800">Subject Result Analysis</p>
                  <p className="text-xs text-slate-500">Tiers, CO attainment &amp; roster</p>
                </div>
              </div>
              <ArrowRight size={16} className="text-slate-400" />
            </Link>
            <Link to="/import-marks" className="bg-white rounded-2xl border border-slate-200 p-5 hover:border-blue-300 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <Target className="text-purple-600" size={22} />
                <div>
                  <p className="font-semibold text-slate-800">PDF / CSV Importer</p>
                  <p className="text-xs text-slate-500">Multi-page marksheet parser</p>
                </div>
              </div>
              <ArrowRight size={16} className="text-slate-400" />
            </Link>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5">
            <h3 className="font-semibold text-slate-800 mb-3">Assigned Subjects</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {data.assigned_subjects?.map((s) => (
                <div key={s.id} className="flex items-center gap-3 p-3.5 bg-slate-50 rounded-xl border border-slate-100">
                  <BookOpen size={18} className="text-blue-600 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-800 truncate">{s.code} – {s.name}</p>
                    <p className="text-xs text-slate-500">Sem {s.semester} • {s.credits} credits</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <UpcomingEventsSection events={data.upcoming_events} canCreate />
        </div>
      )}

      {/* STUDENT */}
      {user.role === 'STUDENT' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
            <KPICard icon={TrendingUp} label="Cumulative GPA" value={data.cgpa} color="blue" to="/results" />
            <KPICard
              icon={Calendar}
              label="Overall Attendance"
              value={`${data.overall_attendance ?? 0}%`}
              sub={`${data.total_classes_attended ?? 0}/${data.total_classes_held ?? 0} classes`}
              color={(data.overall_attendance ?? 0) >= 75 ? 'green' : 'red'}
              to="/attendance"
            />
            <KPICard icon={BookOpen} label="Published Subjects" value={data.total_subjects} color="purple" to="/results" />
            <KPICard icon={CheckCircle} label="Passed" value={data.passed} color="green" to="/results" />
            <KPICard icon={AlertTriangle} label="Backlogs" value={data.failed} color={data.failed > 0 ? 'red' : 'green'} to="/results" />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Link to="/results" className="bg-white rounded-2xl border border-slate-200 p-5 hover:border-blue-300 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <GraduationCap className="text-blue-600" size={22} />
                <div>
                  <p className="font-semibold text-slate-800">Provisional Grade Card</p>
                  <p className="text-xs text-slate-500">Semester breakdown &amp; transcript</p>
                </div>
              </div>
              <ArrowRight size={16} className="text-slate-400" />
            </Link>
            <Link to="/what-if" className="bg-white rounded-2xl border border-slate-200 p-5 hover:border-blue-300 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <Target className="text-emerald-600" size={22} />
                <div>
                  <p className="font-semibold text-slate-800">What-If Simulator</p>
                  <p className="text-xs text-slate-500">Plan target SGPA &amp; CGPA</p>
                </div>
              </div>
              <ArrowRight size={16} className="text-slate-400" />
            </Link>
            <Link to="/ai-assistant" className="bg-white rounded-2xl border border-slate-200 p-5 hover:border-blue-300 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <Brain className="text-purple-600" size={22} />
                <div>
                  <p className="font-semibold text-slate-800">AI Academic Assistant</p>
                  <p className="text-xs text-slate-500">Ask about grades &amp; eligibility</p>
                </div>
              </div>
              <ArrowRight size={16} className="text-slate-400" />
            </Link>
          </div>

          {data.pending_surveys_count > 0 && (
            <Link
              to="/course-surveys"
              className="bg-blue-50 border border-blue-200 rounded-2xl p-4 flex items-center justify-between gap-3 hover:border-blue-300"
            >
              <div className="flex items-center gap-3">
                <ClipboardList size={18} className="text-blue-600 shrink-0" />
                <p className="text-sm text-blue-800">
                  <b>{data.pending_surveys_count} Course End Survey(s)</b> pending your feedback.
                </p>
              </div>
              <span className="text-xs font-semibold text-blue-700 flex items-center gap-1 shrink-0">
                Attend Now <ArrowRight size={13} />
              </span>
            </Link>
          )}

          {data.unpublished_marks_count > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-center gap-3">
              <Clock size={18} className="text-amber-600 shrink-0" />
              <p className="text-sm text-amber-800">
                <b>{data.unpublished_marks_count} subject mark(s)</b> have been entered and are awaiting Admin publication before appearing on your Grade Card.
              </p>
            </div>
          )}

          {data.low_attendance?.length > 0 && (
            <div className="bg-red-50 border border-red-200 rounded-2xl p-4">
              <h3 className="font-semibold text-red-700 flex items-center gap-2 mb-2"><AlertTriangle size={16} /> Low Attendance Warning (&lt;{data.min_attendance_threshold || 75}%)</h3>
              {data.low_attendance.map((a, i) => (
                <p key={i} className="text-sm text-red-600">{a.subject} ({a.subject_name}): {a.percentage}%</p>
              ))}
            </div>
          )}

          {/* Subject-wise & Recent Daily Attendance */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-slate-800 flex items-center gap-2">
                  <Calendar size={16} className="text-blue-600" /> Subject-Wise Attendance
                </h3>
                <Link to="/attendance" className="text-xs font-medium text-blue-600 hover:underline">View full tracker →</Link>
              </div>
              {(!data.attendance_summary || data.attendance_summary.length === 0) ? (
                <p className="text-xs text-slate-400 py-4">No attendance records yet.</p>
              ) : data.attendance_summary.map((a) => {
                const barColor = a.percentage >= 85 ? 'bg-emerald-500' : a.percentage >= 75 ? 'bg-amber-500' : 'bg-red-500';
                return (
                  <div key={a.id} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-700 truncate">
                        <span className="font-mono text-blue-700 font-semibold">{a.subject_code}</span> – {a.subject_name}
                      </span>
                      <span className="font-semibold text-slate-700 shrink-0 ml-2">
                        {a.attended_classes}/{a.total_classes} ({a.percentage}%)
                      </span>
                    </div>
                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div className={`h-full ${barColor}`} style={{ width: `${Math.min(100, a.percentage)}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-slate-800 flex items-center gap-2">
                  <Clock size={16} className="text-blue-600" /> Recent Daily Attendance
                </h3>
                <Link to="/attendance" className="text-xs font-medium text-blue-600 hover:underline">Full log →</Link>
              </div>
              {(!data.recent_daily_attendance || data.recent_daily_attendance.length === 0) ? (
                <p className="text-xs text-slate-400 py-4">No daily attendance marked yet.</p>
              ) : (
                <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto pr-1">
                  {data.recent_daily_attendance.map((d) => (
                    <div key={d.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-800 truncate">
                          <span className="font-mono text-blue-700">{d.subject_code}</span> – {d.subject_name}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {d.date} {d.marked_by_name ? `• Marked by ${d.marked_by_name}` : ''} {d.remarks ? `• "${d.remarks}"` : ''}
                        </p>
                      </div>
                      <span className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                        d.status === 'PRESENT' ? 'bg-emerald-100 text-emerald-700' :
                        d.status === 'LATE' ? 'bg-amber-100 text-amber-800' : 'bg-red-100 text-red-700'
                      }`}>
                        {d.status === 'PRESENT' ? <CheckCircle size={11} /> : d.status === 'LATE' ? <Clock size={11} /> : <XCircle size={11} />}
                        {d.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {data.announcements?.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 p-5">
              <h3 className="font-semibold text-slate-800 mb-3 flex items-center gap-2"><Bell size={16} className="text-blue-600" /> Latest Notices</h3>
              {data.announcements.map((a) => (
                <div key={a.id} className="border-b border-slate-100 last:border-0 py-2.5">
                  <p className="text-sm font-medium text-slate-800">{a.title}</p>
                  <p className="text-xs text-slate-500 mt-0.5">{a.content}</p>
                </div>
              ))}
            </div>
          )}

          <UpcomingEventsSection events={data.upcoming_events} />
        </div>
      )}
    </div>
  );
}
