import { useState, useCallback, useEffect } from 'react';
import {
  CalendarDays, Plus, Clock, MapPin, Eye, Edit3, Trash2,
  Search, X, Users, CheckCircle2, Sparkles
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { eventsAPI, departmentAPI } from '../api';
import { useRealtimeSync } from '../hooks/useRealtimeSync';
import toast from 'react-hot-toast';

const CATEGORY_OPTIONS = [
  { value: 'ACADEMIC', label: 'Academic', color: 'bg-blue-50 text-blue-700 border-blue-200' },
  { value: 'WORKSHOP', label: 'Workshop / FDP', color: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  { value: 'SEMINAR', label: 'Seminar / Guest Talk', color: 'bg-purple-50 text-purple-700 border-purple-200' },
  { value: 'CULTURAL', label: 'Cultural / Fest', color: 'bg-pink-50 text-pink-700 border-pink-200' },
  { value: 'SPORTS', label: 'Sports', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  { value: 'EXAM', label: 'Examination', color: 'bg-amber-50 text-amber-700 border-amber-200' },
  { value: 'OTHER', label: 'Other', color: 'bg-slate-100 text-slate-700 border-slate-200' },
];

const INPUT_CLS =
  'w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 transition-all';
const LABEL_CLS = 'block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1.5';
const BTN_PRIMARY =
  'inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold shadow-sm transition-all disabled:opacity-50 disabled:cursor-not-allowed';
const BTN_SECONDARY =
  'inline-flex items-center justify-center gap-2 px-4 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-xl text-sm font-medium transition-all disabled:opacity-50';

const getCategoryBadge = (category) =>
  CATEGORY_OPTIONS.find((c) => c.value === category) || CATEGORY_OPTIONS[6];

function getAudienceOptionsForRole(role) {
  if (role === 'TEACHER') {
    return [
      { value: 'STUDENTS', label: 'Students Only', desc: 'Visible only to students (and you)' },
      { value: 'ADMINS', label: 'Admins Only', desc: 'Visible only to Admins (and you)' },
      { value: 'BOTH', label: 'Both (Students & Admins)', desc: 'Visible to both Students and Admins' },
    ];
  }
  return [
    { value: 'STUDENTS', label: 'Students Only', desc: 'Visible only to Students' },
    { value: 'TEACHERS', label: 'Teachers Only', desc: 'Visible only to Teachers' },
    { value: 'BOTH', label: 'Both (Teachers & Students)', desc: 'Visible to both Teachers and Students' },
  ];
}

function flagsToAudience(ev, role) {
  if (role === 'TEACHER') {
    if (ev.visible_to_students && ev.visible_to_admins) return 'BOTH';
    if (ev.visible_to_admins) return 'ADMINS';
    return 'STUDENTS';
  }
  if (ev.visible_to_students && ev.visible_to_teachers) return 'BOTH';
  if (ev.visible_to_teachers) return 'TEACHERS';
  return 'STUDENTS';
}

function audienceToFlags(audience, role) {
  if (role === 'TEACHER') {
    return {
      visible_to_students: audience === 'STUDENTS' || audience === 'BOTH',
      visible_to_admins: audience === 'ADMINS' || audience === 'BOTH',
      visible_to_teachers: false,
    };
  }
  return {
    visible_to_students: audience === 'STUDENTS' || audience === 'BOTH',
    visible_to_teachers: audience === 'TEACHERS' || audience === 'BOTH',
    visible_to_admins: false,
  };
}

export default function Events() {
  const { user } = useAuth();
  const isTeacher = user?.role === 'TEACHER';
  const isAdminOrDev = user?.role === 'ADMIN' || user?.role === 'DEVELOPER';
  const canCreate = isTeacher || isAdminOrDev;

  const [events, setEvents] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [scopeFilter, setScopeFilter] = useState('upcoming');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const todayStr = new Date().toISOString().split('T')[0];
  const emptyForm = {
    title: '',
    description: '',
    event_date: todayStr,
    event_time: '',
    venue: '',
    category: 'ACADEMIC',
    audience: 'STUDENTS',
    department: '',
    target_semester: '',
    target_section: '',
  };
  const [form, setForm] = useState(emptyForm);

  const loadEvents = useCallback(async () => {
    try {
      const params = {};
      if (scopeFilter !== 'all') params.scope = scopeFilter;
      if (categoryFilter !== 'ALL') params.category = categoryFilter;
      const res = await eventsAPI.list(params);
      setEvents(res.data.results || res.data || []);
    } catch {
      // keep existing state on transient error
    } finally {
      setLoading(false);
    }
  }, [scopeFilter, categoryFilter]);

  useEffect(() => {
    departmentAPI.list().then((r) => setDepartments(r.data.results || r.data || [])).catch(() => {});
  }, []);

  useRealtimeSync(loadEvents, [scopeFilter, categoryFilter]);

  const openCreate = () => {
    setEditingId(null);
    setForm(emptyForm);
    setErrorMsg('');
    setShowForm(true);
  };

  const openEdit = (ev) => {
    const creatorRole = ev.created_by_role || user?.role;
    setEditingId(ev.id);
    setForm({
      title: ev.title || '',
      description: ev.description || '',
      event_date: ev.event_date || todayStr,
      event_time: ev.event_time || '',
      venue: ev.venue || '',
      category: ev.category || 'ACADEMIC',
      audience: flagsToAudience(ev, creatorRole),
      department: ev.department ? String(ev.department) : '',
      target_semester: ev.target_semester ? String(ev.target_semester) : '',
      target_section: ev.target_section || '',
    });
    setErrorMsg('');
    setShowForm(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg('');
    try {
      const roleForFlags = editingId && isAdminOrDev
        ? (events.find((x) => x.id === editingId)?.created_by_role || user.role)
        : user.role;
      const flags = audienceToFlags(form.audience, roleForFlags);
      const payload = {
        title: form.title.trim(),
        description: form.description.trim(),
        event_date: form.event_date,
        event_time: form.event_time.trim(),
        venue: form.venue.trim(),
        category: form.category,
        department: form.department ? Number(form.department) : null,
        target_semester: form.target_semester ? Number(form.target_semester) : null,
        target_section: form.target_section || '',
        ...flags,
      };
      if (editingId) {
        await eventsAPI.update(editingId, payload);
        toast.success('Event updated successfully');
      } else {
        await eventsAPI.create(payload);
        toast.success('Event published successfully');
      }
      setShowForm(false);
      setEditingId(null);
      loadEvents();
    } catch (err) {
      const errData = err.response?.data;
      const detail = typeof errData === 'object'
        ? Object.entries(errData).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`).join(' | ')
        : 'Failed to save event.';
      setErrorMsg(detail);
      toast.error('Failed to save event');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (ev) => {
    if (!window.confirm(`Delete event "${ev.title}"?`)) return;
    try {
      await eventsAPI.delete(ev.id);
      toast.success('Event deleted');
      loadEvents();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Could not delete event');
    }
  };

  const filteredEvents = events.filter((ev) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      (ev.title || '').toLowerCase().includes(q) ||
      (ev.description || '').toLowerCase().includes(q) ||
      (ev.venue || '').toLowerCase().includes(q) ||
      (ev.created_by_name || '').toLowerCase().includes(q)
    );
  });

  const activeRoleForOptions = editingId && isAdminOrDev
    ? (events.find((x) => x.id === editingId)?.created_by_role || user.role)
    : user?.role;
  const audienceOptions = getAudienceOptionsForRole(activeRoleForOptions);

  const upcomingCount = events.filter((e) => e.event_date && e.event_date >= todayStr).length;

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0 ring-4 ring-blue-50/70">
            <CalendarDays className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
                Campus &amp; Department Events
              </h1>
              <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                {events.length} {events.length === 1 ? 'Event' : 'Events'}
              </span>
            </div>
            <p className="text-sm text-slate-500 mt-0.5">
              {canCreate
                ? 'Schedule events and choose role-based visibility criteria for Students, Teachers, or Admins.'
                : 'Upcoming workshops, seminars, exams, and department activities curated for your role.'}
            </p>
          </div>
        </div>
        {canCreate && (
          <button onClick={openCreate} className={`${BTN_PRIMARY} self-start sm:self-auto shrink-0`}>
            <Plus className="w-4 h-4" />
            Add Event
          </button>
        )}
      </div>

      {errorMsg && (
        <div className="p-4 rounded-xl text-sm font-medium border bg-red-50 text-red-700 border-red-200 flex items-center justify-between">
          <span>{errorMsg}</span>
          <button onClick={() => setErrorMsg('')} className="opacity-70 hover:opacity-100">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Create / Edit Event Form */}
      {showForm && canCreate && (
        <form onSubmit={handleSubmit} className="bg-white rounded-2xl border-2 border-blue-200 shadow-md p-6 space-y-6">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-blue-600 text-white flex items-center justify-center">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {editingId ? 'Edit Event Details' : 'Schedule New Event'}
                </h2>
                <p className="text-xs text-slate-500">
                  Set event details and choose exactly which roles can see this event.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="p-2 rounded-xl hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Viewing Criteria */}
          <div>
            <label className={LABEL_CLS}>
              <span className="inline-flex items-center gap-1.5">
                <Eye className="w-3.5 h-3.5 text-blue-600" />
                Who Can View This Event? (Viewing Criteria) *
              </span>
            </label>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-1.5">
              {audienceOptions.map((opt) => {
                const selected = form.audience === opt.value;
                return (
                  <button
                    type="button"
                    key={opt.value}
                    onClick={() => setForm((f) => ({ ...f, audience: opt.value }))}
                    className={`text-left p-4 rounded-xl border-2 transition-all ${
                      selected
                        ? 'border-blue-600 bg-blue-50/70 text-blue-950 shadow-sm'
                        : 'border-slate-200 bg-slate-50/50 hover:border-slate-300 text-slate-700'
                    }`}
                  >
                    <div className="font-semibold text-sm flex items-center justify-between gap-2">
                      <span>{opt.label}</span>
                      {selected ? (
                        <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
                      ) : (
                        <span className="w-4 h-4 rounded-full border-2 border-slate-300 shrink-0" />
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-1">{opt.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label className={LABEL_CLS}>Event Title *</label>
              <input
                type="text"
                required
                className={INPUT_CLS}
                placeholder="e.g., IoT & Edge AI Hands-On Workshop"
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              />
            </div>

            <div>
              <label className={LABEL_CLS}>Category *</label>
              <select
                className={INPUT_CLS}
                value={form.category}
                onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
              >
                {CATEGORY_OPTIONS.map((c) => (
                  <option key={c.value} value={c.value}>{c.label}</option>
                ))}
              </select>
            </div>

            <div>
              <label className={LABEL_CLS}>Event Date *</label>
              <input
                type="date"
                required
                className={INPUT_CLS}
                value={form.event_date}
                onChange={(e) => setForm((f) => ({ ...f, event_date: e.target.value }))}
              />
            </div>

            <div>
              <label className={LABEL_CLS}>Time (Optional)</label>
              <input
                type="text"
                className={INPUT_CLS}
                placeholder="e.g., 10:00 AM - 01:00 PM"
                value={form.event_time}
                onChange={(e) => setForm((f) => ({ ...f, event_time: e.target.value }))}
              />
            </div>

            <div>
              <label className={LABEL_CLS}>Venue / Location (Optional)</label>
              <input
                type="text"
                className={INPUT_CLS}
                placeholder="e.g., Main Auditorium / CSE Seminar Hall"
                value={form.venue}
                onChange={(e) => setForm((f) => ({ ...f, venue: e.target.value }))}
              />
            </div>

            <div className="md:col-span-2">
              <label className={LABEL_CLS}>Description *</label>
              <textarea
                required
                rows={3}
                className={INPUT_CLS}
                placeholder="Event agenda, speaker details, prerequisites, or instructions..."
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              />
            </div>
          </div>

          {/* Optional Department / Semester / Section Scoping */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Optional Audience Narrowing (Leave blank for whole college)
            </p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className={LABEL_CLS}>Target Department</label>
                <select
                  className={INPUT_CLS}
                  value={form.department}
                  onChange={(e) => setForm((f) => ({ ...f, department: e.target.value }))}
                >
                  <option value="">All Departments</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>{d.code} — {d.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={LABEL_CLS}>Target Semester</label>
                <select
                  className={INPUT_CLS}
                  value={form.target_semester}
                  onChange={(e) => setForm((f) => ({ ...f, target_semester: e.target.value }))}
                >
                  <option value="">All Semesters</option>
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                    <option key={s} value={s}>Semester {s}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={LABEL_CLS}>Target Section</label>
                <select
                  className={INPUT_CLS}
                  value={form.target_section}
                  onChange={(e) => setForm((f) => ({ ...f, target_section: e.target.value }))}
                >
                  <option value="">All Sections</option>
                  {['A', 'B', 'C', 'D'].map((sec) => (
                    <option key={sec} value={sec}>Section {sec}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
            <button type="button" onClick={() => setShowForm(false)} className={BTN_SECONDARY}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={BTN_PRIMARY}>
              {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Publish Event'}
            </button>
          </div>
        </form>
      )}

      {/* Filter Bar */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl self-start">
          {[
            { id: 'upcoming', label: `Upcoming${scopeFilter === 'upcoming' ? ` (${upcomingCount})` : ''}` },
            { id: 'all', label: 'All Events' },
            { id: 'past', label: 'Past' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setScopeFilter(tab.id)}
              className={`px-3.5 py-1.5 rounded-lg text-sm font-semibold transition-all ${
                scopeFilter === tab.id ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-1 lg:max-w-xl">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              className={`${INPUT_CLS} pl-10`}
              placeholder="Search title, venue, organizer..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select
            className={`${INPUT_CLS} sm:w-52`}
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
          >
            <option value="ALL">All Categories</option>
            {CATEGORY_OPTIONS.map((c) => (
              <option key={c.value} value={c.value}>{c.label}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Events List */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-400 text-sm">
          Loading events...
        </div>
      ) : filteredEvents.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-14 text-center shadow-sm">
          <div className="w-14 h-14 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
            <CalendarDays className="w-7 h-7" />
          </div>
          <p className="text-slate-800 font-semibold text-base">No events found</p>
          <p className="text-sm text-slate-400 mt-1">
            {canCreate
              ? 'Click "Add Event" above to schedule an event with role visibility.'
              : 'Check back later for upcoming workshops, seminars, and campus events.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredEvents.map((ev) => {
            const cat = getCategoryBadge(ev.category);
            const dateObj = ev.event_date ? new Date(`${ev.event_date}T00:00:00`) : null;
            const month = dateObj ? dateObj.toLocaleString('en-US', { month: 'short' }).toUpperCase() : '';
            const day = dateObj ? dateObj.getDate() : '';
            const isPast = ev.event_date && ev.event_date < todayStr;
            const isToday = ev.event_date === todayStr;
            const canEditThis = isAdminOrDev || (isTeacher && String(ev.created_by) === String(user?.id));

            return (
              <div
                key={ev.id}
                className={`bg-white rounded-2xl border border-slate-200/90 p-5 shadow-sm hover:shadow-md transition-all flex gap-4 ${
                  isPast ? 'opacity-80' : ''
                }`}
              >
                {/* Date Badge */}
                <div
                  className={`w-16 h-18 py-2 rounded-2xl flex flex-col items-center justify-center shrink-0 shadow-sm ${
                    isPast
                      ? 'bg-slate-100 border border-slate-200 text-slate-500'
                      : 'bg-gradient-to-br from-blue-600 to-indigo-700 text-white'
                  }`}
                >
                  <span className="text-[11px] font-bold tracking-wider opacity-90">{month}</span>
                  <span className="text-2xl font-extrabold leading-tight">{day}</span>
                  {isToday && (
                    <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-white/20 mt-0.5">
                      Today
                    </span>
                  )}
                </div>

                {/* Content */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${cat.color}`}>
                        {cat.label}
                      </span>
                      <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 inline-flex items-center gap-1">
                        <Eye className="w-3 h-3 text-slate-500" />
                        {ev.audience_label}
                      </span>
                      {ev.department_code && (
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 font-medium">
                          {ev.department_code}
                          {ev.target_semester ? ` • S${ev.target_semester}` : ''}
                          {ev.target_section ? ` • Sec ${ev.target_section}` : ''}
                        </span>
                      )}
                    </div>

                    {canEditThis && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => openEdit(ev)}
                          title="Edit Event"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDelete(ev)}
                          title="Delete Event"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>

                  <h3 className="text-base font-bold text-slate-900 mt-2">{ev.title}</h3>
                  <p className="text-sm text-slate-600 mt-1 whitespace-pre-line leading-relaxed">{ev.description}</p>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mt-3 pt-3 border-t border-slate-100 text-xs text-slate-500">
                    {ev.event_time && (
                      <span className="inline-flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-slate-400" />
                        {ev.event_time}
                      </span>
                    )}
                    {ev.venue && (
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-slate-400" />
                        {ev.venue}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1.5 ml-auto text-slate-400">
                      <Users className="w-3.5 h-3.5" />
                      {ev.created_by_name} ({ev.created_by_role})
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
