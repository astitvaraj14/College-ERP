import { useState, useEffect } from 'react';
import { departmentAPI } from '../../api';
import toast from 'react-hot-toast';
import { Building2, Plus, Trash2 } from 'lucide-react';

export default function DepartmentManagement() {
  const [departments, setDepartments] = useState([]);
  const [form, setForm] = useState({ code: '', name: '' });
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    departmentAPI.list()
      .then((r) => setDepartments(r.data.results || r.data || []))
      .catch(() => toast.error('Failed to load departments'))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      await departmentAPI.create({ code: form.code.toUpperCase(), name: form.name });
      toast.success('Department created');
      setForm({ code: '', name: '' });
      load();
    } catch {
      toast.error('Failed to create department');
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this department?')) return;
    try {
      await departmentAPI.delete(id);
      toast.success('Deleted');
      load();
    } catch {
      toast.error('Cannot delete department');
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
        <Building2 className="text-blue-600" size={24} /> Departments
      </h1>

      <form onSubmit={handleCreate} className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap gap-3 items-end">
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">Code</label>
          <input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} required
            placeholder="e.g. AIML" className="px-3 py-2 border border-slate-300 rounded-lg text-sm w-32 outline-none focus:ring-2 focus:ring-blue-500" />
        </div>
        <div className="flex-1 min-w-[200px]">
          <label className="block text-xs font-medium text-slate-500 mb-1">Department Name</label>
          <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required
            placeholder="Artificial Intelligence & Machine Learning"
            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-blue-500" />
        </div>
        <button type="submit" className="inline-flex items-center gap-1 px-4 py-2 bg-blue-700 text-white rounded-lg text-sm font-medium hover:bg-blue-800">
          <Plus size={16} /> Add Department
        </button>
      </form>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Code</th>
              <th className="px-4 py-3">Department Name</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={3} className="py-8 text-center text-slate-400">Loading...</td></tr>
            ) : departments.map((d) => (
              <tr key={d.id} className="hover:bg-slate-50">
                <td className="px-4 py-3 font-mono font-semibold text-blue-700">{d.code}</td>
                <td className="px-4 py-3">{d.name}</td>
                <td className="px-4 py-3 text-right">
                  <button onClick={() => handleDelete(d.id)} className="text-red-500 hover:text-red-700 p-1">
                    <Trash2 size={16} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
