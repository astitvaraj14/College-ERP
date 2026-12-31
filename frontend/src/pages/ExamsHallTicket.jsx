import { useState, useEffect, useCallback, useRef } from 'react';
import {
  Ticket, CalendarClock, Plus, Trash2, Printer, ShieldCheck,
  AlertTriangle, CheckCircle2, Lock, QrCode, Users, X, Sparkles,
  Paperclip, FileText, Image as ImageIcon, Eye, Download, ExternalLink, Upload, Camera
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { examAPI, subjectAPI, departmentAPI, downloadMediaFile, resolveMediaUrl } from '../api';
import { useRealtimeSync } from '../hooks/useRealtimeSync';
import VerifiedHallTicketCard from '../components/VerifiedHallTicketCard';
import toast from 'react-hot-toast';

const INPUT_CLS =
  'w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 transition-all';
const LABEL_CLS = 'block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1.5';
const BTN_PRIMARY =
  'inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold shadow-sm transition-all disabled:opacity-50';
const BTN_SECONDARY =
  'inline-flex items-center justify-center gap-2 px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-xl text-sm font-medium transition-all';

export default function ExamsHallTicket() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN' || user?.role === 'DEVELOPER';
  const isTeacher = user?.role === 'TEACHER';
  const isStudent = user?.role === 'STUDENT';
  const canManage = isAdmin || isTeacher;

  const [sessions, setSessions] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [subjects, setSubjects] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [seats, setSeats] = useState([]);
  const [hallTicket, setHallTicket] = useState(null);
  const [loading, setLoading] = useState(true);

  // Admin Create Session modal
  const [showCreateSession, setShowCreateSession] = useState(false);
  const [sessForm, setSessForm] = useState({
    title: '', academic_year: '2026-27', department: '', semester: '',
    instructions: 'Bring your College ID Card along with this Hall Ticket. Report to the exam hall 20 minutes prior to commencement.',
    is_published: true,
  });
  const [sessFile, setSessFile] = useState(null);
  const [uploadingTtFile, setUploadingTtFile] = useState(false);
  const [previewAttachment, setPreviewAttachment] = useState(null);

  // Admin Add Timetable form
  const [ttForm, setTtForm] = useState({
    subject: '', exam_date: '', start_time: '09:30 AM', end_time: '12:30 PM', default_room: 'Main Exam Block',
  });

  // Admin Auto Allot Seats form
  const [allotForm, setAllotForm] = useState({
    room_prefix: 'LH-', start_room: 101, seats_per_room: 30, section: 'ALL',
  });

  // Admin / Teacher QR & File Verify + Student Hall Ticket upload state
  const [verifyInput, setVerifyInput] = useState('');
  const [verifyUsn, setVerifyUsn] = useState('');
  const [verifyFile, setVerifyFile] = useState(null);
  const [verifyingFile, setVerifyingFile] = useState(false);
  const [uploadingStudentHt, setUploadingStudentHt] = useState(false);
  const [verifyResult, setVerifyResult] = useState(null);
  const [previewTicket, setPreviewTicket] = useState(null);
  const [cameraActive, setCameraActive] = useState(false);
  const videoRef = useRef(null);
  const streamRef = useRef(null);

  const loadSessions = useCallback(() => {
    examAPI.list()
      .then((r) => {
        const list = r.data.results || r.data || [];
        setSessions(list);
        setSelectedId((prev) => (prev && list.some((x) => x.id === prev) ? prev : list[0]?.id || ''));
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadSessions();
    if (canManage) {
      subjectAPI.list(isTeacher ? { scope: 'department' } : undefined).then((r) => setSubjects(r.data.results || r.data || [])).catch(() => {});
      departmentAPI.list().then((r) => setDepartments(r.data.results || r.data || [])).catch(() => {});
    }
  }, [canManage, isTeacher, loadSessions]);

  const loadSelectedDetails = useCallback(() => {
    if (!selectedId) {
      setHallTicket(null);
      setSeats([]);
      return;
    }
    if (isStudent) {
      examAPI.hallTicket(selectedId).then((r) => setHallTicket(r.data)).catch(() => setHallTicket(null));
    } else {
      examAPI.seats(selectedId).then((r) => setSeats(r.data || [])).catch(() => {});
    }
  }, [selectedId, isStudent]);

  useRealtimeSync(() => {
    loadSessions();
    loadSelectedDetails();
  }, [selectedId, isStudent], { intervalMs: 5000 });

  useEffect(() => {
    loadSelectedDetails();
  }, [loadSelectedDetails]);

  const currentSession = sessions.find((s) => s.id === selectedId);

  const validateTtFile = (picked) => {
    if (!picked) return false;
    const lower = picked.name.toLowerCase();
    if (!['.pdf', '.jpg', '.jpeg', '.png', '.webp'].some((ext) => lower.endsWith(ext))) {
      toast.error('Only PDF, JPG, JPEG, PNG, or WEBP timetable files are allowed');
      return false;
    }
    if (picked.size > 10 * 1024 * 1024) {
      toast.error('Timetable file must be 10 MB or smaller');
      return false;
    }
    return true;
  };

  const handleCreateSession = async (e) => {
    e.preventDefault();
    try {
      const fd = new FormData();
      fd.append('title', sessForm.title.trim());
      fd.append('academic_year', sessForm.academic_year.trim());
      fd.append('instructions', sessForm.instructions.trim());
      fd.append('is_published', sessForm.is_published ? 'true' : 'false');
      if (sessForm.department) fd.append('department', String(sessForm.department));
      if (sessForm.semester) fd.append('semester', String(sessForm.semester));
      if (sessFile) fd.append('timetable_attachment', sessFile);

      const res = await examAPI.create(fd);
      toast.success('Exam Session created');
      setShowCreateSession(false);
      setSessFile(null);
      setSelectedId(res.data.id);
      loadSessions();
    } catch (err) {
      const data = err.response?.data;
      toast.error(typeof data === 'object' ? Object.values(data).flat().join(', ') : 'Failed to create exam session');
    }
  };

  const handleUploadTimetableFile = async (e) => {
    const picked = e.target.files?.[0];
    e.target.value = '';
    if (!picked || !selectedId || !validateTtFile(picked)) return;
    setUploadingTtFile(true);
    try {
      const fd = new FormData();
      fd.append('timetable_attachment', picked);
      await examAPI.update(selectedId, fd);
      toast.success('Exam Timetable file uploaded');
      loadSessions();
      loadSelectedDetails();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to upload timetable file');
    } finally {
      setUploadingTtFile(false);
    }
  };

  const handleRemoveTimetableFile = async () => {
    if (!selectedId || !window.confirm('Remove the uploaded Exam Timetable PDF/JPG?')) return;
    try {
      await examAPI.update(selectedId, { timetable_attachment: null });
      toast.success('Timetable file removed');
      loadSessions();
      loadSelectedDetails();
    } catch {
      toast.error('Could not remove timetable file');
    }
  };

  const handleVerifyFileUpload = async (e) => {
    e.preventDefault();
    if (!verifyFile) {
      toast.error('Select a PDF or JPG Hall Ticket file to verify');
      return;
    }
    setVerifyingFile(true);
    try {
      // If browser supports native BarcodeDetector (Chrome on macOS/Android), scan QR from JPG/PNG directly
      if (verifyFile.type?.startsWith('image/') && typeof window !== 'undefined' && 'BarcodeDetector' in window) {
        try {
          const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
          const bitmap = await createImageBitmap(verifyFile);
          const codes = await detector.detect(bitmap);
          bitmap.close?.();
          const detected = codes?.find((c) => c.rawValue)?.rawValue;
          if (detected) {
            const verRes = await examAPI.verifyToken(detected);
            setVerifyResult({
              ...verRes.data,
              match_source: 'QR Code Image Scan',
              file_name: verifyFile.name,
            });
            toast.success(verRes.data.valid ? 'QR scanned & Hall Ticket verified' : 'QR scanned with cutoff issues');
            return;
          }
        } catch {
          // Fall back cleanly to server-side file + USN verification
        }
      }

      const fd = new FormData();
      fd.append('file', verifyFile);
      if (verifyUsn.trim()) fd.append('usn', verifyUsn.trim().toUpperCase());
      if (selectedId) fd.append('session_id', selectedId);
      const res = await examAPI.verifyFile(fd);
      setVerifyResult(res.data);
      toast.success(res.data.valid ? 'Hall Ticket verified successfully' : 'Verification completed with issues');
    } catch (err) {
      const data = err.response?.data;
      setVerifyResult({ valid: false, ...(data || {}), error: data?.error || 'Verification failed' });
    } finally {
      setVerifyingFile(false);
    }
  };

  const handleStudentUploadHallTicket = async (e) => {
    const picked = e.target.files?.[0];
    e.target.value = '';
    if (!picked || !selectedId || !validateTtFile(picked)) return;
    setUploadingStudentHt(true);
    try {
      const fd = new FormData();
      fd.append('file', picked);
      await examAPI.uploadHallTicket(selectedId, fd);
      toast.success('Hall Ticket uploaded for verification');
      loadSelectedDetails();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to upload Hall Ticket');
    } finally {
      setUploadingStudentHt(false);
    }
  };

  const handleReviewUploadedTicket = async (seatId, actionType) => {
    let remarks = '';
    if (actionType === 'REJECT') {
      remarks = window.prompt('Reason for rejecting this Hall Ticket (optional):') || '';
    }
    try {
      await examAPI.verifyUploadedTicket(selectedId, {
        seat_id: seatId,
        action: actionType,
        remarks,
      });
      toast.success(actionType === 'VERIFY' ? 'Hall Ticket marked Verified' : 'Hall Ticket rejected');
      loadSelectedDetails();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Could not update verification status');
    }
  };

  const handleAddTimetable = async (e) => {
    e.preventDefault();
    if (!selectedId) return;
    try {
      await examAPI.addTimetable(selectedId, ttForm);
      toast.success('Exam timetable slot saved');
      setTtForm({ subject: '', exam_date: '', start_time: '09:30 AM', end_time: '12:30 PM', default_room: 'Main Exam Block' });
      loadSessions();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to add timetable entry');
    }
  };

  const handleDeleteTimetable = async (entryId) => {
    try {
      await examAPI.deleteTimetable(selectedId, entryId);
      toast.success('Removed timetable entry');
      loadSessions();
    } catch {
      toast.error('Failed to remove entry');
    }
  };

  const handleAutoAllot = async (e) => {
    e.preventDefault();
    try {
      const res = await examAPI.autoAllotSeats(selectedId, allotForm);
      toast.success(`Allotted rooms & seats to ${res.data.allotted_count} student(s)`);
      loadSelectedDetails();
      loadSessions();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Seat allotment failed');
    }
  };

  const handleVerifyQR = async (e) => {
    e.preventDefault();
    if (!verifyInput.trim()) return;
    try {
      const res = await examAPI.verifyToken(verifyInput.trim());
      setVerifyResult(res.data);
    } catch (err) {
      setVerifyResult({ valid: false, error: err.response?.data?.error || 'Invalid Hall Ticket token' });
    }
  };

  const stopCameraScanner = useCallback(() => {
    setCameraActive(false);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  useEffect(() => stopCameraScanner, [stopCameraScanner]);

  const startCameraScanner = async () => {
    if (!navigator.mediaDevices?.getUserMedia || !('BarcodeDetector' in window)) {
      toast.error('Live camera QR scanning requires Chrome/Android with BarcodeDetector; use JPG/PDF upload or paste QR URL/token.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(async () => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
        const poll = async () => {
          if (!streamRef.current || !videoRef.current) return;
          try {
            const codes = await detector.detect(videoRef.current);
            const raw = codes?.find((c) => c.rawValue)?.rawValue;
            if (raw) {
              stopCameraScanner();
              setVerifyInput(raw);
              const res = await examAPI.verifyToken(raw);
              setVerifyResult({ ...res.data, match_source: 'Live Camera QR Scan' });
              toast.success(res.data.valid ? 'Hall Ticket QR verified!' : 'QR scanned — cutoff issues found');
              return;
            }
          } catch {
            // continue polling frames
          }
          if (streamRef.current) requestAnimationFrame(poll);
        };
        requestAnimationFrame(poll);
      }, 150);
    } catch {
      toast.error('Camera permission denied or unavailable.');
      stopCameraScanner();
    }
  };

  const handleGenerateStudentHallTicket = async (studentId) => {
    if (!selectedId) return;
    try {
      const res = await examAPI.hallTicket(selectedId, { student_id: studentId });
      setPreviewTicket(res.data);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to generate Hall Ticket');
    }
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4 no-print">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0 ring-4 ring-blue-50/70">
            <Ticket size={22} />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-slate-900">SEE Exam Timetable &amp; Hall Ticket</h1>
            <p className="text-sm text-slate-500 mt-0.5">
              {canManage && 'Publish exam timetables, allot rooms/seats, generate student Hall Tickets, and verify QR tokens.'}
              {isStudent && 'View your SEE timetable and download your QR-verified DBIT Hall Ticket once eligibility cutoffs are cleared.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {sessions.length > 0 && (
            <select
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              className="px-3.5 py-2 bg-white border border-slate-300 rounded-xl text-sm font-semibold text-slate-800"
            >
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>{s.title} ({s.academic_year})</option>
              ))}
            </select>
          )}
          {canManage && (
            <button onClick={() => setShowCreateSession((v) => !v)} className={BTN_PRIMARY}>
              <Plus size={16} /> New Exam Session
            </button>
          )}
        </div>
      </div>

      {/* Admin / Teacher Create Session Form */}
      {canManage && showCreateSession && (
        <form onSubmit={handleCreateSession} className="bg-white rounded-2xl border-2 border-blue-200 shadow-md p-6 space-y-4 no-print">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Sparkles size={18} className="text-blue-600" /> Create SEE Exam Session
            </h2>
            <button type="button" onClick={() => setShowCreateSession(false)}><X size={20} /></button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="sm:col-span-2">
              <label className={LABEL_CLS}>Session Title *</label>
              <input
                required
                className={INPUT_CLS}
                placeholder="e.g., ODD Semester End Examinations 2026"
                value={sessForm.title}
                onChange={(e) => setSessForm({ ...sessForm, title: e.target.value })}
              />
            </div>
            <div>
              <label className={LABEL_CLS}>Academic Year</label>
              <input
                required
                className={INPUT_CLS}
                value={sessForm.academic_year}
                onChange={(e) => setSessForm({ ...sessForm, academic_year: e.target.value })}
              />
            </div>
            <div>
              <label className={LABEL_CLS}>Department (Optional)</label>
              <select
                className={INPUT_CLS}
                value={sessForm.department}
                onChange={(e) => setSessForm({ ...sessForm, department: e.target.value })}
              >
                <option value="">All Departments</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.code}</option>)}
              </select>
            </div>
            <div>
              <label className={LABEL_CLS}>Semester (Optional)</label>
              <select
                className={INPUT_CLS}
                value={sessForm.semester}
                onChange={(e) => setSessForm({ ...sessForm, semester: e.target.value })}
              >
                <option value="">All Semesters</option>
                {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => <option key={s} value={s}>Sem {s}</option>)}
              </select>
            </div>
            <div className="sm:col-span-3">
              <label className={LABEL_CLS}>Exam Hall Instructions</label>
              <input
                className={INPUT_CLS}
                value={sessForm.instructions}
                onChange={(e) => setSessForm({ ...sessForm, instructions: e.target.value })}
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-4 p-3.5 rounded-xl bg-slate-50 border border-dashed border-slate-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <label className="flex items-center gap-3 cursor-pointer text-sm text-slate-700">
                <div className="w-9 h-9 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-blue-600 shrink-0">
                  <Paperclip size={18} />
                </div>
                <div>
                  <p className="font-semibold text-slate-800">
                    {sessFile ? sessFile.name : 'Upload Official Exam Timetable as PDF or JPG/PNG (Optional)'}
                  </p>
                  <p className="text-xs text-slate-500">
                    {sessFile ? `${(sessFile.size / 1024).toFixed(1)} KB • Ready to upload` : 'Supports .pdf, .jpg, .jpeg, .png, .webp up to 10 MB'}
                  </p>
                </div>
                <input
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/*"
                  onChange={(e) => {
                    const picked = e.target.files?.[0];
                    if (picked && validateTtFile(picked)) setSessFile(picked);
                    else { e.target.value = ''; setSessFile(null); }
                  }}
                  className="hidden"
                />
              </label>
              {sessFile && (
                <button type="button" onClick={() => setSessFile(null)} className="text-xs text-red-600 hover:underline font-medium">
                  Remove File
                </button>
              )}
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowCreateSession(false)} className={BTN_SECONDARY}>Cancel</button>
            <button type="submit" className={BTN_PRIMARY}>Create Exam Session</button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-400">Loading exam schedule...</div>
      ) : !currentSession ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-14 text-center">
          <CalendarClock size={40} className="text-slate-300 mx-auto mb-3" />
          <p className="font-semibold text-slate-800">No Exam Sessions published yet</p>
          <p className="text-xs text-slate-400 mt-1">
            {canManage ? 'Click "New Exam Session" above to publish SEE timetables and Hall Tickets.' : 'Your Exam Coordinator has not published an SEE session yet.'}
          </p>
        </div>
      ) : (
        <>
          {/* ADMIN & TEACHER VIEW */}
          {!isStudent && (
            <div className="space-y-6 no-print">
              {/* Exam Timetable Manager */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <CalendarClock size={18} className="text-blue-600" /> Exam Timetable — {currentSession.title}
                  </h2>
                  {(isAdmin || (isTeacher && String(currentSession.created_by) === String(user?.id))) && (
                    <div className="flex items-center gap-2">
                      <label className={`${BTN_SECONDARY} text-xs cursor-pointer`}>
                        <Upload size={14} className="text-blue-600" />
                        {uploadingTtFile ? 'Uploading...' : currentSession.timetable_attachment_url ? 'Replace PDF / JPG' : 'Upload PDF / JPG Timetable'}
                        <input
                          type="file"
                          accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/*"
                          onChange={handleUploadTimetableFile}
                          disabled={uploadingTtFile}
                          className="hidden"
                        />
                      </label>
                      {currentSession.timetable_attachment_url && (
                        <button
                          type="button"
                          onClick={handleRemoveTimetableFile}
                          className="text-xs px-2.5 py-2 rounded-xl border border-red-200 text-red-600 hover:bg-red-50 font-medium"
                        >
                          Remove File
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {currentSession.timetable_attachment_url && (
                  <div className="p-4 rounded-xl bg-blue-50/60 border border-blue-200 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {currentSession.timetable_attachment_type === 'IMAGE' ? (
                        <img
                          src={resolveMediaUrl(currentSession.timetable_attachment_url)}
                          alt={currentSession.timetable_attachment_name || 'Exam Timetable'}
                          onClick={() => setPreviewAttachment({
                            title: `${currentSession.title} — Timetable`,
                            url: currentSession.timetable_attachment_url,
                            name: currentSession.timetable_attachment_name,
                            type: currentSession.timetable_attachment_type,
                          })}
                          className="w-16 h-12 object-cover rounded-lg border border-slate-300 cursor-pointer bg-white"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-lg bg-red-100 text-red-600 flex items-center justify-center shrink-0">
                          <FileText size={20} />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-800 truncate">
                          {currentSession.timetable_attachment_name || 'Official Exam Timetable'}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Uploaded {currentSession.timetable_attachment_type === 'IMAGE' ? 'Image (JPG/PNG)' : 'PDF'} Timetable
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPreviewAttachment({
                          title: `${currentSession.title} — Timetable`,
                          url: currentSession.timetable_attachment_url,
                          name: currentSession.timetable_attachment_name,
                          type: currentSession.timetable_attachment_type,
                        })}
                        className={`${BTN_SECONDARY} text-xs py-1.5 px-3`}
                      >
                        <Eye size={13} /> Preview
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadMediaFile(currentSession.timetable_attachment_url, currentSession.timetable_attachment_name || 'exam_timetable').catch((e) => toast.error(e.message || 'Download failed'))}
                        className={`${BTN_PRIMARY} text-xs py-1.5 px-3`}
                      >
                        <Download size={13} /> Download
                      </button>
                    </div>
                  </div>
                )}

                {(isAdmin || (isTeacher && String(currentSession.created_by) === String(user?.id))) && (
                  <form onSubmit={handleAddTimetable} className="grid grid-cols-1 sm:grid-cols-6 gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="sm:col-span-2">
                      <label className={LABEL_CLS}>Subject *</label>
                      <select
                        required
                        className={INPUT_CLS}
                        value={ttForm.subject}
                        onChange={(e) => setTtForm({ ...ttForm, subject: e.target.value })}
                      >
                        <option value="">Select Subject</option>
                        {subjects.map((s) => <option key={s.id} value={s.id}>{s.code} – {s.name} (Sem {s.semester})</option>)}
                      </select>
                    </div>
                    <div>
                      <label className={LABEL_CLS}>Exam Date *</label>
                      <input type="date" required className={INPUT_CLS} value={ttForm.exam_date} onChange={(e) => setTtForm({ ...ttForm, exam_date: e.target.value })} />
                    </div>
                    <div>
                      <label className={LABEL_CLS}>Start Time</label>
                      <input className={INPUT_CLS} value={ttForm.start_time} onChange={(e) => setTtForm({ ...ttForm, start_time: e.target.value })} />
                    </div>
                    <div>
                      <label className={LABEL_CLS}>Default Room</label>
                      <input className={INPUT_CLS} value={ttForm.default_room} onChange={(e) => setTtForm({ ...ttForm, default_room: e.target.value })} />
                    </div>
                    <div className="flex items-end">
                      <button type="submit" className={`${BTN_PRIMARY} w-full`}>
                        <Plus size={15} /> Add Slot
                      </button>
                    </div>
                  </form>
                )}

                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 border-b text-slate-600 uppercase">
                      <tr>
                        <th className="py-2.5 px-3">Date</th>
                        <th className="py-2.5 px-3">Time</th>
                        <th className="py-2.5 px-3">Code</th>
                        <th className="py-2.5 px-3">Subject</th>
                        <th className="py-2.5 px-3">Dept / Sem</th>
                        <th className="py-2.5 px-3">Default Room</th>
                        {(isAdmin || (isTeacher && String(currentSession.created_by) === String(user?.id))) && <th className="py-2.5 px-3 text-right">Action</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(currentSession.timetable || []).length === 0 ? (
                        <tr><td colSpan={7} className="py-6 text-center text-slate-400">No timetable slots added yet.</td></tr>
                      ) : currentSession.timetable.map((t) => (
                        <tr key={t.id} className="hover:bg-slate-50">
                          <td className="py-2.5 px-3 font-semibold text-slate-800">{t.exam_date}</td>
                          <td className="py-2.5 px-3 text-slate-600">{t.start_time} – {t.end_time}</td>
                          <td className="py-2.5 px-3 font-mono font-bold text-blue-700">{t.subject_code}</td>
                          <td className="py-2.5 px-3 text-slate-800">{t.subject_name}</td>
                          <td className="py-2.5 px-3 text-slate-500">{t.department_code} • Sem {t.subject_semester}</td>
                          <td className="py-2.5 px-3 text-slate-600">{t.default_room || '—'}</td>
                          {(isAdmin || (isTeacher && String(currentSession.created_by) === String(user?.id))) && (
                            <td className="py-2.5 px-3 text-right">
                              <button onClick={() => handleDeleteTimetable(t.id)} className="text-red-500 hover:text-red-700 p-1">
                                <Trash2 size={14} />
                              </button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Room & Seat Allotment + QR Verification */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-sm space-y-4">
                  <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <Users size={18} className="text-blue-600" /> Room &amp; Seat Allotment ({seats.length})
                  </h2>
                  {(isAdmin || (isTeacher && String(currentSession.created_by) === String(user?.id))) && (
                    <form onSubmit={handleAutoAllot} className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                      <div>
                        <label className={LABEL_CLS}>Room Prefix</label>
                        <input className={INPUT_CLS} value={allotForm.room_prefix} onChange={(e) => setAllotForm({ ...allotForm, room_prefix: e.target.value })} />
                      </div>
                      <div>
                        <label className={LABEL_CLS}>Start Room #</label>
                        <input type="number" className={INPUT_CLS} value={allotForm.start_room} onChange={(e) => setAllotForm({ ...allotForm, start_room: Number(e.target.value) })} />
                      </div>
                      <div>
                        <label className={LABEL_CLS}>Seats / Room</label>
                        <input type="number" min={1} className={INPUT_CLS} value={allotForm.seats_per_room} onChange={(e) => setAllotForm({ ...allotForm, seats_per_room: Number(e.target.value) })} />
                      </div>
                      <div className="flex items-end">
                        <button type="submit" className={`${BTN_PRIMARY} w-full text-xs`}>Auto-Allot Seats</button>
                      </div>
                    </form>
                  )}

                  <div className="max-h-64 overflow-y-auto border border-slate-200 rounded-xl">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 border-b text-slate-500 uppercase">
                        <tr>
                          <th className="py-2 px-3">USN</th>
                          <th className="py-2 px-3">Student</th>
                          <th className="py-2 px-3">Room / Seat</th>
                          <th className="py-2 px-3">Uploaded File</th>
                          <th className="py-2 px-3 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {seats.length === 0 ? (
                          <tr><td colSpan={5} className="py-5 text-center text-slate-400">No seats allotted yet.</td></tr>
                        ) : seats.map((s) => (
                          <tr key={s.id}>
                            <td className="py-2 px-3 font-mono font-semibold text-blue-700">{s.student_usn}</td>
                            <td className="py-2 px-3 text-slate-800">{s.student_name}</td>
                            <td className="py-2 px-3 font-semibold">{s.room_number} / <span className="font-mono">{s.seat_number}</span></td>
                            <td className="py-2 px-3">
                              {s.uploaded_hall_ticket_url ? (
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <button
                                    type="button"
                                    onClick={() => setPreviewAttachment({
                                      title: `Uploaded Hall Ticket — ${s.student_usn} (${s.student_name})`,
                                      url: s.uploaded_hall_ticket_url,
                                      name: s.uploaded_hall_ticket_name,
                                      type: s.uploaded_hall_ticket_type,
                                      seatId: s.id,
                                      verificationStatus: s.verification_status,
                                    })}
                                    className="text-blue-600 hover:underline font-medium inline-flex items-center gap-1"
                                  >
                                    <Eye size={12} /> {s.uploaded_hall_ticket_type || 'File'}
                                  </button>
                                  <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                                    s.verification_status === 'VERIFIED' ? 'bg-emerald-100 text-emerald-700' :
                                    s.verification_status === 'REJECTED' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-800'
                                  }`}>
                                    {s.verification_status}
                                  </span>
                                </div>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>
                            <td className="py-2 px-3 text-right">
                              <div className="inline-flex items-center gap-2">
                                {s.uploaded_hall_ticket_url && s.verification_status !== 'VERIFIED' && (
                                  <button
                                    type="button"
                                    onClick={() => handleReviewUploadedTicket(s.id, 'VERIFY')}
                                    className="text-emerald-600 hover:underline font-semibold"
                                  >
                                    Verify
                                  </button>
                                )}
                                {s.uploaded_hall_ticket_url && s.verification_status !== 'REJECTED' && (
                                  <button
                                    type="button"
                                    onClick={() => handleReviewUploadedTicket(s.id, 'REJECT')}
                                    className="text-red-600 hover:underline font-semibold"
                                  >
                                    Reject
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleGenerateStudentHallTicket(s.student)}
                                  className="text-blue-600 hover:underline font-semibold"
                                >
                                  Generate
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Invigilator QR & File Verifier */}
                <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-sm space-y-4">
                  <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <QrCode size={18} className="text-blue-600" /> Verify Hall Ticket (QR Token or PDF / JPG Upload)
                  </h2>
                  <form onSubmit={handleVerifyQR} className="flex flex-wrap gap-2">
                    <input
                      className={`${INPUT_CLS} flex-1 min-w-48`}
                      placeholder="Paste QR link, DBIT|HT|... or UUID token..."
                      value={verifyInput}
                      onChange={(e) => setVerifyInput(e.target.value)}
                    />
                    <button type="submit" className={BTN_PRIMARY}>Verify</button>
                    <button
                      type="button"
                      onClick={cameraActive ? stopCameraScanner : startCameraScanner}
                      className={BTN_SECONDARY}
                      title="Scan QR with Camera"
                    >
                      <Camera size={15} className="text-blue-600" />
                      {cameraActive ? 'Stop Camera' : 'Scan QR'}
                    </button>
                  </form>

                  {cameraActive && (
                    <div className="rounded-xl overflow-hidden border-2 border-blue-500 bg-black relative">
                      <video ref={videoRef} playsInline muted className="w-full max-h-64 object-cover" />
                      <span className="absolute bottom-2 left-2 text-[11px] font-semibold bg-black/70 text-white px-2.5 py-1 rounded-full">
                        Point camera at Hall Ticket QR code...
                      </span>
                    </div>
                  )}

                  <form onSubmit={handleVerifyFileUpload} className="p-3.5 rounded-xl bg-slate-50 border border-dashed border-slate-300 space-y-3">
                    <p className="text-xs font-bold uppercase tracking-wide text-slate-600 flex items-center gap-1.5">
                      <Upload size={14} className="text-blue-600" /> Upload JPG or PDF Hall Ticket to Verify
                    </p>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <label className="flex-1 px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-700 cursor-pointer flex items-center gap-2 truncate">
                        <Paperclip size={14} className="text-blue-600 shrink-0" />
                        <span className="truncate">{verifyFile ? verifyFile.name : 'Choose PDF or JPG Hall Ticket...'}</span>
                        <input
                          type="file"
                          accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/*"
                          onChange={(e) => {
                            const picked = e.target.files?.[0];
                            if (picked && validateTtFile(picked)) setVerifyFile(picked);
                            else { e.target.value = ''; setVerifyFile(null); }
                          }}
                          className="hidden"
                        />
                      </label>
                      <input
                        type="text"
                        className="sm:w-36 px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-800 placeholder:text-slate-400"
                        placeholder="USN (for JPG)"
                        value={verifyUsn}
                        onChange={(e) => setVerifyUsn(e.target.value)}
                      />
                      <button type="submit" disabled={verifyingFile || !verifyFile} className={`${BTN_PRIMARY} text-xs py-2 px-3`}>
                        {verifyingFile ? 'Verifying...' : 'Verify File'}
                      </button>
                    </div>
                  </form>

                  {verifyResult && <VerifiedHallTicketCard result={verifyResult} />}
                </div>
              </div>
            </div>
          )}

          {/* STUDENT HALL TICKET & ELIGIBILITY VIEW */}
          {isStudent && hallTicket && (
            <div className="space-y-5">
              {/* Official Uploaded Exam Timetable (PDF / JPG) visible to Students regardless of eligibility */}
              {(hallTicket.session?.timetable_attachment_url || currentSession?.timetable_attachment_url) && (() => {
                const ttUrl = hallTicket.session?.timetable_attachment_url || currentSession.timetable_attachment_url;
                const ttName = hallTicket.session?.timetable_attachment_name || currentSession.timetable_attachment_name;
                const ttType = hallTicket.session?.timetable_attachment_type || currentSession.timetable_attachment_type;
                return (
                <div className="bg-white rounded-2xl border border-blue-200 p-4 shadow-sm flex flex-wrap items-center justify-between gap-3 no-print">
                  <div className="flex items-center gap-3 min-w-0">
                    {ttType === 'IMAGE' ? (
                      <img
                        src={resolveMediaUrl(ttUrl)}
                        alt={ttName || 'Exam Timetable'}
                        onClick={() => setPreviewAttachment({
                          title: `${hallTicket.session.title} — Official Timetable`,
                          url: ttUrl, name: ttName, type: ttType,
                        })}
                        className="w-16 h-12 object-cover rounded-lg border border-slate-300 cursor-pointer bg-white shrink-0"
                      />
                    ) : (
                      <FileText size={20} className="text-red-600 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900">
                        Official Exam Timetable ({ttType === 'IMAGE' ? 'JPG/Image' : 'PDF'})
                      </p>
                      <p className="text-xs text-slate-500 truncate">{ttName}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPreviewAttachment({
                        title: `${hallTicket.session.title} — Official Timetable`,
                        url: ttUrl, name: ttName, type: ttType,
                      })}
                      className={`${BTN_SECONDARY} text-xs py-1.5 px-3`}
                    >
                      <Eye size={13} /> Preview Timetable
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadMediaFile(ttUrl, ttName || 'exam_timetable').catch((e) => toast.error(e.message || 'Download failed'))}
                      className={`${BTN_PRIMARY} text-xs py-1.5 px-3`}
                    >
                      <Download size={13} /> Download
                    </button>
                  </div>
                </div>
                );
              })()}

              {/* Student Upload JPG/PDF Hall Ticket for Verification */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4 no-print">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-sm font-bold text-slate-900">Upload Hall Ticket (JPG or PDF) for Verification</h3>
                    {hallTicket.verification_status && hallTicket.verification_status !== 'NOT_UPLOADED' && (
                      <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                        hallTicket.verification_status === 'VERIFIED' ? 'bg-emerald-100 text-emerald-800' :
                        hallTicket.verification_status === 'REJECTED' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-800'
                      }`}>
                        {hallTicket.verification_status === 'VERIFIED' ? `Verified by ${hallTicket.verified_by_name}` :
                         hallTicket.verification_status === 'REJECTED' ? 'Rejected' : 'Pending Verification'}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500">
                    {hallTicket.uploaded_hall_ticket_url
                      ? `Uploaded: ${hallTicket.uploaded_hall_ticket_name}`
                      : 'Upload a scanned JPG or PDF copy of your Hall Ticket for Teacher/Exam Cell verification.'}
                    {hallTicket.verification_remarks ? ` • Note: "${hallTicket.verification_remarks}"` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {hallTicket.uploaded_hall_ticket_url && (
                    <button
                      type="button"
                      onClick={() => setPreviewAttachment({
                        title: `My Uploaded Hall Ticket (${hallTicket.student?.usn})`,
                        url: hallTicket.uploaded_hall_ticket_url,
                        name: hallTicket.uploaded_hall_ticket_name,
                        type: hallTicket.uploaded_hall_ticket_type,
                      })}
                      className={`${BTN_SECONDARY} text-xs py-2 px-3`}
                    >
                      <Eye size={13} /> Preview
                    </button>
                  )}
                  <label className={`${BTN_PRIMARY} text-xs py-2 px-3.5 cursor-pointer`}>
                    <Upload size={14} />
                    {uploadingStudentHt ? 'Uploading...' : hallTicket.uploaded_hall_ticket_url ? 'Re-upload PDF / JPG' : 'Upload PDF / JPG'}
                    <input
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/*"
                      onChange={handleStudentUploadHallTicket}
                      disabled={uploadingStudentHt}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              {/* Eligibility Status Banner */}
              {!hallTicket.eligible ? (
                <div className="bg-red-50 border-2 border-red-200 rounded-2xl p-6 space-y-4">
                  <div className="flex items-start gap-3">
                    <div className="w-11 h-11 rounded-xl bg-red-100 text-red-600 flex items-center justify-center shrink-0">
                      <Lock size={22} />
                    </div>
                    <div>
                      <h2 className="text-lg font-bold text-red-900">Hall Ticket Locked — Eligibility Cutoffs Not Met</h2>
                      <p className="text-sm text-red-700 mt-0.5">
                        {hallTicket.blocked_reason} (Required: Attendance ≥ {hallTicket.min_attendance_threshold}%, CIE ≥ {hallTicket.min_cie_threshold}%)
                      </p>
                    </div>
                  </div>
                  {hallTicket.subject_checks?.length > 0 && (
                    <div className="overflow-x-auto bg-white rounded-xl border border-red-200">
                      <table className="w-full text-xs text-left">
                        <thead className="bg-red-50 text-red-800 uppercase">
                          <tr>
                            <th className="py-2.5 px-3">Subject</th>
                            <th className="py-2.5 px-3">Exam Date</th>
                            <th className="py-2.5 px-3">Attendance %</th>
                            <th className="py-2.5 px-3">CIE %</th>
                            <th className="py-2.5 px-3">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {hallTicket.subject_checks.map((s) => (
                            <tr key={s.entry_id}>
                              <td className="py-2.5 px-3 font-semibold text-slate-800">{s.subject_code} – {s.subject_name}</td>
                              <td className="py-2.5 px-3 text-slate-600">{s.exam_date} ({s.start_time})</td>
                              <td className={`py-2.5 px-3 font-bold ${s.attendance_ok ? 'text-emerald-700' : 'text-red-600'}`}>
                                {s.attendance_pct}%
                              </td>
                              <td className={`py-2.5 px-3 font-bold ${s.cie_ok ? 'text-emerald-700' : 'text-red-600'}`}>
                                {s.cie_pct}% ({s.cie_score}/{s.cie_max})
                              </td>
                              <td className="py-2.5 px-3 font-bold">
                                {s.subject_eligible ? (
                                  <span className="text-emerald-700">Cleared</span>
                                ) : (
                                  <span className="text-red-600">Blocked</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between bg-emerald-50 border border-emerald-200 rounded-2xl p-4 no-print">
                    <div className="flex items-center gap-2.5 text-emerald-900 text-sm font-semibold">
                      <ShieldCheck size={20} className="text-emerald-600" />
                      All Attendance (≥ {hallTicket.min_attendance_threshold}%) &amp; CIE (≥ {hallTicket.min_cie_threshold}%) cutoffs cleared! Your Hall Ticket is unlocked.
                    </div>
                    <button onClick={() => window.print()} className={BTN_PRIMARY}>
                      <Printer size={16} /> Print / Save Hall Ticket
                    </button>
                  </div>

                  {/* PRINTABLE DBIT HALL TICKET */}
                  <div className="bg-white rounded-2xl border-2 border-slate-800 p-6 sm:p-8 shadow-md space-y-6">
                    {/* College Header */}
                    <div className="flex flex-col sm:flex-row items-center justify-between gap-4 border-b-2 border-slate-200 pb-5">
                      <div className="flex items-center gap-4">
                        <img src="/dbit-logo.png" alt="DBIT Logo" className="w-16 h-16 object-contain rounded-xl border border-slate-200 p-1 bg-white" />
                        <div>
                          <p className="text-xs font-bold uppercase tracking-widest text-blue-800">Don Bosco Institute of Technology • Autonomous</p>
                          <h2 className="text-xl font-extrabold text-slate-900 mt-0.5">ADMISSION TICKET / HALL TICKET</h2>
                          <p className="text-sm font-semibold text-slate-600">
                            {hallTicket.session.title} ({hallTicket.session.academic_year})
                          </p>
                        </div>
                      </div>
                      {hallTicket.qr_svg && (
                        <div className="flex flex-col items-center p-2 rounded-xl border border-slate-200 bg-white">
                          <div dangerouslySetInnerHTML={{ __html: hallTicket.qr_svg }} className="w-32 h-32 [&>svg]:w-full [&>svg]:h-full bg-white" />
                          <span className="text-[10px] font-mono text-slate-500 mt-1">QR VERIFIED</span>
                        </div>
                      )}
                    </div>

                    {/* Student & Seat Details */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs">
                      <div>
                        <p className="text-slate-500 uppercase font-semibold">Student Name</p>
                        <p className="text-sm font-bold text-slate-900 mt-0.5">{hallTicket.student.full_name}</p>
                      </div>
                      <div>
                        <p className="text-slate-500 uppercase font-semibold">USN</p>
                        <p className="text-sm font-mono font-bold text-blue-700 mt-0.5">{hallTicket.student.usn}</p>
                      </div>
                      <div>
                        <p className="text-slate-500 uppercase font-semibold">Dept / Sem / Sec</p>
                        <p className="text-sm font-bold text-slate-900 mt-0.5">
                          {hallTicket.student.department_code} • Sem {hallTicket.student.semester} • {hallTicket.student.section}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500 uppercase font-semibold">Room &amp; Seat No.</p>
                        <p className="text-sm font-extrabold text-emerald-700 mt-0.5">
                          {hallTicket.room_number} / {hallTicket.seat_number}
                        </p>
                      </div>
                    </div>

                    {/* Exam Subjects Table */}
                    <div className="overflow-x-auto border border-slate-300 rounded-xl">
                      <table className="w-full text-xs text-left">
                        <thead className="bg-slate-100 border-b border-slate-300 uppercase text-slate-700">
                          <tr>
                            <th className="py-2.5 px-3">Date</th>
                            <th className="py-2.5 px-3">Time</th>
                            <th className="py-2.5 px-3">Subject Code</th>
                            <th className="py-2.5 px-3">Subject Title</th>
                            <th className="py-2.5 px-3">Att %</th>
                            <th className="py-2.5 px-3">CIE %</th>
                            <th className="py-2.5 px-3 text-center">Invigilator Sign</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {hallTicket.subject_checks.map((s) => (
                            <tr key={s.entry_id}>
                              <td className="py-3 px-3 font-semibold text-slate-900">{s.exam_date}</td>
                              <td className="py-3 px-3 text-slate-700">{s.start_time} – {s.end_time}</td>
                              <td className="py-3 px-3 font-mono font-bold text-blue-800">{s.subject_code}</td>
                              <td className="py-3 px-3 font-medium text-slate-900">{s.subject_name}</td>
                              <td className="py-3 px-3 text-emerald-700 font-semibold">{s.attendance_pct}%</td>
                              <td className="py-3 px-3 text-emerald-700 font-semibold">{s.cie_pct}%</td>
                              <td className="py-3 px-3 border-l border-slate-200" />
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Instructions & Signatures */}
                    <div className="flex flex-col sm:flex-row justify-between gap-6 pt-4 border-t border-slate-200 text-xs text-slate-600">
                      <div className="space-y-1 max-w-xl">
                        <p className="font-bold text-slate-800 uppercase">Instructions:</p>
                        <p>{hallTicket.session.instructions}</p>
                        <p className="font-mono text-[10px] text-slate-400 pt-1">Token: {hallTicket.verification_token}</p>
                      </div>
                      <div className="flex gap-8 items-end shrink-0 pt-4 sm:pt-0">
                        <div className="text-center">
                          <div className="w-28 border-b border-slate-400 mb-1" />
                          <p className="font-semibold text-slate-700">Student Signature</p>
                        </div>
                        <div className="text-center">
                          <div className="w-36 border-b border-slate-400 mb-1" />
                          <p className="font-semibold text-slate-700">Controller of Examinations</p>
                        </div>
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </>
      )}

      {/* Teacher / Admin Student Hall Ticket Generator Modal */}
      {previewTicket && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4" onClick={() => setPreviewTicket(null)}>
          <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 no-print">
              <h3 className="text-lg font-bold text-slate-900">
                Generated Hall Ticket — {previewTicket.student?.full_name} ({previewTicket.student?.usn})
              </h3>
              <div className="flex items-center gap-2">
                {previewTicket.eligible && (
                  <button onClick={() => window.print()} className={BTN_PRIMARY}>
                    <Printer size={15} /> Print
                  </button>
                )}
                <button onClick={() => setPreviewTicket(null)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500">
                  <X size={20} />
                </button>
              </div>
            </div>

            {!previewTicket.eligible ? (
              <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800 space-y-2">
                <p className="font-bold flex items-center gap-1.5">
                  <Lock size={16} /> Ineligible for Hall Ticket ({previewTicket.blocked_reason})
                </p>
                {previewTicket.deficiencies?.length > 0 && (
                  <ul className="list-disc pl-5 text-xs space-y-0.5">
                    {previewTicket.deficiencies.map((d, i) => <li key={i}>{d}</li>)}
                  </ul>
                )}
              </div>
            ) : (
              <div className="border-2 border-slate-800 rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between gap-4 border-b border-slate-200 pb-3">
                  <div className="flex items-center gap-3">
                    <img src="/dbit-logo.png" alt="DBIT Logo" className="w-12 h-12 object-contain rounded-lg border p-1 bg-white" />
                    <div>
                      <p className="text-[11px] font-bold uppercase text-blue-800">Autonomous DBIT • Admission Ticket</p>
                      <p className="font-extrabold text-base text-slate-900">{previewTicket.session.title}</p>
                    </div>
                  </div>
                  {previewTicket.qr_svg && (
                    <div dangerouslySetInnerHTML={{ __html: previewTicket.qr_svg }} className="w-28 h-28 [&>svg]:w-full [&>svg]:h-full border rounded-lg p-1 bg-white" />
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-slate-50 p-3 rounded-lg">
                  <div><b>Name:</b> {previewTicket.student.full_name}</div>
                  <div><b>USN:</b> <span className="font-mono text-blue-700">{previewTicket.student.usn}</span></div>
                  <div><b>Class:</b> {previewTicket.student.department_code} S{previewTicket.student.semester} {previewTicket.student.section}</div>
                  <div><b>Room / Seat:</b> <span className="text-emerald-700 font-bold">{previewTicket.room_number} / {previewTicket.seat_number}</span></div>
                </div>
                <table className="w-full text-xs text-left border border-slate-200">
                  <thead className="bg-slate-100">
                    <tr>
                      <th className="py-2 px-3">Date</th>
                      <th className="py-2 px-3">Time</th>
                      <th className="py-2 px-3">Subject</th>
                      <th className="py-2 px-3">Att %</th>
                      <th className="py-2 px-3">CIE %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {previewTicket.subject_checks.map((s) => (
                      <tr key={s.entry_id}>
                        <td className="py-2 px-3">{s.exam_date}</td>
                        <td className="py-2 px-3">{s.start_time} – {s.end_time}</td>
                        <td className="py-2 px-3 font-semibold">{s.subject_code} – {s.subject_name}</td>
                        <td className="py-2 px-3 text-emerald-700">{s.attendance_pct}%</td>
                        <td className="py-2 px-3 text-emerald-700">{s.cie_pct}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="flex flex-col sm:flex-row justify-between gap-4 pt-3 border-t border-slate-200 text-xs text-slate-600">
                  <div>
                    <p className="font-bold text-slate-800 uppercase">Instructions:</p>
                    <p>{previewTicket.session.instructions}</p>
                    <p className="font-mono text-[10px] text-slate-400 pt-1">Token: {previewTicket.verification_token}</p>
                  </div>
                  <div className="flex gap-6 items-end shrink-0">
                    <div className="text-center">
                      <div className="w-24 border-b border-slate-400 mb-1" />
                      <p className="font-semibold text-slate-700">Student Sign</p>
                    </div>
                    <div className="text-center">
                      <div className="w-32 border-b border-slate-400 mb-1" />
                      <p className="font-semibold text-slate-700">Controller of Exams</p>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Timetable PDF / JPG Preview Modal */}
      {previewAttachment && (
        <div className="fixed inset-0 bg-black/70 z-50 flex items-center justify-center p-4 no-print" onClick={() => setPreviewAttachment(null)}>
          <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div className="min-w-0">
                <h3 className="font-bold text-slate-900 truncate">{previewAttachment.title}</h3>
                <p className="text-xs text-slate-500 truncate">{previewAttachment.name}</p>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {previewAttachment.seatId && canManage && previewAttachment.verificationStatus !== 'VERIFIED' && (
                  <button
                    type="button"
                    onClick={async () => {
                      await handleReviewUploadedTicket(previewAttachment.seatId, 'VERIFY');
                      setPreviewAttachment(null);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold"
                  >
                    <CheckCircle2 size={14} /> Verify Hall Ticket
                  </button>
                )}
                {previewAttachment.seatId && canManage && previewAttachment.verificationStatus !== 'REJECTED' && (
                  <button
                    type="button"
                    onClick={async () => {
                      await handleReviewUploadedTicket(previewAttachment.seatId, 'REJECT');
                      setPreviewAttachment(null);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-semibold"
                  >
                    <X size={14} /> Reject
                  </button>
                )}
                <a
                  href={resolveMediaUrl(previewAttachment.url)}
                  target="_blank"
                  rel="noreferrer"
                  className={`${BTN_SECONDARY} text-xs py-1.5 px-3`}
                >
                  <ExternalLink size={14} /> Open Tab
                </a>
                <button
                  type="button"
                  onClick={() => downloadMediaFile(previewAttachment.url, previewAttachment.name || 'attachment').catch((e) => toast.error(e.message || 'Download failed'))}
                  className={`${BTN_PRIMARY} text-xs py-1.5 px-3`}
                >
                  <Download size={14} /> Download
                </button>
                <button onClick={() => setPreviewAttachment(null)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500">
                  <X size={20} />
                </button>
              </div>
            </div>
            <div className="flex-1 bg-slate-100 p-4 overflow-auto flex items-center justify-center">
              {previewAttachment.type === 'IMAGE' ? (
                <img src={resolveMediaUrl(previewAttachment.url)} alt={previewAttachment.title} className="max-h-[75vh] object-contain rounded-lg shadow" />
              ) : (
                <iframe src={resolveMediaUrl(previewAttachment.url)} title={previewAttachment.title} className="w-full h-[75vh] rounded-lg bg-white border border-slate-200" />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
