import { useState } from 'react';
import { studentAPI } from '../../api';
import toast from 'react-hot-toast';
import { Brain, Send, Sparkles } from 'lucide-react';

const PROMPTS = [
  'What is my CGPA?',
  'Which subjects did I fail or have backlogs in?',
  'How is my attendance eligibility?',
  'What is my strongest and weakest subject?',
];

export default function AIAssistant() {
  const [messages, setMessages] = useState([
    { role: 'assistant', text: 'Hi! I am your privacy-safe Academic Assistant. Ask me anything about your own published marks, SGPA/CGPA, backlogs, or attendance eligibility.' },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);

  const send = async (text) => {
    const q = (text || input).trim();
    if (!q) return;
    setMessages((prev) => [...prev, { role: 'user', text: q }]);
    setInput('');
    setLoading(true);
    try {
      const { data } = await studentAPI.aiAssistant(q);
      setMessages((prev) => [...prev, { role: 'assistant', text: data.answer }]);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Assistant unavailable');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto flex flex-col h-[calc(100vh-8rem)]">
      <div className="mb-4">
        <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
          <Brain className="text-blue-600" size={24} /> Personal AI Academic Assistant
        </h1>
        <p className="text-xs text-slate-500 mt-1">Scoped strictly to your own academic records (Gemini AI + Local Smart Parser).</p>
      </div>

      <div className="flex flex-wrap gap-2 mb-3">
        {PROMPTS.map((p) => (
          <button key={p} onClick={() => send(p)}
            className="inline-flex items-center gap-1 text-xs px-3 py-1.5 bg-white border border-slate-200 rounded-full hover:border-blue-400 text-slate-700">
            <Sparkles size={12} className="text-blue-600" /> {p}
          </button>
        ))}
      </div>

      <div className="flex-1 bg-white rounded-2xl border border-slate-200 p-4 overflow-y-auto space-y-3">
        {messages.map((m, i) => (
          <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-sm whitespace-pre-line ${
              m.role === 'user' ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-800'
            }`}>
              {m.text}
            </div>
          </div>
        ))}
        {loading && <p className="text-xs text-slate-400 italic">Analyzing your academic records...</p>}
      </div>

      <form onSubmit={(e) => { e.preventDefault(); send(); }} className="mt-3 flex gap-2">
        <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask about your marks, SGPA, attendance..."
          className="flex-1 px-4 py-2.5 bg-white border border-slate-300 rounded-xl text-sm outline-none focus:ring-2 focus:ring-blue-500" />
        <button type="submit" disabled={loading}
          className="px-5 py-2.5 bg-blue-700 text-white rounded-xl font-medium hover:bg-blue-800 disabled:opacity-50 inline-flex items-center gap-1.5">
          <Send size={16} /> Send
        </button>
      </form>
    </div>
  );
}
