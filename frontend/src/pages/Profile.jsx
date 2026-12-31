import { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { authAPI } from '../api';
import toast from 'react-hot-toast';

export default function Profile() {
  const { user, refreshProfile } = useAuth();
  const [form, setForm] = useState({ first_name: '', last_name: '', semester: '', section: '' });
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (user) setForm({
      first_name: user.first_name || '',
      last_name: user.last_name || '',
      semester: user.semester || '',
      section: user.section || '',
    });
  }, [user]);

  const handleSave = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const payload = { ...form };
      if (payload.semester) payload.semester = parseInt(payload.semester);
      await authAPI.updateProfile(payload);
      await refreshProfile();
      toast.success('Profile updated!');
    } catch (err) {
      toast.error('Failed to update profile');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto">
      <h1 className="text-2xl font-bold text-slate-800 mb-6">Profile</h1>

      <div className="bg-white rounded-xl border border-slate-200 p-6 mb-4">
        <div className="grid grid-cols-2 gap-4 text-sm mb-6">
          <div><span className="text-slate-500">USN:</span> <span className="font-medium">{user?.usn}</span></div>
          <div><span className="text-slate-500">Email:</span> <span className="font-medium">{user?.gmail}</span></div>
          <div><span className="text-slate-500">Role:</span> <span className="font-medium">{user?.role}</span></div>
          <div><span className="text-slate-500">Status:</span>
            <span className={`ml-1 font-medium ${user?.approval_status === 'APPROVED' ? 'text-green-600' : 'text-amber-600'}`}>
              {user?.approval_status}
            </span>
          </div>
          <div><span className="text-slate-500">Department:</span> <span className="font-medium">{user?.department_name}</span></div>
        </div>

        <form onSubmit={handleSave} className="space-y-4 border-t border-slate-100 pt-4">
          <h3 className="font-semibold text-slate-700">Edit Profile</h3>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-600 mb-1">First Name</label>
              <input value={form.first_name} onChange={e => setForm({...form, first_name: e.target.value})}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-600 mb-1">Last Name</label>
              <input value={form.last_name} onChange={e => setForm({...form, last_name: e.target.value})}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
          </div>
          {user?.role === 'STUDENT' && (
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-600 mb-1">Semester</label>
                <select value={form.semester} onChange={e => setForm({...form, semester: e.target.value})}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg outline-none focus:ring-2 focus:ring-blue-500">
                  {[1,2,3,4,5,6,7,8].map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-600 mb-1">Section</label>
                <select value={form.section} onChange={e => setForm({...form, section: e.target.value})}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg outline-none focus:ring-2 focus:ring-blue-500">
                  {['A','B','C','D'].map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
            </div>
          )}
          <button type="submit" disabled={loading}
            className="px-6 py-2 bg-blue-700 text-white rounded-lg font-medium hover:bg-blue-800 disabled:opacity-50">
            {loading ? 'Saving...' : 'Save Changes'}
          </button>
        </form>
      </div>
    </div>
  );
}
