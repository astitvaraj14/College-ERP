import { useState, useEffect } from 'react';
import { importAPI, subjectAPI } from '../../api';
import toast from 'react-hot-toast';
import { Upload, FileSpreadsheet, FileText, Download, CheckCircle } from 'lucide-react';

export default function ImportMarks() {
  const [tab, setTab] = useState('pdf');
  const [subjects, setSubjects] = useState([]);
  const [subjectId, setSubjectId] = useState('');
  const [section, setSection] = useState('A');
  const [iaReducedTo, setIaReducedTo] = useState('');
  const [dryRun, setDryRun] = useState(true);
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(false);

  const loadSubjects = () => {
    subjectAPI.list().then((r) => {
      const list = r.data.results || r.data || [];
      setSubjects(list);
      if (list.length > 0 && !subjectId) {
        setSubjectId(list[0].id);
        setIaReducedTo(list[0].ia_reduced_to ? String(list[0].ia_reduced_to) : '');
      }
    });
  };

  useEffect(() => {
    loadSubjects();
  }, []);

  const handleSubjectChange = (newId) => {
    setSubjectId(newId);
    const subj = subjects.find((s) => s.id === newId);
    setIaReducedTo(subj?.ia_reduced_to ? String(subj.ia_reduced_to) : '');
  };

  const computeRowCie = (s) => {
    const num = (v) => (v === null || v === undefined || v === '' ? 0 : Number(v));
    const iaAvg = (num(s.ia1) + num(s.ia2) + num(s.ia3)) / 3;
    const scale = Number(iaReducedTo);
    const iaScore = scale === 15 ? iaAvg * 0.375 : scale === 25 ? iaAvg / 1.6 : iaAvg;
    const total = iaScore + num(s.assignment) + num(s.project) + num(s.lab) + num(s.practical);
    const subj = subjects.find((x) => x.id === subjectId);
    const maxInt = subj?.max_internal || 50;
    return Math.round(Math.min(total, maxInt) * 100) / 100;
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLoading(true);
    const fd = new FormData();
    fd.append('file', file);
    if (subjectId) fd.append('subject_id', subjectId);
    if (tab === 'csv') fd.append('dry_run', dryRun ? 'true' : 'false');

    try {
      const { data } = tab === 'pdf' ? await importAPI.pdf(fd) : await importAPI.csv(fd);
      setPreview(data);
      if (data.matched_subject_id) {
        setSubjectId(data.matched_subject_id);
        setIaReducedTo(data.ia_reduced_to ? String(data.ia_reduced_to) : '');
      }
      if (data.section) setSection(data.section);
      toast.success(`Extracted ${data.students?.length || 0} student rows`);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to parse file');
    } finally {
      e.target.value = '';
      setLoading(false);
    }
  };

  const handleCommit = async () => {
    if (!preview?.students?.length || !subjectId) return;
    if (!iaReducedTo) {
      toast.error('Please select whether to reduce IA marks to 25 or 15 before committing.');
      return;
    }
    setLoading(true);
    try {
      const { data } = await importAPI.commit({
        subject_id: subjectId,
        section,
        ia_reduced_to: Number(iaReducedTo),
        students: preview.students,
      });
      toast.success(
        `Committed! Saved: ${(data.created || 0) + (data.updated || 0)}` +
        (data.skipped ? ` • Skipped (unregistered/pending): ${data.skipped}` : '')
      );
      setPreview(null);
      loadSubjects();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Commit failed');
    } finally {
      setLoading(false);
    }
  };

  const downloadTemplate = async () => {
    try {
      const res = await importAPI.csvTemplate();
      const url = URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = 'marks_template.csv';
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error('Failed to download template');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
            <Upload className="text-blue-600" size={24} /> Multi-Page PDF &amp; CSV Marks Importer
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Imports DBIT marksheets (T1, T2, T3, Project+Assign, Practical Total Marks), detects subject &amp; section, and applies IA reduction to 25 or 15.
          </p>
        </div>
        <button onClick={downloadTemplate}
          className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm font-medium hover:bg-slate-50">
          <Download size={15} /> CSV Template
        </button>
      </div>

      <div className="flex gap-2 border-b border-slate-200 pb-2">
        <button onClick={() => { setTab('pdf'); setPreview(null); }}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium ${tab === 'pdf' ? 'bg-blue-700 text-white' : 'bg-white text-slate-600 border'}`}>
          <FileText size={16} /> Multi-Page PDF Marksheet
        </button>
        <button onClick={() => { setTab('csv'); setPreview(null); }}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium ${tab === 'csv' ? 'bg-blue-700 text-white' : 'bg-white text-slate-600 border'}`}>
          <FileSpreadsheet size={16} /> Bulk CSV Upload
        </button>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Target Subject (Manual Override)</label>
            <select value={subjectId} onChange={(e) => handleSubjectChange(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm">
              {subjects.map((s) => <option key={s.id} value={s.id}>{s.code} – {s.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Default Section</label>
            <select value={section} onChange={(e) => setSection(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm">
              {['A', 'B', 'C', 'D'].map((s) => <option key={s} value={s}>Section {s}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Reduce IA Marks To (25 or 15)</label>
            <select
              value={iaReducedTo}
              onChange={(e) => setIaReducedTo(e.target.value)}
              className={`w-full px-3 py-2 border rounded-lg text-sm font-medium ${
                !iaReducedTo ? 'border-amber-400 bg-amber-50 text-amber-900' : 'border-blue-300 bg-blue-50 text-blue-800'
              }`}
            >
              <option value="">Select 25 (÷ 1.6) or 15 (× 0.375)...</option>
              <option value="25">Reduce IA to 25 (IA Avg ÷ 1.6)</option>
              <option value="15">Reduce IA to 15 (IA Avg × 0.375)</option>
            </select>
          </div>
        </div>

        {tab === 'csv' && (
          <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700">
            <input type="checkbox" checked={dryRun} onChange={(e) => setDryRun(e.target.checked)} />
            Dry-Run Validation Preview
          </label>
        )}

        <label className="block border-2 border-dashed border-slate-300 rounded-xl p-8 text-center cursor-pointer hover:border-blue-500 hover:bg-blue-50/30 transition-colors">
          <Upload size={28} className="mx-auto text-blue-600 mb-2" />
          <p className="text-sm font-medium text-slate-700">
            {loading ? 'Processing file...' : `Click to upload ${tab.toUpperCase()} marksheet`}
          </p>
          <p className="text-xs text-slate-400 mt-1">Supports DBIT format: T1/T2/T3, Out of 15/40 M, Project+Assign(10), Practical Total Marks(25), and multi-page tables</p>
          <input type="file" accept={tab === 'pdf' ? '.pdf' : '.csv'} onChange={handleFileUpload} className="hidden" />
        </label>
      </div>

      {preview && (
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-slate-800">Preview Diff ({preview.students?.length || 0} rows)</h3>
              <p className="text-xs text-slate-500">
                Detected: {preview.subject_code || 'N/A'} {preview.subject_name ? `(${preview.subject_name})` : ''}
                {preview.semester ? ` • Sem ${preview.semester}${preview.section || ''}` : ''} {preview.pages_processed ? `• ${preview.pages_processed} pages` : ''}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setIaReducedTo('25')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  iaReducedTo === '25'
                    ? 'bg-blue-700 text-white border-blue-700'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-blue-50'
                }`}
              >
                Reduce IA → 25 (÷ 1.6)
              </button>
              <button
                type="button"
                onClick={() => setIaReducedTo('15')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  iaReducedTo === '15'
                    ? 'bg-emerald-700 text-white border-emerald-700'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-emerald-50'
                }`}
              >
                Reduce IA → 15 (× 0.375)
              </button>
              <button
                onClick={handleCommit}
                disabled={loading || !preview.students?.length || !iaReducedTo}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 text-white rounded-lg text-sm font-medium hover:bg-emerald-700 disabled:opacity-50"
              >
                <CheckCircle size={16} /> Commit to Database
              </button>
            </div>
          </div>

          {!iaReducedTo && (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-300 text-xs text-amber-900 font-medium">
              Select whether IA average should be reduced to <b>25 (÷ 1.6)</b> or <b>15 (× 0.375)</b> above before committing marks.
            </div>
          )}

          {preview.students?.some((s) => s.change_type === 'UNREGISTERED' || s.change_type === 'PENDING_APPROVAL') && (
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700">
              Only <b>registered &amp; approved</b> students will have marks imported. Unregistered or pending students in the PDF are skipped automatically until they register and are approved by Admin.
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2">USN</th>
                  <th className="px-3 py-2">Name</th>
                  <th className="px-3 py-2">Diff</th>
                  <th className="px-3 py-2">T1 (IA1)</th>
                  <th className="px-3 py-2">T2 (IA2)</th>
                  <th className="px-3 py-2">T3 (IA3)</th>
                  <th className="px-3 py-2">Proj+Assign</th>
                  <th className="px-3 py-2">Practical/Lab</th>
                  <th className="px-3 py-2">CIE ({iaReducedTo ? `/${iaReducedTo}` : 'Preview'})</th>
                  <th className="px-3 py-2">PDF Total</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {preview.students?.map((s, idx) => (
                  <tr key={idx}>
                    <td className="px-3 py-2 font-mono font-medium">{s.usn}</td>
                    <td className="px-3 py-2">{s.name || '—'}</td>
                    <td className="px-3 py-2">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                        s.change_type === 'UNREGISTERED' ? 'bg-slate-200 text-slate-700' :
                        s.change_type === 'PENDING_APPROVAL' ? 'bg-orange-100 text-orange-800' :
                        s.change_type === 'UPDATE' ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700'
                      }`}>
                        {s.change_type === 'UNREGISTERED' ? 'NOT REGISTERED (SKIP)' :
                         s.change_type === 'PENDING_APPROVAL' ? 'PENDING APPROVAL (SKIP)' : s.change_type}
                      </span>
                    </td>
                    {['ia1', 'ia2', 'ia3', 'assignment', 'lab'].map((f) => (
                      <td key={f} className="px-3 py-2">
                        {s.absent_fields?.includes(f) ? <span className="text-red-600 font-semibold">AB</span> : (s[f] ?? '—')}
                      </td>
                    ))}
                    <td className="px-3 py-2 font-bold text-blue-700">{computeRowCie(s)}</td>
                    <td className="px-3 py-2 text-slate-500">{s.pdf_total ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
