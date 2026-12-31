import { useState, useEffect } from 'react';
import { subjectAPI, marksAPI } from '../../api';
import toast from 'react-hot-toast';
import { FileBarChart, CheckCircle, Send } from 'lucide-react';

export default function MarkPublishing() {
  const [subjects, setSubjects] = useState([]);
  const [subjectId, setSubjectId] = useState('');
  const [section, setSection] = useState('ALL');
  const [marks, setMarks] = useState([]);

  useEffect(() => {
    subjectAPI.list().then((r) => {
      const list = r.data.results || r.data || [];
      setSubjects(list);
      setSubjectId('ALL');
    });
  }, []);

  const loadMarks = () => {
    if (!subjectId) return;
    const params = {};
    if (subjectId !== 'ALL') params.subject = subjectId;
    if (section !== 'ALL') params.section = section;
    marksAPI.list(params).then((r) => setMarks(r.data.results || r.data || []));
  };

  useEffect(() => { loadMarks(); }, [subjectId, section]);

  const updateStage = async (newStatus) => {
    try {
      const { data } = await marksAPI.publish({ subject_id: subjectId, section, status: newStatus });
      toast.success(`Updated ${data.updated} records to ${newStatus}`);
      loadMarks();
    } catch {
      toast.error('Failed to update publish stage');
    }
  };

  const counts = {
    DRAFT: marks.filter((m) => m.publish_status === 'DRAFT').length,
    VERIFIED: marks.filter((m) => m.publish_status === 'VERIFIED').length,
    PUBLISHED: marks.filter((m) => m.publish_status === 'PUBLISHED').length,
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
          <FileBarChart className="text-blue-600" size={24} /> Result Publication Staging
        </h1>
        <p className="text-sm text-slate-500 mt-1">Control result visibility lifecycle: DRAFT → VERIFIED → PUBLISHED</p>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap gap-4 items-end">
        <div className="flex-1 min-w-[220px]">
          <label className="block text-xs font-medium text-slate-500 mb-1">Subject</label>
          <select value={subjectId} onChange={(e) => setSubjectId(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm">
            <option value="ALL">All Subjects</option>
            {subjects.map((s) => <option key={s.id} value={s.id}>{s.code} – {s.name} (Sem {s.semester})</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">Section</label>
          <select value={section} onChange={(e) => setSection(e.target.value)} className="px-3 py-2 border rounded-lg text-sm">
            <option value="ALL">All Sections</option>
            {['A', 'B', 'C', 'D'].map((s) => <option key={s} value={s}>Section {s}</option>)}
          </select>
        </div>
        <div className="flex gap-2">
          <button onClick={() => updateStage('DRAFT')} className="px-3 py-2 bg-slate-100 text-slate-700 rounded-lg text-sm font-medium hover:bg-slate-200">
            Revert to Draft
          </button>
          <button onClick={() => updateStage('VERIFIED')} className="inline-flex items-center gap-1 px-3 py-2 bg-amber-600 text-white rounded-lg text-sm font-medium hover:bg-amber-700">
            <CheckCircle size={15} /> Mark Verified
          </button>
          <button onClick={() => updateStage('PUBLISHED')} className="inline-flex items-center gap-1 px-4 py-2 bg-emerald-600 text-white rounded-lg text-sm font-medium hover:bg-emerald-700">
            <Send size={15} /> Publish Results
          </button>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-xs text-slate-500">DRAFT (Hidden)</p>
          <p className="text-2xl font-bold text-slate-700 mt-1">{counts.DRAFT}</p>
        </div>
        <div className="bg-white rounded-xl border border-amber-200 p-4">
          <p className="text-xs text-amber-600">VERIFIED (Ready)</p>
          <p className="text-2xl font-bold text-amber-700 mt-1">{counts.VERIFIED}</p>
        </div>
        <div className="bg-white rounded-xl border border-emerald-200 p-4">
          <p className="text-xs text-emerald-600">PUBLISHED (Visible to Students)</p>
          <p className="text-2xl font-bold text-emerald-700 mt-1">{counts.PUBLISHED}</p>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">USN</th>
              <th className="px-4 py-3">Student</th>
              <th className="px-4 py-3">Section</th>
              <th className="px-4 py-3">Internal</th>
              <th className="px-4 py-3">External</th>
              <th className="px-4 py-3">Total</th>
              <th className="px-4 py-3">Grade</th>
              <th className="px-4 py-3">Stage</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {marks.map((m) => (
              <tr key={m.id}>
                <td className="px-4 py-2.5 font-mono">{m.student_usn}</td>
                <td className="px-4 py-2.5">{m.student_name}</td>
                <td className="px-4 py-2.5">{m.student_section}</td>
                <td className="px-4 py-2.5">{m.total_internal ?? '—'}</td>
                <td className="px-4 py-2.5">{m.external ?? '—'}</td>
                <td className="px-4 py-2.5 font-semibold">{m.total ?? '—'}</td>
                <td className="px-4 py-2.5 font-semibold">{m.grade}</td>
                <td className="px-4 py-2.5">
                  <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                    m.publish_status === 'PUBLISHED' ? 'bg-emerald-100 text-emerald-700' :
                    m.publish_status === 'VERIFIED' ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-600'
                  }`}>{m.publish_status}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
