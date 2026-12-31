import { useState, useEffect } from 'react';
import { importAPI, subjectAPI } from '../../api';
import toast from 'react-hot-toast';
import { Upload, FileSpreadsheet, FileText, Download, CheckCircle } from 'lucide-react';

export default function ImportMarks() {
  const [tab, setTab] = useState('pdf');
  const [subjects, setSubjects] = useState([]);
  const [subjectId, setSubjectId] = useState('');
  const [section, setSection] = useState('A');
  const [dryRun, setDryRun] = useState(true);
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    subjectAPI.list().then((r) => {
      const list = r.data.results || r.data || [];
      setSubjects(list);
      if (list.length > 0) setSubjectId(list[0].id);
    });
  }, []);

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
      if (data.matched_subject_id) setSubjectId(data.matched_subject_id);
      if (data.section) setSection(data.section);
      toast.success(`Extracted ${data.students?.length || 0} student rows`);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to parse file');
    } finally {
      setLoading(false);
    }
  };

  const handleCommit = async () => {
    if (!preview?.students?.length || !subjectId) return;
    setLoading(true);
    try {
      const { data } = await importAPI.commit({
        subject_id: subjectId,
        section,
        students: preview.students,
      });
      toast.success(`Committed! Created: ${data.created}, Updated: ${data.updated}, Auto-enrolled: ${data.enrolled}`);
      setPreview(null);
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
          <p className="text-sm text-slate-500 mt-1">Auto-detects subject metadata, merged headers, AB/ABSENT, and previews diff before commit.</p>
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
            <select value={subjectId} onChange={(e) => setSubjectId(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm">
              {subjects.map((s) => <option key={s.id} value={s.id}>{s.code} – {s.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Default Section</label>
            <select value={section} onChange={(e) => setSection(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm">
              {['A', 'B', 'C', 'D'].map((s) => <option key={s} value={s}>Section {s}</option>)}
            </select>
          </div>
          {tab === 'csv' && (
            <label className="flex items-center gap-2 text-sm font-medium text-slate-700 pt-5">
              <input type="checkbox" checked={dryRun} onChange={(e) => setDryRun(e.target.checked)} />
              Dry-Run Validation Preview
            </label>
          )}
        </div>

        <label className="block border-2 border-dashed border-slate-300 rounded-xl p-8 text-center cursor-pointer hover:border-blue-500 hover:bg-blue-50/30 transition-colors">
          <Upload size={28} className="mx-auto text-blue-600 mb-2" />
          <p className="text-sm font-medium text-slate-700">
            {loading ? 'Processing file...' : `Click to upload ${tab.toUpperCase()} marksheet`}
          </p>
          <p className="text-xs text-slate-400 mt-1">Supports T1/T2/T3, Project+Assign, AB/ABSENT, and multi-page continuation tables</p>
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
                {preview.semester ? ` • Sem ${preview.semester}` : ''} {preview.pages_processed ? `• ${preview.pages_processed} pages` : ''}
              </p>
            </div>
            <button onClick={handleCommit} disabled={loading}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 text-white rounded-lg text-sm font-medium hover:bg-emerald-700">
              <CheckCircle size={16} /> Commit to Database
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2">USN</th>
                  <th className="px-3 py-2">Name</th>
                  <th className="px-3 py-2">Diff</th>
                  <th className="px-3 py-2">IA1</th>
                  <th className="px-3 py-2">IA2</th>
                  <th className="px-3 py-2">IA3</th>
                  <th className="px-3 py-2">Assign</th>
                  <th className="px-3 py-2">External</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {preview.students?.map((s, idx) => (
                  <tr key={idx}>
                    <td className="px-3 py-2 font-mono font-medium">{s.usn}</td>
                    <td className="px-3 py-2">{s.name || '—'}</td>
                    <td className="px-3 py-2">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                        s.change_type === 'NEW_STUDENT' ? 'bg-purple-100 text-purple-700' :
                        s.change_type === 'UPDATE' ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700'
                      }`}>{s.change_type}</span>
                    </td>
                    {['ia1', 'ia2', 'ia3', 'assignment', 'external'].map((f) => (
                      <td key={f} className="px-3 py-2">
                        {s.absent_fields?.includes(f) ? <span className="text-red-600 font-semibold">AB</span> : (s[f] ?? '—')}
                      </td>
                    ))}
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
