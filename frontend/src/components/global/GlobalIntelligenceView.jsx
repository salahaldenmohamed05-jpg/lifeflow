/**
 * GlobalIntelligenceView — Phase 13: Global Intelligence
 * ======================================================
 * Benchmark comparisons and platform patterns.
 *
 * Every figure on this screen comes from the backend, and the backend only
 * computes averages from real users. When there are not enough users yet the
 * screen says so in Arabic instead of showing a made-up percentage.
 */
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { adaptiveAPI } from '../../utils/api';

const MetricBar = ({ label, userVal, globalVal, unit = '' }) => {
  const hasBoth = userVal !== null && userVal !== undefined && globalVal !== null && globalVal !== undefined;
  const max = Math.max(userVal ?? 0, globalVal ?? 0, 1);
  const userPct = Math.min(100, ((userVal ?? 0) / max) * 100);
  const globalPct = Math.min(100, ((globalVal ?? 0) / max) * 100);
  const better = (userVal ?? 0) >= (globalVal ?? 0);
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-xs">
        <span className="text-gray-400">{label}</span>
        <span className={better ? 'text-green-400' : 'text-yellow-400'}>
          أنت: {userVal ?? '—'}{unit}{hasBoth ? ` | متوسط المنصة: ${globalVal}${unit}` : ''}
        </span>
      </div>
      {/* No bar without a platform average to compare against — a full-width bar
          would look like 100% progress. */}
      {hasBoth && (
        <div className="flex gap-1 h-2">
          <div className="flex-1 bg-surface-600 rounded-full overflow-hidden">
            <div className={`h-full rounded-full transition-all duration-700 ${better ? 'bg-green-500' : 'bg-yellow-500'}`}
              style={{ width: `${userPct}%` }} />
          </div>
          <div className="flex-1 bg-surface-600 rounded-full overflow-hidden">
            <div className="h-full rounded-full bg-gray-500 transition-all duration-700" style={{ width: `${globalPct}%` }} />
          </div>
        </div>
      )}
    </div>
  );
};

const METRIC_LABELS = {
  productivity: 'الإنتاجية',
  mood: 'المزاج',
  energy: 'الطاقة',
  tasks: 'المهام',
  task_completion: 'إنجاز المهام',
  habits: 'العادات',
};

export default function GlobalIntelligenceView() {
  const { data: benchData, isLoading: benchLoading } = useQuery({
    queryKey: ['benchmark'],
    queryFn: () => adaptiveAPI.getBenchmark(),
    staleTime: 10 * 60 * 1000,
  });

  const { data: globalData, isLoading: globalLoading } = useQuery({
    queryKey: ['global-insights'],
    queryFn: () => adaptiveAPI.getGlobalInsights(),
    staleTime: 30 * 60 * 1000,
  });

  const bench = benchData?.data?.data;
  const global = globalData?.data?.data;

  const benchAvailable = bench?.available === true;
  const globalAvailable = global?.available === true;

  // The backend returns both shapes: `comparisons` (array) and `comparison` (keyed).
  const comparisonEntries = bench?.comparisons?.length
    ? bench.comparisons.map(c => [c.label, { user: c.user_value, global: c.global_avg }])
    : Object.entries(bench?.comparison || {});

  return (
    <div className="space-y-5 p-4" dir="rtl">
      <div className="flex items-center gap-3">
        <span className="text-3xl">🌍</span>
        <div>
          <h1 className="text-2xl font-bold text-white">الذكاء العالمي</h1>
          <p className="text-gray-400 text-sm">مقارنة أرقامك بمستخدمي التطبيق</p>
        </div>
      </div>

      {/* Overall benchmark score */}
      {!benchLoading && bench && (
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="card p-6 text-center">
          <p className="text-gray-400 text-sm mb-1">ترتيبك بين المستخدمين</p>
          <div className="flex justify-center items-end gap-2">
            <span className="text-6xl font-black text-white">
              {benchAvailable && bench.overall_percentile ? bench.overall_percentile : '—'}
            </span>
            {benchAvailable && bench.overall_percentile ? <span className="text-gray-400 text-lg mb-1">%</span> : null}
          </div>
          <p className="text-gray-400 text-xs mt-2 leading-relaxed">
            {benchAvailable && bench.overall_percentile
              ? `أنت أفضل من ${bench.overall_percentile}% من مستخدمي التطبيق (${bench.sample_users} مستخدم)`
              : (bench.message || 'اجمع المزيد من البيانات لتحديد ترتيبك')}
          </p>
        </motion.div>
      )}

      {/* Benchmark comparisons */}
      <div className="card p-5 space-y-4">
        <h2 className="text-white font-bold text-sm flex items-center gap-2">
          <span>📊</span> مقارنة مع متوسط المستخدمين
        </h2>
        {benchLoading ? (
          <div className="flex justify-center py-6"><div className="loading-spinner" /></div>
        ) : comparisonEntries.length > 0 ? (
          <div className="space-y-4">
            {comparisonEntries.slice(0, 6).map(([key, val]) => (
              <MetricBar key={key}
                label={METRIC_LABELS[key] || key}
                userVal={typeof val === 'object' ? val.user : val}
                globalVal={typeof val === 'object' ? val.global : undefined} />
            ))}
            {!benchAvailable && (
              <p className="text-xs text-gray-500 pt-1">
                {bench?.message || 'المقارنة هتظهر لما يبقى فيه مستخدمين كفاية.'}
              </p>
            )}
          </div>
        ) : (
          <p className="text-gray-500 text-center py-4 text-sm">
            {bench?.message || 'سجّل بياناتك كل يوم عشان تشوف المقارنة.'}
          </p>
        )}
      </div>

      {/* Personal insights */}
      {bench?.insights?.length > 0 && (
        <div className="card p-5 space-y-3">
          <h2 className="text-white font-bold text-sm">💡 رؤى مخصصة</h2>
          {bench.insights.map((ins, i) => (
            <motion.div key={i} initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }}
              transition={{ delay: i * 0.1 }}
              className="flex items-start gap-3 p-3 bg-surface-700/50 rounded-xl">
              <span className="text-xl">{ins.icon || '💡'}</span>
              <div>
                <p className="text-white text-sm font-medium">{ins.title || ins}</p>
                {ins.message && <p className="text-gray-400 text-xs">{ins.message}</p>}
              </div>
            </motion.div>
          ))}
        </div>
      )}

      {/* Platform numbers */}
      {!globalLoading && global && (
        <div className="card p-5">
          <h2 className="text-white font-bold text-sm mb-1">📈 أرقام المنصة</h2>
          <p className="text-gray-500 text-xs mb-4">{global.message}</p>
          {globalAvailable ? (
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3 text-center">
              {[
                { label: 'متوسط الإنتاجية', val: global.benchmarks?.avg_productivity_score ?? '—' },
                { label: 'متوسط المزاج', val: global.benchmarks?.avg_mood_score != null ? `${global.benchmarks.avg_mood_score}/10` : '—' },
                { label: 'متوسط الطاقة', val: global.benchmarks?.avg_energy_score ?? '—' },
                { label: 'إنجاز المهام', val: global.benchmarks?.avg_task_completion != null ? `${global.benchmarks.avg_task_completion}%` : '—' },
                { label: 'اتساق العادات', val: global.benchmarks?.avg_habit_consistency != null ? `${global.benchmarks.avg_habit_consistency}%` : '—' },
                { label: 'مستخدمون في الحساب', val: global.sample_users ?? '—' },
              ].map((s, i) => (
                <div key={i} className="p-3 bg-surface-700/50 rounded-xl">
                  <p className="text-gray-400 text-xs">{s.label}</p>
                  <p className="text-white font-bold text-lg">{s.val}</p>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-4 bg-surface-700/50 rounded-xl text-center">
              <p className="text-gray-300 text-sm">📊 لسه مفيش أرقام منفّذة كفاية</p>
              <p className="text-gray-500 text-xs mt-1">
                الأرقام دي بتتحسب من مستخدمين حقيقيين. عندنا {global.sample_users ?? 0} مستخدم ببيانات،
                ومحتاجين {global.min_sample_users ?? 5}.
              </p>
            </div>
          )}

          {global.top_patterns?.length > 0 && (
            <div className="mt-4 space-y-2">
              {global.top_patterns.map((p, i) => (
                <div key={i} className="flex items-start gap-2 text-xs">
                  <span>{p.icon}</span>
                  <div>
                    <p className="text-gray-300">{p.finding}</p>
                    <p className="text-gray-500">{p.source}</p>
                  </div>
                </div>
              ))}
            </div>
          )}

          {global.productivity_tips?.length > 0 && (
            <div className="mt-5 pt-4 border-t border-white/5 space-y-2">
              <p className="text-gray-400 text-xs font-semibold">💡 نصائح</p>
              {global.productivity_tips.slice(0, 3).map((t, i) => (
                <p key={i} className="text-gray-400 text-xs">• {t.tip}</p>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
