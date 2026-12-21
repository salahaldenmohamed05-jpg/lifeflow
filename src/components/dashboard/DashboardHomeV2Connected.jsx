/**
 * DashboardHomeV2Connected — the v2 dashboard on the app's real data layer.
 *
 * Two jobs:
 *   1. Fetch the dashboard payload exactly the way the old screen does:
 *      GET /dashboard through the shared axios client, so the request carries
 *      the same token and goes through the same 401 → refresh interceptor.
 *      Dashboard.jsx already runs that query for the shell; its result is used
 *      as initial data here, and this screen keeps its own copy so a slow or
 *      failed shell query cannot leave the v2 dashboard blank while every
 *      other screen still shows data.
 *   2. Own the one mutation this screen has: the quick habit log
 *      (POST /habits/:id/check-in — the same call the habits screen makes).
 *      Un-logging is local only, because check-in is one-way for the day.
 *
 * When the payload request comes back 401 (expired session, refresh token also
 * dead) the screen says so and offers a sign-in action instead of showing an
 * empty day, which is what made the old dashboard look logged out.
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { dashboardAPI, habitAPI } from '../../utils/api';
import useSyncStore from '../../store/syncStore';
import useAuthStore from '../../store/authStore';
import DashboardHomeV2 from './DashboardHomeV2';

/** Same unwrap Dashboard.jsx uses for the shell payload. */
function payloadOf(response) {
  return response?.data?.data || null;
}

/** A 401 (or the session-expired message) means the session, not the day. */
function isSessionError(error) {
  const status = error?.response?.status;
  if (status === 401 || status === 403) return true;
  const msg = String(error?.response?.data?.message || error?.message || '');
  return /الجلسة|صلاحية|تسجيل الدخول|Unauthorized|jwt|token/i.test(msg);
}

export default function DashboardHomeV2Connected(props) {
  const queryClient = useQueryClient();
  const { invalidateAll, recordAction } = useSyncStore();

  const shellPayload = props.dashboardData || null;

  // The shell query normally delivers the payload. This screen only runs the
  // same request itself when the shell has nothing to give (still empty, or
  // failed), so the dashboard cannot end up blank while every other screen
  // shows data - and it does not double the request on a healthy load.
  const ownFetch = !shellPayload && !props.isLoading;

  const dashboardQuery = useQuery({
    queryKey: ['dashboard', 'v2'],
    queryFn: dashboardAPI.getDashboard,
    enabled: ownFetch,
    staleTime: 60 * 1000,
    refetchInterval: ownFetch ? 5 * 60 * 1000 : false,
    refetchOnWindowFocus: ownFetch,
    retry: (count, error) => (isSessionError(error) ? false : count < 2),
    retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 8000),
  });

  const payload = payloadOf(dashboardQuery.data) || shellPayload;
  const sessionExpired =
    (props.isError && isSessionError(props.error)) ||
    (dashboardQuery.isError && isSessionError(dashboardQuery.error));

  const checkIn = useMutation({
    mutationFn: (id) => habitAPI.checkIn(id, {}),
    onSuccess: () => {
      invalidateAll();
      recordAction('habit_checkin');
      toast.success('أحسنت');
    },
    onError: () => toast.error('فشل في تسجيل العادة'),
  });

  // Expired session: drop the dead token so the app stops rendering a shell it
  // cannot fill, and send the user to the sign-in screen.
  const handleSignIn = () => {
    try {
      useAuthStore.getState().logout?.();
    } catch (_e) {
      // logout is best effort; the stored session is cleared below anyway
    }
    try {
      // Clear the persisted session synchronously: the store rehydrates from
      // these keys on the reload, and a stale "authenticated" flag would put
      // the user straight back on a dashboard that cannot load.
      ['lifeflow_token', 'lifeflow_refresh_token', 'lifeflow-auth', 'lifeflow_onboarding_done']
        .forEach((key) => window.localStorage.removeItem(key));
    } catch (_e) {}
    if (typeof window !== 'undefined') {
      queryClient.clear();
      window.location.replace('/');
    }
  };

  return (
    <DashboardHomeV2
      {...props}
      dashboardData={payload}
      isLoading={(props.isLoading || dashboardQuery.isLoading) && !payload}
      isError={(props.isError || dashboardQuery.isError) && !payload}
      sessionExpired={sessionExpired}
      refetch={ownFetch ? dashboardQuery.refetch : props.refetch}
      onSignIn={handleSignIn}
      onHabitToggle={(habit, next) => {
        if (next && habit?.id) checkIn.mutate(habit.id);
      }}
    />
  );
}
