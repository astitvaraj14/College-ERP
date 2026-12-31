import { useState, useEffect, useCallback } from 'react';
import { announcementAPI, departmentAPI, downloadMediaFile, resolveMediaUrl } from '../../api';
import { useAuth } from '../../contexts/AuthContext';
import { useRealtimeSync } from '../../hooks/useRealtimeSync';
import toast from 'react-hot-toast';
import {
  Bell, Plus, Trash2, Paperclip, FileText, Image as ImageIcon,
  Download, ExternalLink, Search, X, Eye
} from 'lucide-react';

const INPUT_CLS =
  'w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 transition-all';

export default function AnnouncementManager() {
  const { user } = useAuth();
  const canPublish = ['TEACHER', 'ADMIN', 'DEVELOPER'].includes(user?.role);

  const [items, setItems] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [search, setSearch] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('ALL');
  const [previewItem, setPreviewItem] = useState(null);

  const [form, setForm] = useState({
    title: '',
    content: '',
    priority: 'MEDIUM',
    department: '',
    target_semester: '',
    target_section: '',
  });
  const [file, setFile] = useState(null);

  const load = useCallback(() => {
    announcementAPI.list()
      .then((r) => setItems(r.data.results || r.data || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (canPublish) {
      departmentAPI.list().then((r) => setDepartments(r.data.results || r.data || [])).catch(() => {});
    }
  }, [canPublish]);

  useRealtimeSync(load, [], { intervalMs: 5000 });

  const handleFileChange = (e) => {
    const picked = e.target.files?.[0];
    if (!picked) {
      setFile(null);
      return;
    }
    const lower = picked.name.toLowerCase();
    if (!['.pdf', '.jpg', '.jpeg', '.png', '.webp'].some((ext) => lower.endsWith(ext))) {
      toast.error('Only PDF, JPG, JPEG, PNG, or WEBP files are allowed');
      e.target.value = '';
      return;
    }
    if (picked.size > 10 * 1024 * 1024) {
      toast.error('File must be 10 MB or smaller');
      e.target.value = '';
      return;
    }
    setFile(picked);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('title', form.title.trim());
      fd.append('content', form.content.trim());
      fd.append('priority', form.priority);
      fd.append('is_active', 'true');
      if (form.department) fd.append('department', form.department);
      if (form.target_semester) fd.append('target_semester', String(parseInt(form.target_semester, 10)));
      if (form.target_section) fd.append('target_section', form.target_section);
      if (file) fd.append('attachment', file);

      await announcementAPI.create(fd);
      toast.success('Notice published');
      setForm({ title: '', content: '', priority: 'MEDIUM', department: '', target_semester: '', target_section: '' });
      setFile(null);
      load();
    } catch (err) {
      const data = err.response?.data;
      const msg = typeof data === 'object' ? Object.values(data).flat().join(', ') : 'Failed to publish notice';
      toast.error(msg || 'Failed to publish notice');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Remove this notice?')) return;
    try {
      await announcementAPI.delete(id);
      toast.success('Notice removed');
      load();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to delete notice');
    }
  };

  const filtered = items.filter((a) => {
    if (priorityFilter !== 'ALL' && a.priority !== priorityFilter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      (a.title || '').toLowerCase().includes(q) ||
      (a.content || '').toLowerCase().includes(q) ||
      (a.created_by_name || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0 ring-4 ring-blue-50/70">
            <Bell size={22} />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Notices &amp; Circulars</h1>
            <p className="text-sm text-slate-500 mt-0.5">
              {canPublish
                ? 'Publish official notices with PDF or JPG/PNG circulars for students across departments, semesters, or sections.'
                : 'Official circulars, PDFs, and announcements from faculty and administration.'}
            </p>
          </div>
        </div>
        <span className="text-xs font-semibold px-3 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200 self-start sm:self-auto">
          {items.length} Active Notice{items.length === 1 ? '' : 's'}
        </span>
      </div>

      {canPublish && (
        <form onSubmit={handleSubmit} className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-sm space-y-4">
          <h2 className="text-base font-bold text-slate-800 flex items-center gap-2">
            <Plus size={18} className="text-blue-600" /> Publish New Notice
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1">Notice Title *</label>
              <input
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                required
                placeholder="e.g., Circular: Internal Assessment Schedule / Lab Instructions"
                className={INPUT_CLS}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1">Priority</label>
              <select
                value={form.priority}
                onChange={(e) => setForm({ ...form, priority: e.target.value })}
                className={INPUT_CLS}
              >
                <option value="LOW">Low Priority</option>
                <option value="MEDIUM">Medium Priority</option>
                <option value="HIGH">High Priority</option>
                <option value="URGENT">Urgent</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1">Notice Details *</label>
            <textarea
              value={form.content}
              onChange={(e) => setForm({ ...form, content: e.target.value })}
              required
              rows={3}
              placeholder="Write full circular message or instructions for students..."
              className={INPUT_CLS}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1">Department</label>
              <select value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} className={INPUT_CLS}>
                <option value="">All Departments</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.code} — {d.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1">Semester</label>
              <select value={form.target_semester} onChange={(e) => setForm({ ...form, target_semester: e.target.value })} className={INPUT_CLS}>
                <option value="">All Semesters</option>
                {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => <option key={s} value={s}>Semester {s}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1">Section</label>
              <select value={form.target_section} onChange={(e) => setForm({ ...form, target_section: e.target.value })} className={INPUT_CLS}>
                <option value="">All Sections</option>
                {['A', 'B', 'C', 'D'].map((s) => <option key={s} value={s}>Section {s}</option>)}
              </select>
            </div>
          </div>

          {/* PDF / JPG Attachment Picker */}
          <div className="p-4 rounded-xl bg-slate-50 border border-dashed border-slate-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <label className="flex items-center gap-3 cursor-pointer text-sm text-slate-700">
              <div className="w-9 h-9 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-blue-600 shrink-0">
                <Paperclip size={18} />
              </div>
              <div>
                <p className="font-semibold text-slate-800">
                  {file ? file.name : 'Attach Circular PDF or JPG/PNG Image (Optional)'}
                </p>
                <p className="text-xs text-slate-500">
                  {file ? `${(file.size / 1024).toFixed(1)} KB • Ready to upload` : 'Supports .pdf, .jpg, .jpeg, .png, .webp up to 10 MB'}
                </p>
              </div>
              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/*"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>
            {file && (
              <button type="button" onClick={() => setFile(null)} className="text-xs text-red-600 hover:underline font-medium self-start sm:self-auto">
                Remove File
              </button>
            )}
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold shadow-sm transition-all disabled:opacity-50"
            >
              <Plus size={16} /> {submitting ? 'Publishing...' : 'Publish Notice'}
            </button>
          </div>
        </form>
      )}

      {/* Search & Priority Filter */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search size={16} className="text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search notices by title, content, or sender..."
            className={`${INPUT_CLS} pl-10`}
          />
        </div>
        <select
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
          className={`${INPUT_CLS} sm:w-48`}
        >
          <option value="ALL">All Priorities</option>
          <option value="URGENT">Urgent</option>
          <option value="HIGH">High</option>
          <option value="MEDIUM">Medium</option>
          <option value="LOW">Low</option>
        </select>
      </div>

      {/* Notices List */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-slate-400 text-sm">
          Loading notices...
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
          <Bell size={36} className="text-slate-300 mx-auto mb-2" />
          <p className="font-semibold text-slate-700">No notices available</p>
          <p className="text-xs text-slate-400 mt-1">Notices published by faculty or admins will appear here immediately.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((a) => {
            const canDeleteThis =
              ['ADMIN', 'DEVELOPER'].includes(user?.role) ||
              (user?.role === 'TEACHER' && String(a.created_by) === String(user?.id));
            return (
              <div key={a.id} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3">
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                        a.priority === 'URGENT' ? 'bg-red-100 text-red-700' :
                        a.priority === 'HIGH' ? 'bg-amber-100 text-amber-800' :
                        a.priority === 'MEDIUM' ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-700'
                      }`}>{a.priority}</span>
                      {(a.department_code || a.target_semester || a.target_section) ? (
                        <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 font-medium">
                          {a.department_code || 'All Depts'}
                          {a.target_semester ? ` • Sem ${a.target_semester}` : ''}
                          {a.target_section ? ` • Sec ${a.target_section}` : ''}
                        </span>
                      ) : (
                        <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-medium">
                          All Students
                        </span>
                      )}
                      {a.created_by_name && (
                        <span className="text-[11px] text-slate-500">
                          By {a.created_by_name} ({a.created_by_role})
                        </span>
                      )}
                    </div>
                    <h3 className="text-lg font-bold text-slate-900">{a.title}</h3>
                  </div>
                  {canDeleteThis && (
                    <button
                      onClick={() => handleDelete(a.id)}
                      className="p-2 rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors shrink-0"
                      title="Delete Notice"
                    >
                      <Trash2 size={16} />
                    </button>
                  )}
                </div>

                <p className="text-sm text-slate-700 whitespace-pre-line leading-relaxed">{a.content}</p>

                {/* Attachment Preview / Download */}
                {a.attachment_url && (
                  <div className="pt-2">
                    {a.attachment_type === 'IMAGE' ? (
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 inline-block max-w-full space-y-2">
                        <img
                          src={resolveMediaUrl(a.attachment_url)}
                          alt={a.attachment_name || a.title}
                          onClick={() => setPreviewItem(a)}
                          className="max-h-64 rounded-lg object-contain cursor-pointer hover:opacity-95 border border-slate-200 bg-white"
                        />
                        <div className="flex items-center justify-between gap-3 text-xs">
                          <span className="inline-flex items-center gap-1.5 text-slate-600 font-medium truncate">
                            <ImageIcon size={14} className="text-blue-600 shrink-0" />
                            {a.attachment_name || 'Attached Image'}
                          </span>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => setPreviewItem(a)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 font-semibold"
                            >
                              <Eye size={13} /> Zoom
                            </button>
                            <button
                              type="button"
                              onClick={() => downloadMediaFile(a.attachment_url, a.attachment_name || 'notice_attachment').catch((e) => toast.error(e.message || 'Download failed'))}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 text-white hover:bg-blue-700 font-semibold"
                            >
                              <Download size={13} /> Download
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded-lg bg-red-100 text-red-600 flex items-center justify-center shrink-0">
                            <FileText size={18} />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-800 truncate">{a.attachment_name || 'Circular.pdf'}</p>
                            <p className="text-[11px] text-slate-500">PDF Circular Attachment</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setPreviewItem(a)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-semibold"
                          >
                            <Eye size={13} /> Preview PDF
                          </button>
                          <a
                            href={resolveMediaUrl(a.attachment_url)}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
                          >
                            <ExternalLink size={13} /> Open / Download
                          </a>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <p className="text-[11px] text-slate-400 pt-1">
                  Published {new Date(a.created_at).toLocaleString()}
                </p>
              </div>
            );
          })}
        </div>
      )}

      {/* Attachment Lightbox / PDF Viewer Modal */}
      {previewItem && (
        <div className="fixed inset-0 bg-black/70 z-50 flex items-center justify-center p-4" onClick={() => setPreviewItem(null)}>
          <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div className="min-w-0">
                <h3 className="font-bold text-slate-900 truncate">{previewItem.title}</h3>
                <p className="text-xs text-slate-500 truncate">{previewItem.attachment_name}</p>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={resolveMediaUrl(previewItem.attachment_url)}
                  download={previewItem.attachment_name || true}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
                >
                  <Download size={14} /> Download
                </a>
                <button onClick={() => setPreviewItem(null)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500">
                  <X size={20} />
                </button>
              </div>
            </div>
            <div className="flex-1 bg-slate-100 p-4 overflow-auto flex items-center justify-center">
              {previewItem.attachment_type === 'IMAGE' ? (
                <img src={resolveMediaUrl(previewItem.attachment_url)} alt={previewItem.title} className="max-h-[75vh] object-contain rounded-lg shadow" />
              ) : (
                <iframe src={resolveMediaUrl(previewItem.attachment_url)} title={previewItem.title} className="w-full h-[75vh] rounded-lg bg-white border border-slate-200" />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
