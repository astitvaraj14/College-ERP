import { useState, useEffect, useMemo } from 'react';
import { subjectAPI, userAPI, attendanceAPI, dailyAttendanceAPI } from '../../api';
import { useAuth } from '../../contexts/AuthContext';
import toast from 'react-hot-toast';
import {
  Calendar, Save, CheckCircle, XCircle, Clock, Search, CheckCheck, Users
} from 'lucide-react';

const todayISO = () => {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

export default function AttendanceEntry() {
  const { user } = useAuth();
  const [tab, setTab] = useState('daily'); // 'daily' | 'totals'
  const [subjects, setSubjects] = useState([]);
  const [subjectId, setSubjectId] = useState('');
  const [section, setSection] = useState('A');
  const [date, setDate] = useState(todayISO());
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState([]);
  const [alreadyMarked, setAlreadyMarked] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const allowedSections = user?.role === 'TEACHER' && user?.assigned_sections?.length
    ? (user.assigned_sections.includes('ALL') ? ['A', 'B', 'C', 'D'] : user.assigned_sections)
    : ['A', 'B', 'C', 'D'];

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

  const loadGrid = async () => {
    if (!subjectId || !section) return;
    const subj = subjects.find((s) => s.id === subjectId);
    setLoading(true);
    try {
      const [uRes, aRes, dRes] = await Promise.all([
        userAPI.list({ role: 'STUDENT', approval_status: 'APPROVED', section, semester: subj?.semester, page_size: 500 }),
        attendanceAPI.list({ subject: subjectId, section, page_size: 500 }),
        dailyAttendanceAPI.list({ subject: subjectId, section, date, page_size: 500 }),
      ]);
      const students = uRes.data.results || uRes.data || [];
      const atts = aRes.data.results || aRes.data || [];
      const dailies = dRes.data.results || dRes.data || [];

      const attMap = Object.fromEntries(atts.map((a) => [a.student, a]));
      const dailyMap = Object.fromEntries(dailies.map((d) => [d.student, d]));
      setAlreadyMarked(dailies.length > 0);

      setRows(students.map((s) => {
        const a = attMap[s.id] || {};
        const d = dailyMap[s.id];
        return {
          student_id: s.id,
          usn: s.usn,
          name: s.full_name,
          status: d ? d.status : 'PRESENT',
          remarks: d ? (d.remarks || '') : '',
          is_saved_today: !!d,
          total_classes: a.total_classes ?? 0,
          attended_classes: a.attended_classes ?? 0,
          percentage: a.percentage ?? 0,
        };
      }));
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to load attendance roster');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadGrid(); }, [subjectId, section, date, subjects.length]);

  const updateRow = (studentId, field, value) => {
    setRows((prev) => prev.map((r) => (r.student_id === studentId ? { ...r, [field]: value } : r)));
  };

  const markAll = (statusVal) => {
    setRows((prev) => prev.map((r) => ({ ...r, status: statusVal })));
  };

  const saveDaily = async () => {
    if (!rows.length) return;
    setSaving(true);
    try {
      const { data } = await dailyAttendanceAPI.markDaily({
        subject_id: subjectId,
        section,
        date,
        records: rows.map((r) => ({
          student_id: r.student_id,
          status: r.status,
          remarks: r.remarks || '',
        })),
      });
      toast.success(
        `Saved ${date} attendance: ${data.present_count} Present, ${data.late_count} Late, ${data.absent_count} Absent`
      );
      loadGrid();
    } catch (err) {
      toast.error(err.response?.data?.error || err.response?.data?.detail || 'Failed to save daily attendance');
    } finally {
      setSaving(false);
    }
  };

  const saveTotals = async () => {
    if (!rows.length) return;
    setSaving(true);
    try {
      await attendanceAPI.bulkUpdate(
        rows.map((r) => ({
          student_id: r.student_id,
          subject_id: subjectId,
          total_classes: parseInt(r.total_classes || '0', 10),
          attended_classes: parseInt(r.attended_classes || '0', 10),
        }))
      );
      toast.success('Cumulative attendance totals updated!');
      loadGrid();
    } catch {
      toast.error('Failed to update totals');
    } finally {
      setSaving(false);
    }
  };

  const filtered = useMemo(() => {
    if (!search.trim()) return rows;
    const q = search.toLowerCase();
    return rows.filter((r) => r.usn.toLowerCase().includes(q) || r.name.toLowerCase().includes(q));
  }, [rows, search]);

  const counts = useMemo(() => ({
    PRESENT: rows.filter((r) => r.status === 'PRESENT').length,
    LATE: rows.filter((r) => r.status === 'LATE').length,
    ABSENT: rows.filter((r) => r.status === 'ABSENT').length,
  }), [rows]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
            <Calendar className="text-blue-600" size={24} /> Section Attendance Entry
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Mark daily attendance for assigned sections — updates student dashboards and CIE/SEE eligibility immediately.
          </p>
        </div>
        <button
          onClick={tab === 'daily' ? saveDaily : saveTotals}
          disabled={saving || !rows.length}
          className="inline-flex items-center gap-1.5 px-5 py-2.5 bg-blue-700 text-white rounded-xl text-sm font-semibold hover:bg-blue-800 disabled:opacity-50 shadow-xs"
        >
          <Save size={16} />
          {saving ? 'Saving...' : tab === 'daily' ? 'Save Daily Attendance' : 'Save Cumulative Totals'}
        </button>
      </div>

      {/* Mode Tabs */}
      <div className="flex gap-2 border-b border-slate-200 pb-2">
        <button
          onClick={() => setTab('daily')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-medium ${
            tab === 'daily' ? 'bg-blue-700 text-white' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <CheckCheck size={16} /> Daily Roll Call
        </button>
        <button
          onClick={() => setTab('totals')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-medium ${
            tab === 'totals' ? 'bg-blue-700 text-white' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Users size={16} /> Cumulative Totals
        </button>
      </div>

      {/* Selectors */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">Subject</label>
          <select value={subjectId} onChange={(e) => setSubjectId(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-blue-500">
            {subjects.map((s) => <option key={s.id} value={s.id}>{s.code} – {s.name}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">Section</label>
          <select value={section} onChange={(e) => setSection(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-blue-500">
            {allowedSections.map((s) => <option key={s} value={s}>Section {s}</option>)}
          </select>
        </div>
        {tab === 'daily' && (
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Class Date</label>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-blue-500" />
          </div>
        )}
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">Search Student</label>
          <div className="relative">
            <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="USN or Name..."
              className="w-full pl-8 pr-3 py-2 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-blue-500" />
          </div>
        </div>
      </div>

      {/* Daily Summary & Bulk Controls */}
      {tab === 'daily' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className={`px-2.5 py-1 rounded-full font-semibold ${
              alreadyMarked ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800'
            }`}>
              {alreadyMarked ? `Marked for ${date}` : `Not Marked Yet (${date})`}
            </span>
            <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 font-semibold">Present: {counts.PRESENT}</span>
            <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 font-semibold">Late: {counts.LATE}</span>
            <span className="px-2.5 py-1 rounded-full bg-red-50 text-red-700 font-semibold">Absent: {counts.ABSENT}</span>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => markAll('PRESENT')}
              className="px-3 py-1.5 text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-lg hover:bg-emerald-100">
              Mark All Present
            </button>
            <button type="button" onClick={() => markAll('ABSENT')}
              className="px-3 py-1.5 text-xs font-semibold bg-red-50 text-red-700 border border-red-200 rounded-lg hover:bg-red-100">
              Mark All Absent
            </button>
          </div>
        </div>
      )}

      {/* Roster Table */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
        {loading ? (
          <div className="flex justify-center py-12"><div className="animate-spin w-7 h-7 border-4 border-blue-600 border-t-transparent rounded-full" /></div>
        ) : filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">No students found in Section {section} for this subject.</div>
        ) : tab === 'daily' ? (
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">USN</th>
                <th className="px-4 py-3">Student Name</th>
                <th className="px-4 py-3">Daily Status ({date})</th>
                <th className="px-4 py-3">Remarks</th>
                <th className="px-4 py-3">Cumulative %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((r) => {
                const ok = r.percentage >= 75;
                return (
                  <tr key={r.student_id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5 font-mono font-semibold text-slate-800">{r.usn}</td>
                    <td className="px-4 py-2.5 font-medium text-slate-700">{r.name}</td>
                    <td className="px-4 py-2.5">
                      <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50 gap-1">
                        {[
                          { val: 'PRESENT', label: 'Present', icon: CheckCircle, active: 'bg-emerald-600 text-white shadow-xs' },
                          { val: 'LATE', label: 'Late', icon: Clock, active: 'bg-amber-500 text-white shadow-xs' },
                          { val: 'ABSENT', label: 'Absent', icon: XCircle, active: 'bg-red-600 text-white shadow-xs' },
                        ].map(({ val, label, icon: Icon, active }) => (
                          <button
                            key={val}
                            type="button"
                            onClick={() => updateRow(r.student_id, 'status', val)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                              r.status === val ? active : 'text-slate-600 hover:bg-white'
                            }`}
                          >
                            <Icon size={13} /> {label}
                          </button>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <input
                        type="text"
                        value={r.remarks}
                        onChange={(e) => updateRow(r.student_id, 'remarks', e.target.value)}
                        placeholder="Optional note..."
                        className="w-full min-w-[140px] px-2.5 py-1 border border-slate-200 rounded-lg text-xs outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </td>
                    <td className="px-4 py-2.5">
                      <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                        ok ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'
                      }`}>
                        {r.attended_classes}/{r.total_classes} ({r.percentage}%)
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">USN</th>
                <th className="px-4 py-3">Student Name</th>
                <th className="px-4 py-3">Total Classes</th>
                <th className="px-4 py-3">Attended</th>
                <th className="px-4 py-3">Percentage</th>
                <th className="px-4 py-3">SEE Eligibility</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((r) => {
                const pct = r.total_classes > 0 ? ((r.attended_classes / r.total_classes) * 100).toFixed(1) : '0.0';
                const ok = parseFloat(pct) >= 75;
                return (
                  <tr key={r.student_id}>
                    <td className="px-4 py-2 font-mono font-medium">{r.usn}</td>
                    <td className="px-4 py-2">{r.name}</td>
                    <td className="px-4 py-2">
                      <input type="number" min="0" value={r.total_classes}
                        onChange={(e) => updateRow(r.student_id, 'total_classes', parseInt(e.target.value || '0', 10))}
                        className="w-20 px-2 py-1 border rounded text-center" />
                    </td>
                    <td className="px-4 py-2">
                      <input type="number" min="0" max={r.total_classes} value={r.attended_classes}
                        onChange={(e) => updateRow(r.student_id, 'attended_classes', parseInt(e.target.value || '0', 10))}
                        className="w-20 px-2 py-1 border rounded text-center" />
                    </td>
                    <td className="px-4 py-2 font-semibold">{pct}%</td>
                    <td className="px-4 py-2">
                      <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${ok ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>
                        {ok ? 'Eligible' : 'Low (<75%)'}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
