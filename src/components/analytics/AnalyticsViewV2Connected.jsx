/**
 * AnalyticsViewV2Connected — the v2 analytics screen on the app's real data layer.
 *
 * Same endpoints as AnalyticsView.jsx (the overview tab's data):
 *   GET /performance/dashboard
 *   GET /performance/history?days=30
 *   GET /analytics/summary
 *   GET /analytics/overview
 *   GET /insights
 *   GET /insights/productivity-tips      (the "new insights" action)
 *
 * The weekly-audit tab of the old screen is not rebuilt; its row hands back to
 * the existing performance view so nothing is lost.
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import api, { analyticsAPI } from '../../utils/api';
import AnalyticsViewV2 from './AnalyticsViewV2';

export default function AnalyticsViewV2Connected({ userPlan, onViewChange }) {
  const queryClient = useQueryClient();
  const isPremium = ['premium', 'enterprise', 'trial'].includes(userPlan);

  const perfDash = useQuery({
    queryKey: ['performance-dashboard'],
    queryFn: () => api.get('/performance/dashboard'),
    refetchInterval: 5 * 60 * 1000,
    retry: 1,
  });

  const perfHistory = useQuery({
    queryKey: ['performance-history'],
    queryFn: () => api.get('/performance/history?days=30'),
    retry: 1,
  });

  const summaryQuery = useQuery({
    queryKey: ['analytics-summary'],
    queryFn: analyticsAPI.getSummary,
    retry: 1,
    staleTime: 5 * 60 * 1000,
  });

  const overviewQuery = useQuery({
    queryKey: ['analytics-overview'],
    queryFn: analyticsAPI.getOverview,
    retry: 1,
    staleTime: 5 * 60 * 1000,
  });

  const insightsQuery = useQuery({
    queryKey: ['insights'],
    queryFn: () => api.get('/insights'),
    retry: 1,
    staleTime: 5 * 60 * 1000,
  });

  const generate = useMutation({
    mutationFn: () => api.get('/insights/productivity-tips'),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['insights'] });
      toast.success('تم توليد رؤى جديدة');
    },
    onError: () => toast.error('فشل في توليد الرؤى'),
  });

  const dash = perfDash.data?.data?.data || perfDash.data?.data || {};
  const raw30 = perfHistory.data?.data?.data?.history || perfHistory.data?.data?.data || [];
  const rawInsights = insightsQuery.data?.data?.data?.insights || insightsQuery.data?.data?.data || [];

  return (
    <AnalyticsViewV2
      todayScore={dash.today_score}
      history7={Array.isArray(dash.history_7d) ? dash.history_7d : []}
      history30={Array.isArray(raw30) ? raw30 : []}
      summary={summaryQuery.data?.data?.data || null}
      overview={overviewQuery.data?.data?.data || null}
      insights={Array.isArray(rawInsights) ? rawInsights : []}
      isLoading={perfDash.isLoading && summaryQuery.isLoading}
      isPremium={isPremium}
      isGenerating={generate.isPending}
      onGenerateInsights={() => generate.mutate()}
      onViewChange={onViewChange}
    />
  );
}
