import { useState, useEffect, useCallback } from 'react';
import {
  Layers, Plus, Trash2, Users, CheckCircle2, Lock, Unlock, X, Sparkles, Search
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { electiveAPI, subjectAPI, departmentAPI } from '../api';
import { useRealtimeSync } from '../hooks/useRealtimeSync';
import toast from 'react-hot-toast';

const INPUT_CLS =
  'w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 transition-all';
const LABEL_CLS = 'block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1.5';
const BTN_PRIMARY =
  'inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold shadow-sm transition-all disabled:opacity-50';
const BTN_SECONDARY =
  'inline-flex items-center justify-center gap-2 px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-xl text-sm font-medium transition-all';

export default function Electives() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN' || user?.role === 'DEVELOPER';
  const isTeacher = user?.role === 'TEACHER';
  const isStudent = user?.role === 'STUDENT';
  const canManage = isAdmin || isTeacher;

  const [groups, setGroups] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  // Admin Create modal/drawer
  const [showCreate, setShowCreate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    title: '',
    description: '',
    elective_type: 'PROFESSIONAL',
    department: '',
    semester: 7,
    is_open: true,
    options_input: [{ subject: '', seat_limit: 60 }, { subject: '', seat_limit: 60 }],
  });

  // Roster drawer state (Admin / Teacher)
  const [rostersByGroup, setRostersByGroup] = useState({});
  const [showRosterFor, setShowRosterFor] = useState({});

  const load = useCallback(() => {
    electiveAPI.list()
      .then((r) => setGroups(r.data.results || r.data || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (canManage) {
      subjectAPI.list(isTeacher ? { scope: 'department' } : undefined).then((r) => setSubjects(r.data.results || r.data || [])).catch(() => {});
      departmentAPI.list().then((r) => setDepartments(r.data.results || r.data || [])).catch(() => {});
    }
  }, [canManage, isTeacher]);

  useRealtimeSync(load, [], { intervalMs: 4000 });

  const addOptionRow = () => {
    setForm((p) => ({ ...p, options_input: [...p.options_input, { subject: '', seat_limit: 60 }] }));
  };

  const removeOptionRow = (idx) => {
    if (form.options_input.length <= 1) return;
    setForm((p) => ({ ...p, options_input: p.options_input.filter((_, i) => i !== idx) }));
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    const validOpts = form.options_input.filter((o) => o.subject);
    if (validOpts.length === 0) {
      toast.error('Select at least one elective subject');
      return;
    }
    setSaving(true);
    try {
      await electiveAPI.create({
        title: form.title.trim(),
        description: form.description.trim(),
        elective_type: form.elective_type,
        department: form.department ? Number(form.department) : null,
        semester: Number(form.semester),
        is_open: form.is_open,
        options_input: validOpts.map((o) => ({
          subject: o.subject,
          seat_limit: Number(o.seat_limit) || 60,
        })),
      });
      toast.success('Elective selection window published');
      setShowCreate(false);
      setForm({
        title: '', description: '', elective_type: 'PROFESSIONAL',
        department: '', semester: 7, is_open: true,
        options_input: [{ subject: '', seat_limit: 60 }, { subject: '', seat_limit: 60 }],
      });
      load();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to create elective window');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleOpen = async (g) => {
    try {
      await electiveAPI.update(g.id, { is_open: !g.is_open });
      toast.success(g.is_open ? 'Elective window closed' : 'Elective window reopened');
      load();
    } catch {
      toast.error('Could not update status');
    }
  };

  const handleDelete = async (g) => {
    if (!window.confirm(`Delete elective window "${g.title}"?`)) return;
    try {
      await electiveAPI.delete(g.id);
      toast.success('Deleted elective window');
      load();
    } catch {
      toast.error('Delete failed');
    }
  };

  const handleStudentSelect = async (group, opt) => {
    try {
      await electiveAPI.select(group.id, opt.id);
      toast.success(`Selected ${opt.subject_code} – ${opt.subject_name}`);
      load();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Selection failed');
    }
  };

  const toggleRoster = async (groupId) => {
    const next = !showRosterFor[groupId];
    setShowRosterFor((p) => ({ ...p, [groupId]: next }));
    if (next) {
      try {
        const res = await electiveAPI.rosters(groupId);
        setRostersByGroup((p) => ({ ...p, [groupId]: res.data || [] }));
      } catch {
        // ignore
      }
    }
  };

  const filtered = groups.filter((g) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      (g.title || '').toLowerCase().includes(q) ||
      (g.options || []).some((o) => o.subject_code.toLowerCase().includes(q) || o.subject_name.toLowerCase().includes(q))
    );
  });

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0 ring-4 ring-blue-50/70">
            <Layers size={22} />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Professional &amp; Open Electives</h1>
            <p className="text-sm text-slate-500 mt-0.5">
              {canManage && 'Configure elective selection windows with seat caps and monitor real-time student allocations.'}
              {isStudent && 'Choose your Professional or Open Electives while seats are available.'}
            </p>
          </div>
        </div>
        {canManage && (
          <button onClick={() => setShowCreate((v) => !v)} className={BTN_PRIMARY}>
            <Plus size={16} /> New Elective Window
          </button>
        )}
      </div>

      {/* Admin / Teacher Create Form */}
      {canManage && showCreate && (
        <form onSubmit={handleCreate} className="bg-white rounded-2xl border-2 border-blue-200 shadow-md p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Sparkles size={18} className="text-blue-600" /> Create Elective Selection Window
            </h2>
            <button type="button" onClick={() => setShowCreate(false)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500">
              <X size={20} />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2">
              <label className={LABEL_CLS}>Elective Group Title *</label>
              <input
                required
                className={INPUT_CLS}
                placeholder="e.g., Sem 7 Professional Elective – Track II"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
              />
            </div>
            <div>
              <label className={LABEL_CLS}>Elective Type</label>
              <select
                className={INPUT_CLS}
                value={form.elective_type}
                onChange={(e) => setForm({ ...form, elective_type: e.target.value })}
              >
                <option value="PROFESSIONAL">Professional Elective</option>
                <option value="OPEN">Open Elective</option>
              </select>
            </div>

            <div>
              <label className={LABEL_CLS}>Department Scope</label>
              <select
                className={INPUT_CLS}
                value={form.department}
                onChange={(e) => setForm({ ...form, department: e.target.value })}
              >
                <option value="">All Departments (Open Elective)</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.code} — {d.name}</option>)}
              </select>
            </div>

            <div>
              <label className={LABEL_CLS}>Target Semester *</label>
              <select
                className={INPUT_CLS}
                value={form.semester}
                onChange={(e) => setForm({ ...form, semester: Number(e.target.value) })}
              >
                {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => <option key={s} value={s}>Semester {s}</option>)}
              </select>
            </div>

            <div>
              <label className={LABEL_CLS}>Window Status</label>
              <select
                className={INPUT_CLS}
                value={form.is_open ? 'OPEN' : 'CLOSED'}
                onChange={(e) => setForm({ ...form, is_open: e.target.value === 'OPEN' })}
              >
                <option value="OPEN">Open for Students</option>
                <option value="CLOSED">Closed</option>
              </select>
            </div>

            <div className="md:col-span-3">
              <label className={LABEL_CLS}>Instructions (Optional)</label>
              <textarea
                rows={2}
                className={INPUT_CLS}
                placeholder="Notes on prerequisites or seat allocation..."
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </div>
          </div>

          <div className="space-y-3 pt-2 border-t border-slate-200">
            <div className="flex items-center justify-between">
              <p className="text-sm font-bold text-slate-800">Elective Subjects &amp; Seat Limits</p>
              <button type="button" onClick={addOptionRow} className={BTN_SECONDARY}>
                <Plus size={14} /> Add Option
              </button>
            </div>
            {form.options_input.map((opt, idx) => (
              <div key={idx} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
                <select
                  required
                  className={`${INPUT_CLS} flex-1`}
                  value={opt.subject}
                  onChange={(e) => {
                    const next = [...form.options_input];
                    next[idx] = { ...next[idx], subject: e.target.value };
                    setForm({ ...form, options_input: next });
                  }}
                >
                  <option value="">Select Subject</option>
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>{s.code} — {s.name} (Sem {s.semester})</option>
                  ))}
                </select>
                <div className="flex items-center gap-2 sm:w-44">
                  <label className="text-xs font-semibold text-slate-600 shrink-0">Max Seats:</label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    required
                    className={INPUT_CLS}
                    value={opt.seat_limit}
                    onChange={(e) => {
                      const next = [...form.options_input];
                      next[idx] = { ...next[idx], seat_limit: e.target.value };
                      setForm({ ...form, options_input: next });
                    }}
                  />
                </div>
                {form.options_input.length > 1 && (
                  <button type="button" onClick={() => removeOptionRow(idx)} className="p-2 text-slate-400 hover:text-red-600">
                    <Trash2 size={16} />
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setShowCreate(false)} className={BTN_SECONDARY}>Cancel</button>
            <button type="submit" disabled={saving} className={BTN_PRIMARY}>
              {saving ? 'Saving...' : 'Publish Elective Window'}
            </button>
          </div>
        </form>
      )}

      {/* Search */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm">
        <div className="relative">
          <Search size={16} className="text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            className={`${INPUT_CLS} pl-10`}
            placeholder="Search elective groups or subject codes..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {/* Elective Groups */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-400 text-sm">
          Loading elective options...
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-14 text-center">
          <Layers size={40} className="text-slate-300 mx-auto mb-3" />
          <p className="font-semibold text-slate-800">No elective selection windows available</p>
          <p className="text-xs text-slate-400 mt-1">
            {canManage ? 'Click "New Elective Window" to open Professional or Open Elective registration.' : 'No open elective windows for your semester right now.'}
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {filtered.map((g) => {
            const rosterOpen = !!showRosterFor[g.id];
            const rosterRows = rostersByGroup[g.id] || [];
            return (
              <div key={g.id} className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-sm space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                        g.elective_type === 'OPEN' ? 'bg-purple-100 text-purple-800' : 'bg-blue-100 text-blue-800'
                      }`}>
                        {g.elective_type === 'OPEN' ? 'Open Elective' : 'Professional Elective'}
                      </span>
                      <span className="text-xs px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 font-medium">
                        {g.department_code || 'All Depts'} • Sem {g.semester}
                      </span>
                      <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${
                        g.is_open ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-slate-200 text-slate-600'
                      }`}>
                        {g.is_open ? 'Open for Selection' : 'Closed'}
                      </span>
                    </div>
                    <h3 className="text-lg font-bold text-slate-900">{g.title}</h3>
                    {g.description && <p className="text-sm text-slate-600">{g.description}</p>}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {!isStudent && (
                      <button type="button" onClick={() => toggleRoster(g.id)} className={`${BTN_SECONDARY} text-xs`}>
                        <Users size={14} className="text-blue-600" />
                        {rosterOpen ? 'Hide Roster' : `Roster (${g.total_selected})`}
                      </button>
                    )}
                    {(isAdmin || (isTeacher && String(g.created_by) === String(user?.id))) && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleToggleOpen(g)}
                          className="p-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50"
                          title={g.is_open ? 'Close Window' : 'Open Window'}
                        >
                          {g.is_open ? <Lock size={15} /> : <Unlock size={15} />}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(g)}
                          className="p-2 rounded-xl border border-slate-200 text-slate-600 hover:text-red-600 hover:bg-red-50"
                          title="Delete Window"
                        >
                          <Trash2 size={15} />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Elective Options Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {(g.options || []).map((opt) => {
                    const isMine = g.my_selection && String(g.my_selection.option) === String(opt.id);
                    const isFull = opt.seats_remaining <= 0;
                    const fillPct = opt.seat_limit > 0 ? Math.min(100, Math.round((opt.seats_taken / opt.seat_limit) * 100)) : 0;

                    return (
                      <div
                        key={opt.id}
                        className={`p-4 rounded-xl border-2 transition-all flex flex-col justify-between gap-3 ${
                          isMine
                            ? 'border-blue-600 bg-blue-50/60'
                            : 'border-slate-200 bg-slate-50/60'
                        }`}
                      >
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-xs font-bold text-blue-700">{opt.subject_code}</span>
                            <span className="text-[11px] font-semibold text-slate-500">{opt.subject_credits} Credits</span>
                          </div>
                          <p className="font-bold text-sm text-slate-900">{opt.subject_name}</p>
                        </div>

                        <div className="space-y-2">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-slate-600 font-medium">
                              {opt.seats_taken} / {opt.seat_limit} filled
                            </span>
                            <span className={`font-bold ${isFull ? 'text-red-600' : 'text-emerald-700'}`}>
                              {isFull ? 'Seat Full' : `${opt.seats_remaining} left`}
                            </span>
                          </div>
                          <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${isFull ? 'bg-red-500' : 'bg-blue-600'}`}
                              style={{ width: `${fillPct}%` }}
                            />
                          </div>

                          {isStudent && (
                            isMine ? (
                              <div className="w-full py-2 px-3 rounded-lg bg-blue-600 text-white text-xs font-bold text-center flex items-center justify-center gap-1.5">
                                <CheckCircle2 size={14} /> Selected by You
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={!g.is_open || isFull}
                                onClick={() => handleStudentSelect(g, opt)}
                                className="w-full py-2 px-3 rounded-lg border border-blue-600 text-blue-700 hover:bg-blue-600 hover:text-white text-xs font-semibold transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                              >
                                {isFull ? 'Seats Full' : !g.is_open ? 'Window Closed' : 'Select Elective'}
                              </button>
                            )
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Roster Table */}
                {!isStudent && rosterOpen && (
                  <div className="pt-3 border-t border-slate-200">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                      Student Selection Roster ({rosterRows.length})
                    </h4>
                    {rosterRows.length === 0 ? (
                      <p className="text-xs text-slate-400">No students have selected an elective in this group yet.</p>
                    ) : (
                      <div className="overflow-x-auto border border-slate-200 rounded-xl">
                        <table className="w-full text-xs text-left">
                          <thead className="bg-slate-100 text-slate-600">
                            <tr>
                              <th className="py-2 px-3">USN</th>
                              <th className="py-2 px-3">Student</th>
                              <th className="py-2 px-3">Dept / Sec</th>
                              <th className="py-2 px-3">Chosen Elective</th>
                              <th className="py-2 px-3">Selected At</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 bg-white">
                            {rosterRows.map((r) => (
                              <tr key={r.id}>
                                <td className="py-2 px-3 font-mono font-semibold text-blue-700">{r.student_usn}</td>
                                <td className="py-2 px-3 text-slate-800">{r.student_name}</td>
                                <td className="py-2 px-3 text-slate-600">{r.department_code} • Sec {r.student_section}</td>
                                <td className="py-2 px-3 font-semibold text-slate-800">{r.subject_code} – {r.subject_name}</td>
                                <td className="py-2 px-3 text-slate-400">{new Date(r.selected_at).toLocaleString()}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
