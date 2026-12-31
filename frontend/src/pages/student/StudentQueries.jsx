import { useState, useEffect, useCallback } from 'react';
import { queryAPI, subjectAPI } from '../../api';
import { useRealtimeSync } from '../../hooks/useRealtimeSync';
import toast from 'react-hot-toast';
import { MessageSquare, Plus } from 'lucide-react';

export default function StudentQueries() {
  const [queries, setQueries] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [form, setForm] = useState({ category: 'MARKS_DISCREPANCY', subject: '', title: '', description: '' });

  const load = useCallback(() => {
    queryAPI.list().then((r) => setQueries(r.data.results || r.data || [])).catch(() => {});
  }, []);

  useEffect(() => {
    load();
    subjectAPI.list().then((r) => setSubjects(r.data.results || r.data || [])).catch(() => {});
  }, [load]);

  useRealtimeSync(load, [], { intervalMs: 4000 });

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      const payload = { ...form };
      if (!payload.subject) delete payload.subject;
      await queryAPI.create(payload);
      toast.success('Query submitted!');
      setForm({ category: 'MARKS_DISCREPANCY', subject: '', title: '', description: '' });
      load();
    } catch {
      toast.error('Failed to submit query');
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
        <MessageSquare className="text-blue-600" size={24} /> Query &amp; Grievance Desk
      </h1>

      <form onSubmit={handleSubmit} className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
        <h3 className="font-semibold text-slate-700">Raise a New Query</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="px-3 py-2 border rounded-lg text-sm">
            <option value="MARKS_DISCREPANCY">Marks Discrepancy</option>
            <option value="ATTENDANCE">Attendance</option>
            <option value="PROFILE">Profile</option>
            <option value="ENROLLMENT">Enrollment</option>
            <option value="OTHER">Other</option>
          </select>
          <select value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} className="px-3 py-2 border rounded-lg text-sm">
            <option value="">General (No specific subject)</option>
            {subjects.map((s) => <option key={s.id} value={s.id}>{s.code} – {s.name}</option>)}
          </select>
        </div>
        <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required
          placeholder="Short summary title" className="w-full px-3 py-2 border rounded-lg text-sm" />
        <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} required rows={3}
          placeholder="Describe your issue clearly..." className="w-full px-3 py-2 border rounded-lg text-sm" />
        <button type="submit" className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-700 text-white rounded-lg text-sm font-medium hover:bg-blue-800">
          <Plus size={16} /> Submit Query
        </button>
      </form>

      <div className="space-y-3">
        {queries.map((q) => (
          <div key={q.id} className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h4 className="font-bold text-slate-800">{q.title}</h4>
                <p className="text-xs text-slate-500">{q.category} {q.subject_code ? `• ${q.subject_code}` : ''} • {new Date(q.created_at).toLocaleString()}</p>
              </div>
              <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                q.status === 'RESOLVED' ? 'bg-emerald-100 text-emerald-700' :
                q.status === 'IN_REVIEW' ? 'bg-blue-100 text-blue-700' : 'bg-amber-100 text-amber-700'
              }`}>{q.status}</span>
            </div>
            <p className="text-sm text-slate-700 bg-slate-50 p-3 rounded-lg">{q.description}</p>
            {q.replies?.length > 0 && (
              <div className="space-y-2 pl-3 border-l-2 border-blue-200">
                {q.replies.map((r) => (
                  <div key={r.id} className="text-xs bg-blue-50/60 p-2.5 rounded-lg">
                    <span className="font-semibold text-blue-800">{r.replied_by_name}</span>
                    <span className="text-slate-400 ml-2">{new Date(r.created_at).toLocaleString()}</span>
                    <p className="text-sm text-slate-700 mt-1">{r.message}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
