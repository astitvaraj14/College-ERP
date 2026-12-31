import { useState, useEffect } from 'react';
import { auditAPI, subjectAPI } from '../../api';
import toast from 'react-hot-toast';
import { FileText } from 'lucide-react';

export default function AuditLogs() {
  const [logs, setLogs] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [subjectId, setSubjectId] = useState('');

  useEffect(() => {
    subjectAPI.list().then((r) => setSubjects(r.data.results || r.data || [])).catch(() => {});
  }, []);

  useEffect(() => {
    auditAPI.list(subjectId ? { subject: subjectId } : {})
      .then((r) => setLogs(r.data.results || r.data || []))
      .catch(() => toast.error('Failed to load audit logs'));
  }, [subjectId]);

  const badge = {
    CREATE: 'bg-emerald-100 text-emerald-700',
    UPDATE: 'bg-blue-100 text-blue-700',
    DELETE: 'bg-red-100 text-red-700',
    IMPORT: 'bg-purple-100 text-purple-700',
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
          <FileText className="text-blue-600" size={24} /> Immutable Mark Audit Logs
        </h1>
        <select value={subjectId} onChange={(e) => setSubjectId(e.target.value)} className="px-3 py-2 border rounded-lg text-sm bg-white">
          <option value="">All Subjects</option>
          {subjects.map((s) => <option key={s.id} value={s.id}>{s.code} – {s.name}</option>)}
        </select>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 border-b uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Timestamp</th>
              <th className="px-4 py-3">Student USN</th>
              <th className="px-4 py-3">Subject</th>
              <th className="px-4 py-3">Action</th>
              <th className="px-4 py-3">Assessment</th>
              <th className="px-4 py-3">Old Marks</th>
              <th className="px-4 py-3">New Marks</th>
              <th className="px-4 py-3">Changed By</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {logs.map((l) => (
              <tr key={l.id} className="hover:bg-slate-50">
                <td className="px-4 py-2.5 text-slate-500 whitespace-nowrap">{new Date(l.changed_at).toLocaleString()}</td>
                <td className="px-4 py-2.5 font-mono font-medium">{l.student_usn}</td>
                <td className="px-4 py-2.5 font-mono">{l.subject_code}</td>
                <td className="px-4 py-2.5">
                  <span className={`px-2 py-0.5 rounded-full font-semibold ${badge[l.action] || 'bg-slate-100'}`}>{l.action}</span>
                </td>
                <td className="px-4 py-2.5">{l.assessment_type || '—'}</td>
                <td className="px-4 py-2.5 font-mono text-slate-500 max-w-xs truncate">{l.old_marks ? JSON.stringify(l.old_marks) : '—'}</td>
                <td className="px-4 py-2.5 font-mono text-slate-700 max-w-xs truncate">{l.new_marks ? JSON.stringify(l.new_marks) : '—'}</td>
                <td className="px-4 py-2.5">{l.changed_by_name}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
