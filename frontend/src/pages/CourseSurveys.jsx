import { useState, useCallback, useEffect } from 'react';
import {
  ClipboardCheck, Plus, Trash2, Edit3, BarChart3, Users,
  CheckCircle2, Clock, X, ChevronDown, ChevronUp, Send, Lock, Unlock, Search, Sparkles
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { courseSurveyAPI, subjectAPI, departmentAPI } from '../api';
import { useRealtimeSync } from '../hooks/useRealtimeSync';
import toast from 'react-hot-toast';

const INPUT_CLS =
  'w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 transition-all';
const LABEL_CLS = 'block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1.5';
const BTN_PRIMARY =
  'inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold shadow-sm transition-all disabled:opacity-50 disabled:cursor-not-allowed';
const BTN_SECONDARY =
  'inline-flex items-center justify-center gap-2 px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-xl text-sm font-medium transition-all disabled:opacity-40 disabled:cursor-not-allowed';

const OPTION_PRESETS = [
  {
    label: '3-Point (Excellent / Good / Poor)',
    options: ['Excellent', 'Good', 'Poor'],
  },
  {
    label: '4-Point (Excellent / Good / Average / Poor)',
    options: ['Excellent', 'Good', 'Average', 'Poor'],
  },
  {
    label: '5-Point (Excellent / Very Good / Good / Fair / Poor)',
    options: ['Excellent', 'Very Good', 'Good', 'Fair', 'Poor'],
  },
];

const DEFAULT_OPTIONS = ['Excellent', 'Very Good', 'Good', 'Average', 'Poor'];

const DEFAULT_QUESTION_TEMPLATES = [
  'How clearly were the Course Outcomes (COs) and syllabus objectives explained?',
  'How effectively did the lectures, labs, and examples help you understand the course?',
  'How useful were the internal assessments, assignments, and study materials?',
  'How well did the course build practical problem-solving skills in this subject?',
  'Overall, how satisfied are you with the delivery and learning experience of this course?',
];

function createEmptyQuestion(index, text = '', options = DEFAULT_OPTIONS) {
  return {
    id: `q${index + 1}`,
    text,
    options: [...options],
  };
}

function getOptionBarColor(opt) {
  const lower = (opt || '').toLowerCase();
  if (lower.includes('excellent') || lower.includes('outstanding')) return 'bg-emerald-500';
  if (lower.includes('very good')) return 'bg-teal-500';
  if (lower.includes('good') || lower.includes('satisfactory')) return 'bg-blue-500';
  if (lower.includes('average') || lower.includes('fair') || lower.includes('moderate')) return 'bg-amber-500';
  if (lower.includes('poor') || lower.includes('needs improvement')) return 'bg-red-500';
  return 'bg-indigo-500';
}

export default function CourseSurveys() {
  const { user } = useAuth();
  const isTeacher = user?.role === 'TEACHER';
  const isAdminOrDev = user?.role === 'ADMIN' || user?.role === 'DEVELOPER';
  const isStudent = user?.role === 'STUDENT';

  const [surveys, setSurveys] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  // Filters
  const [deptFilter, setDeptFilter] = useState('');
  const [semFilter, setSemFilter] = useState('');
  const [search, setSearch] = useState('');

  // Teacher Builder state
  const [showBuilder, setShowBuilder] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [newOptionInputs, setNewOptionInputs] = useState({});

  const allowedSections = isTeacher && user?.assigned_sections?.length
    ? (user.assigned_sections.includes('ALL') ? ['ALL', 'A', 'B', 'C', 'D'] : user.assigned_sections)
    : ['ALL', 'A', 'B', 'C', 'D'];

  const [form, setForm] = useState({
    subject: '',
    target_section: allowedSections[0] || 'ALL',
    title: '',
    description: '',
    is_active: true,
    questions: DEFAULT_QUESTION_TEMPLATES.map((txt, idx) => createEmptyQuestion(idx, txt)),
  });

  // Analytics & Individual Responses viewer (Teacher / Admin)
  const [expandedAnalytics, setExpandedAnalytics] = useState({});
  const [responsesBySurvey, setResponsesBySurvey] = useState({});
  const [showResponsesFor, setShowResponsesFor] = useState({});

  // Student attend survey state
  const [attendingSurveyId, setAttendingSurveyId] = useState(null);
  const [studentAnswers, setStudentAnswers] = useState({});
  const [studentComments, setStudentComments] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [expandedMyResp, setExpandedMyResp] = useState({});

  const loadSurveys = useCallback(async () => {
    try {
      const params = {};
      if (deptFilter) params.department = deptFilter;
      if (semFilter) params.semester = semFilter;
      const res = await courseSurveyAPI.list(params);
      setSurveys(res.data.results || res.data || []);
    } catch {
      // keep existing state
    } finally {
      setLoading(false);
    }
  }, [deptFilter, semFilter]);

  useEffect(() => {
    if (isTeacher || isAdminOrDev) {
      subjectAPI.list().then((r) => setSubjects(r.data.results || r.data || [])).catch(() => {});
    }
    if (isAdminOrDev) {
      departmentAPI.list().then((r) => setDepartments(r.data.results || r.data || [])).catch(() => {});
    }
  }, [isTeacher, isAdminOrDev]);

  useRealtimeSync(loadSurveys, [deptFilter, semFilter]);

  const openCreateBuilder = () => {
    const firstSubj = subjects[0];
    setEditingId(null);
    setNewOptionInputs({});
    setErrorMsg('');
    setForm({
      subject: firstSubj ? String(firstSubj.id) : '',
      target_section: allowedSections[0] || 'ALL',
      title: firstSubj ? `${firstSubj.code} – Course End Survey` : 'Course End Survey',
      description: 'Please evaluate your learning experience and course outcome effectiveness for this course.',
      is_active: true,
      questions: DEFAULT_QUESTION_TEMPLATES.map((txt, idx) => createEmptyQuestion(idx, txt)),
    });
    setShowBuilder(true);
  };

  const openEditBuilder = (survey) => {
    setEditingId(survey.id);
    setNewOptionInputs({});
    setErrorMsg('');
    setForm({
      subject: String(survey.subject),
      target_section: survey.target_section || 'ALL',
      title: survey.title || '',
      description: survey.description || '',
      is_active: survey.is_active !== false,
      questions: (survey.questions || []).map((q, idx) =>
        createEmptyQuestion(idx, q.text || '', q.options?.length ? q.options : DEFAULT_OPTIONS)
      ),
    });
    setShowBuilder(true);
  };

  const handleSubjectChange = (subjId) => {
    const found = subjects.find((s) => String(s.id) === String(subjId));
    setForm((prev) => ({
      ...prev,
      subject: subjId,
      title: !editingId && found ? `${found.code} – Course End Survey` : prev.title,
    }));
  };

  const addQuestion = () => {
    if (form.questions.length >= 10) return;
    setForm((prev) => ({
      ...prev,
      questions: [
        ...prev.questions,
        createEmptyQuestion(prev.questions.length, ''),
      ],
    }));
  };

  const removeQuestion = (idx) => {
    if (form.questions.length <= 5) return;
    setForm((prev) => ({
      ...prev,
      questions: prev.questions.filter((_, i) => i !== idx),
    }));
  };

  const updateQuestionText = (idx, text) => {
    setForm((prev) => ({
      ...prev,
      questions: prev.questions.map((q, i) => (i === idx ? { ...q, text } : q)),
    }));
  };

  const updateOptionValue = (qIdx, optIdx, value) => {
    setForm((prev) => ({
      ...prev,
      questions: prev.questions.map((q, i) => {
        if (i !== qIdx) return q;
        const opts = [...q.options];
        opts[optIdx] = value;
        return { ...q, options: opts };
      }),
    }));
  };

  const addCustomOption = (qIdx) => {
    const raw = (newOptionInputs[qIdx] || '').trim();
    if (!raw) return;
    setForm((prev) => ({
      ...prev,
      questions: prev.questions.map((q, i) => {
        if (i !== qIdx) return q;
        if (q.options.length >= 8) return q;
        if (q.options.some((o) => o.toLowerCase() === raw.toLowerCase())) return q;
        return { ...q, options: [...q.options, raw] };
      }),
    }));
    setNewOptionInputs((prev) => ({ ...prev, [qIdx]: '' }));
  };

  const removeOption = (qIdx, optIdx) => {
    setForm((prev) => ({
      ...prev,
      questions: prev.questions.map((q, i) => {
        if (i !== qIdx || q.options.length <= 2) return q;
        return { ...q, options: q.options.filter((_, oi) => oi !== optIdx) };
      }),
    }));
  };

  const applyPresetToQuestion = (qIdx, options) => {
    setForm((prev) => ({
      ...prev,
      questions: prev.questions.map((q, i) => (i === qIdx ? { ...q, options: [...options] } : q)),
    }));
  };

  const applyOptionsToAllQuestions = (options) => {
    setForm((prev) => ({
      ...prev,
      questions: prev.questions.map((q) => ({ ...q, options: [...options] })),
    }));
    toast.success('Updated response options across all questions');
  };

  const handleSaveSurvey = async (e) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg('');
    try {
      const payload = {
        subject: form.subject,
        target_section: form.target_section,
        title: form.title.trim(),
        description: form.description.trim(),
        is_active: form.is_active,
        questions: form.questions.map((q, idx) => ({
          id: `q${idx + 1}`,
          text: q.text.trim(),
          options: q.options.map((o) => o.trim()).filter(Boolean),
        })),
      };
      if (editingId) {
        await courseSurveyAPI.update(editingId, payload);
        toast.success('Course End Survey updated');
      } else {
        await courseSurveyAPI.create(payload);
        toast.success('Course End Survey published to students & Admin');
      }
      setShowBuilder(false);
      setEditingId(null);
      loadSurveys();
    } catch (err) {
      const errData = err.response?.data;
      const detail = typeof errData === 'object'
        ? Object.entries(errData).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`).join(' | ')
        : 'Failed to save Course End Survey.';
      setErrorMsg(detail);
      toast.error('Please review survey fields');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (survey) => {
    try {
      await courseSurveyAPI.update(survey.id, { is_active: !survey.is_active });
      toast.success(survey.is_active ? 'Survey closed' : 'Survey reopened');
      loadSurveys();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Could not update survey status');
    }
  };

  const handleDeleteSurvey = async (survey) => {
    if (!window.confirm(`Delete Course End Survey "${survey.title}"? All student responses will also be removed.`)) return;
    try {
      await courseSurveyAPI.delete(survey.id);
      toast.success('Course End Survey deleted');
      loadSurveys();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Could not delete survey');
    }
  };

  const toggleStudentResponses = async (surveyId) => {
    const nextOpen = !showResponsesFor[surveyId];
    setShowResponsesFor((prev) => ({ ...prev, [surveyId]: nextOpen }));
    if (nextOpen) {
      try {
        const res = await courseSurveyAPI.responses(surveyId);
        setResponsesBySurvey((prev) => ({ ...prev, [surveyId]: res.data || [] }));
      } catch {
        // ignore
      }
    }
  };

  const openAttendSurvey = (survey) => {
    setAttendingSurveyId(survey.id);
    setStudentAnswers({});
    setStudentComments('');
    setErrorMsg('');
  };

  const handleStudentSubmit = async (e, survey) => {
    e.preventDefault();
    const unanswered = (survey.questions || []).find((q) => !studentAnswers[q.id]);
    if (unanswered) {
      toast.error('Please answer all questions before submitting');
      setErrorMsg(`Please select an option for: "${unanswered.text}"`);
      return;
    }
    setSubmitting(true);
    setErrorMsg('');
    try {
      await courseSurveyAPI.submit(survey.id, {
        answers: studentAnswers,
        comments: studentComments.trim(),
      });
      toast.success(`Submitted response for "${survey.title}"`);
      setAttendingSurveyId(null);
      loadSurveys();
    } catch (err) {
      const text = err.response?.data?.error || err.response?.data?.detail || 'Failed to submit survey.';
      setErrorMsg(text);
      toast.error(text);
    } finally {
      setSubmitting(false);
    }
  };

  const filteredSurveys = surveys.filter((s) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      (s.title || '').toLowerCase().includes(q) ||
      (s.subject_code || '').toLowerCase().includes(q) ||
      (s.subject_name || '').toLowerCase().includes(q) ||
      (s.created_by_name || '').toLowerCase().includes(q)
    );
  });

  const pendingCount = isStudent ? surveys.filter((s) => s.is_active && !s.my_response).length : 0;
  const totalResponsesCollected = surveys.reduce((acc, s) => acc + (s.response_count || 0), 0);

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0 ring-4 ring-blue-50/70">
            <ClipboardCheck className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
                Course End Surveys
              </h1>
              {!isStudent && (
                <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                  {surveys.length} Surveys • {totalResponsesCollected} Responses
                </span>
              )}
            </div>
            <p className="text-sm text-slate-500 mt-0.5">
              {isTeacher && 'Create 5–10 question Course End Surveys with customizable rating options; responses update live for you and Admin.'}
              {isAdminOrDev && 'Monitor all teacher-created Course End Surveys, student participation rates, and option-wise feedback analytics.'}
              {isStudent && 'Attend Course End Surveys for your semester courses. Feedback helps improve course delivery and OBE attainment.'}
            </p>
          </div>
        </div>

        {isTeacher && (
          <button
            onClick={openCreateBuilder}
            disabled={subjects.length === 0}
            className={`${BTN_PRIMARY} self-start sm:self-auto shrink-0`}
          >
            <Plus className="w-4 h-4" />
            Create Course End Survey
          </button>
        )}
      </div>

      {isTeacher && subjects.length === 0 && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-800">
          No subjects are currently assigned to your faculty account. Ask Admin to assign subjects and sections before creating a Course End Survey.
        </div>
      )}

      {isStudent && pendingCount > 0 && (
        <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 text-sm text-blue-800 flex items-center gap-2.5">
          <Clock className="w-4 h-4 shrink-0 text-blue-600" />
          <span>
            You have <b>{pendingCount} pending Course End Survey(s)</b> awaiting your feedback.
          </span>
        </div>
      )}

      {errorMsg && (
        <div className="p-4 rounded-xl text-sm font-medium border bg-red-50 text-red-700 border-red-200 flex items-center justify-between">
          <span>{errorMsg}</span>
          <button onClick={() => setErrorMsg('')} className="opacity-70 hover:opacity-100">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Teacher Survey Builder */}
      {isTeacher && showBuilder && (
        <form onSubmit={handleSaveSurvey} className="bg-white rounded-2xl border-2 border-blue-200 shadow-md p-6 space-y-6">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-blue-600 text-white flex items-center justify-center">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {editingId ? 'Edit Course End Survey' : 'New Course End Survey Builder'}
                </h2>
                <p className="text-xs text-slate-500">
                  Add 5 to 10 questions with Excellent, Good, Poor, or custom rating options.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowBuilder(false)}
              className="p-2 rounded-xl hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className={LABEL_CLS}>Assigned Subject *</label>
              <select
                required
                className={INPUT_CLS}
                value={form.subject}
                onChange={(e) => handleSubjectChange(e.target.value)}
              >
                <option value="">Select Subject</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>{s.code} — {s.name} (Sem {s.semester})</option>
                ))}
              </select>
            </div>

            <div>
              <label className={LABEL_CLS}>Target Section *</label>
              <select
                className={INPUT_CLS}
                value={form.target_section}
                onChange={(e) => setForm((f) => ({ ...f, target_section: e.target.value }))}
              >
                {allowedSections.map((sec) => (
                  <option key={sec} value={sec}>{sec === 'ALL' ? 'All Assigned Sections' : `Section ${sec}`}</option>
                ))}
              </select>
            </div>

            <div>
              <label className={LABEL_CLS}>Status</label>
              <select
                className={INPUT_CLS}
                value={form.is_active ? 'OPEN' : 'CLOSED'}
                onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.value === 'OPEN' }))}
              >
                <option value="OPEN">Active (Students can attend)</option>
                <option value="CLOSED">Closed</option>
              </select>
            </div>

            <div className="md:col-span-3">
              <label className={LABEL_CLS}>Survey Title *</label>
              <input
                type="text"
                required
                className={INPUT_CLS}
                placeholder="e.g., BCS701 – Course End Survey"
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              />
            </div>

            <div className="md:col-span-3">
              <label className={LABEL_CLS}>Instructions / Description (Optional)</label>
              <textarea
                rows={2}
                className={INPUT_CLS}
                placeholder="Instructions for students attending this Course End Survey..."
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              />
            </div>
          </div>

          {/* Questions Section (5 to 10) */}
          <div className="space-y-4 pt-4 border-t border-slate-200">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <h3 className="font-bold text-slate-900">Survey Questions</h3>
                <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-blue-100 text-blue-800">
                  {form.questions.length} / 10 Questions (Min 5, Max 10)
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {OPTION_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => applyOptionsToAllQuestions(preset.options)}
                    className="text-xs font-medium px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-300 hover:text-blue-700 text-slate-700 transition-colors"
                    title="Apply these options to every question"
                  >
                    Set All: {preset.options.join(' / ')}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-4">
              {form.questions.map((q, qIdx) => (
                <div key={qIdx} className="p-4 sm:p-5 rounded-2xl bg-slate-50/80 border border-slate-200 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider px-2.5 py-1 rounded-lg bg-blue-600 text-white">
                      Question {qIdx + 1}
                    </span>
                    <div className="flex items-center gap-2">
                      <select
                        className="text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 text-slate-700 bg-white focus:outline-none focus:border-blue-500"
                        value=""
                        onChange={(e) => {
                          const found = OPTION_PRESETS.find((p) => p.label === e.target.value);
                          if (found) applyPresetToQuestion(qIdx, found.options);
                        }}
                      >
                        <option value="">Apply Option Preset...</option>
                        {OPTION_PRESETS.map((p) => (
                          <option key={p.label} value={p.label}>{p.label}</option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => removeQuestion(qIdx)}
                        disabled={form.questions.length <= 5}
                        title={form.questions.length <= 5 ? 'Minimum 5 questions required' : 'Remove Question'}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <input
                    type="text"
                    required
                    className={INPUT_CLS}
                    placeholder={`Enter question ${qIdx + 1}...`}
                    value={q.text}
                    onChange={(e) => updateQuestionText(qIdx, e.target.value)}
                  />

                  {/* Customizable options */}
                  <div>
                    <p className="text-xs font-medium text-slate-500 mb-2">
                      Response Options (edit existing or add custom options, 2–8 choices):
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      {q.options.map((opt, optIdx) => (
                        <div
                          key={optIdx}
                          className="flex items-center bg-white border border-slate-300 rounded-xl px-2.5 py-1.5 gap-1.5 shadow-xs focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/15"
                        >
                          <input
                            type="text"
                            required
                            className="bg-transparent text-xs font-semibold text-slate-800 w-24 focus:outline-none"
                            value={opt}
                            onChange={(e) => updateOptionValue(qIdx, optIdx, e.target.value)}
                          />
                          {q.options.length > 2 && (
                            <button
                              type="button"
                              onClick={() => removeOption(qIdx, optIdx)}
                              className="text-slate-400 hover:text-red-600 transition-colors"
                              title="Remove option"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                      {q.options.length < 8 && (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            className="text-xs bg-white border border-dashed border-slate-300 rounded-xl px-3 py-1.5 w-32 focus:outline-none focus:border-blue-500"
                            placeholder="+ Custom option"
                            value={newOptionInputs[qIdx] || ''}
                            onChange={(e) => setNewOptionInputs((prev) => ({ ...prev, [qIdx]: e.target.value }))}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                addCustomOption(qIdx);
                              }
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => addCustomOption(qIdx)}
                            className="text-xs px-3 py-1.5 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 font-semibold transition-colors"
                          >
                            Add
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={addQuestion}
              disabled={form.questions.length >= 10}
              className={BTN_SECONDARY}
            >
              <Plus className="w-4 h-4" />
              Add Question ({form.questions.length}/10)
            </button>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
            <button type="button" onClick={() => setShowBuilder(false)} className={BTN_SECONDARY}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={BTN_PRIMARY}>
              {saving ? 'Saving...' : editingId ? 'Save Survey Changes' : 'Publish Course End Survey'}
            </button>
          </div>
        </form>
      )}

      {/* Search / Filter Bar */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm flex flex-col md:flex-row md:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            className={`${INPUT_CLS} pl-10`}
            placeholder="Search by subject code, course name, survey title, or faculty..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        {isAdminOrDev && (
          <>
            <select
              className={`${INPUT_CLS} md:w-56`}
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
            >
              <option value="">All Departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>{d.code} — {d.name}</option>
              ))}
            </select>
            <select
              className={`${INPUT_CLS} md:w-44`}
              value={semFilter}
              onChange={(e) => setSemFilter(e.target.value)}
            >
              <option value="">All Semesters</option>
              {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                <option key={s} value={s}>Semester {s}</option>
              ))}
            </select>
          </>
        )}
      </div>

      {/* Survey Cards */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-400 text-sm">
          Loading Course End Surveys...
        </div>
      ) : filteredSurveys.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-14 text-center shadow-sm">
          <div className="w-14 h-14 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
            <ClipboardCheck className="w-7 h-7" />
          </div>
          <p className="text-slate-800 font-semibold text-base">No Course End Surveys found</p>
          <p className="text-sm text-slate-400 mt-1">
            {isTeacher && 'Click "Create Course End Survey" above to add 5–10 evaluation questions for your students.'}
            {isAdminOrDev && 'Surveys created by faculty will appear here along with live student feedback analytics.'}
            {isStudent && 'When your subject teachers publish a Course End Survey, it will appear here for you to attend.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredSurveys.map((survey) => {
            const responseRate = survey.eligible_student_count > 0
              ? Math.round((survey.response_count / survey.eligible_student_count) * 100)
              : 0;
            const analyticsOpen = !!expandedAnalytics[survey.id];
            const responsesOpen = !!showResponsesFor[survey.id];
            const surveyResponses = responsesBySurvey[survey.id] || [];
            const isAttending = attendingSurveyId === survey.id;
            const myResp = survey.my_response;

            return (
              <div key={survey.id} className="bg-white rounded-2xl border border-slate-200/90 p-5 sm:p-6 shadow-sm space-y-4">
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                        {survey.subject_code}
                      </span>
                      <span className="text-xs px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 font-medium">
                        {survey.department_code} • Sem {survey.subject_semester} • {survey.target_section === 'ALL' ? 'All Sections' : `Sec ${survey.target_section}`}
                      </span>
                      <span className="text-xs px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-semibold">
                        {survey.questions?.length || 0} Questions
                      </span>
                      <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${
                        survey.is_active ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-slate-200 text-slate-600'
                      }`}>
                        {survey.is_active ? 'Active' : 'Closed'}
                      </span>
                      {isStudent && (
                        <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full inline-flex items-center gap-1 ${
                          myResp ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                        }`}>
                          {myResp ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Clock className="w-3.5 h-3.5" />}
                          {myResp ? 'Attended' : 'Pending'}
                        </span>
                      )}
                    </div>

                    <h3 className="text-lg font-bold text-slate-900">{survey.title}</h3>
                    <p className="text-xs text-slate-500">
                      {survey.subject_name} • Created by <span className="font-medium text-slate-700">{survey.created_by_name}</span>
                    </p>
                    {survey.description && (
                      <p className="text-sm text-slate-600 pt-0.5">{survey.description}</p>
                    )}
                  </div>

                  {/* Role-specific action controls */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {!isStudent && (
                      <div className="text-right mr-2 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200">
                        <p className="text-sm font-bold text-slate-900">
                          {survey.response_count} / {survey.eligible_student_count} Attended
                        </p>
                        <p className="text-[11px] text-slate-500">{responseRate}% response rate</p>
                      </div>
                    )}

                    {(isTeacher || isAdminOrDev) && (
                      <button
                        type="button"
                        onClick={() => setExpandedAnalytics((p) => ({ ...p, [survey.id]: !p[survey.id] }))}
                        className={`${BTN_SECONDARY} text-xs py-2 px-3`}
                      >
                        <BarChart3 className="w-3.5 h-3.5 text-blue-600" />
                        {analyticsOpen ? 'Hide Analytics' : 'View Analytics'}
                      </button>
                    )}

                    {isTeacher && String(survey.created_by) === String(user?.id) && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleToggleActive(survey)}
                          className="p-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 transition-colors"
                          title={survey.is_active ? 'Close Survey' : 'Reopen Survey'}
                        >
                          {survey.is_active ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditBuilder(survey)}
                          className="p-2 rounded-xl border border-slate-200 text-slate-600 hover:text-blue-600 hover:bg-blue-50 transition-colors"
                          title="Edit Survey"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteSurvey(survey)}
                          className="p-2 rounded-xl border border-slate-200 text-slate-600 hover:text-red-600 hover:bg-red-50 transition-colors"
                          title="Delete Survey"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
                    )}

                    {isStudent && !myResp && survey.is_active && (
                      <button
                        type="button"
                        onClick={() => (isAttending ? setAttendingSurveyId(null) : openAttendSurvey(survey))}
                        className={`${BTN_PRIMARY} text-xs py-2 px-4`}
                      >
                        <Send className="w-3.5 h-3.5" />
                        {isAttending ? 'Cancel' : 'Attend Survey'}
                      </button>
                    )}

                    {isStudent && myResp && (
                      <button
                        type="button"
                        onClick={() => setExpandedMyResp((p) => ({ ...p, [survey.id]: !p[survey.id] }))}
                        className={`${BTN_SECONDARY} text-xs py-2 px-3`}
                      >
                        {expandedMyResp[survey.id] ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                        My Response
                      </button>
                    )}
                  </div>
                </div>

                {/* Student Attend Survey Form */}
                {isStudent && isAttending && !myResp && (
                  <form onSubmit={(e) => handleStudentSubmit(e, survey)} className="pt-4 border-t border-slate-200 space-y-4">
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                      <span>Select one rating option for each question below</span>
                      <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700">
                        {Object.keys(studentAnswers).length} / {survey.questions?.length || 0} answered
                      </span>
                    </div>

                    <div className="space-y-3">
                      {(survey.questions || []).map((q, idx) => (
                        <div key={q.id} className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                          <p className="text-sm font-semibold text-slate-900">
                            {idx + 1}. {q.text}
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {(q.options || []).map((opt) => {
                              const chosen = studentAnswers[q.id] === opt;
                              return (
                                <button
                                  type="button"
                                  key={opt}
                                  onClick={() => setStudentAnswers((prev) => ({ ...prev, [q.id]: opt }))}
                                  className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition-all ${
                                    chosen
                                      ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                                      : 'bg-white text-slate-700 border-slate-300 hover:border-blue-400'
                                  }`}
                                >
                                  {opt}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>

                    <div>
                      <label className={LABEL_CLS}>Additional Feedback / Suggestions (Optional)</label>
                      <textarea
                        rows={2}
                        className={INPUT_CLS}
                        placeholder="Share any comments on course delivery, labs, or topics..."
                        value={studentComments}
                        onChange={(e) => setStudentComments(e.target.value)}
                      />
                    </div>

                    <div className="flex justify-end gap-2">
                      <button type="button" onClick={() => setAttendingSurveyId(null)} className={BTN_SECONDARY}>
                        Cancel
                      </button>
                      <button type="submit" disabled={submitting} className={BTN_PRIMARY}>
                        <Send className="w-4 h-4" />
                        {submitting ? 'Submitting...' : 'Submit Course End Survey'}
                      </button>
                    </div>
                  </form>
                )}

                {/* Student Read-only Submitted Response */}
                {isStudent && myResp && expandedMyResp[survey.id] && (
                  <div className="pt-4 border-t border-slate-100 space-y-2.5">
                    <p className="text-xs text-slate-500">
                      Submitted on {new Date(myResp.submitted_at).toLocaleString()}
                    </p>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {(survey.questions || []).map((q, idx) => (
                        <div key={q.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                          <p className="font-medium text-slate-700">{idx + 1}. {q.text}</p>
                          <p className="font-bold text-blue-700 mt-1">
                            Selected: {(myResp.answers || {})[q.id] || '—'}
                          </p>
                        </div>
                      ))}
                    </div>
                    {myResp.comments && (
                      <p className="text-xs text-slate-600 bg-slate-50 p-3 rounded-xl border border-slate-200">
                        <b>Your comment:</b> {myResp.comments}
                      </p>
                    )}
                  </div>
                )}

                {/* Teacher & Admin Analytics Breakdown */}
                {(isTeacher || isAdminOrDev) && analyticsOpen && survey.analytics && (
                  <div className="pt-4 border-t border-slate-200 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-sm font-bold text-slate-800">
                        Question-by-Question Response Breakdown ({survey.analytics.total_responses} responses)
                      </h4>
                      <button
                        type="button"
                        onClick={() => toggleStudentResponses(survey.id)}
                        className="text-xs font-semibold text-blue-600 hover:underline inline-flex items-center gap-1.5"
                      >
                        <Users className="w-3.5 h-3.5" />
                        {responsesOpen ? 'Hide Student Submissions' : 'View Individual Student Submissions'}
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {(survey.analytics.questions || []).map((qStat, idx) => (
                        <div key={qStat.id || idx} className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                          <p className="text-xs font-bold text-slate-800">
                            Q{idx + 1}. {qStat.text}
                          </p>
                          <div className="space-y-2">
                            {(qStat.options || []).map((opt) => (
                              <div key={opt.option} className="space-y-1">
                                <div className="flex items-center justify-between text-xs">
                                  <span className="font-medium text-slate-700">{opt.option}</span>
                                  <span className="font-semibold text-slate-600">
                                    {opt.count} ({opt.percentage}%)
                                  </span>
                                </div>
                                <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                                  <div
                                    className={`h-full rounded-full transition-all ${getOptionBarColor(opt.option)}`}
                                    style={{ width: `${opt.percentage}%` }}
                                  />
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>

                    {responsesOpen && (
                      <div className="pt-2 space-y-2">
                        <h5 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                          Individual Student Responses ({surveyResponses.length})
                        </h5>
                        {surveyResponses.length === 0 ? (
                          <p className="text-xs text-slate-400">No students have submitted responses yet.</p>
                        ) : (
                          <div className="overflow-x-auto border border-slate-200 rounded-xl">
                            <table className="w-full text-xs text-left">
                              <thead className="bg-slate-100 text-slate-600">
                                <tr>
                                  <th className="py-2.5 px-3">USN</th>
                                  <th className="py-2.5 px-3">Student</th>
                                  <th className="py-2.5 px-3">Sec</th>
                                  {(survey.questions || []).map((q, i) => (
                                    <th key={q.id} className="py-2.5 px-3" title={q.text}>Q{i + 1}</th>
                                  ))}
                                  <th className="py-2.5 px-3">Comments</th>
                                  <th className="py-2.5 px-3">Submitted</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100 bg-white">
                                {surveyResponses.map((r) => (
                                  <tr key={r.id} className="hover:bg-slate-50">
                                    <td className="py-2.5 px-3 font-mono font-semibold text-slate-800">{r.student_usn}</td>
                                    <td className="py-2.5 px-3 text-slate-700">{r.student_name}</td>
                                    <td className="py-2.5 px-3">{r.student_section}</td>
                                    {(survey.questions || []).map((q) => (
                                      <td key={q.id} className="py-2.5 px-3 font-medium text-slate-700">
                                        {(r.answers || {})[q.id] || '—'}
                                      </td>
                                    ))}
                                    <td className="py-2.5 px-3 text-slate-500 max-w-xs truncate">{r.comments || '—'}</td>
                                    <td className="py-2.5 px-3 text-slate-400 whitespace-nowrap">
                                      {new Date(r.submitted_at).toLocaleDateString()}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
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
