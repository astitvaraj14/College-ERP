import { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { authAPI, departmentAPI } from '../api';
import toast from 'react-hot-toast';
import AuthLayout from '../components/AuthLayout';

export default function Register() {
  const [form, setForm] = useState({
    usn: '',
    gmail: '',
    password: '',
    full_name: '',
    role: 'STUDENT',
    department: '',
    semester: '5',
    section: 'A',
  });
  const [departments, setDepartments] = useState([]);
  const [errorMsg, setErrorMsg] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    departmentAPI
      .list()
      .then((r) => {
        const list = r.data.results || r.data || [];
        setDepartments(list);
        if (list.length > 0) {
          setForm((prev) => ({ ...prev, department: prev.department || list[0].id }));
        }
      })
      .catch(() => {});
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setLoading(true);
    try {
      const payload = {
        usn: form.usn.trim().toUpperCase(),
        gmail: form.gmail.trim().toLowerCase(),
        password: form.password,
        full_name: form.full_name.trim(),
        role: form.role,
        department: form.department,
      };
      if (form.role === 'STUDENT') {
        payload.semester = parseInt(form.semester, 10);
        payload.section = form.section;
      }
      await authAPI.register(payload);
      toast.success('Registration submitted! Locked in PENDING_APPROVAL until Admin verifies.');
      navigate('/login');
    } catch (err) {
      const errors = err.response?.data;
      const msg =
        typeof errors === 'object'
          ? Object.entries(errors)
              .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`)
              .join(' | ')
          : 'Registration failed';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  return (
    <AuthLayout maxWidthClass="max-w-lg" compactHeader>
      <form
        onSubmit={handleSubmit}
        className="bg-white/95 backdrop-blur-md rounded-2xl shadow-2xl p-8 space-y-4 border border-white/30"
      >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-xl font-bold text-slate-800">
                {form.role === 'STUDENT' ? 'Student Registration' : 'Faculty Registration'}
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Account starts as PENDING_APPROVAL until Coordinator verifies your USN / Employee ID.
              </p>
            </div>
            <div className="flex bg-slate-100 rounded-lg p-1 text-xs font-medium shrink-0">
              <Link to="/login" className="px-2.5 py-1 text-slate-600 hover:text-slate-800">Sign In</Link>
              <span className="px-2.5 py-1 bg-white rounded-md shadow-xs text-blue-700">Register</span>
            </div>
          </div>

          {errorMsg && (
            <div className="bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg p-3">
              {errorMsg}
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-slate-600 mb-1">Account Role</label>
            <select
              value={form.role}
              onChange={set('role')}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
            >
              <option value="STUDENT">Student</option>
              <option value="TEACHER">Teacher / Faculty</option>
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-600 mb-1">Gmail Address</label>
              <input
                type="email"
                value={form.gmail}
                onChange={set('gmail')}
                required
                placeholder="name@gmail.com"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-600 mb-1">
                {form.role === 'STUDENT' ? 'University USN' : 'Employee ID / USN'}
              </label>
              <input
                value={form.usn}
                onChange={(e) => setForm({ ...form, usn: e.target.value.toUpperCase() })}
                required
                placeholder={form.role === 'STUDENT' ? '1DB23CS027' : 'TCH003'}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-600 mb-1">Full Name</label>
              <input
                value={form.full_name}
                onChange={set('full_name')}
                required
                placeholder="Full Name"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-600 mb-1">Password (min 6 chars)</label>
              <input
                type="password"
                value={form.password}
                onChange={set('password')}
                required
                minLength={6}
                placeholder="••••••"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
              />
            </div>
          </div>

          <div className={`grid gap-4 ${form.role === 'STUDENT' ? 'grid-cols-3' : 'grid-cols-1'}`}>
            <div className={form.role === 'STUDENT' ? 'col-span-1' : ''}>
              <label className="block text-sm font-medium text-slate-600 mb-1">Department</label>
              <select
                value={form.department}
                onChange={set('department')}
                required
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
              >
                <option value="">Select</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.code} – {d.name}
                  </option>
                ))}
              </select>
            </div>
            {form.role === 'STUDENT' && (
              <>
                <div>
                  <label className="block text-sm font-medium text-slate-600 mb-1">Semester</label>
                  <select
                    value={form.semester}
                    onChange={set('semester')}
                    required
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  >
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-600 mb-1">Section</label>
                  <select
                    value={form.section}
                    onChange={set('section')}
                    required
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  >
                    {['A', 'B', 'C', 'D'].map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
              </>
            )}
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 bg-blue-700 text-white rounded-lg font-medium hover:bg-blue-800 disabled:opacity-50"
          >
            {loading ? 'Submitting...' : 'Submit Registration for Coordinator Approval'}
          </button>
      </form>
    </AuthLayout>
  );
}
