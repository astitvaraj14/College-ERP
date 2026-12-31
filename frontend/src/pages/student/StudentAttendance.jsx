import { useState, useEffect, useMemo, useCallback } from 'react';
import { attendanceAPI, dailyAttendanceAPI } from '../../api';
import { useRealtimeSync } from '../../hooks/useRealtimeSync';
import toast from 'react-hot-toast';
import { Calendar, AlertTriangle, CheckCircle, WifiOff, Clock, XCircle } from 'lucide-react';

export default function StudentAttendance() {
  const [records, setRecords] = useState([]);
  const [dailyLogs, setDailyLogs] = useState([]);
  const [subjectFilter, setSubjectFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);

  const loadAttendance = useCallback((silent = false) => {
    if (!silent) setLoading(true);
    Promise.all([attendanceAPI.list(), dailyAttendanceAPI.list()])
      .then(([aRes, dRes]) => {
        const list = aRes.data.results || aRes.data || [];
        const logs = dRes.data.results || dRes.data || [];
        setRecords(list);
        setDailyLogs(logs);
        setOffline(false);
        localStorage.setItem('cached_student_attendance', JSON.stringify(list));
        localStorage.setItem('cached_student_daily_attendance', JSON.stringify(logs));
      })
      .catch(() => {
        const cached = localStorage.getItem('cached_student_attendance');
        const cachedDaily = localStorage.getItem('cached_student_daily_attendance');
        if (cached) {
          setRecords(JSON.parse(cached));
          if (cachedDaily) setDailyLogs(JSON.parse(cachedDaily));
          setOffline(true);
          if (!silent) toast('Loaded offline attendance snapshot');
        } else if (!silent) {
          toast.error('Failed to load attendance');
        }
      })
      .finally(() => { if (!silent) setLoading(false); });
  }, []);

  useEffect(() => { loadAttendance(false); }, [loadAttendance]);
  useRealtimeSync(loadAttendance, [], { intervalMs: 4000 });

  const lowCount = records.filter((r) => r.percentage < 75).length;

  const filteredLogs = useMemo(() => {
    return dailyLogs.filter((d) => {
      if (subjectFilter && d.subject !== subjectFilter) return false;
      if (statusFilter && d.status !== statusFilter) return false;
      return true;
    });
  }, [dailyLogs, subjectFilter, statusFilter]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
            <Calendar className="text-blue-600" size={24} /> Attendance &amp; CIE Eligibility Tracker
          </h1>
          <p className="text-sm text-slate-500 mt-1">Minimum 75% attendance required for SEE hall ticket eligibility.</p>
        </div>
        {offline && (
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 bg-amber-50 px-3 py-1 rounded-full">
            <WifiOff size={13} /> Offline Snapshot
          </span>
        )}
      </div>

      {lowCount > 0 && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-start gap-3">
          <AlertTriangle className="text-red-600 shrink-0 mt-0.5" size={20} />
          <div>
            <p className="font-semibold text-red-800">Attendance Eligibility Warning ({lowCount} subject{lowCount > 1 ? 's' : ''})</p>
            <p className="text-sm text-red-600">You are below the 75% threshold in {lowCount} subject(s). Meet your faculty coordinator before SEE exams.</p>
          </div>
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-12"><div className="animate-spin w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full" /></div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {records.map((r) => {
              const color = r.percentage >= 85 ? 'bg-emerald-500' : r.percentage >= 75 ? 'bg-amber-500' : 'bg-red-500';
              const badge = r.percentage >= 85 ? 'bg-emerald-100 text-emerald-700' : r.percentage >= 75 ? 'bg-amber-100 text-amber-800' : 'bg-red-100 text-red-700';
              return (
                <div key={r.id} className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-mono text-xs font-bold text-blue-700">{r.subject_code}</span>
                      <h3 className="font-semibold text-slate-800">{r.subject_name}</h3>
                    </div>
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${badge}`}>{r.percentage}%</span>
                  </div>
                  <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                    <div className={`h-full ${color}`} style={{ width: `${Math.min(100, r.percentage)}%` }} />
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>Attended: <b>{r.attended_classes}</b> / {r.total_classes} classes</span>
                    <span className="inline-flex items-center gap-1 font-medium">
                      {r.percentage >= 75 ? <><CheckCircle size={13} className="text-emerald-600" /> Eligible</> : <><AlertTriangle size={13} className="text-red-600" /> Low (&lt;75%)</>}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Daily Attendance History */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-bold text-slate-800 flex items-center gap-2">
                <Clock size={18} className="text-blue-600" /> Daily Attendance History ({filteredLogs.length})
              </h2>
              <div className="flex gap-2">
                <select value={subjectFilter} onChange={(e) => setSubjectFilter(e.target.value)}
                  className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs">
                  <option value="">All Subjects</option>
                  {records.map((r) => <option key={r.subject} value={r.subject}>{r.subject_code} – {r.subject_name}</option>)}
                </select>
                <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}
                  className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs">
                  <option value="">All Status</option>
                  <option value="PRESENT">Present</option>
                  <option value="LATE">Late</option>
                  <option value="ABSENT">Absent</option>
                </select>
              </div>
            </div>

            {filteredLogs.length === 0 ? (
              <p className="text-sm text-slate-400 py-4 text-center">No daily attendance entries match the selected filters.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 border-b text-xs uppercase text-slate-500">
                    <tr>
                      <th className="px-3 py-2.5">Date</th>
                      <th className="px-3 py-2.5">Subject</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-3 py-2.5">Marked By</th>
                      <th className="px-3 py-2.5">Remarks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredLogs.map((d) => (
                      <tr key={d.id} className="hover:bg-slate-50">
                        <td className="px-3 py-2 font-mono text-xs text-slate-600">{d.date}</td>
                        <td className="px-3 py-2">
                          <span className="font-mono text-xs font-semibold text-blue-700">{d.subject_code}</span> – {d.subject_name}
                        </td>
                        <td className="px-3 py-2">
                          <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold ${
                            d.status === 'PRESENT' ? 'bg-emerald-100 text-emerald-700' :
                            d.status === 'LATE' ? 'bg-amber-100 text-amber-800' : 'bg-red-100 text-red-700'
                          }`}>
                            {d.status === 'PRESENT' ? <CheckCircle size={12} /> : d.status === 'LATE' ? <Clock size={12} /> : <XCircle size={12} />}
                            {d.status}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-xs text-slate-600">{d.marked_by_name || '—'}</td>
                        <td className="px-3 py-2 text-xs text-slate-500">{d.remarks || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
