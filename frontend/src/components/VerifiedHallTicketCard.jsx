import { CheckCircle2, AlertTriangle, Calendar, MapPin, ShieldCheck, BookOpen } from 'lucide-react';

export default function VerifiedHallTicketCard({ result }) {
  if (!result) return null;

  const isValid = !!result.valid;

  return (
    <div
      className={`rounded-2xl border-2 overflow-hidden shadow-sm ${
        isValid ? 'border-emerald-300 bg-white' : 'border-red-300 bg-white'
      }`}
    >
      {/* Verification Status Header */}
      <div
        className={`px-5 py-4 flex flex-wrap items-center justify-between gap-3 ${
          isValid ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'
        }`}
      >
        <div className="flex items-center gap-3">
          {isValid ? <ShieldCheck size={24} /> : <AlertTriangle size={24} />}
          <div>
            <p className="text-sm font-extrabold tracking-wide uppercase">
              {isValid ? 'Verified Hall Ticket — Cleared for Exam' : 'Invalid / Locked Hall Ticket'}
            </p>
            <p className="text-xs opacity-90">
              {result.match_source ? `Method: ${result.match_source}` : 'Official Verification'}
              {result.file_name ? ` • ${result.file_name}` : ''}
            </p>
          </div>
        </div>
        {result.verified_at && (
          <span className="text-[11px] font-semibold bg-white/20 px-2.5 py-1 rounded-full">
            Checked: {new Date(result.verified_at).toLocaleString()}
          </span>
        )}
      </div>

      {/* Body */}
      <div className="p-5 space-y-4">
        {result.error && !result.student && (
          <p className="text-sm font-medium text-red-700">{result.error}</p>
        )}

        {result.student && (
          <div className="space-y-4">
            {/* Session Title */}
            {result.session_title && (
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                <div>
                  <p className="text-[11px] uppercase tracking-wider font-bold text-blue-700">
                    Autonomous DBIT • Examination Session
                  </p>
                  <p className="text-base font-bold text-slate-900">
                    {result.session_title} {result.academic_year ? `(${result.academic_year})` : ''}
                  </p>
                </div>
                {result.verification_token && (
                  <span className="font-mono text-[10px] px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600">
                    Token: {result.verification_token}
                  </span>
                )}
              </div>
            )}

            {/* Student + Seat Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs">
              <div>
                <p className="text-slate-500 font-semibold uppercase">Student Name</p>
                <p className="text-sm font-bold text-slate-900 mt-0.5">{result.student.full_name}</p>
              </div>
              <div>
                <p className="text-slate-500 font-semibold uppercase">USN</p>
                <p className="text-sm font-mono font-bold text-blue-700 mt-0.5">{result.student.usn}</p>
              </div>
              <div>
                <p className="text-slate-500 font-semibold uppercase">Dept / Sem / Sec</p>
                <p className="text-sm font-bold text-slate-900 mt-0.5">
                  {result.student.department_code} • Sem {result.student.semester} • Sec {result.student.section}
                </p>
              </div>
              <div>
                <p className="text-slate-500 font-semibold uppercase flex items-center gap-1">
                  <MapPin size={12} /> Room &amp; Seat
                </p>
                <p className="text-sm font-extrabold text-emerald-700 mt-0.5">
                  {result.room_number || '—'} / {result.seat_number || '—'}
                </p>
              </div>
            </div>

            {/* Deficiencies (if locked) */}
            {result.deficiencies?.length > 0 && (
              <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 space-y-1">
                <p className="font-bold">Eligibility Cutoff Deficiencies:</p>
                <ul className="list-disc pl-4 space-y-0.5">
                  {result.deficiencies.map((d, i) => <li key={i}>{d}</li>)}
                </ul>
              </div>
            )}

            {/* Complete Subject-Wise Timetable & Eligibility */}
            {result.subject_checks?.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                  <BookOpen size={14} className="text-blue-600" /> Approved Exam Subjects &amp; Eligibility
                </p>
                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                      <tr>
                        <th className="py-2 px-3">Date</th>
                        <th className="py-2 px-3">Time</th>
                        <th className="py-2 px-3">Subject</th>
                        <th className="py-2 px-3">Att %</th>
                        <th className="py-2 px-3">CIE %</th>
                        <th className="py-2 px-3 text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {result.subject_checks.map((s) => (
                        <tr key={s.entry_id}>
                          <td className="py-2 px-3 font-semibold text-slate-800 whitespace-nowrap">
                            <span className="inline-flex items-center gap-1"><Calendar size={12} className="text-slate-400" /> {s.exam_date}</span>
                          </td>
                          <td className="py-2 px-3 text-slate-600 whitespace-nowrap">{s.start_time} – {s.end_time}</td>
                          <td className="py-2 px-3 font-medium text-slate-900">
                            <span className="font-mono font-bold text-blue-700">{s.subject_code}</span> – {s.subject_name}
                          </td>
                          <td className={`py-2 px-3 font-bold ${s.attendance_ok ? 'text-emerald-700' : 'text-red-600'}`}>
                            {s.attendance_pct}%
                          </td>
                          <td className={`py-2 px-3 font-bold ${s.cie_ok ? 'text-emerald-700' : 'text-red-600'}`}>
                            {s.cie_pct}%
                          </td>
                          <td className="py-2 px-3 text-right">
                            {s.subject_eligible ? (
                              <span className="inline-flex items-center gap-1 text-emerald-700 font-bold">
                                <CheckCircle2 size={13} /> Cleared
                              </span>
                            ) : (
                              <span className="text-red-600 font-bold">Blocked</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {result.instructions && (
              <p className="text-xs text-slate-500 bg-slate-50 p-3 rounded-xl border border-slate-100">
                <b>Exam Instructions:</b> {result.instructions}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
