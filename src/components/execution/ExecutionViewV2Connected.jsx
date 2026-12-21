/**
 * ExecutionViewV2Connected — the v2 "نفّذ" screen on the app's real data layer.
 *
 * Same endpoints the daily flow already uses:
 *   GET  /daily-flow/status
 *   GET  /daily-flow/plan
 *   POST /daily-flow/start-day
 *   POST /daily-flow/complete-block   { block_id }
 *   POST /daily-flow/skip-block       { block_id }
 *   POST /daily-flow/end-day
 *
 * The narrative stage of the old flow is not rebuilt here: closing the day
 * hands back to the dashboard, where the numbers already show.
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { dailyFlowAPI } from '../../utils/api';
import useSyncStore from '../../store/syncStore';
import ExecutionViewV2 from './ExecutionViewV2';

export default function ExecutionViewV2Connected(props) {
  const queryClient = useQueryClient();
  const { invalidateAll } = useSyncStore();

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['daily-flow-status'] });
    queryClient.invalidateQueries({ queryKey: ['daily-flow-plan'] });
    invalidateAll();
  };

  const status = useQuery({
    queryKey: ['daily-flow-status'],
    queryFn: () => dailyFlowAPI.getStatus(),
    refetchInterval: 60000,
    retry: 1,
    select: (res) => res?.data?.data || {},
  });

  const planQuery = useQuery({
    queryKey: ['daily-flow-plan'],
    queryFn: () => dailyFlowAPI.getPlan(),
    enabled: !!(status.data?.plan_exists || status.data?.state === 'active'),
    retry: 1,
    select: (res) => res?.data?.data || {},
  });

  const startDay = useMutation({
    mutationFn: () => dailyFlowAPI.startDay(),
    onSuccess: () => {
      refresh();
      toast.success('يومك بدأ');
    },
    onError: () => toast.error('فشل بدء اليوم — حاول تاني'),
  });

  const completeBlock = useMutation({
    mutationFn: (block) => dailyFlowAPI.completeBlock({ block_id: block.id }),
    onSuccess: () => {
      refresh();
      toast.success('أحسنت');
    },
    onError: () => toast.error('فشل في إتمام البلوك'),
  });

  const skipBlock = useMutation({
    mutationFn: (block) => dailyFlowAPI.skipBlock({ block_id: block.id }),
    onSuccess: () => refresh(),
    onError: () => toast.error('فشل في تخطي البلوك'),
  });

  const endDay = useMutation({
    mutationFn: () => dailyFlowAPI.endDay({}),
    onSuccess: () => {
      refresh();
      toast.success('اتقفل يومك');
    },
    onError: () => toast.error('فشل في إقفال اليوم'),
  });

  const state = status.isLoading
    ? 'loading'
    : status.data?.state === 'completed'
      ? 'done'
      : planQuery.data?.plan
        ? 'active'
        : 'idle';

  return (
    <ExecutionViewV2
      {...props}
      state={state}
      plan={planQuery.data?.plan || null}
      currentBlock={planQuery.data?.current_block || null}
      progress={planQuery.data?.progress || null}
      isLoading={status.isLoading}
      isMutating={
        startDay.isPending || completeBlock.isPending || skipBlock.isPending || endDay.isPending
      }
      onStartDay={() => startDay.mutate()}
      onCompleteBlock={(block) => completeBlock.mutate(block)}
      onSkipBlock={(block) => skipBlock.mutate(block)}
      onEndDay={() => endDay.mutate()}
    />
  );
}
