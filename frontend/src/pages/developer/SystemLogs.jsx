import { useState, useEffect } from 'react';
import { systemAPI } from '../../api';
import toast from 'react-hot-toast';
import { Shield } from 'lucide-react';

export default function SystemLogs() {
  const [logs, setLogs] = useState([]);
  const [level, setLevel] = useState('');

  useEffect(() => {
    systemAPI.logs(level ? { level } : {})
      .then((r) => setLogs(r.data.results || r.data || []))
      .catch(() => toast.error('Failed to load system logs'));
  }, [level]);

  const badge = {
    INFO: 'bg-blue-100 text-blue-700',
    WARNING: 'bg-amber-100 text-amber-700',
    ERROR: 'bg-red-100 text-red-700',
    SECURITY: 'bg-purple-100 text-purple-700',
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
          <Shield className="text-purple-600" size={24} /> Immutable System &amp; Security Logs
        </h1>
        <select value={level} onChange={(e) => setLevel(e.target.value)} className="px-3 py-2 border rounded-lg text-sm bg-white">
          <option value="">All Levels</option>
          <option value="INFO">INFO</option>
          <option value="WARNING">WARNING</option>
          <option value="ERROR">ERROR</option>
          <option value="SECURITY">SECURITY</option>
        </select>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 border-b text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Timestamp</th>
              <th className="px-4 py-3">Level</th>
              <th className="px-4 py-3">Action</th>
              <th className="px-4 py-3">User</th>
              <th className="px-4 py-3">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {logs.map((l) => (
              <tr key={l.id} className="hover:bg-slate-50">
                <td className="px-4 py-2.5 text-xs text-slate-500 whitespace-nowrap">{new Date(l.created_at).toLocaleString()}</td>
                <td className="px-4 py-2.5">
                  <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${badge[l.level] || 'bg-slate-100'}`}>{l.level}</span>
                </td>
                <td className="px-4 py-2.5 font-medium">{l.action}</td>
                <td className="px-4 py-2.5 text-xs">{l.user_name || 'System'}</td>
                <td className="px-4 py-2.5 text-xs text-slate-600 max-w-md truncate">{l.details}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
