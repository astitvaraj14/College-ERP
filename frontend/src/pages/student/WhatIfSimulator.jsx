import { useState, useEffect } from 'react';
import { subjectAPI, marksAPI, studentAPI } from '../../api';
import toast from 'react-hot-toast';
import { BarChart, Bar, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer, CartesianGrid } from 'recharts';
import { Target, Calculator } from 'lucide-react';

export default function WhatIfSimulator() {
  const [sims, setSims] = useState([]);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    Promise.all([subjectAPI.list(), marksAPI.list()])
      .then(([sRes, mRes]) => {
        const subjs = sRes.data.results || sRes.data || [];
        const marks = mRes.data.results || mRes.data || [];
        const markMap = Object.fromEntries(marks.map((m) => [m.subject, m]));
        setSims(subjs.map((s) => {
          const m = markMap[s.id] || {};
          return {
            subject_id: s.id,
            code: s.code,
            name: s.name,
            credits: s.credits,
            ia1: m.ia1 ?? 15,
            ia2: m.ia2 ?? 15,
            ia3: m.ia3 ?? 15,
            assignment: m.assignment ?? (s.has_assignment ? 8 : ''),
            external: m.external ?? 65,
          };
        }));
      })
      .catch(() => toast.error('Failed to load subjects'));
  }, []);

  const updateSim = (idx, field, val) => {
    const next = [...sims];
    next[idx] = { ...next[idx], [field]: val };
    setSims(next);
  };

  const calculate = async () => {
    setLoading(true);
    try {
      const { data } = await studentAPI.whatif(sims);
      setResult(data);
      toast.success('Projected SGPA/CGPA calculated!');
    } catch (err) {
      toast.error(err.response?.data?.error || 'Simulation failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
            <Target className="text-blue-600" size={24} /> What-If SGPA/CGPA Simulator
          </h1>
          <p className="text-sm text-slate-500 mt-1">Adjust target IA &amp; External marks to plan your target SGPA and CGPA.</p>
        </div>
        <button onClick={calculate} disabled={loading || !sims.length}
          className="inline-flex items-center gap-1.5 px-5 py-2.5 bg-blue-700 text-white rounded-lg text-sm font-medium hover:bg-blue-800 disabled:opacity-50">
          <Calculator size={16} /> {loading ? 'Calculating...' : 'Calculate Projected GPA'}
        </button>
      </div>

      {result && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <p className="text-xs text-slate-500">Current CGPA</p>
            <p className="text-2xl font-bold text-slate-700 mt-1">{result.current_cgpa}</p>
          </div>
          <div className="bg-blue-50 rounded-xl border border-blue-200 p-4">
            <p className="text-xs text-blue-600 font-medium">Projected SGPA</p>
            <p className="text-2xl font-bold text-blue-800 mt-1">{result.projected_sgpa}</p>
          </div>
          <div className="bg-emerald-50 rounded-xl border border-emerald-200 p-4">
            <p className="text-xs text-emerald-600 font-medium">Projected CGPA</p>
            <p className="text-2xl font-bold text-emerald-800 mt-1">{result.projected_cgpa}</p>
          </div>
        </div>
      )}

      {result?.simulations?.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <h3 className="font-semibold text-slate-800 mb-3">Current vs Projected Total Score</h3>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={result.simulations}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="subject_code" />
              <YAxis />
              <Tooltip />
              <Legend />
              <Bar dataKey="current_total" name="Current Total" fill="#94a3b8" radius={[3, 3, 0, 0]} />
              <Bar dataKey="total" name="Projected Total" fill="#2563eb" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 border-b text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Subject</th>
              <th className="px-3 py-3">Credits</th>
              <th className="px-3 py-3">IA-1</th>
              <th className="px-3 py-3">IA-2</th>
              <th className="px-3 py-3">IA-3</th>
              <th className="px-3 py-3">Assign</th>
              <th className="px-3 py-3">Target SEE</th>
              <th className="px-3 py-3">Projected Grade</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {sims.map((s, idx) => {
              const res = result?.simulations?.find((r) => r.subject_id === s.subject_id);
              return (
                <tr key={s.subject_id}>
                  <td className="px-4 py-2.5"><span className="font-mono text-blue-700 font-semibold">{s.code}</span> – {s.name}</td>
                  <td className="px-3 py-2.5">{s.credits}</td>
                  {['ia1', 'ia2', 'ia3', 'assignment', 'external'].map((f) => (
                    <td key={f} className="px-2 py-2.5">
                      <input type="number" min="0" value={s[f]} onChange={(e) => updateSim(idx, f, e.target.value)}
                        className="w-16 px-2 py-1 border rounded text-center" />
                    </td>
                  ))}
                  <td className="px-3 py-2.5 font-bold">
                    {res ? <span className={res.is_pass ? 'text-emerald-700' : 'text-red-600'}>{res.grade} ({res.total})</span> : '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
