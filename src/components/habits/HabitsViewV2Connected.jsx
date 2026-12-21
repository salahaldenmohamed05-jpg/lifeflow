/**
 * HabitsViewV2Connected — the v2 habits screen on the app's real data layer.
 *
 * Same endpoints as HabitsView.jsx:
 *   GET  /habits/today-summary
 *   POST /habits/:id/check-in        (idempotent per day — there is no undo)
 *   POST /habits/:id/log             (count habits, e.g. water 5/8)
 *   POST /habits                     (AddHabitModal)
 *   DELETE /habits/:id
 *
 * Because check-in is one-way for the day, the screen is told allowUndo=false:
 * a finished habit shows a filled check that does not pretend to toggle back.
 */

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { habitAPI } from '../../utils/api';
import useSyncStore from '../../store/syncStore';
import HabitsViewV2 from './HabitsViewV2';
import { AddHabitModal } from './HabitsView';

export default function HabitsViewV2Connected(props) {
  const [showAdd, setShowAdd] = useState(false);
  const queryClient = useQueryClient();
  const { invalidateAll, recordAction } = useSyncStore();

  const { data: habits, isLoading } = useQuery({
    queryKey: ['habits-today'],
    queryFn: () => habitAPI.getTodaySummary(),
    refetchInterval: 60000,
    select: (res) => {
      const d = res?.data?.data || res?.data || {};
      const list = Array.isArray(d.habits) ? d.habits : Array.isArray(d) ? d : [];
      return list.filter((h) => h.is_active !== false);
    },
  });

  const checkIn = useMutation({
    mutationFn: (id) => habitAPI.checkIn(id, {}),
    onSuccess: (res) => {
      invalidateAll();
      recordAction('habit_checkin');
      toast.success(res?.data?.message || 'أحسنت');
    },
    onError: () => toast.error('فشل في تسجيل العادة'),
  });

  const logValue = useMutation({
    mutationFn: ({ id, value }) => habitAPI.logValue(id, { value }),
    onSuccess: () => {
      invalidateAll();
      recordAction('habit_log');
    },
    onError: () => toast.error('فشل في التسجيل'),
  });

  const remove = useMutation({
    mutationFn: (id) => habitAPI.deleteHabit(id),
    onSuccess: () => {
      invalidateAll();
      toast.success('تم حذف العادة');
    },
  });

  const create = useMutation({
    mutationFn: (data) => habitAPI.createHabit(data),
    onSuccess: () => {
      invalidateAll();
      recordAction('habit_created');
      toast.success('تم إنشاء العادة');
      setShowAdd(false);
    },
    onError: (e) => toast.error(e?.message || 'فشل'),
  });

  return (
    <>
      <HabitsViewV2
        {...props}
        habits={habits}
        isLoading={isLoading}
        allowUndo={false}
        onAddHabit={() => setShowAdd(true)}
        onCheckIn={(h) => checkIn.mutate(h.id)}
        onLogValue={(h, value) => logValue.mutate({ id: h.id, value })}
      />

      <AddHabitModal
        isOpen={showAdd}
        onClose={() => setShowAdd(false)}
        onSubmit={(data) => create.mutate(data)}
        isPending={create.isPending}
      />
    </>
  );
}
