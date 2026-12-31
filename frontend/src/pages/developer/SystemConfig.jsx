import { useState, useEffect } from 'react';
import { systemAPI } from '../../api';
import toast from 'react-hot-toast';
import { Settings, Save, Shield } from 'lucide-react';

export default function SystemConfigPage() {
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    systemAPI.config()
      .then((r) => setForm(r.data))
      .catch(() => toast.error('Failed to load system configuration'));
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const { data } = await systemAPI.updateConfig(form);
      setForm(data);
      toast.success('System governance settings saved');
    } catch {
      toast.error('Failed to update system configuration');
    } finally {
      setSaving(false);
    }
  };

  if (!form) return <div className="flex justify-center py-16"><div className="animate-spin w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full" /></div>;

  const numField = (label, key) => (
    <div>
      <label className="block text-xs font-medium text-slate-600 mb-1">{label}</label>
      <input
        type="number"
        step="0.5"
        value={form[key] ?? 0}
        onChange={(e) => setForm({ ...form, [key]: parseFloat(e.target.value) })}
        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-blue-500"
      />
    </div>
  );

  const toggleField = (label, key) => (
    <label className="flex items-center justify-between p-3 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer">
      <span className="text-sm font-medium text-slate-700">{label}</span>
      <input
        type="checkbox"
        checked={!!form[key]}
        onChange={(e) => setForm({ ...form, [key]: e.target.checked })}
        className="w-4 h-4 accent-blue-700"
      />
    </label>
  );

  return (
    <form onSubmit={handleSave} className="space-y-6 max-w-4xl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
            <Settings className="text-purple-600" size={24} /> System Governance Config
          </h1>
          <p className="text-sm text-slate-500 mt-1 flex items-center gap-1">
            <Shield size={14} className="text-purple-600" /> DEVELOPER-exclusive grading formulas, eligibility cutoffs, and feature flags
          </p>
        </div>
        <button type="submit" disabled={saving}
          className="inline-flex items-center gap-1.5 px-5 py-2.5 bg-purple-700 text-white rounded-lg text-sm font-medium hover:bg-purple-800 disabled:opacity-50">
          <Save size={16} /> {saving ? 'Saving...' : 'Save Configuration'}
        </button>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
        <h2 className="font-semibold text-slate-800 border-b pb-2">Grading &amp; Performance Cutoffs (%)</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {numField('Pass Cutoff (%)', 'pass_cutoff')}
          {numField('Average Cutoff (%)', 'average_cutoff')}
          {numField('Above Average (%)', 'above_average_cutoff')}
          {numField('Distinction (%)', 'distinction_cutoff')}
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
        <h2 className="font-semibold text-slate-800 border-b pb-2">Eligibility &amp; OBE Targets (%)</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {numField('Min Attendance (%)', 'min_attendance_percentage')}
          {numField('Min CIE Marks (%)', 'min_cie_marks_percentage')}
          {numField('CO Attainment Target (%)', 'co_attainment_target')}
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-3">
        <h2 className="font-semibold text-slate-800 border-b pb-2">Feature Flags &amp; Self-Registration</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {toggleField('Allow Student Self-Registration', 'allow_student_self_registration')}
          {toggleField('Allow Teacher Self-Registration', 'allow_teacher_self_registration')}
          {toggleField('Enable AI Academic Assistant', 'enable_ai_assistant')}
          {toggleField('Enable What-If SGPA/CGPA Simulator', 'enable_what_if_simulator')}
          {toggleField('Enable OBE CO Attainment Engine', 'enable_co_attainment')}
        </div>
      </div>
    </form>
  );
}
