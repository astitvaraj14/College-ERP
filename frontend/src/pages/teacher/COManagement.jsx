import { useState, useEffect } from 'react';
import { subjectAPI, coAPI, analyticsAPI } from '../../api';
import toast from 'react-hot-toast';
import { Target, Plus, Trash2, Download } from 'lucide-react';

export default function COManagement() {
  const [subjects, setSubjects] = useState([]);
  const [subjectId, setSubjectId] = useState('');
  const [cos, setCos] = useState([]);
  const [attainment, setAttainment] = useState([]);
  const [form, setForm] = useState({ co_number: 'CO5', description: '', bloom_level: 'APPLY', target_percentage: 60 });

  useEffect(() => {
    subjectAPI.list().then((r) => {
      const list = r.data.results || r.data || [];
      setSubjects(list);
      if (list.length > 0) setSubjectId(list[0].id);
    });
  }, []);

  const load = () => {
    if (!subjectId) return;
    coAPI.list({ subject: subjectId }).then((r) => setCos(r.data.results || r.data || []));
    analyticsAPI.teacherSubject({ subject: subjectId, eval_scope: 'combined' })
      .then((r) => setAttainment(r.data.co_attainment || []))
      .catch(() => {});
  };

  useEffect(() => { load(); }, [subjectId]);

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      await coAPI.create({ ...form, subject: subjectId });
      toast.success('Course Outcome added');
      setForm({ co_number: '', description: '', bloom_level: 'APPLY', target_percentage: 60 });
      load();
    } catch {
      toast.error('Failed to add CO');
    }
  };

  const handleDelete = async (id) => {
    try {
      await coAPI.delete(id);
      toast.success('Deleted');
      load();
    } catch {
      toast.error('Delete failed');
    }
  };

  const exportNBA = () => {
    if (!attainment.length) return toast.error('No CO attainment data');
    const headers = ['CO', 'Bloom Level', 'Description', 'Target %', 'Attainment %', 'Attainment Level (NBA)'];
    const rows = attainment.map((a) => [a.co_number, a.bloom_level, `"${a.description}"`, a.target, a.attainment, `Level ${a.level}`]);
    const blob = new Blob([[headers.join(','), ...rows.map((r) => r.join(','))].join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'NBA_NAAC_CO_Attainment.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
          <Target className="text-blue-600" size={24} /> OBE Course Outcomes &amp; NBA/NAAC Attainment
        </h1>
        <button onClick={exportNBA} className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border rounded-lg text-sm font-medium hover:bg-slate-50">
          <Download size={15} /> Export NBA/NAAC Table
        </button>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-4">
        <select value={subjectId} onChange={(e) => setSubjectId(e.target.value)} className="px-3 py-2 border rounded-lg text-sm min-w-[260px]">
          {subjects.map((s) => <option key={s.id} value={s.id}>{s.code} – {s.name}</option>)}
        </select>
      </div>

      <form onSubmit={handleCreate} className="bg-white rounded-xl border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-5 gap-3 items-end">
        <div>
          <label className="block text-xs text-slate-500 mb-1">CO #</label>
          <input value={form.co_number} onChange={(e) => setForm({ ...form, co_number: e.target.value.toUpperCase() })} required placeholder="CO5"
            className="w-full px-3 py-2 border rounded-lg text-sm" />
        </div>
        <div className="sm:col-span-2">
          <label className="block text-xs text-slate-500 mb-1">Description</label>
          <input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} required placeholder="Students will be able to..."
            className="w-full px-3 py-2 border rounded-lg text-sm" />
        </div>
        <div>
          <label className="block text-xs text-slate-500 mb-1">Bloom's Level</label>
          <select value={form.bloom_level} onChange={(e) => setForm({ ...form, bloom_level: e.target.value })} className="w-full px-3 py-2 border rounded-lg text-sm">
            {['REMEMBER', 'UNDERSTAND', 'APPLY', 'ANALYZE', 'EVALUATE', 'CREATE'].map((b) => <option key={b} value={b}>{b}</option>)}
          </select>
        </div>
        <button type="submit" className="inline-flex items-center justify-center gap-1 px-4 py-2 bg-blue-700 text-white rounded-lg text-sm font-medium hover:bg-blue-800">
          <Plus size={16} /> Add CO
        </button>
      </form>

      {/* Attainment Summary */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 border-b text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">CO</th>
              <th className="px-4 py-3">Bloom's Taxonomy</th>
              <th className="px-4 py-3">Description</th>
              <th className="px-4 py-3">Target %</th>
              <th className="px-4 py-3">Direct Attainment</th>
              <th className="px-4 py-3">Level</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {cos.map((c) => {
              const att = attainment.find((a) => a.co_number === c.co_number);
              return (
                <tr key={c.id}>
                  <td className="px-4 py-3 font-mono font-bold text-blue-700">{c.co_number}</td>
                  <td className="px-4 py-3 text-xs font-semibold">{c.bloom_level}</td>
                  <td className="px-4 py-3">{c.description}</td>
                  <td className="px-4 py-3">{c.target_percentage}%</td>
                  <td className="px-4 py-3 font-semibold">{att ? `${att.attainment}%` : '—'}</td>
                  <td className="px-4 py-3">
                    {att && (
                      <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                        att.level >= 2 ? 'bg-emerald-100 text-emerald-700' : att.level === 1 ? 'bg-amber-100 text-amber-700' : 'bg-red-100 text-red-700'
                      }`}>Level {att.level}</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button onClick={() => handleDelete(c.id)} className="text-red-500 hover:text-red-700 p-1"><Trash2 size={15} /></button>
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
