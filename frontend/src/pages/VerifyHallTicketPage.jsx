import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { examAPI } from '../api';
import VerifiedHallTicketCard from '../components/VerifiedHallTicketCard';
import { ArrowLeft } from 'lucide-react';

export default function VerifyHallTicketPage() {
  const { token } = useParams();
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!token) return;
    setLoading(true);
    examAPI.verifyToken(token)
      .then((res) => setResult(res.data))
      .catch((err) => {
        setResult({
          valid: false,
          error: err.response?.data?.error || 'Invalid or unknown Hall Ticket token.',
        });
      })
      .finally(() => setLoading(false));
  }, [token]);

  return (
    <div className="min-h-screen bg-slate-100 py-8 px-4">
      <div className="max-w-3xl mx-auto space-y-5">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <img src="/dbit-logo.png" alt="DBIT Logo" className="w-11 h-11 rounded-xl object-contain border border-slate-200 p-1 bg-white" />
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-blue-800">Autonomous DBIT ERP</p>
              <h1 className="text-lg font-extrabold text-slate-900">Hall Ticket Verification</h1>
            </div>
          </div>
          <Link
            to="/exams"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft size={14} /> Open Portal
          </Link>
        </div>

        {loading ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-400 text-sm">
            Verifying Hall Ticket QR Token...
          </div>
        ) : (
          <VerifiedHallTicketCard result={result} />
        )}
      </div>
    </div>
  );
}
