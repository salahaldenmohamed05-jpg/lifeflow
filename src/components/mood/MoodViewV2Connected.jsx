/**
 * MoodViewV2Connected — the v2 mood screen on the app's real data layer.
 *
 * Same endpoints as MoodView.jsx:
 *   GET  /mood/today
 *   GET  /mood/analytics?days=30
 *   GET  /mood/history?days=14
 *   POST /mood/check-in     { mood_score, emotions, note }
 *
 * The response shapes differ between routes, so the normalising that MoodView
 * does is repeated here rather than assumed.
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { moodAPI } from '../../utils/api';
import useSyncStore from '../../store/syncStore';
import MoodViewV2 from './MoodViewV2';

export default function MoodViewV2Connected(props) {
  const queryClient = useQueryClient();
  const { invalidateAll, recordAction } = useSyncStore();

  const todayQuery = useQuery({
    queryKey: ['mood-today'],
    queryFn: () => moodAPI.getTodayMood(),
    retry: 1,
  });

  const statsQuery = useQuery({
    queryKey: ['mood-stats'],
    queryFn: () => moodAPI.getMoodStats(30),
  });

  const logQuery = useQuery({
    queryKey: ['mood-log'],
    queryFn: () => moodAPI.getMoodLog(14),
  });

  const logMood = useMutation({
    mutationFn: (payload) =>
      moodAPI.logMood({
        mood_score: payload.score,
        emotions: payload.emotions,
        note: payload.note,
      }),
    onSuccess: (data) => {
      invalidateAll();
      recordAction('mood_logged');
      queryClient.invalidateQueries({ queryKey: ['mood-today'] });
      queryClient.invalidateQueries({ queryKey: ['mood-stats'] });
      queryClient.invalidateQueries({ queryKey: ['mood-log'] });
      toast.success(data?.data?.message || 'تم تسجيل مزاجك');
    },
    onError: () => toast.error('فشل في تسجيل المزاج'),
  });

  const todayRaw = todayQuery.data?.data;
  const today = todayRaw
    ? {
        logged_today: todayRaw.has_checked_in || !!todayRaw.data,
        mood_score: todayRaw.data?.mood_score,
        emotions: todayRaw.data?.emotions || [],
        note: todayRaw.data?.journal_entry || todayRaw.data?.note,
        ai_insight: todayRaw.data?.ai_recommendation || todayRaw.data?.ai_analysis,
      }
    : null;

  const statsRaw = statsQuery.data?.data?.data || statsQuery.data?.data;
  const stats = statsRaw
    ? {
        average: parseFloat(statsRaw.average_mood) || 0,
        streak: statsRaw.streak || 0,
        total_entries: statsRaw.total_entries || statsRaw.mood_by_day?.length || 0,
      }
    : null;

  const logRaw = logQuery.data?.data?.data || logQuery.data?.data;
  const entries = logRaw?.entries || (Array.isArray(logRaw) ? logRaw : []);

  return (
    <MoodViewV2
      {...props}
      today={today}
      stats={stats}
      log={entries}
      isLoading={todayQuery.isLoading}
      isSaving={logMood.isPending}
      onLog={(payload) => logMood.mutate(payload)}
    />
  );
}
