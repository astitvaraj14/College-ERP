import { useState, useEffect } from 'react';
import { subjectAPI, departmentAPI } from '../../api';
import toast from 'react-hot-toast';
import { BookOpen, Plus, Trash2, X } from 'lucide-react';

export default function SubjectManagement() {
  const [subjects, setSubjects] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState({
    code: '', name: '', department: '', semester: 5, credits: 4,
    max_internal: 50, max_external: 100, ia_reduced_to: '', has_assignment: true, has_project: false, has_lab: false,
  });

  const load = () => {
    subjectAPI.list().then((r) => setSubjects(r.data.results || r.data || [])).catch(() => toast.error('Failed to load subjects'));
  };

  useEffect(() => {
    load();
    departmentAPI.list().then((r) => {
      const list = r.data.results || r.data || [];
      setDepartments(list);
      if (list.length > 0) setForm((p) => ({ ...p, department: list[0].id }));
    });
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      await subjectAPI.create({
        ...form,
        code: form.code.toUpperCase(),
        ia_reduced_to: form.ia_reduced_to ? Number(form.ia_reduced_to) : null,
      });
      toast.success('Subject created');
      setModal(false);
      load();
    } catch {
      toast.error('Failed to create subject');
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this subject?')) return;
    try {
      await subjectAPI.delete(id);
      toast.success('Deleted');
      load();
    } catch {
      toast.error('Delete failed');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
          <BookOpen className="text-blue-600" size={24} /> Subjects Master
        </h1>
        <button onClick={() => setModal(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-700 text-white rounded-lg text-sm font-medium hover:bg-blue-800">
          <Plus size={16} /> Add Subject
        </button>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Code</th>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Dept</th>
              <th className="px-4 py-3">Sem</th>
              <th className="px-4 py-3">Credits</th>
              <th className="px-4 py-3">Max CIE / SEE</th>
              <th className="px-4 py-3">Components</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {subjects.map((s) => (
              <tr key={s.id} className="hover:bg-slate-50">
                <td className="px-4 py-3 font-mono font-semibold text-blue-700">{s.code}</td>
                <td className="px-4 py-3 font-medium">{s.name}</td>
                <td className="px-4 py-3 text-slate-500">{s.department_code}</td>
                <td className="px-4 py-3">Sem {s.semester}</td>
                <td className="px-4 py-3">{s.credits}</td>
                <td className="px-4 py-3">{s.max_internal} / {s.max_external}</td>
                <td className="px-4 py-3 text-xs space-x-1">
                  {s.has_assignment && <span className="px-1.5 py-0.5 bg-blue-50 text-blue-700 rounded">Assign</span>}
                  {s.has_project && <span className="px-1.5 py-0.5 bg-purple-50 text-purple-700 rounded">Project</span>}
                  {s.has_lab && <span className="px-1.5 py-0.5 bg-emerald-50 text-emerald-700 rounded">Lab</span>}
                  {s.ia_reduced_to && <span className="px-1.5 py-0.5 bg-amber-50 text-amber-800 rounded">IA→{s.ia_reduced_to}</span>}
                </td>
                <td className="px-4 py-3 text-right">
                  <button onClick={() => handleDelete(s.id)} className="text-red-500 hover:text-red-700 p-1"><Trash2 size={15} /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modal && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <form onSubmit={handleSubmit} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <div className="flex justify-between items-center">
              <h3 className="text-lg font-bold">New Subject</h3>
              <button type="button" onClick={() => setModal(false)}><X size={20} /></button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Code</label>
                <input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} required
                  placeholder="21CS57" className="w-full px-3 py-2 border rounded-lg text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Department</label>
                <select value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} required
                  className="w-full px-3 py-2 border rounded-lg text-sm">
                  {departments.map((d) => <option key={d.id} value={d.id}>{d.code}</option>)}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Subject Name</label>
              <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required
                className="w-full px-3 py-2 border rounded-lg text-sm" />
            </div>
            <div className="grid grid-cols-4 gap-2">
              <div>
                <label className="block text-xs text-slate-600 mb-1">Sem</label>
                <input type="number" min={1} max={8} value={form.semester} onChange={(e) => setForm({ ...form, semester: +e.target.value })}
                  className="w-full px-2 py-1.5 border rounded-lg text-sm" />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">Credits</label>
                <input type="number" min={1} max={6} value={form.credits} onChange={(e) => setForm({ ...form, credits: +e.target.value })}
                  className="w-full px-2 py-1.5 border rounded-lg text-sm" />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">Max CIE</label>
                <input type="number" value={form.max_internal} onChange={(e) => setForm({ ...form, max_internal: +e.target.value })}
                  className="w-full px-2 py-1.5 border rounded-lg text-sm" />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">Max SEE</label>
                <input type="number" value={form.max_external} onChange={(e) => setForm({ ...form, max_external: +e.target.value })}
                  className="w-full px-2 py-1.5 border rounded-lg text-sm" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">IA Reduction Target (25 or 15)</label>
              <select
                value={form.ia_reduced_to}
                onChange={(e) => setForm({ ...form, ia_reduced_to: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg text-sm"
              >
                <option value="">Ask on Internal Marks Entry</option>
                <option value="25">Reduce IA Average to 25 (÷ 1.6)</option>
                <option value="15">Reduce IA Average to 15 (× 0.375)</option>
              </select>
            </div>
            <div className="flex gap-4 text-sm">
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={form.has_assignment} onChange={(e) => setForm({ ...form, has_assignment: e.target.checked })} /> Assignment</label>
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={form.has_project} onChange={(e) => setForm({ ...form, has_project: e.target.checked })} /> Project</label>
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={form.has_lab} onChange={(e) => setForm({ ...form, has_lab: e.target.checked })} /> Lab</label>
            </div>
            <button type="submit" className="w-full py-2 bg-blue-700 text-white rounded-lg font-medium hover:bg-blue-800">Create Subject</button>
          </form>
        </div>
      )}
    </div>
  );
}
