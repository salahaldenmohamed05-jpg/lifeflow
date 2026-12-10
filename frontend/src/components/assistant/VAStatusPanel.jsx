/**
 * VAStatusPanel — the assistant's own state, in one strip above the chat.
 *
 * Shows which brain is answering (real model vs built-in rules), what it
 * remembers, the promises it is following up on, and lets him ask for a
 * check-in or tell it to start the conversation itself.
 */
import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Brain, Sparkles, Trash2, HelpCircle, ChevronDown, Bell, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../utils/api';

export default function VAStatusPanel({ onViewChange }) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState(null);
  const [memories, setMemories] = useState([]);
  const [commitments, setCommitments] = useState([]);
  const [checkin, setCheckin] = useState(null);   // { question }
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      const [s, m, c] = await Promise.all([
        api.get('/va/agent/status'),
        api.get('/va/agent/memories'),
        api.get('/va/agent/commitments'),
      ]);
      setStatus(s.data?.data || null);
      setMemories(m.data?.data?.memories || []);
      setCommitments(c.data?.data?.commitments || []);
    } catch (_e) { /* the strip stays quiet if the agent is unavailable */ }
  };

  useEffect(() => { load(); }, []);

  const startCheckin = async () => {
    setBusy(true);
    try {
      const res = await api.post('/va/agent/checkin/start', {});
      setCheckin(res.data?.data || null);
      setOpen(true);
    } catch (_e) { toast.error('مش قادر أسألك دلوقتي'); }
    setBusy(false);
  };

  const sendAnswer = async () => {
    if (!answer.trim()) return;
    setBusy(true);
    try {
      const res = await api.post('/va/agent/checkin/answer', { answer: answer.trim() });
      const data = res.data?.data;
      toast.success(data?.reply || 'تمام', { duration: 6000 });
      if (data?.moved_tasks?.length) toast(`أجلت ${data.moved_tasks.length} حاجة لبكرة`, { icon: '📅' });
      setCheckin(null);
      setAnswer('');
      load();
    } catch (_e) { toast.error('مش قادر أقرا ردك'); }
    setBusy(false);
  };

  const nudgeMe = async () => {
    setBusy(true);
    try {
      const res = await api.post('/va/agent/initiate', { window: 'morning' });
      const msg = res.data?.data?.message;
      if (msg) toast(msg, { icon: '💬', duration: 7000 });
      load();
    } catch (_e) { toast.error('مش قادر أبدأ الكلام دلوقتي'); }
    setBusy(false);
  };

  const forget = async (id) => {
    try {
      await api.delete(`/va/agent/memories/${id}`);
      setMemories(prev => prev.filter(m => m.id !== id));
      toast.success('اتشالت من الذاكرة');
    } catch (_e) { toast.error('فشل الحذف'); }
  };

  if (!status) return null;

  const isModel = status.brain === 'model';

  return (
    <div className="flex-shrink-0 px-3 sm:px-4 pb-1" dir="rtl">
      <div className="rounded-2xl border border-white/10 bg-white/[0.03] overflow-hidden">
        {/* Strip */}
        <button
          onClick={() => setOpen(o => !o)}
          className="w-full flex items-center justify-between gap-2 px-3 py-2 text-right"
        >
          <span className="flex items-center gap-2 text-xs">
            <Brain size={14} className={isModel ? 'text-green-400' : 'text-yellow-400'} />
            <span className="text-gray-300 font-bold">لَيف</span>
            <span className={`text-[10px] px-1.5 py-0.5 rounded-md border ${
              isModel
                ? 'bg-green-500/15 text-green-400 border-green-500/20'
                : 'bg-yellow-500/15 text-yellow-400 border-yellow-500/20'
            }`}>
              {isModel ? 'موديل حقيقي' : 'ردود جاهزة'}
            </span>
            <span className="text-gray-500">فاكر {status.memories} · وعد {status.commitments}</span>
          </span>
          <ChevronDown size={14} className={`text-gray-500 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>

        <AnimatePresence initial={false}>
          {open && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="px-3 pb-3 space-y-2 overflow-hidden"
            >
              {!isModel && (
                <p className="text-[11px] text-yellow-400/80 leading-relaxed">
                  {status.model_error} — الأفعال والذاكرة شغالين، بس الكلام من القواعد مش من موديل.
                </p>
              )}

              <div className="flex flex-wrap gap-2">
                <button onClick={startCheckin} disabled={busy}
                  className="flex items-center gap-1.5 text-[11px] px-2.5 py-1.5 rounded-lg bg-primary-500/15 text-primary-300 hover:bg-primary-500/25 disabled:opacity-50">
                  <HelpCircle size={12} /> اسألني عن يومي
                </button>
                <button onClick={nudgeMe} disabled={busy}
                  className="flex items-center gap-1.5 text-[11px] px-2.5 py-1.5 rounded-lg bg-white/5 text-gray-300 hover:bg-white/10 disabled:opacity-50">
                  {busy ? <Loader2 size={12} className="animate-spin" /> : <Bell size={12} />} ابدأ انت الكلام
                </button>
                {onViewChange && (
                  <button onClick={() => onViewChange('notifications')}
                    className="flex items-center gap-1.5 text-[11px] px-2.5 py-1.5 rounded-lg bg-white/5 text-gray-300 hover:bg-white/10">
                    <Sparkles size={12} /> رسايله
                  </button>
                )}
              </div>

              {checkin?.question && (
                <div className="rounded-xl bg-black/30 p-2.5 space-y-2">
                  <p className="text-xs text-white leading-relaxed">{checkin.question}</p>
                  <textarea
                    value={answer}
                    onChange={e => setAnswer(e.target.value)}
                    rows={2}
                    placeholder="اكتب بالعامية عادي..."
                    className="w-full bg-white/5 border border-white/10 rounded-lg px-2 py-1.5 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-primary-500/40"
                  />
                  <button onClick={sendAnswer} disabled={busy || !answer.trim()}
                    className="text-[11px] px-3 py-1.5 rounded-lg bg-primary-500 text-white disabled:opacity-40">
                    ابعت
                  </button>
                </div>
              )}

              {memories.length > 0 && (
                <div>
                  <p className="text-[11px] text-gray-500 mb-1">فاكره عنك</p>
                  <div className="flex flex-wrap gap-1.5">
                    {memories.slice(0, 8).map(m => (
                      <span key={m.id} className="group flex items-center gap-1 text-[11px] bg-white/5 rounded-lg px-2 py-1 text-gray-300">
                        {m.fact}
                        <button onClick={() => forget(m.id)} className="text-gray-600 hover:text-red-400">
                          <Trash2 size={10} />
                        </button>
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {commitments.length > 0 && (
                <div>
                  <p className="text-[11px] text-gray-500 mb-1">وعود بيتابعها</p>
                  <ul className="space-y-1">
                    {commitments.slice(0, 4).map(c => (
                      <li key={c.id} className="text-[11px] text-gray-300 flex items-center gap-1.5">
                        <span className="w-1 h-1 rounded-full bg-primary-400" />
                        {c.text} <span className="text-gray-600">({c.due_date})</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
