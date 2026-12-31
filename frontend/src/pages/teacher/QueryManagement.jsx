import { useState, useEffect, useCallback } from 'react';
import { queryAPI } from '../../api';
import { useRealtimeSync } from '../../hooks/useRealtimeSync';
import toast from 'react-hot-toast';
import { MessageSquare, Send } from 'lucide-react';

export default function QueryManagement() {
  const [queries, setQueries] = useState([]);
  const [replyText, setReplyText] = useState({});
  const [statusChoice, setStatusChoice] = useState({});

  const load = useCallback((silent = false) => {
    queryAPI.list()
      .then((r) => setQueries(r.data.results || r.data || []))
      .catch(() => { if (!silent) toast.error('Failed to load queries'); });
  }, []);

  useEffect(() => { load(false); }, [load]);
  useRealtimeSync(load, [], { intervalMs: 4000 });

  const handleReply = async (id) => {
    const message = (replyText[id] || '').trim();
    if (!message) return toast.error('Enter a reply');
    try {
      await queryAPI.reply(id, { message, status: statusChoice[id] || 'IN_REVIEW' });
      toast.success('Reply sent');
      setReplyText({ ...replyText, [id]: '' });
      load();
    } catch {
      toast.error('Failed to send reply');
    }
  };

  return (
    <div className="space-y-5 max-w-4xl">
      <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
        <MessageSquare className="text-blue-600" size={24} /> Student Queries &amp; Grievances
      </h1>

      {queries.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-slate-500">No student queries found.</div>
      ) : queries.map((q) => (
        <div key={q.id} className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-bold text-slate-800">{q.title}</h3>
              <p className="text-xs text-slate-500">
                {q.student_name} (<span className="font-mono">{q.student_usn}</span>) • {q.category} {q.subject_code ? `• ${q.subject_code}` : ''}
              </p>
            </div>
            <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
              q.status === 'RESOLVED' ? 'bg-emerald-100 text-emerald-700' :
              q.status === 'IN_REVIEW' ? 'bg-blue-100 text-blue-700' : 'bg-amber-100 text-amber-700'
            }`}>{q.status}</span>
          </div>
          <p className="text-sm text-slate-700 bg-slate-50 p-3 rounded-lg">{q.description}</p>

          {q.replies?.length > 0 && (
            <div className="space-y-2 pl-3 border-l-2 border-blue-200">
              {q.replies.map((rep) => (
                <div key={rep.id} className="text-xs bg-blue-50/50 p-2.5 rounded-lg">
                  <span className="font-semibold text-blue-800">{rep.replied_by_name}</span>
                  <span className="text-slate-400 ml-2">{new Date(rep.created_at).toLocaleString()}</span>
                  <p className="text-slate-700 mt-1 text-sm">{rep.message}</p>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap gap-2 pt-2">
            <input
              value={replyText[q.id] || ''}
              onChange={(e) => setReplyText({ ...replyText, [q.id]: e.target.value })}
              placeholder="Write official reply..."
              className="flex-1 min-w-[200px] px-3 py-2 border rounded-lg text-sm outline-none"
            />
            <select
              value={statusChoice[q.id] || q.status}
              onChange={(e) => setStatusChoice({ ...statusChoice, [q.id]: e.target.value })}
              className="px-3 py-2 border rounded-lg text-sm"
            >
              <option value="OPEN">OPEN</option>
              <option value="IN_REVIEW">IN_REVIEW</option>
              <option value="RESOLVED">RESOLVED</option>
              <option value="CLOSED">CLOSED</option>
            </select>
            <button onClick={() => handleReply(q.id)}
              className="inline-flex items-center gap-1 px-4 py-2 bg-blue-700 text-white rounded-lg text-sm font-medium hover:bg-blue-800">
              <Send size={14} /> Reply
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
