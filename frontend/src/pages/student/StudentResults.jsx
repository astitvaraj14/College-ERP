import { useState, useEffect, useCallback } from 'react';
import { studentAPI } from '../../api';
import { useRealtimeSync } from '../../hooks/useRealtimeSync';
import toast from 'react-hot-toast';
import {
  LineChart, Line, BarChart, Bar, XAxis, YAxis, Tooltip, Legend,
  ResponsiveContainer, CartesianGrid
} from 'recharts';
import { GraduationCap, Printer, CheckCircle, XCircle, Award, WifiOff, Clock, Trophy, Medal, Users } from 'lucide-react';

export default function StudentResults() {
  const [data, setData] = useState(null);
  const [leaderboard, setLeaderboard] = useState(null);
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [lbSemester, setLbSemester] = useState('');
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);

  const loadResults = useCallback((silent = false) => {
    if (!silent) setLoading(true);
    const lbParams = lbSemester ? { semester: lbSemester } : undefined;
    Promise.all([
      studentAPI.results(),
      studentAPI.leaderboard(lbParams).catch(() => null),
    ])
      .then(([resRes, lbRes]) => {
        setData(resRes.data);
        if (lbRes?.data) {
          setLeaderboard(lbRes.data);
          localStorage.setItem('cached_student_leaderboard', JSON.stringify(lbRes.data));
        }
        setOffline(false);
        localStorage.setItem('cached_student_results', JSON.stringify(resRes.data));
      })
      .catch(() => {
        const cached = localStorage.getItem('cached_student_results');
        const cachedLb = localStorage.getItem('cached_student_leaderboard');
        if (cached) {
          setData(JSON.parse(cached));
          if (cachedLb) setLeaderboard(JSON.parse(cachedLb));
          setOffline(true);
          if (!silent) toast('Loaded offline cached results snapshot');
        } else if (!silent) {
          toast.error('Failed to load results');
        }
      })
      .finally(() => { if (!silent) setLoading(false); });
  }, [lbSemester]);

  useEffect(() => { loadResults(false); }, [loadResults]);
  useRealtimeSync(loadResults, [lbSemester], { intervalMs: 4000 });

  if (loading) return <div className="flex justify-center py-16"><div className="animate-spin w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full" /></div>;
  if (!data) return <p className="text-slate-500">No published results yet.</p>;

  const trendData = data.semesters?.map((s) => ({
    name: `Sem ${s.semester}`,
    SGPA: s.sgpa,
    CGPA: s.cumulative_cgpa,
  })) || [];

  const latestSem = data.semesters?.[data.semesters.length - 1];
  const compareData = latestSem?.subjects?.map((sub) => ({
    subject: sub.subject_code,
    'My Score': sub.total || 0,
    'Section Avg': sub.section_average || 0,
    'Class Avg': sub.class_average || 0,
  })) || [];

  const lbRows = leaderboard?.leaderboard || [];
  const topThree = lbRows.slice(0, 3);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
            <GraduationCap className="text-blue-600" size={24} /> Semester Results &amp; Provisional Grade Card
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Verified Timestamp: {new Date(data.generated_at).toLocaleString()}
            {offline && <span className="ml-2 inline-flex items-center gap-1 text-amber-600 font-semibold"><WifiOff size={12} /> Offline Snapshot</span>}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowLeaderboard((v) => !v)}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold border transition-all ${
              showLeaderboard
                ? 'bg-amber-500 text-white border-amber-500 shadow-sm'
                : 'bg-white text-slate-700 border-slate-300 hover:border-amber-400 hover:bg-amber-50'
            }`}
          >
            <Trophy size={16} className={showLeaderboard ? 'text-white' : 'text-amber-500'} />
            {showLeaderboard ? 'Hide Section Leaderboard' : 'Section Leaderboard'}
            {leaderboard?.my_rank && (
              <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                showLeaderboard ? 'bg-white/25 text-white' : 'bg-amber-100 text-amber-800'
              }`}>
                Rank #{leaderboard.my_rank}
              </span>
            )}
          </button>
          <button onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-700 text-white rounded-lg text-sm font-medium hover:bg-blue-800">
            <Printer size={16} /> Print / Download Transcript
          </button>
        </div>
      </div>

      {/* Section Leaderboard Panel */}
      {showLeaderboard && leaderboard && (
        <div className="bg-white rounded-2xl border-2 border-amber-200 shadow-md p-5 sm:p-6 space-y-5 no-print">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                <Trophy size={20} />
              </div>
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {leaderboard.department_code} • Section {leaderboard.section} Leaderboard
                </h2>
                <p className="text-xs text-slate-500">
                  Ranked by total published marks across all subjects in Section {leaderboard.section}
                  {leaderboard.semester === 'ALL' ? ' (All Semesters)' : ` (Semester ${leaderboard.semester})`}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <label className="text-xs font-semibold text-slate-500 uppercase">Scope:</label>
              <select
                value={lbSemester || String(leaderboard.semester)}
                onChange={(e) => setLbSemester(e.target.value)}
                className="px-3 py-1.5 bg-white border border-slate-300 rounded-xl text-sm font-medium text-slate-700 focus:outline-none focus:border-blue-600"
              >
                {(leaderboard.available_semesters || []).map((s) => (
                  <option key={s} value={String(s)}>Semester {s}</option>
                ))}
                <option value="ALL">All Semesters Combined</option>
              </select>
            </div>
          </div>

          {/* Summary KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200">
              <p className="text-[11px] font-semibold uppercase text-blue-700">Your Section Rank</p>
              <p className="text-2xl font-extrabold text-blue-900 mt-0.5">
                {leaderboard.my_rank ? `#${leaderboard.my_rank}` : '—'}
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200">
              <p className="text-[11px] font-semibold uppercase text-emerald-700">Your Total Marks</p>
              <p className="text-2xl font-extrabold text-emerald-900 mt-0.5">
                {leaderboard.my_total_marks}
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200">
              <p className="text-[11px] font-semibold uppercase text-amber-700">Section Highest</p>
              <p className="text-2xl font-extrabold text-amber-900 mt-0.5">
                {leaderboard.top_score}
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <p className="text-[11px] font-semibold uppercase text-slate-600">Section Strength</p>
              <p className="text-2xl font-extrabold text-slate-800 mt-0.5 flex items-center gap-1.5">
                <Users size={18} className="text-slate-400" /> {leaderboard.total_students}
              </p>
            </div>
          </div>

          {/* Top 3 Cards */}
          {topThree.length > 0 && topThree[0].total_marks > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {topThree.map((entry, idx) => {
                const medalColors = [
                  'border-amber-300 bg-gradient-to-br from-amber-50 to-yellow-50 text-amber-900',
                  'border-slate-300 bg-gradient-to-br from-slate-50 to-slate-100 text-slate-900',
                  'border-orange-300 bg-gradient-to-br from-orange-50 to-amber-50 text-orange-900',
                ][idx];
                return (
                  <div key={entry.student_id} className={`p-4 rounded-xl border ${medalColors} flex items-center justify-between gap-3`}>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <Medal size={16} className={idx === 0 ? 'text-amber-500' : idx === 1 ? 'text-slate-500' : 'text-orange-500'} />
                        <span className="text-xs font-extrabold uppercase">Rank #{entry.rank}</span>
                        {entry.is_me && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-600 text-white">YOU</span>
                        )}
                      </div>
                      <p className="font-bold text-sm truncate mt-1">{entry.full_name}</p>
                      <p className="text-xs font-mono opacity-75">{entry.usn}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-xl font-extrabold">{entry.total_marks}</p>
                      <p className="text-[11px] opacity-75">{entry.percentage}% • {entry.subjects_count} subj</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Full Section Leaderboard Table */}
          {lbRows.length === 0 ? (
            <p className="text-sm text-slate-400 text-center py-4">No section classmates found for this semester.</p>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5">Rank</th>
                    <th className="px-4 py-2.5">USN</th>
                    <th className="px-4 py-2.5">Student Name</th>
                    <th className="px-4 py-2.5 text-center">Subjects</th>
                    <th className="px-4 py-2.5 text-right">Total Marks</th>
                    <th className="px-4 py-2.5 text-right">Percentage</th>
                    <th className="px-4 py-2.5 text-right">SGPA</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {lbRows.map((row) => (
                    <tr
                      key={row.student_id}
                      className={row.is_me ? 'bg-blue-50/80 font-semibold' : 'hover:bg-slate-50'}
                    >
                      <td className="px-4 py-2.5 font-extrabold text-slate-800">
                        #{row.rank}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-blue-700">{row.usn}</td>
                      <td className="px-4 py-2.5 text-slate-900">
                        <span className="inline-flex items-center gap-2">
                          {row.full_name}
                          {row.is_me && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-600 text-white">You</span>
                          )}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-center text-slate-600">{row.subjects_count}</td>
                      <td className="px-4 py-2.5 text-right font-bold text-slate-900">
                        {row.total_marks}
                        {row.max_marks > 0 && (
                          <span className="text-slate-400 font-normal"> / {row.max_marks}</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right text-slate-700">{row.percentage}%</td>
                      <td className="px-4 py-2.5 text-right font-bold text-blue-700">{row.sgpa}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Provisional Transcript Header (Visible on Print & Screen) */}
      <div className="bg-gradient-to-r from-blue-900 to-indigo-800 text-white rounded-2xl p-6 shadow-md">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <img
              src="/dbit-logo.png"
              alt="DBIT Logo"
              className="w-16 h-16 rounded-xl object-contain bg-white p-1 shrink-0"
            />
            <div>
              <p className="text-xs uppercase tracking-wider text-blue-200 font-semibold">Autonomous DBIT • Provisional Grade Card</p>
              <h2 className="text-xl font-bold mt-1">{data.student?.full_name}</h2>
              <p className="text-sm text-blue-100 font-mono">
                USN: {data.student?.usn} • {data.student?.department_name} • Sem {data.student?.semester} • Sec {data.student?.section}
              </p>
            </div>
          </div>
          <div className="bg-white/15 backdrop-blur-xs rounded-xl px-5 py-3 text-center">
            <p className="text-xs text-blue-100 uppercase">Cumulative GPA</p>
            <p className="text-3xl font-extrabold flex items-center justify-center gap-1">
              <Award size={22} className="text-amber-300" /> {data.cgpa}
            </p>
            <p className="text-[11px] text-blue-200">{data.total_credits} Credits</p>
          </div>
        </div>
      </div>

      {data.unpublished_count > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3 no-print">
          <Clock size={18} className="text-amber-600 shrink-0 mt-0.5" />
          <p className="text-sm text-amber-800">
            <b>{data.unpublished_count} subject result(s)</b> have been entered by faculty and are currently awaiting Admin publication (<code>DRAFT</code> / <code>VERIFIED</code>).
          </p>
        </div>
      )}

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 no-print">
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <h3 className="font-semibold text-slate-800 mb-3">Multi-Semester SGPA &amp; CGPA Trend</h3>
          <ResponsiveContainer width="100%" height={220}>
            <LineChart data={trendData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="name" />
              <YAxis domain={[0, 10]} />
              <Tooltip />
              <Legend />
              <Line type="monotone" dataKey="SGPA" stroke="#2563eb" strokeWidth={2.5} />
              <Line type="monotone" dataKey="CGPA" stroke="#10b981" strokeWidth={2.5} />
            </LineChart>
          </ResponsiveContainer>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <h3 className="font-semibold text-slate-800 mb-3">My Score vs Section &amp; Class Average (Sem {latestSem?.semester})</h3>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={compareData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="subject" tick={{ fontSize: 11 }} />
              <YAxis />
              <Tooltip />
              <Legend />
              <Bar dataKey="My Score" fill="#2563eb" radius={[3, 3, 0, 0]} />
              <Bar dataKey="Section Avg" fill="#10b981" radius={[3, 3, 0, 0]} />
              <Bar dataKey="Class Avg" fill="#94a3b8" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Semester-wise tables */}
      {data.semesters?.slice().reverse().map((sem) => (
        <div key={sem.semester} className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="bg-slate-50 px-5 py-3 border-b border-slate-200 flex items-center justify-between">
            <h3 className="font-bold text-slate-800">Semester {sem.semester}</h3>
            <div className="flex items-center gap-4 text-sm">
              <span className="text-slate-500">Credits: <b>{sem.total_credits}</b></span>
              <span className="px-3 py-0.5 bg-blue-100 text-blue-800 rounded-full font-bold">SGPA: {sem.sgpa}</span>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50/50 border-b uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2.5">Code</th>
                  <th className="px-3 py-2.5">Subject</th>
                  <th className="px-2 py-2.5">IA1</th>
                  <th className="px-2 py-2.5">IA2</th>
                  <th className="px-2 py-2.5">IA3</th>
                  <th className="px-2 py-2.5">Assign</th>
                  <th className="px-2 py-2.5">Proj</th>
                  <th className="px-2 py-2.5">Lab</th>
                  <th className="px-2 py-2.5">CIE</th>
                  <th className="px-2 py-2.5">SEE</th>
                  <th className="px-2 py-2.5">Total (CIE+SEE)</th>
                  <th className="px-2 py-2.5">Cr</th>
                  <th className="px-2 py-2.5">Grade</th>
                  <th className="px-3 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sem.subjects.map((sub) => (
                  <tr key={sub.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5 font-mono font-semibold text-blue-700">{sub.subject_code}</td>
                    <td className="px-3 py-2.5 font-medium text-slate-800">{sub.subject_name}</td>
                    <td className="px-2 py-2.5">{sub.ia1 ?? '—'}</td>
                    <td className="px-2 py-2.5">{sub.ia2 ?? '—'}</td>
                    <td className="px-2 py-2.5">{sub.ia3 ?? '—'}</td>
                    <td className="px-2 py-2.5">{sub.assignment ?? '—'}</td>
                    <td className="px-2 py-2.5">{sub.project ?? '—'}</td>
                    <td className="px-2 py-2.5">{sub.lab ?? '—'}</td>
                    <td className="px-2 py-2.5 font-semibold">{sub.total_internal ?? '—'}</td>
                    <td className="px-2 py-2.5">{sub.external ?? '—'}</td>
                    <td className="px-2 py-2.5 font-bold">{sub.total ?? '—'}</td>
                    <td className="px-2 py-2.5">{sub.subject_credits}</td>
                    <td className="px-2 py-2.5 font-bold">{sub.grade}</td>
                    <td className="px-3 py-2.5">
                      {sub.is_pass ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold"><CheckCircle size={13} /> PASS</span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-red-600 font-semibold"><XCircle size={13} /> FAIL</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </div>
  );
}
