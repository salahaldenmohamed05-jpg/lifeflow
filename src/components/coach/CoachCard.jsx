/**
 * CoachCard — the virtual coach on the dashboard.
 *
 * Shows this week's review, written from his own data, and names the model that
 * wrote it. Also surfaces what the coach thinks is slipping, and asks him one
 * question about a goal that is stuck, so goals are set WITH him.
 */
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { Brain, RefreshCw, Target, AlertTriangle } from 'lucide-react';
import { coachAPI } from '../../utils/api';

const PROVIDER_LABEL = {
  gemini: { text: '🤖 Gemini', cls: 'bg-blue-500/10 text-blue-400/80' },
  groq: { text: '⚡ Groq', cls: 'bg-purple-500/10 text-purple-400/80' },
  model: { text: '🤖 موديل', cls: 'bg-green-500/10 text-green-400/70' },
  local: { text: '📊 من بياناتك', cls: 'bg-green-500/10 text-green-400/70' },
};

export default function CoachCard() {
  const [asking, setAsking] = useState(false);
  const [question, setQuestion] = useState(null);
  const [refreshing, setRefreshing] = useState(false);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['coach-weekly'],
    queryFn: () => coachAPI.getWeekly(),
    staleTime: 10 * 60 * 1000,
    retry: 1,
  });

  const { data: slipsData } = useQuery({
    queryKey: ['coach-slips'],
    queryFn: () => coachAPI.getSlips(),
    staleTime: 10 * 60 * 1000,
    retry: 1,
  });

  const review = data?.data?.data || null;
  const slips = slipsData?.data?.data?.slips || [];
  const provider = PROVIDER_LABEL[review?.provider] || PROVIDER_LABEL.local;

  const refresh = async () => {
    setRefreshing(true);
    try {
      await coachAPI.getWeekly(true);
      await refetch();
    } finally {
      setRefreshing(false);
    }
  };

  const askAboutGoal = async () => {
    setAsking(true);
    try {
      const res = await coachAPI.getGoalQuestion();
      setQuestion(res?.data?.data || null);
    } catch (_e) {
      setQuestion({ question: 'مش قادر أوصل للمدرب دلوقتي — جرّب تاني بعد شوية.', provider: 'local' });
    } finally {
      setAsking(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
      className="glass-card p-4 border border-primary-500/20 bg-gradient-to-br from-primary-500/8 to-purple-500/5"
      dir="rtl" role="region" aria-label="المدرب"
    >
      <div className="flex items-center justify-between gap-2 mb-2.5 flex-wrap">
        <h2 className="text-sm font-bold text-white flex items-center gap-2 min-w-0">
          <Brain size={14} className="text-primary-400 flex-shrink-0" /> المدرب
        </h2>
        <div className="flex items-center gap-2 flex-shrink-0">
          <span className={`text-[9px] px-1.5 py-0.5 rounded-md font-medium ${provider.cls}`}>
            {provider.text}
          </span>
          <button
            onClick={refresh}
            disabled={refreshing}
            className="text-[10px] text-primary-400 hover:text-primary-300 flex items-center gap-1 disabled:opacity-50"
          >
            <RefreshCw size={10} className={refreshing ? 'animate-spin' : ''} /> راجع تاني
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="space-y-2">
          <div className="skeleton h-3 rounded w-full" />
          <div className="skeleton h-3 rounded w-5/6" />
          <div className="skeleton h-3 rounded w-2/3" />
        </div>
      ) : isError ? (
        <div className="text-center py-1">
          <p className="text-xs text-amber-400 mb-1.5">فشل تحميل مراجعة المدرب</p>
          <button onClick={() => refetch()} className="text-xs text-primary-400 hover:text-primary-300">
            إعادة المحاولة
          </button>
        </div>
      ) : (
        <p className="text-[12px] text-gray-300 leading-relaxed whitespace-pre-wrap">
          {review?.text || 'لسه مفيش مراجعة — اضغط «راجع تاني».'}
        </p>
      )}

      {/* What is slipping */}
      {Array.isArray(slips) && slips.length > 0 && (
        <div className="mt-2.5 space-y-1">
          {slips.slice(0, 2).map((s, i) => (
            <p key={i} className="text-[11px] text-amber-400 flex items-start gap-1.5">
              <AlertTriangle size={10} className="mt-0.5 flex-shrink-0" /> {s.text}
            </p>
          ))}
        </div>
      )}

      {/* Goal question */}
      <div className="mt-3 pt-2.5 border-t border-white/5">
        {question ? (
          <p className="text-[12px] text-white leading-relaxed">
            <span className="text-primary-400 font-bold">سؤال المدرب: </span>
            {question.question}
          </p>
        ) : (
          <button
            onClick={askAboutGoal}
            disabled={asking}
            className="text-[11px] text-primary-400 hover:text-primary-300 flex items-center gap-1.5 disabled:opacity-50"
          >
            <Target size={11} /> {asking ? 'بيسأل...' : 'اسألني عن هدف واقف'}
          </button>
        )}
      </div>
    </motion.div>
  );
}
