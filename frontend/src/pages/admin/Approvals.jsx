import { useState, useEffect, useCallback } from 'react';
import { userAPI } from '../../api';
import { useRealtimeSync } from '../../hooks/useRealtimeSync';
import toast from 'react-hot-toast';
import { CheckCircle, XCircle, Clock, ShieldCheck, UserCheck } from 'lucide-react';

export default function Approvals() {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [rejectId, setRejectId] = useState(null);
  const [reason, setReason] = useState('');

  const load = useCallback((silent = false) => {
    if (!silent) setLoading(true);
    userAPI.list({ approval_status: 'PENDING' })
      .then((r) => setUsers(r.data.results || r.data || []))
      .catch(() => { if (!silent) toast.error('Failed to load pending approvals'); })
      .finally(() => { if (!silent) setLoading(false); });
  }, []);

  useEffect(() => { load(false); }, [load]);
  useRealtimeSync(load, [], { intervalMs: 4000 });

  const handleApprove = async (id) => {
    try {
      await userAPI.approve(id, { action: 'APPROVE' });
      toast.success('Account approved!');
      load();
    } catch {
      toast.error('Approval failed');
    }
  };

  const handleReject = async (e) => {
    e.preventDefault();
    if (!reason.trim()) return toast.error('Please provide a rejection reason');
    try {
      await userAPI.approve(rejectId, { action: 'REJECT', reason: reason.trim() });
      toast.success('Account rejected');
      setRejectId(null);
      setReason('');
      load();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Rejection failed');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
            <UserCheck className="text-blue-600" size={24} /> Pending Approvals
          </h1>
          <p className="text-sm text-slate-500 mt-1">Verify USN / Employee ID against official college records before approving.</p>
        </div>
        <span className="px-3 py-1 bg-amber-100 text-amber-800 rounded-full text-xs font-semibold">
          {users.length} Pending
        </span>
      </div>

      {loading ? (
        <div className="flex justify-center py-12"><div className="animate-spin w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full" /></div>
      ) : users.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
          <ShieldCheck size={40} className="mx-auto text-emerald-500 mb-3" />
          <p className="text-slate-700 font-medium">All registrations reviewed!</p>
          <p className="text-slate-400 text-sm mt-1">No pending student or faculty approvals.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {users.map((u) => {
            const validFormat = /^(1DB\d{2}[A-Z]{2,4}\d{3}|TCH\d{3,4})$/i.test(u.usn);
            return (
              <div key={u.id} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs hover:shadow-md transition-shadow">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-800">{u.full_name || `${u.first_name} ${u.last_name}`}</span>
                      <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${u.role === 'TEACHER' ? 'bg-emerald-100 text-emerald-700' : 'bg-blue-100 text-blue-700'}`}>
                        {u.role}
                      </span>
                    </div>
                    <p className="text-sm font-mono text-slate-700 mt-1">{u.usn}</p>
                    <p className="text-xs text-slate-500">{u.gmail}</p>
                  </div>
                  <span className={`inline-flex items-center gap-1 text-[11px] px-2 py-1 rounded-lg font-medium ${validFormat ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
                    <Clock size={12} /> {validFormat ? 'USN Format Valid' : 'Verify Manually'}
                  </span>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                  <span>{u.department_name || 'N/A'} {u.semester ? `• Sem ${u.semester} • Sec ${u.section}` : ''}</span>
                  <div className="flex gap-2">
                    <button onClick={() => handleApprove(u.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 bg-emerald-600 text-white rounded-lg font-medium hover:bg-emerald-700">
                      <CheckCircle size={14} /> Approve
                    </button>
                    <button onClick={() => setRejectId(u.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 bg-red-50 text-red-600 border border-red-200 rounded-lg font-medium hover:bg-red-100">
                      <XCircle size={14} /> Reject
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {rejectId && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <form onSubmit={handleReject} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <h3 className="text-lg font-bold text-slate-800">Reject Registration</h3>
            <p className="text-sm text-slate-500">Provide a clear reason visible to the applicant.</p>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              required
              placeholder="e.g. USN not found in college admission register"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-red-500 outline-none text-sm"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => { setRejectId(null); setReason(''); }}
                className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-lg">Cancel</button>
              <button type="submit" className="px-4 py-2 text-sm bg-red-600 text-white rounded-lg font-medium hover:bg-red-700">
                Confirm Reject
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
