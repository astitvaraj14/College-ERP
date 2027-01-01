import { useState, useEffect } from 'react';
import { subjectAPI, userAPI, marksAPI } from '../../api';
import { useAuth } from '../../contexts/AuthContext';
import toast from 'react-hot-toast';
import { ExternalLink, Save } from 'lucide-react';

export default function ExternalMarksEntry() {
  const { user } = useAuth();
  const [subjects, setSubjects] = useState([]);
  const [subjectId, setSubjectId] = useState('');
  const [section, setSection] = useState('A');
  const [rows, setRows] = useState([]);
  const [saving, setSaving] = useState(false);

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
      if (list.length > 0) setSubjectId(list[0].id);
    });
  }, []);

  const loadGrid = async () => {
    if (!subjectId) return;
    const subj = subjects.find((s) => s.id === subjectId);
    try {
      const [uRes, mRes] = await Promise.all([
        userAPI.list({ role: 'STUDENT', approval_status: 'APPROVED', section, semester: subj?.semester, page_size: 500 }),
        marksAPI.list({ subject: subjectId, section, page_size: 500 }),
      ]);
      const students = uRes.data.results || uRes.data || [];
      const marks = mRes.data.results || mRes.data || [];
      const markMap = Object.fromEntries(marks.map((m) => [m.student, m]));
      setRows(students.map((s) => {
        const m = markMap[s.id] || {};
        return {
          student_id: s.id,
          usn: s.usn,
          name: s.full_name,
          external: m.external ?? '',
          max_external: m.max_external ?? subj?.max_external ?? 100,
          external_remarks: m.external_remarks ?? '',
          total_internal: m.total_internal ?? 0,
          total: m.total ?? '—',
          grade: m.grade ?? '—',
        };
      }));
    } catch {
      toast.error('Failed to load external marks');
    }
  };

  useEffect(() => { loadGrid(); }, [subjectId, section, subjects.length]);

  const updateCell = (idx, field, val) => {
    const next = [...rows];
    next[idx] = { ...next[idx], [field]: val };
    setRows(next);
  };

  const saveRow = async (r) => {
    try {
      await marksAPI.bulkSave([{
        student_id: r.student_id,
        subject_id: subjectId,
        external: r.external === '' ? null : parseFloat(r.external),
        max_external: parseFloat(r.max_external) || 100,
        external_remarks: r.external_remarks || '',
      }]);
      toast.success(`Saved SEE marks for ${r.usn}`);
      loadGrid();
    } catch {
      toast.error('Save failed');
    }
  };

  const saveAll = async () => {
    setSaving(true);
    try {
      const payload = rows.map((r) => ({
        student_id: r.student_id,
        subject_id: subjectId,
        external: r.external === '' ? null : parseFloat(r.external),
        max_external: parseFloat(r.max_external) || 100,
        external_remarks: r.external_remarks || '',
      }));
      await marksAPI.bulkSave(payload);
      toast.success('External (SEE) marks saved!');
      loadGrid();
    } catch {
      toast.error('Save failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
          <ExternalLink className="text-blue-600" size={24} /> External Marks (SEE) Window
        </h1>
        <button onClick={saveAll} disabled={saving || !rows.length}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-700 text-white rounded-lg text-sm font-medium hover:bg-blue-800 disabled:opacity-50">
          <Save size={16} /> {saving ? 'Saving...' : 'Save External Marks'}
        </button>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap gap-4">
        <select value={subjectId} onChange={(e) => setSubjectId(e.target.value)} className="px-3 py-2 border rounded-lg text-sm min-w-[240px]">
          {subjects.map((s) => <option key={s.id} value={s.id}>{s.code} – {s.name}</option>)}
        </select>
        <select value={section} onChange={(e) => setSection(e.target.value)} className="px-3 py-2 border rounded-lg text-sm">
          {allowedSections.map((s) => <option key={s} value={s}>Section {s}</option>)}
        </select>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 border-b text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">USN</th>
              <th className="px-4 py-3">Student Name</th>
              <th className="px-4 py-3">CIE (Internal)</th>
              <th className="px-4 py-3">External Marks (SEE)</th>
              <th className="px-4 py-3">Max SEE</th>
              <th className="px-4 py-3">Remarks</th>
              <th className="px-4 py-3">Total (CIE + SEE) / Grade</th>
              <th className="px-4 py-3 text-right">Edit / Save</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-sm text-slate-500">
                  {subjects.length === 0
                    ? 'No subjects assigned to you yet.'
                    : `No approved students found in Section ${section} for this subject's semester.`}
                </td>
              </tr>
            ) : rows.map((r, i) => {
              const liveTotal = r.external === '' ? r.total : (Number(r.total_internal || 0) + Number(r.external || 0));
              return (
              <tr key={r.student_id}>
                <td className="px-4 py-2 font-mono font-medium">{r.usn}</td>
                <td className="px-4 py-2">{r.name}</td>
                <td className="px-4 py-2 font-semibold text-blue-700">{r.total_internal ?? 0}</td>
                <td className="px-4 py-2">
                  <input type="number" step="0.5" min="0" max={r.max_external} value={r.external}
                    onChange={(e) => updateCell(i, 'external', e.target.value)}
                    className="w-24 px-2 py-1 border rounded text-center" />
                </td>
                <td className="px-4 py-2">
                  <input type="number" value={r.max_external}
                    onChange={(e) => updateCell(i, 'max_external', e.target.value)}
                    className="w-20 px-2 py-1 border rounded text-center" />
                </td>
                <td className="px-4 py-2">
                  <input type="text" value={r.external_remarks} placeholder="e.g. Present / Reval"
                    onChange={(e) => updateCell(i, 'external_remarks', e.target.value)}
                    className="w-full px-2 py-1 border rounded text-xs" />
                </td>
                <td className="px-4 py-2 font-semibold">{liveTotal} ({r.grade})</td>
                <td className="px-4 py-2 text-right">
                  <button onClick={() => saveRow(r)} className="px-2.5 py-1 bg-slate-100 hover:bg-blue-50 text-blue-700 rounded text-xs font-medium">
                    Save
                  </button>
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
