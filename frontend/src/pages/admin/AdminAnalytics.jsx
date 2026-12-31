import { useState, useEffect, useMemo, useCallback } from 'react';
import { analyticsAPI, departmentAPI, subjectAPI } from '../../api';
import { useRealtimeSync } from '../../hooks/useRealtimeSync';
import toast from 'react-hot-toast';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer,
  PieChart, Pie, Cell, LineChart, Line, CartesianGrid
} from 'recharts';
import {
  BarChart3, Users, Award, AlertTriangle, TrendingUp, Download,
  Printer, Search, Eye, X, ArrowUpDown, Calendar, CheckCircle
} from 'lucide-react';

const TIER_COLORS = {
  distinction: '#2563eb',
  above_average: '#10b981',
  average: '#f59e0b',
  failed: '#ef4444',
};

export default function AdminAnalytics() {
  const [tab, setTab] = useState('results'); // 'results' | 'attendance' | 'explorer'
  const [departments, setDepartments] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [deptId, setDeptId] = useState('');
  const [semester, setSemester] = useState('');
  const [section, setSection] = useState('ALL');
  const [subjectId, setSubjectId] = useState('ALL');
  const [evalScope, setEvalScope] = useState('combined');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [minBacklogs, setMinBacklogs] = useState(0);
  const [sortKey, setSortKey] = useState('usn');
  const [sortAsc, setSortAsc] = useState(true);
  const [inspectStudent, setInspectStudent] = useState(null);

  useEffect(() => {
    Promise.all([departmentAPI.list(), subjectAPI.list()]).then(([dRes, sRes]) => {
      const dList = dRes.data.results || dRes.data || [];
      const sList = sRes.data.results || sRes.data || [];
      setDepartments(dList);
      setSubjects(sList);
      if (dList.length > 0) setDeptId(dList[0].id);
    });
  }, []);

  const filteredSubjectOptions = useMemo(() => {
    return subjects.filter((s) => {
      if (deptId && s.department !== deptId) return false;
      if (semester && String(s.semester) !== String(semester)) return false;
      return true;
    });
  }, [subjects, deptId, semester]);

  const loadAnalytics = useCallback((silent = false) => {
    if (!deptId) return;
    if (!silent) setLoading(true);
    const params = { department: deptId, eval_scope: evalScope };
    if (semester) params.semester = semester;
    if (section && section !== 'ALL') params.section = section;
    if (subjectId && subjectId !== 'ALL') params.subject = subjectId;
    analyticsAPI.adminDepartment(params)
      .then((r) => setData(r.data))
      .catch(() => { if (!silent) toast.error('Failed to load department analytics'); })
      .finally(() => { if (!silent) setLoading(false); });
  }, [deptId, semester, section, subjectId, evalScope]);

  useEffect(() => { loadAnalytics(false); }, [loadAnalytics]);
  useRealtimeSync(loadAnalytics, [deptId, semester, section, subjectId, evalScope], { intervalMs: 4000 });

  const tierChartData = useMemo(() => {
    if (!data?.tiers) return [];
    return [
      { name: 'Distinction', value: data.tiers.distinction, color: TIER_COLORS.distinction },
      { name: 'Above Avg', value: data.tiers.above_average, color: TIER_COLORS.above_average },
      { name: 'Average', value: data.tiers.average, color: TIER_COLORS.average },
      { name: 'Failed', value: data.tiers.failed, color: TIER_COLORS.failed },
    ];
  }, [data]);

  const sectionChartData = useMemo(() => {
    if (!data?.section_comparison) return [];
    return Object.entries(data.section_comparison).map(([sec, val]) => ({
      section: `Sec ${sec}`,
      Distinction: val.tiers.distinction,
      'Above Avg': val.tiers.above_average,
      Average: val.tiers.average,
      Failed: val.tiers.failed,
      pass_percentage: val.pass_percentage,
    }));
  }, [data]);

  const attSectionChartData = useMemo(() => {
    if (!data?.attendance_by_section) return [];
    return Object.entries(data.attendance_by_section).map(([sec, val]) => ({
      section: `Sec ${sec}`,
      'Mean Attendance %': val.mean_pct,
      'At-Risk (<75%)': val.at_risk,
    }));
  }, [data]);

  const filteredBacklogs = useMemo(() => {
    if (!data?.backlog_list) return [];
    return data.backlog_list
      .filter((b) => {
        const matchesSearch = !search ||
          b.usn.toLowerCase().includes(search.toLowerCase()) ||
          b.name.toLowerCase().includes(search.toLowerCase());
        const matchesCount = minBacklogs === 0 ? true :
          minBacklogs === 3 ? b.failed_subjects >= 3 : b.failed_subjects === minBacklogs;
        return matchesSearch && matchesCount;
      });
  }, [data, search, minBacklogs]);

  const filteredRoster = useMemo(() => {
    if (!data?.student_roster) return [];
    const q = search.trim().toLowerCase();
    return data.student_roster
      .filter((r) => !q ||
        r.usn.toLowerCase().includes(q) ||
        r.name.toLowerCase().includes(q) ||
        r.subject_code.toLowerCase().includes(q)
      )
      .sort((a, b) => {
        const v1 = a[sortKey] ?? '';
        const v2 = b[sortKey] ?? '';
        return sortAsc ? (v1 > v2 ? 1 : -1) : (v1 < v2 ? 1 : -1);
      });
  }, [data, search, sortKey, sortAsc]);

  const exportRosterCSV = () => {
    if (!filteredRoster.length) return toast.error('No rows to export');
    const headers = ['USN', 'Name', 'Section', 'Sem', 'Subject Code', 'Subject', 'CIE', 'SEE', 'Total', 'Grade', 'Attended', 'Total Classes', 'Attendance %', 'Att Status'];
    const rows = filteredRoster.map((r) => [
      r.usn, `"${r.name}"`, r.section, r.semester, r.subject_code, `"${r.subject_name}"`,
      r.total_internal ?? '', r.external ?? '', r.total ?? '', r.grade ?? '',
      r.attended_classes ?? '', r.total_classes ?? '', r.attendance_pct ?? '',
      r.attendance_pct == null ? 'N/A' : (r.attendance_eligible ? 'ELIGIBLE' : 'LOW (<75%)'),
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `admin_report_sec${section}_sem${semester || 'all'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const toggleSort = (key) => {
    if (sortKey === key) setSortAsc(!sortAsc);
    else { setSortKey(key); setSortAsc(true); }
  };

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
            <BarChart3 className="text-blue-600" size={24} /> Department Result &amp; Attendance Reports
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Read-only Admin analytics across all sections or a single section, overall or by individual subject (auto-syncs live).
          </p>
        </div>
        <div className="flex gap-2 no-print">
          <button onClick={exportRosterCSV} className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm font-medium hover:bg-slate-50">
            <Download size={15} /> Export CSV
          </button>
          <button onClick={() => window.print()} className="inline-flex items-center gap-1.5 px-3 py-2 bg-blue-700 text-white rounded-lg text-sm font-medium hover:bg-blue-800">
            <Printer size={15} /> Print Report
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 no-print">
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">Department</label>
          <select value={deptId} onChange={(e) => { setDeptId(e.target.value); setSubjectId('ALL'); }} className="w-full px-3 py-2 border rounded-lg text-sm">
            {departments.map((d) => <option key={d.id} value={d.id}>{d.code} – {d.name}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">Semester</label>
          <select value={semester} onChange={(e) => { setSemester(e.target.value); setSubjectId('ALL'); }} className="w-full px-3 py-2 border rounded-lg text-sm">
            <option value="">All Semesters</option>
            {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => <option key={s} value={s}>Semester {s}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">Section</label>
          <select value={section} onChange={(e) => setSection(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm">
            <option value="ALL">All Sections (A–D)</option>
            {['A', 'B', 'C', 'D'].map((s) => <option key={s} value={s}>Section {s}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">Subject</label>
          <select value={subjectId} onChange={(e) => setSubjectId(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm">
            <option value="ALL">All Subjects</option>
            {filteredSubjectOptions.map((s) => <option key={s.id} value={s.id}>{s.code} – {s.name}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">Evaluation Scope</label>
          <select value={evalScope} onChange={(e) => setEvalScope(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm">
            <option value="combined">Combined (CIE + SEE)</option>
            <option value="internal">Internal Only (CIE)</option>
            <option value="external">External Only (SEE)</option>
          </select>
        </div>
      </div>

      {/* View Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2 no-print">
        {[
          { id: 'results', label: 'Results & Performance', icon: TrendingUp },
          { id: 'attendance', label: 'Attendance Reports', icon: Calendar },
          { id: 'explorer', label: 'Student Marks & Attendance Explorer', icon: Users },
        ].map(({ id, label, icon: Icon }) => (
          <button key={id} onClick={() => setTab(id)}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-medium ${
              tab === id ? 'bg-blue-700 text-white' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}>
            <Icon size={15} /> {label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex justify-center py-16"><div className="animate-spin w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full" /></div>
      ) : data && (
        <>
          {/* KPIs */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <p className="text-xs text-slate-500 flex items-center gap-1"><Users size={13} /> Enrolled Students</p>
              <p className="text-2xl font-bold text-slate-800 mt-1">{data.kpi.total_enrolled}</p>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <p className="text-xs text-slate-500 flex items-center gap-1"><TrendingUp size={13} /> Pass %</p>
              <p className="text-2xl font-bold text-emerald-600 mt-1">{data.kpi.overall_pass_percentage}%</p>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <p className="text-xs text-slate-500 flex items-center gap-1"><Calendar size={13} /> Mean Attendance</p>
              <p className={`text-2xl font-bold mt-1 ${(data.kpi.overall_attendance_pct ?? 0) >= 75 ? 'text-emerald-600' : 'text-red-600'}`}>
                {data.kpi.overall_attendance_pct ?? 0}%
              </p>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <p className="text-xs text-slate-500">Mean SGPA</p>
              <p className="text-2xl font-bold text-blue-700 mt-1">{data.kpi.mean_sgpa}</p>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <p className="text-xs text-slate-500 flex items-center gap-1"><Award size={13} /> Distinctions</p>
              <p className="text-2xl font-bold text-indigo-600 mt-1">{data.kpi.distinction_count}</p>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <p className="text-xs text-slate-500 flex items-center gap-1"><AlertTriangle size={13} /> Backlogs / Att Risk</p>
              <p className="text-2xl font-bold text-red-600 mt-1">
                {data.kpi.total_backlogs} / {data.attendance_kpi?.at_risk_count ?? 0}
              </p>
            </div>
          </div>

          {/* TAB 1: RESULTS & PERFORMANCE */}
          {tab === 'results' && (
            <>
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="bg-white rounded-xl border border-slate-200 p-5">
                  <h3 className="font-semibold text-slate-800 mb-3">Performance Tiers</h3>
                  <ResponsiveContainer width="100%" height={240}>
                    <PieChart>
                      <Pie data={tierChartData} dataKey="value" nameKey="name" innerRadius={55} outerRadius={85} paddingAngle={3}>
                        {tierChartData.map((entry, idx) => <Cell key={idx} fill={entry.color} />)}
                      </Pie>
                      <Tooltip />
                      <Legend />
                    </PieChart>
                  </ResponsiveContainer>
                </div>

                <div className="bg-white rounded-xl border border-slate-200 p-5 lg:col-span-2">
                  <h3 className="font-semibold text-slate-800 mb-3">Section-Wise Result Comparison (A vs B vs C vs D)</h3>
                  <ResponsiveContainer width="100%" height={240}>
                    <BarChart data={sectionChartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="section" />
                      <YAxis />
                      <Tooltip />
                      <Legend />
                      <Bar dataKey="Distinction" stackId="a" fill="#2563eb" />
                      <Bar dataKey="Above Avg" stackId="a" fill="#10b981" />
                      <Bar dataKey="Average" stackId="a" fill="#f59e0b" />
                      <Bar dataKey="Failed" stackId="a" fill="#ef4444" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white rounded-xl border border-slate-200 p-5">
                  <h3 className="font-semibold text-slate-800 mb-3">Multi-Semester Trend</h3>
                  <ResponsiveContainer width="100%" height={240}>
                    <LineChart data={data.semester_trend || []}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="semester" />
                      <YAxis yAxisId="left" domain={[0, 100]} />
                      <YAxis yAxisId="right" orientation="right" domain={[0, 10]} />
                      <Tooltip />
                      <Legend />
                      <Line yAxisId="left" type="monotone" dataKey="pass_percentage" name="Pass %" stroke="#10b981" strokeWidth={2.5} />
                      <Line yAxisId="right" type="monotone" dataKey="mean_sgpa" name="Mean SGPA" stroke="#2563eb" strokeWidth={2.5} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>

                <div className="bg-white rounded-xl border border-slate-200 p-5 overflow-x-auto">
                  <h3 className="font-semibold text-slate-800 mb-3">Subject-Wise Result Matrix</h3>
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 border-b text-slate-500 uppercase">
                      <tr>
                        <th className="px-3 py-2">Subject</th>
                        <th className="px-3 py-2">Pass %</th>
                        <th className="px-3 py-2">Mean</th>
                        <th className="px-3 py-2">Fails</th>
                        <th className="px-3 py-2">CO Avg</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.subject_analysis?.map((s) => (
                        <tr key={s.subject_id} className={s.pass_percentage < 65 ? 'bg-red-50/60' : ''}>
                          <td className="px-3 py-2 font-medium">
                            <span className="font-mono text-blue-700">{s.subject_code}</span> – {s.subject_name}
                          </td>
                          <td className="px-3 py-2 font-semibold">{s.pass_percentage}%</td>
                          <td className="px-3 py-2">{s.mean_marks}</td>
                          <td className="px-3 py-2 text-red-600 font-semibold">{s.fail_count}</td>
                          <td className="px-3 py-2">{s.avg_co_attainment}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="bg-white rounded-xl border border-slate-200 p-5">
                <h3 className="font-semibold text-slate-800 mb-3 flex items-center gap-2"><Award className="text-amber-500" size={18} /> Top Rankers</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                  {data.toppers?.map((t, i) => (
                    <div key={t.student_id} onClick={() => setInspectStudent(t)}
                      className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 hover:border-blue-300 cursor-pointer transition-colors">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-blue-700">#{i + 1}</span>
                        <span className="text-xs bg-blue-100 text-blue-800 px-2 py-0.5 rounded-full font-semibold">SGPA {t.sgpa}</span>
                      </div>
                      <p className="font-semibold text-sm text-slate-800 mt-1 truncate">{t.name}</p>
                      <p className="text-xs text-slate-500 font-mono">{t.usn} • Sec {t.section}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="font-semibold text-slate-800 flex items-center gap-2">
                    <AlertTriangle className="text-red-500" size={18} /> Backlog &amp; Detention Watchlist ({filteredBacklogs.length})
                  </h3>
                  <div className="flex flex-wrap gap-2 no-print">
                    <div className="relative">
                      <Search size={14} className="absolute left-2.5 top-2.5 text-slate-400" />
                      <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search USN / Name..."
                        className="pl-8 pr-3 py-1.5 border rounded-lg text-sm outline-none" />
                    </div>
                    <select value={minBacklogs} onChange={(e) => setMinBacklogs(+e.target.value)} className="px-3 py-1.5 border rounded-lg text-sm">
                      <option value={0}>All Risk Students</option>
                      <option value={1}>1 Failed Subject</option>
                      <option value={2}>2 Failed Subjects</option>
                      <option value={3}>3+ Failed Subjects</option>
                    </select>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-slate-50 border-b text-xs uppercase text-slate-500">
                      <tr>
                        <th className="px-3 py-2.5">USN</th>
                        <th className="px-3 py-2.5">Name</th>
                        <th className="px-3 py-2.5">Section</th>
                        <th className="px-3 py-2.5">Failed Subjects</th>
                        <th className="px-3 py-2.5">Low Att Subjects</th>
                        <th className="px-3 py-2.5 text-right">Inspect</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredBacklogs.map((b) => (
                        <tr key={b.student_id} className="hover:bg-slate-50">
                          <td className="px-3 py-2.5 font-mono font-medium">{b.usn}</td>
                          <td className="px-3 py-2.5">{b.name}</td>
                          <td className="px-3 py-2.5">{b.section}</td>
                          <td className="px-3 py-2.5"><span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-red-100 text-red-700">{b.failed_subjects}</span></td>
                          <td className="px-3 py-2.5"><span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800">{b.low_attendance_subjects}</span></td>
                          <td className="px-3 py-2.5 text-right">
                            <button onClick={() => setInspectStudent(b)} className="inline-flex items-center gap-1 text-blue-600 hover:underline text-xs font-medium">
                              <Eye size={14} /> Inspect
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {/* TAB 2: ATTENDANCE REPORTS */}
          {tab === 'attendance' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="bg-white rounded-xl border border-slate-200 p-4">
                  <p className="text-xs text-slate-500">Overall Attendance %</p>
                  <p className="text-2xl font-bold text-blue-700 mt-1">{data.attendance_kpi?.overall_attendance_pct ?? 0}%</p>
                </div>
                <div className="bg-white rounded-xl border border-slate-200 p-4">
                  <p className="text-xs text-slate-500">Eligible Records (≥75%)</p>
                  <p className="text-2xl font-bold text-emerald-600 mt-1">{data.attendance_kpi?.eligible_count ?? 0}</p>
                </div>
                <div className="bg-white rounded-xl border border-slate-200 p-4">
                  <p className="text-xs text-slate-500">At-Risk Records (&lt;75%)</p>
                  <p className="text-2xl font-bold text-red-600 mt-1">{data.attendance_kpi?.at_risk_count ?? 0}</p>
                </div>
                <div className="bg-white rounded-xl border border-slate-200 p-4">
                  <p className="text-xs text-slate-500">Daily Logs Recorded</p>
                  <p className="text-2xl font-bold text-slate-800 mt-1">{data.attendance_kpi?.total_daily_logs ?? 0}</p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white rounded-xl border border-slate-200 p-5">
                  <h3 className="font-semibold text-slate-800 mb-3">Section-Wise Attendance Report</h3>
                  <ResponsiveContainer width="100%" height={240}>
                    <BarChart data={attSectionChartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="section" />
                      <YAxis />
                      <Tooltip />
                      <Legend />
                      <Bar dataKey="Mean Attendance %" fill="#2563eb" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="At-Risk (<75%)" fill="#ef4444" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <div className="bg-white rounded-xl border border-slate-200 p-5 overflow-x-auto">
                  <h3 className="font-semibold text-slate-800 mb-3">Subject-Wise Attendance Summary</h3>
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 border-b text-slate-500 uppercase">
                      <tr>
                        <th className="px-3 py-2">Subject</th>
                        <th className="px-3 py-2">Sem</th>
                        <th className="px-3 py-2">Students</th>
                        <th className="px-3 py-2">Classes</th>
                        <th className="px-3 py-2">Mean Att %</th>
                        <th className="px-3 py-2">&lt;75% Count</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.attendance_by_subject?.map((a) => (
                        <tr key={a.subject_id}>
                          <td className="px-3 py-2 font-medium"><span className="font-mono text-blue-700">{a.subject_code}</span> – {a.subject_name}</td>
                          <td className="px-3 py-2">S{a.semester}</td>
                          <td className="px-3 py-2">{a.total_students}</td>
                          <td className="px-3 py-2">{a.total_classes}</td>
                          <td className="px-3 py-2 font-semibold">{a.mean_attendance}%</td>
                          <td className="px-3 py-2 text-red-600 font-semibold">{a.below_75_count}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: STUDENT MARKS & ATTENDANCE EXPLORER */}
          {tab === 'explorer' && (
            <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-semibold text-slate-800">
                  Student Marks &amp; Attendance ({filteredRoster.length} entries)
                </h3>
                <div className="relative no-print">
                  <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
                  <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search USN, Name, Subject..."
                    className="pl-8 pr-3 py-1.5 border rounded-lg text-sm outline-none" />
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b uppercase text-slate-500">
                    <tr>
                      <th className="px-3 py-2.5 cursor-pointer" onClick={() => toggleSort('usn')}>USN <ArrowUpDown size={11} className="inline" /></th>
                      <th className="px-3 py-2.5 cursor-pointer" onClick={() => toggleSort('name')}>Student <ArrowUpDown size={11} className="inline" /></th>
                      <th className="px-2 py-2.5">Sec</th>
                      <th className="px-3 py-2.5 cursor-pointer" onClick={() => toggleSort('subject_code')}>Subject <ArrowUpDown size={11} className="inline" /></th>
                      <th className="px-2 py-2.5">CIE</th>
                      <th className="px-2 py-2.5">SEE</th>
                      <th className="px-2 py-2.5 cursor-pointer" onClick={() => toggleSort('total')}>Total <ArrowUpDown size={11} className="inline" /></th>
                      <th className="px-2 py-2.5">Grade</th>
                      <th className="px-3 py-2.5 cursor-pointer" onClick={() => toggleSort('attendance_pct')}>Attendance <ArrowUpDown size={11} className="inline" /></th>
                      <th className="px-3 py-2.5">Eligibility</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredRoster.length === 0 ? (
                      <tr><td colSpan={10} className="py-8 text-center text-slate-400">No marks or attendance records match these filters.</td></tr>
                    ) : filteredRoster.map((r, idx) => (
                      <tr key={`${r.student_id}-${r.subject_id}-${idx}`} className="hover:bg-slate-50">
                        <td className="px-3 py-2 font-mono font-medium">{r.usn}</td>
                        <td className="px-3 py-2 font-medium text-slate-800">{r.name}</td>
                        <td className="px-2 py-2">{r.section}</td>
                        <td className="px-3 py-2"><span className="font-mono text-blue-700 font-semibold">{r.subject_code}</span> – {r.subject_name}</td>
                        <td className="px-2 py-2">{r.total_internal ?? '—'}</td>
                        <td className="px-2 py-2">{r.external ?? '—'}</td>
                        <td className="px-2 py-2 font-bold">{r.total ?? '—'}</td>
                        <td className="px-2 py-2 font-bold">{r.grade || '—'}</td>
                        <td className="px-3 py-2 font-semibold">
                          {r.attendance_pct != null ? `${r.attended_classes}/${r.total_classes} (${r.attendance_pct}%)` : '—'}
                        </td>
                        <td className="px-3 py-2">
                          {r.attendance_pct == null ? '—' : r.attendance_eligible ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold"><CheckCircle size={12} /> Eligible</span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-red-600 font-semibold"><AlertTriangle size={12} /> Low (&lt;75%)</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* Inspect Student Modal */}
      {inspectStudent && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 space-y-4 shadow-xl max-h-[85vh] overflow-y-auto">
            <div className="flex justify-between items-center">
              <div>
                <h3 className="text-lg font-bold text-slate-800">{inspectStudent.name}</h3>
                <p className="text-xs text-slate-500 font-mono">{inspectStudent.usn} • Section {inspectStudent.section} {inspectStudent.sgpa != null ? `• SGPA: ${inspectStudent.sgpa}` : ''}</p>
              </div>
              <button onClick={() => setInspectStudent(null)}><X size={20} /></button>
            </div>
            <table className="w-full text-xs text-left border">
              <thead className="bg-slate-50 border-b">
                <tr>
                  <th className="p-2">Subject</th>
                  <th className="p-2">CIE</th>
                  <th className="p-2">SEE</th>
                  <th className="p-2">Total</th>
                  <th className="p-2">Grade</th>
                  <th className="p-2">Att %</th>
                  <th className="p-2">Result</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {inspectStudent.subjects?.map((s, idx) => (
                  <tr key={idx}>
                    <td className="p-2 font-medium">{s.code} – {s.name}</td>
                    <td className="p-2">{s.total_internal ?? '—'}</td>
                    <td className="p-2">{s.external ?? '—'}</td>
                    <td className="p-2 font-semibold">{s.total ?? '—'}</td>
                    <td className="p-2 font-semibold">{s.grade}</td>
                    <td className="p-2">{s.attendance_pct != null ? `${s.attendance_pct}%` : '—'}</td>
                    <td className="p-2">
                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${s.is_pass ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>
                        {s.is_pass ? 'PASS' : 'FAIL'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
