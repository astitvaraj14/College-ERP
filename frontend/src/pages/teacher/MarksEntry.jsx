import { useState, useEffect, useCallback } from 'react';
import { subjectAPI, userAPI, marksAPI } from '../../api';
import { useAuth } from '../../contexts/AuthContext';
import { useRealtimeSync } from '../../hooks/useRealtimeSync';
import toast from 'react-hot-toast';
import { PenLine, Save, Search } from 'lucide-react';

export default function MarksEntry() {
  const { user } = useAuth();
  const [subjects, setSubjects] = useState([]);
  const [subjectId, setSubjectId] = useState('');
  const [section, setSection] = useState('A');
  const [matchSem, setMatchSem] = useState(true);
  const [rows, setRows] = useState([]);
  const [search, setSearch] = useState('');
  const [include, setInclude] = useState({ assignment: true, project: false, lab: false });
  const [saving, setSaving] = useState(false);
  const [savingScale, setSavingScale] = useState(false);

  const allowedSections = user?.role === 'TEACHER' && user?.assigned_sections?.length
    ? (user.assigned_sections.includes('ALL') ? ['A', 'B', 'C', 'D'] : user.assigned_sections)
    : ['A', 'B', 'C', 'D'];

  useEffect(() => {
    if (allowedSections.length > 0 && !allowedSections.includes(section)) {
      setSection(allowedSections[0]);
    }
  }, [allowedSections.join(','), section]);

  useEffect(() => {
    subjectAPI.list().then((r) => {
      const list = r.data.results || r.data || [];
      setSubjects(list);
      if (list.length > 0) {
        setSubjectId(list[0].id);
        setInclude({
          assignment: !!list[0].has_assignment,
          project: !!list[0].has_project,
          lab: !!list[0].has_lab,
        });
      }
    });
  }, []);

  const loadGrid = useCallback(async (silent = false) => {
    if (!subjectId) return;
    const subj = subjects.find((s) => s.id === subjectId);
    if (subj && !silent) {
      setInclude({ assignment: !!subj.has_assignment, project: !!subj.has_project, lab: !!subj.has_lab });
    }
    try {
      const userParams = { role: 'STUDENT', approval_status: 'APPROVED', section, page_size: 500 };
      if (matchSem && subj?.semester) userParams.semester = subj.semester;
      const [uRes, mRes] = await Promise.all([
        userAPI.list(userParams),
        marksAPI.list({ subject: subjectId, section, page_size: 500 }),
      ]);
      const students = uRes.data.results || uRes.data || [];
      const marks = mRes.data.results || mRes.data || [];
      const markMap = Object.fromEntries(marks.map((m) => [m.student, m]));
      setRows((prev) => {
        const prevMap = silent ? Object.fromEntries(prev.map((r) => [r.student_id, r])) : {};
        return students.map((s) => {
          const m = markMap[s.id] || {};
          const existing = prevMap[s.id];
          if (silent && existing && existing.dirty) {
            return { ...existing, semester: s.semester };
          }
          return {
            student_id: s.id,
            usn: s.usn,
            name: s.full_name,
            semester: s.semester,
            ia1: m.ia1 ?? '',
            ia2: m.ia2 ?? '',
            ia3: m.ia3 ?? '',
            assignment: m.assignment ?? '',
            project: m.project ?? '',
            lab: m.lab ?? '',
            total_internal: m.total_internal ?? '—',
            dirty: false,
          };
        });
      });
    } catch {
      if (!silent) toast.error('Failed to load marks grid');
    }
  }, [subjectId, section, matchSem, subjects]);

  useEffect(() => { loadGrid(false); }, [subjectId, section, matchSem, subjects.length]);

  useRealtimeSync(() => loadGrid(true), [subjectId, section, matchSem], {
    intervalMs: 8000,
    enabled: Boolean(subjectId),
  });

  const updateCell = (studentId, field, val) => {
    setRows((prev) =>
      prev.map((row) => (row.student_id === studentId ? { ...row, [field]: val, dirty: true } : row))
    );
  };

  const currentSubject = subjects.find((s) => s.id === subjectId);
  const iaScale = currentSubject?.ia_reduced_to || '';

  const handleSelectIaScale = async (targetScale) => {
    if (!subjectId) return;
    setSavingScale(true);
    try {
      const { data } = await subjectAPI.setIaScale(subjectId, targetScale);
      setSubjects((prev) => prev.map((s) => (s.id === subjectId ? data : s)));
      toast.success(`IA average will be reduced to ${targetScale} (${targetScale === 15 ? '× 0.375' : '÷ 1.6'})`);
      loadGrid();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to update IA reduction setting');
    } finally {
      setSavingScale(false);
    }
  };

  const computeLiveCie = (r) => {
    const num = (v) => {
      const n = parseFloat(v);
      return Number.isFinite(n) ? n : 0;
    };
    const hasAny =
      r.ia1 !== '' || r.ia2 !== '' || r.ia3 !== '' ||
      (include.assignment && r.assignment !== '') ||
      (include.project && r.project !== '') ||
      (include.lab && r.lab !== '');
    if (!hasAny) return r.total_internal;
    const iaAvg = (num(r.ia1) + num(r.ia2) + num(r.ia3)) / 3;
    const iaScore =
      iaScale === 15 ? iaAvg * 0.375 :
      iaScale === 25 ? iaAvg / 1.6 :
      iaAvg;
    const extra =
      (include.assignment ? num(r.assignment) : 0) +
      (include.project ? num(r.project) : 0) +
      (include.lab ? num(r.lab) : 0);
    const maxInt = currentSubject?.max_internal || 50;
    return Math.round(Math.min(iaScore + extra, maxInt) * 100) / 100;
  };

  const buildPayloadRow = (r) => ({
    student_id: r.student_id,
    subject_id: subjectId,
    ia1: r.ia1 === '' ? null : parseFloat(r.ia1),
    ia2: r.ia2 === '' ? null : parseFloat(r.ia2),
    ia3: r.ia3 === '' ? null : parseFloat(r.ia3),
    assignment: include.assignment && r.assignment !== '' ? parseFloat(r.assignment) : null,
    project: include.project && r.project !== '' ? parseFloat(r.project) : null,
    lab: include.lab && r.lab !== '' ? parseFloat(r.lab) : null,
  });

  const saveRow = async (r) => {
    if (!iaScale) {
      toast.error('Please select first whether IA is reduced to 25 or 15.');
      return;
    }
    try {
      await marksAPI.bulkSave([buildPayloadRow(r)]);
      toast.success(`Saved ${r.usn}`);
      loadGrid();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Save failed');
    }
  };

  const saveAll = async () => {
    if (!iaScale) {
      toast.error('Please select first whether IA is reduced to 25 or 15.');
      return;
    }
    setSaving(true);
    try {
      await marksAPI.bulkSave(rows.map(buildPayloadRow));
      toast.success(`Batch saved ${rows.length} students!`);
      loadGrid();
    } catch {
      toast.error('Batch save failed');
    } finally {
      setSaving(false);
    }
  };

  const filtered = rows.filter((r) =>
    !search || r.usn.toLowerCase().includes(search.toLowerCase()) || r.name.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
            <PenLine className="text-blue-600" size={24} /> Internal Marks (CIE) Window
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            {iaScale === 15
              ? 'Formula: ((IA-1 + IA-2 + IA-3) / 3) × 0.375 (reduced to 15) + Assignment + Project + Lab'
              : iaScale === 25
                ? 'Formula: ((IA-1 + IA-2 + IA-3) / 3) ÷ 1.6 (reduced to 25) + Assignment + Project + Lab'
                : 'Select whether IA average is reduced to 25 or 15 before saving marks.'}
          </p>
        </div>
        <button onClick={saveAll} disabled={saving || !rows.length || !iaScale}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-700 text-white rounded-lg text-sm font-medium hover:bg-blue-800 disabled:opacity-50">
          <Save size={16} /> {saving ? 'Saving...' : 'Batch Save All'}
        </button>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap gap-4 items-center">
        <select value={subjectId} onChange={(e) => setSubjectId(e.target.value)} className="px-3 py-2 border rounded-lg text-sm min-w-[220px]">
          {subjects.map((s) => <option key={s.id} value={s.id}>{s.code} – {s.name} (Sem {s.semester})</option>)}
        </select>
        <select value={section} onChange={(e) => setSection(e.target.value)} className="px-3 py-2 border rounded-lg text-sm">
          {allowedSections.map((s) => <option key={s} value={s}>Section {s}</option>)}
        </select>
        <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
          <input type="checkbox" checked={matchSem} onChange={(e) => setMatchSem(e.target.checked)} />
          {currentSubject?.semester ? `Sem ${currentSubject.semester} only` : 'Match Semester'}
        </label>
        <select
          value={iaScale}
          disabled={!subjectId || savingScale}
          onChange={(e) => e.target.value && handleSelectIaScale(Number(e.target.value))}
          className={`px-3 py-2 border rounded-lg text-sm font-medium ${!iaScale ? 'border-amber-400 bg-amber-50 text-amber-900' : 'border-blue-300 bg-blue-50 text-blue-800'}`}
        >
          <option value="" disabled>IA Reduced To (25 or 15)...</option>
          <option value={25}>Reduce IA to 25 (÷ 1.6)</option>
          <option value={15}>Reduce IA to 15 (× 0.375)</option>
        </select>
        <div className="relative flex-1 min-w-[180px]">
          <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Filter USN / Name..."
            className="w-full pl-8 pr-3 py-2 border rounded-lg text-sm outline-none" />
        </div>
        <div className="flex items-center gap-4 text-xs font-medium text-slate-700">
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={include.assignment} onChange={(e) => setInclude({ ...include, assignment: e.target.checked })} /> Include Assignment</label>
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={include.project} onChange={(e) => setInclude({ ...include, project: e.target.checked })} /> Include Project</label>
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={include.lab} onChange={(e) => setInclude({ ...include, lab: e.target.checked })} /> Include Lab</label>
        </div>
      </div>

      {currentSubject && !iaScale && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-amber-900">
              Reduce IA marks for {currentSubject.code} – {currentSubject.name} to 25 or 15?
            </h3>
            <p className="text-xs text-amber-800 mt-0.5">
              Choose first before saving CIE marks: <b>15</b> applies <code>((IA1+IA2+IA3)/3) × 0.375</code>; <b>25</b> applies <code>((IA1+IA2+IA3)/3) ÷ 1.6</code>, then adds Assignment, Project &amp; Lab.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={savingScale}
              onClick={() => handleSelectIaScale(25)}
              className="px-3.5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold disabled:opacity-50"
            >
              Reduce to 25 (÷ 1.6)
            </button>
            <button
              type="button"
              disabled={savingScale}
              onClick={() => handleSelectIaScale(15)}
              className="px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold disabled:opacity-50"
            >
              Reduce to 15 (× 0.375)
            </button>
          </div>
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 border-b text-xs uppercase text-slate-500">
            <tr>
              <th className="px-3 py-3">USN</th>
              <th className="px-3 py-3">Student Name</th>
              <th className="px-3 py-3">IA-1</th>
              <th className="px-3 py-3">IA-2</th>
              <th className="px-3 py-3">IA-3</th>
              {include.assignment && <th className="px-3 py-3">Assign</th>}
              {include.project && <th className="px-3 py-3">Project</th>}
              {include.lab && <th className="px-3 py-3">Lab</th>}
              <th className="px-3 py-3">CIE Total</th>
              <th className="px-3 py-3 text-right">Save</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={10} className="px-4 py-8 text-center text-sm text-slate-500">
                  {subjects.length === 0
                    ? 'No subjects assigned to you yet. Ask Admin to assign subjects & sections in User Management.'
                    : `No approved students found in Section ${section} for this subject's semester.`}
                </td>
              </tr>
            ) : filtered.map((r) => (
              <tr key={r.student_id} className="hover:bg-slate-50">
                <td className="px-3 py-2 font-mono font-medium">{r.usn}</td>
                <td className="px-3 py-2">{r.name}</td>
                {['ia1', 'ia2', 'ia3'].map((f) => (
                  <td key={f} className="px-2 py-2">
                    <input type="number" step="0.5" min="0" max="50" value={r[f]}
                      onChange={(e) => updateCell(r.student_id, f, e.target.value)}
                      className="w-16 px-2 py-1 border rounded text-center text-sm" />
                  </td>
                ))}
                {include.assignment && (
                  <td className="px-2 py-2"><input type="number" step="0.5" min="0" value={r.assignment} onChange={(e) => updateCell(r.student_id, 'assignment', e.target.value)} className="w-16 px-2 py-1 border rounded text-center text-sm" /></td>
                )}
                {include.project && (
                  <td className="px-2 py-2"><input type="number" step="0.5" min="0" value={r.project} onChange={(e) => updateCell(r.student_id, 'project', e.target.value)} className="w-16 px-2 py-1 border rounded text-center text-sm" /></td>
                )}
                {include.lab && (
                  <td className="px-2 py-2"><input type="number" step="0.5" min="0" value={r.lab} onChange={(e) => updateCell(r.student_id, 'lab', e.target.value)} className="w-16 px-2 py-1 border rounded text-center text-sm" /></td>
                )}
                <td className="px-3 py-2 font-bold text-blue-700">{computeLiveCie(r)}</td>
                <td className="px-3 py-2 text-right">
                  <button
                    onClick={() => saveRow(r)}
                    disabled={!iaScale}
                    className="px-2.5 py-1 bg-slate-100 hover:bg-blue-50 text-blue-700 rounded text-xs font-medium disabled:opacity-40"
                  >
                    Save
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
