import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { userAPI, subjectAPI, departmentAPI } from '../../api';
import { useRealtimeSync } from '../../hooks/useRealtimeSync';
import toast from 'react-hot-toast';
import { Users, Search, Trash2, BookOpen, X, Plus, ArrowUpCircle, PenLine } from 'lucide-react';

export default function UserManagement() {
  const [users, setUsers] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [filters, setFilters] = useState({ search: '', role: '', department: '', approval_status: '', section: '' });
  const [loading, setLoading] = useState(true);
  const [assignModal, setAssignModal] = useState(null);
  const [selectedSubjects, setSelectedSubjects] = useState([]);
  const [selectedSections, setSelectedSections] = useState([]);
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [newSubj, setNewSubj] = useState({ code: '', name: '', department: '', semester: 5, credits: 4 });
  const [promoteModal, setPromoteModal] = useState(false);
  const [promoteForm, setPromoteForm] = useState({ department: '', from_semester: 1, section: 'ALL' });
  const [promotePreview, setPromotePreview] = useState(null);
  const [promoting, setPromoting] = useState(false);
  const [editUserModal, setEditUserModal] = useState(null);
  const [editForm, setEditForm] = useState({ department: '', semester: 1, section: 'A' });
  const [savingUser, setSavingUser] = useState(false);

  const load = useCallback((silent = false) => {
    if (!silent) setLoading(true);
    const params = { page_size: 500 };
    Object.entries(filters).forEach(([k, v]) => { if (v) params[k] = v; });
    userAPI.list(params)
      .then((r) => setUsers(r.data.results || r.data || []))
      .catch(() => { if (!silent) toast.error('Failed to load users'); })
      .finally(() => { if (!silent) setLoading(false); });
  }, [filters]);

  useRealtimeSync(load, [filters], { intervalMs: 5000 });

  const loadSubjects = () => {
    subjectAPI.list().then((r) => setSubjects(r.data.results || r.data || [])).catch(() => {});
  };

  useEffect(() => {
    load();
    loadSubjects();
    departmentAPI.list().then((r) => {
      const depts = r.data.results || r.data || [];
      setDepartments(depts);
      if (depts.length > 0) setNewSubj((p) => ({ ...p, department: p.department || depts[0].id }));
    }).catch(() => {});
  }, []);

  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [filters]);

  const openAssign = async (u) => {
    try {
      loadSubjects();
      const { data } = await userAPI.get(u.id);
      setAssignModal(data);
      setSelectedSubjects((data.assigned_subjects || []).map(String));
      setSelectedSections(data.assigned_sections || []);
      setShowQuickAdd(false);
      if (data.department) setNewSubj((p) => ({ ...p, department: data.department }));
    } catch {
      toast.error('Failed to load teacher details');
    }
  };

  const handleQuickAddSubject = async (e) => {
    e.preventDefault();
    try {
      const { data } = await subjectAPI.create({
        ...newSubj,
        code: newSubj.code.trim().toUpperCase(),
        name: newSubj.name.trim(),
        max_internal: 50,
        max_external: 100,
      });
      toast.success(`Subject ${data.code} created & selected`);
      setSubjects((prev) => [...prev, data]);
      setSelectedSubjects((prev) => [...prev, String(data.id)]);
      setNewSubj((p) => ({ ...p, code: '', name: '' }));
      setShowQuickAdd(false);
    } catch (err) {
      toast.error('Failed to create subject (check code uniqueness)');
    }
  };

  const saveAssign = async () => {
    try {
      await userAPI.assignSubjects(assignModal.id, {
        subject_ids: selectedSubjects,
        sections: selectedSections,
      });
      toast.success('Teacher assignments updated');
      setAssignModal(null);
      load();
    } catch {
      toast.error('Failed to update assignments');
    }
  };

  const openEditUser = (u) => {
    setEditUserModal(u);
    setEditForm({
      department: u.department || (departments[0]?.id || ''),
      semester: u.semester || 1,
      section: u.section || 'A',
    });
  };

  const saveEditUser = async (e) => {
    e.preventDefault();
    if (!editUserModal) return;
    setSavingUser(true);
    try {
      const payload = {
        department: editForm.department || null,
        ...(editUserModal.role === 'STUDENT'
          ? { semester: Number(editForm.semester), section: editForm.section }
          : {}),
      };
      await userAPI.update(editUserModal.id, payload);
      toast.success(`Updated ${editUserModal.usn}`);
      setEditUserModal(null);
      load();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Update failed');
    } finally {
      setSavingUser(false);
    }
  };

  const handleDelete = async (id, usn) => {
    if (!window.confirm(`Delete user ${usn}?`)) return;
    try {
      await userAPI.delete(id);
      toast.success('User deleted');
      load();
    } catch {
      toast.error('Delete failed');
    }
  };

  const toggleItem = (list, setList, val) => {
    setList(list.includes(val) ? list.filter((x) => x !== val) : [...list, val]);
  };

  const runPromote = async (dryRun) => {
    setPromoting(true);
    try {
      const { data } = await userAPI.bulkPromote({
        department: promoteForm.department || undefined,
        from_semester: Number(promoteForm.from_semester),
        section: promoteForm.section,
        dry_run: dryRun,
      });
      if (dryRun) {
        setPromotePreview(data);
      } else {
        toast.success(`Promoted ${data.promoted_count} student(s) from Sem ${data.from_semester} → Sem ${data.to_semester}`);
        setPromoteModal(false);
        setPromotePreview(null);
        load();
      }
    } catch (err) {
      toast.error(err.response?.data?.error || 'Bulk promotion failed');
    } finally {
      setPromoting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
          <Users className="text-blue-600" size={24} /> User Management
        </h1>
        <div className="flex items-center gap-3">
          <span className="text-xs text-slate-500">{users.length} users</span>
          <button
            type="button"
            onClick={() => { setPromotePreview(null); setPromoteModal(true); }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold shadow-sm"
          >
            <ArrowUpCircle size={15} /> Bulk Semester Promotion
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="relative">
          <Search size={16} className="absolute left-3 top-2.5 text-slate-400" />
          <input
            value={filters.search}
            onChange={(e) => setFilters({ ...filters, search: e.target.value })}
            placeholder="Search USN, name, gmail..."
            className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <select value={filters.role} onChange={(e) => setFilters({ ...filters, role: e.target.value })}
          className="px-3 py-2 border border-slate-300 rounded-lg text-sm outline-none">
          <option value="">All Roles</option>
          <option value="STUDENT">Student</option>
          <option value="TEACHER">Teacher</option>
          <option value="ADMIN">Admin</option>
          <option value="DEVELOPER">Developer</option>
        </select>
        <select value={filters.department} onChange={(e) => setFilters({ ...filters, department: e.target.value })}
          className="px-3 py-2 border border-slate-300 rounded-lg text-sm outline-none">
          <option value="">All Departments</option>
          {departments.map((d) => <option key={d.id} value={d.id}>{d.code} – {d.name}</option>)}
        </select>
        <select value={filters.approval_status} onChange={(e) => setFilters({ ...filters, approval_status: e.target.value })}
          className="px-3 py-2 border border-slate-300 rounded-lg text-sm outline-none">
          <option value="">All Status</option>
          <option value="APPROVED">Approved</option>
          <option value="PENDING">Pending</option>
          <option value="REJECTED">Rejected</option>
        </select>
        <select value={filters.section} onChange={(e) => setFilters({ ...filters, section: e.target.value })}
          className="px-3 py-2 border border-slate-300 rounded-lg text-sm outline-none">
          <option value="">All Sections</option>
          {['A', 'B', 'C', 'D'].map((s) => <option key={s} value={s}>Section {s}</option>)}
        </select>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">USN / ID</th>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Gmail</th>
              <th className="px-4 py-3">Role</th>
              <th className="px-4 py-3">Dept / Sem / Sec</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={7} className="py-10 text-center text-slate-400">Loading...</td></tr>
            ) : users.map((u) => (
              <tr key={u.id} className="hover:bg-slate-50">
                <td className="px-4 py-3 font-mono font-medium text-slate-800">{u.usn}</td>
                <td className="px-4 py-3">{u.full_name}</td>
                <td className="px-4 py-3 text-slate-500">{u.gmail}</td>
                <td className="px-4 py-3">
                  <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700">{u.role}</span>
                </td>
                <td className="px-4 py-3 text-xs text-slate-600">
                  {u.department_code || '—'} {u.semester ? `• S${u.semester}` : ''} {u.section ? `• ${u.section}` : ''}
                  {u.role === 'TEACHER' && u.assigned_sections?.length > 0 && ` • Sec [${u.assigned_sections.join(',')}]`}
                </td>
                <td className="px-4 py-3">
                  <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                    u.approval_status === 'APPROVED' ? 'bg-emerald-100 text-emerald-700' :
                    u.approval_status === 'PENDING' ? 'bg-amber-100 text-amber-700' : 'bg-red-100 text-red-700'
                  }`}>{u.approval_status}</span>
                </td>
                <td className="px-4 py-3 text-right space-x-2">
                  {u.role === 'TEACHER' && (
                    <button onClick={() => openAssign(u)} className="text-blue-600 hover:underline text-xs font-medium inline-flex items-center gap-1">
                      <BookOpen size={14} /> Assign
                    </button>
                  )}
                  {u.role === 'STUDENT' && (
                    <button onClick={() => openEditUser(u)} className="text-blue-600 hover:underline text-xs font-medium inline-flex items-center gap-1">
                      <PenLine size={13} /> Edit
                    </button>
                  )}
                  {u.role !== 'DEVELOPER' && (
                    <button onClick={() => handleDelete(u.id, u.usn)} className="text-red-500 hover:text-red-700 p-1">
                      <Trash2 size={15} />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Assign Teacher Subjects/Sections Modal */}
      {assignModal && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-xl max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-800">Assign Subjects &amp; Sections — {assignModal.full_name}</h3>
              <button onClick={() => setAssignModal(null)}><X size={20} /></button>
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-500 uppercase mb-2">Assigned Sections</p>
              <div className="flex gap-2">
                {['A', 'B', 'C', 'D', 'ALL'].map((sec) => (
                  <button key={sec} type="button" onClick={() => toggleItem(selectedSections, setSelectedSections, sec)}
                    className={`px-3 py-1.5 rounded-lg text-sm font-medium border ${
                      selectedSections.includes(sec) ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-600 border-slate-300'
                    }`}>
                    {sec}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-semibold text-slate-500 uppercase">Assigned Subjects</p>
                <button type="button" onClick={() => setShowQuickAdd(!showQuickAdd)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-800">
                  <Plus size={13} /> {showQuickAdd ? 'Close' : 'Quick Add Subject'}
                </button>
              </div>

              {showQuickAdd && (
                <form onSubmit={handleQuickAddSubject} className="mb-3 p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <input value={newSubj.code} onChange={(e) => setNewSubj({ ...newSubj, code: e.target.value })} required
                      placeholder="Code (e.g. 21CS51)" className="px-2.5 py-1.5 border rounded-lg text-xs bg-white" />
                    <select value={newSubj.department} onChange={(e) => setNewSubj({ ...newSubj, department: e.target.value })} required
                      className="px-2.5 py-1.5 border rounded-lg text-xs bg-white">
                      {departments.map((d) => <option key={d.id} value={d.id}>{d.code}</option>)}
                    </select>
                  </div>
                  <input value={newSubj.name} onChange={(e) => setNewSubj({ ...newSubj, name: e.target.value })} required
                    placeholder="Subject Name (e.g. Operating Systems)" className="w-full px-2.5 py-1.5 border rounded-lg text-xs bg-white" />
                  <div className="flex items-center gap-2">
                    <input type="number" min={1} max={8} value={newSubj.semester} onChange={(e) => setNewSubj({ ...newSubj, semester: +e.target.value })}
                      className="w-20 px-2 py-1 border rounded-lg text-xs bg-white" title="Semester" />
                    <span className="text-[11px] text-slate-500">Sem</span>
                    <input type="number" min={1} max={6} value={newSubj.credits} onChange={(e) => setNewSubj({ ...newSubj, credits: +e.target.value })}
                      className="w-20 px-2 py-1 border rounded-lg text-xs bg-white" title="Credits" />
                    <span className="text-[11px] text-slate-500">Cr</span>
                    <button type="submit" className="ml-auto px-3 py-1.5 bg-emerald-600 text-white rounded-lg text-xs font-semibold hover:bg-emerald-700">
                      Create &amp; Select
                    </button>
                  </div>
                </form>
              )}

              <div className="space-y-1.5 max-h-56 overflow-y-auto border border-slate-200 rounded-lg p-2">
                {subjects.length === 0 ? (
                  <p className="text-xs text-slate-500 p-2 text-center">
                    No subjects exist yet. Click <b>Quick Add Subject</b> above or visit{' '}
                    <Link to="/subjects" className="text-blue-600 underline" onClick={() => setAssignModal(null)}>Subjects</Link>.
                  </p>
                ) : subjects.map((s) => (
                  <label key={s.id} className="flex items-center gap-2 p-1.5 hover:bg-slate-50 rounded cursor-pointer text-sm">
                    <input
                      type="checkbox"
                      checked={selectedSubjects.includes(String(s.id))}
                      onChange={() => toggleItem(selectedSubjects, setSelectedSubjects, String(s.id))}
                    />
                    <span className="font-mono text-xs text-blue-700">{s.code}</span>
                    <span>{s.name} (Sem {s.semester})</span>
                  </label>
                ))}
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setAssignModal(null)} className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-lg">Cancel</button>
              <button onClick={saveAssign} className="px-4 py-2 text-sm bg-blue-700 text-white rounded-lg font-medium hover:bg-blue-800">Save Assignments</button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Semester Promotion Modal */}
      {promoteModal && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-xl max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-800 flex items-center gap-2">
                <ArrowUpCircle className="text-emerald-600" size={20} /> Bulk Semester Promotion
              </h3>
              <button onClick={() => setPromoteModal(false)}><X size={20} /></button>
            </div>
            <p className="text-xs text-slate-500">
              Promote approved students cleanly from Semester N to Semester N+1 in one click.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Department</label>
                <select
                  value={promoteForm.department}
                  onChange={(e) => { setPromotePreview(null); setPromoteForm((p) => ({ ...p, department: e.target.value })); }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                >
                  <option value="">All Departments</option>
                  {departments.map((d) => <option key={d.id} value={d.id}>{d.code}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Promote From</label>
                <select
                  value={promoteForm.from_semester}
                  onChange={(e) => { setPromotePreview(null); setPromoteForm((p) => ({ ...p, from_semester: Number(e.target.value) })); }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                >
                  {[1, 2, 3, 4, 5, 6, 7].map((s) => (
                    <option key={s} value={s}>Sem {s} → Sem {s + 1}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Section</label>
                <select
                  value={promoteForm.section}
                  onChange={(e) => { setPromotePreview(null); setPromoteForm((p) => ({ ...p, section: e.target.value })); }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                >
                  <option value="ALL">All Sections</option>
                  {['A', 'B', 'C', 'D'].map((s) => <option key={s} value={s}>Section {s}</option>)}
                </select>
              </div>
            </div>

            {promotePreview && (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <p className="text-xs font-bold text-slate-800">
                  Preview: {promotePreview.promoted_count} student(s) ready to promote from Sem {promotePreview.from_semester} to Sem {promotePreview.to_semester}
                </p>
                {promotePreview.students?.length > 0 && (
                  <div className="max-h-40 overflow-y-auto divide-y divide-slate-200 text-xs">
                    {promotePreview.students.map((st) => (
                      <div key={st.id} className="py-1.5 flex items-center justify-between">
                        <span className="font-mono font-semibold text-blue-700">{st.usn}</span>
                        <span className="text-slate-700">{st.full_name}</span>
                        <span className="text-slate-500">{st.department_code} • Sec {st.section}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button onClick={() => setPromoteModal(false)} className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-lg">Cancel</button>
              <button
                type="button"
                disabled={promoting}
                onClick={() => runPromote(true)}
                className="px-4 py-2 text-sm border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 rounded-lg font-medium"
              >
                Preview Eligible
              </button>
              <button
                type="button"
                disabled={promoting}
                onClick={() => runPromote(false)}
                className="px-4 py-2 text-sm bg-emerald-600 text-white rounded-lg font-semibold hover:bg-emerald-700"
              >
                {promoting ? 'Promoting...' : `Promote to Sem ${promoteForm.from_semester + 1}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Student Semester / Section / Department Modal */}
      {editUserModal && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <form onSubmit={saveEditUser} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-slate-800">Edit Student Details</h3>
                <p className="text-xs text-slate-500 font-mono">{editUserModal.usn} • {editUserModal.full_name}</p>
              </div>
              <button type="button" onClick={() => setEditUserModal(null)}><X size={20} /></button>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Department</label>
              <select
                value={editForm.department}
                onChange={(e) => setEditForm({ ...editForm, department: e.target.value })}
                className="w-full px-3 py-2 border rounded-lg text-sm"
              >
                {departments.map((d) => <option key={d.id} value={d.id}>{d.code} – {d.name}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Semester</label>
                <select
                  value={editForm.semester}
                  onChange={(e) => setEditForm({ ...editForm, semester: Number(e.target.value) })}
                  className="w-full px-3 py-2 border rounded-lg text-sm"
                >
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => <option key={s} value={s}>Sem {s}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Section</label>
                <select
                  value={editForm.section}
                  onChange={(e) => setEditForm({ ...editForm, section: e.target.value })}
                  className="w-full px-3 py-2 border rounded-lg text-sm"
                >
                  {['A', 'B', 'C', 'D'].map((s) => <option key={s} value={s}>Section {s}</option>)}
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditUserModal(null)} className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-lg">Cancel</button>
              <button type="submit" disabled={savingUser} className="px-4 py-2 text-sm bg-blue-700 text-white rounded-lg font-medium hover:bg-blue-800 disabled:opacity-50">
                {savingUser ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
