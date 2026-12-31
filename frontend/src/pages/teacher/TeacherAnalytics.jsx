import { useState, useEffect, useMemo, useCallback } from 'react';
import { subjectAPI, analyticsAPI } from '../../api';
import { useAuth } from '../../contexts/AuthContext';
import { useRealtimeSync } from '../../hooks/useRealtimeSync';
import toast from 'react-hot-toast';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer,
  PieChart, Pie, Cell, CartesianGrid, ReferenceLine
} from 'recharts';
import { BarChart3, Search, Eye, X, Download, Printer, ArrowUpDown } from 'lucide-react';

const TIER_COLORS = {
  distinction: '#2563eb',
  above_average: '#10b981',
  average: '#f59e0b',
  failed: '#ef4444',
};

export default function TeacherAnalytics() {
  const { user } = useAuth();
  const [subjects, setSubjects] = useState([]);
  const [subjectId, setSubjectId] = useState('');
  const [section, setSection] = useState('');
  const [evalScope, setEvalScope] = useState('combined');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState('usn');
  const [sortAsc, setSortAsc] = useState(true);
  const [inspect, setInspect] = useState(null);

  const allowedSections = useMemo(() => {
    if (user?.role === 'TEACHER' && user?.assigned_sections?.length) {
      if (user.assigned_sections.includes('ALL')) return ['ALL', 'A', 'B', 'C', 'D'];
      if (user.assigned_sections.length > 1) return ['ALL', ...user.assigned_sections];
      return user.assigned_sections;
    }
    return ['ALL', 'A', 'B', 'C', 'D'];
  }, [user?.role, JSON.stringify(user?.assigned_sections || [])]);

  useEffect(() => {
    if (allowedSections.length > 0 && !allowedSections.includes(section)) {
      setSection(allowedSections[0]);
    }
  }, [allowedSections.join(','), section]);

  useEffect(() => {
    subjectAPI.list().then((r) => {
      const list = r.data.results || r.data || [];
      setSubjects(list);
      if (list.length > 0) setSubjectId(list[0].id);
    });
  }, []);

  const loadAnalytics = useCallback((silent = false) => {
    if (!subjectId || !section) return;
    if (!silent) setLoading(true);
    analyticsAPI.teacherSubject({ subject: subjectId, section, eval_scope: evalScope })
      .then((r) => setData(r.data))
      .catch((err) => { if (!silent) toast.error(err.response?.data?.detail || 'Failed to load subject analytics'); })
      .finally(() => { if (!silent) setLoading(false); });
  }, [subjectId, section, evalScope]);

  useEffect(() => { loadAnalytics(false); }, [loadAnalytics]);
  useRealtimeSync(loadAnalytics, [subjectId, section, evalScope], { intervalMs: 4000 });

  const tierData = useMemo(() => {
    if (!data?.tiers) return [];
    return [
      { name: 'Distinction', value: data.tiers.distinction, color: TIER_COLORS.distinction },
      { name: 'Above Avg', value: data.tiers.above_average, color: TIER_COLORS.above_average },
      { name: 'Average', value: data.tiers.average, color: TIER_COLORS.average },
      { name: 'Failed / Below Cutoff', value: data.tiers.failed, color: TIER_COLORS.failed },
    ];
  }, [data]);

  const componentData = useMemo(() => {
    if (!data?.component_averages) return [];
    return Object.entries(data.component_averages)
      .filter(([, v]) => v > 0)
      .map(([k, v]) => ({ component: k.toUpperCase(), average: v }));
  }, [data]);

  const filteredStudents = useMemo(() => {
    if (!data?.students) return [];
    return data.students
      .filter((s) => !search || s.usn.toLowerCase().includes(search.toLowerCase()) || s.name.toLowerCase().includes(search.toLowerCase()))
      .sort((a, b) => {
        const v1 = a[sortKey] ?? -1;
        const v2 = b[sortKey] ?? -1;
        return sortAsc ? (v1 > v2 ? 1 : -1) : (v1 < v2 ? 1 : -1);
      });
  }, [data, search, sortKey, sortAsc]);

  const toggleSort = (key) => {
    if (sortKey === key) setSortAsc(!sortAsc);
    else { setSortKey(key); setSortAsc(true); }
  };

  const exportCSV = () => {
    if (!filteredStudents.length) return;
    const cols = ['USN', 'Name', 'Section', 'IA1', 'IA2', 'IA3', 'Assign', 'Lab', 'CIE', ...(evalScope !== 'internal' ? ['External', 'Total', 'Grade'] : []), 'Attendance%', 'Status'];
    const lines = filteredStudents.map((s) => [
      s.usn, `"${s.name}"`, s.section, s.ia1 ?? '', s.ia2 ?? '', s.ia3 ?? '', s.assignment ?? '', s.lab ?? '', s.total_internal ?? '',
      ...(evalScope !== 'internal' ? [s.external ?? '', s.total ?? '', s.grade ?? ''] : []),
      s.attendance_pct ?? '', s.is_pass ? 'PASS' : 'FAIL'
    ].join(','));
    const blob = new Blob([[cols.join(','), ...lines].join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `subject_analysis_${data?.subject?.code}_sec${section}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
            <BarChart3 className="text-blue-600" size={24} /> Subject-Wise Result Analysis
          </h1>
          <p className="text-sm text-slate-500 mt-1">Scoped strictly to your assigned subject(s) &amp; section(s)</p>
        </div>
        <div className="flex gap-2 no-print">
          <button onClick={exportCSV} className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm font-medium hover:bg-slate-50">
            <Download size={15} /> Export CSV
          </button>
          <button onClick={() => window.print()} className="inline-flex items-center gap-1.5 px-3 py-2 bg-blue-700 text-white rounded-lg text-sm font-medium hover:bg-blue-800">
            <Printer size={15} /> Print
          </button>
        </div>
      </div>

      {/* Selectors */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 no-print">
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">Assigned Subject</label>
          <select value={subjectId} onChange={(e) => setSubjectId(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm">
            {subjects.map((s) => <option key={s.id} value={s.id}>{s.code} – {s.name}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">Section</label>
          <select value={section} onChange={(e) => setSection(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm">
            {allowedSections.map((s) => <option key={s} value={s}>{s === 'ALL' ? 'All Assigned Sections' : `Section ${s}`}</option>)}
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

      {loading ? (
        <div className="flex justify-center py-16"><div className="animate-spin w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full" /></div>
      ) : data && (
        <>
          {/* KPIs */}
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
            {[
              ['Section Students', data.kpi.total, 'text-slate-800'],
              ['Appeared / Absent', `${data.kpi.appeared} / ${data.kpi.absent}`, 'text-slate-700'],
              ['Pass %', `${data.kpi.pass_percentage}%`, 'text-emerald-600'],
              ['Section Avg', `${data.kpi.average_score}%`, 'text-blue-700'],
              ['Highest', `${data.kpi.highest}%`, 'text-indigo-600'],
              ['Lowest', `${data.kpi.lowest}%`, 'text-amber-600'],
              ['At-Risk', data.kpi.at_risk, 'text-red-600'],
            ].map(([lbl, val, cls]) => (
              <div key={lbl} className="bg-white rounded-xl border border-slate-200 p-3.5">
                <p className="text-[11px] text-slate-500">{lbl}</p>
                <p className={`text-xl font-bold mt-1 ${cls}`}>{val}</p>
              </div>
            ))}
          </div>

          {/* Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="bg-white rounded-xl border border-slate-200 p-5">
              <h3 className="font-semibold text-slate-800 mb-3">Performance Tier Distribution</h3>
              <ResponsiveContainer width="100%" height={230}>
                <PieChart>
                  <Pie data={tierData} dataKey="value" nameKey="name" innerRadius={50} outerRadius={80} paddingAngle={3}>
                    {tierData.map((t, idx) => <Cell key={idx} fill={t.color} />)}
                  </Pie>
                  <Tooltip />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-5">
              <h3 className="font-semibold text-slate-800 mb-3">Assessment Component Averages</h3>
              <ResponsiveContainer width="100%" height={230}>
                <BarChart data={componentData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="component" tick={{ fontSize: 11 }} />
                  <YAxis />
                  <Tooltip />
                  <Bar dataKey="average" fill="#2563eb" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-5">
              <h3 className="font-semibold text-slate-800 mb-3">CO Attainment (%)</h3>
              <ResponsiveContainer width="100%" height={230}>
                <BarChart data={data.co_attainment || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="co_number" />
                  <YAxis domain={[0, 100]} />
                  <Tooltip />
                  <ReferenceLine y={data.cutoffs?.min_cie ? 60 : 60} stroke="#ef4444" strokeDasharray="3 3" />
                  <Bar dataKey="attainment" name="Attainment %" fill="#10b981" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Actionable Student Roster */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-semibold text-slate-800">Section Student Roster ({filteredStudents.length})</h3>
              <div className="relative no-print">
                <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search USN or Name..."
                  className="pl-8 pr-3 py-1.5 border rounded-lg text-sm outline-none" />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-2.5 cursor-pointer" onClick={() => toggleSort('usn')}>USN <ArrowUpDown size={11} className="inline" /></th>
                    <th className="px-3 py-2.5 cursor-pointer" onClick={() => toggleSort('name')}>Name <ArrowUpDown size={11} className="inline" /></th>
                    <th className="px-3 py-2.5">IA1</th>
                    <th className="px-3 py-2.5">IA2</th>
                    <th className="px-3 py-2.5">IA3</th>
                    <th className="px-3 py-2.5 cursor-pointer" onClick={() => toggleSort('total_internal')}>CIE <ArrowUpDown size={11} className="inline" /></th>
                    {evalScope !== 'internal' && (
                      <>
                        <th className="px-3 py-2.5 cursor-pointer" onClick={() => toggleSort('external')}>SEE <ArrowUpDown size={11} className="inline" /></th>
                        <th className="px-3 py-2.5 cursor-pointer" onClick={() => toggleSort('total')}>Total <ArrowUpDown size={11} className="inline" /></th>
                        <th className="px-3 py-2.5">Grade</th>
                      </>
                    )}
                    <th className="px-3 py-2.5">Att %</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5 text-right no-print">Inspect</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredStudents.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50">
                      <td className="px-3 py-2 font-mono font-medium">{s.usn}</td>
                      <td className="px-3 py-2">{s.name}</td>
                      <td className="px-3 py-2">{s.ia1 ?? '—'}</td>
                      <td className="px-3 py-2">{s.ia2 ?? '—'}</td>
                      <td className="px-3 py-2">{s.ia3 ?? '—'}</td>
                      <td className="px-3 py-2 font-semibold text-blue-700">{s.total_internal ?? '—'}</td>
                      {evalScope !== 'internal' && (
                        <>
                          <td className="px-3 py-2">{s.external ?? '—'}</td>
                          <td className="px-3 py-2 font-bold">{s.total ?? '—'}</td>
                          <td className="px-3 py-2 font-semibold">{s.grade}</td>
                        </>
                      )}
                      <td className="px-3 py-2">
                        <span className={s.attendance_eligible ? 'text-slate-700' : 'text-red-600 font-semibold'}>
                          {s.attendance_pct != null ? `${s.attendance_pct}%` : '—'}
                        </span>
                      </td>
                      <td className="px-3 py-2">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${s.is_pass ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>
                          {s.is_pass ? 'PASS' : 'AT RISK'}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right no-print">
                        <button onClick={() => setInspect(s)} className="inline-flex items-center gap-1 text-blue-600 hover:underline text-xs font-medium">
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

      {inspect && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <div className="flex justify-between items-center">
              <div>
                <h3 className="text-lg font-bold">{inspect.name}</h3>
                <p className="text-xs text-slate-500 font-mono">{inspect.usn} • Section {inspect.section}</p>
              </div>
              <button onClick={() => setInspect(null)}><X size={20} /></button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-sm bg-slate-50 p-4 rounded-xl">
              <div>IA-1: <b>{inspect.ia1 ?? '—'}</b></div>
              <div>IA-2: <b>{inspect.ia2 ?? '—'}</b></div>
              <div>IA-3: <b>{inspect.ia3 ?? '—'}</b></div>
              <div>Assignment: <b>{inspect.assignment ?? '—'}</b></div>
              <div>Lab: <b>{inspect.lab ?? '—'}</b></div>
              <div>CIE Total: <b className="text-blue-700">{inspect.total_internal ?? '—'}</b></div>
              {evalScope !== 'internal' && (
                <>
                  <div>External (SEE): <b>{inspect.external ?? '—'}</b></div>
                  <div>Total: <b>{inspect.total ?? '—'} ({inspect.grade})</b></div>
                </>
              )}
              <div>Attendance: <b>{inspect.attendance_pct ?? '—'}%</b></div>
              <div>CIE Eligible: <b>{inspect.cie_eligible ? 'Yes' : 'No'}</b></div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
