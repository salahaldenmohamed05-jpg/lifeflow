/**
 * DashboardHomeV2Connected — the v2 dashboard on the app's real data layer.
 *
 * The dashboard payload already arrives as a prop from Dashboard.jsx
 * (GET /dashboard). The only mutation this screen owns is the quick habit
 * log, which is POST /habits/:id/check-in — the same call the habits screen
 * makes. Un-logging is local only, because check-in is one-way for the day.
 */

import { useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { habitAPI } from '../../utils/api';
import useSyncStore from '../../store/syncStore';
import DashboardHomeV2 from './DashboardHomeV2';

export default function DashboardHomeV2Connected(props) {
  const queryClient = useQueryClient();
  const { invalidateAll, recordAction } = useSyncStore();

  const checkIn = useMutation({
    mutationFn: (id) => habitAPI.checkIn(id, {}),
    onSuccess: () => {
      invalidateAll();
      recordAction('habit_checkin');
      toast.success('أحسنت');
    },
    onError: () => toast.error('فشل في تسجيل العادة'),
  });

  return (
    <DashboardHomeV2
      {...props}
      onHabitToggle={(habit, next) => {
        if (next && habit?.id) checkIn.mutate(habit.id);
      }}
    />
  );
}
