/**
 * Home Page / Dashboard — Phase 4: Daily Execution Flow Entry Point
 * ===================================================================
 * FIXES:
 * - Hard 2-second max on loading screen (was 5s — too long)
 * - Skip button after 1 second
 * - Hydration check simplified — if localStorage has token, proceed immediately
 * - NEVER block user from dashboard
 */

import { useEffect, useState, useRef, useCallback } from 'react';
import dynamic from 'next/dynamic';
import useAuthStore from '../store/authStore';
import { checkBackendHealth, profileAPI } from '../utils/api';
import LoginPage from './login';

// Lazy-load Dashboard
const Dashboard = dynamic(() => import('../components/dashboard/Dashboard'), {
  ssr: false,
  loading: () => (
    <div className="min-h-screen animated-bg flex items-center justify-center" dir="rtl">
      <div className="text-center">
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-gradient-to-br from-primary-500 to-secondary-500 mb-4 shadow-glow">
          <span className="text-3xl animate-pulse">✨</span>
        </div>
        <p className="text-gray-400 text-sm">جاري تحميل لوحة التحكم...</p>
        <div className="flex justify-center mt-3">
          <div className="w-6 h-6 border-2 border-primary-500/30 border-t-primary-500 rounded-full animate-spin" />
        </div>
      </div>
    </div>
  ),
});

// Lazy-load Onboarding
const OnboardingFlow = dynamic(() => import('../components/onboarding/OnboardingFlow'), {
  ssr: false,
});

// ── Loading Screen Component ────────────────────────────────────────────────
function LoadingScreen({ message, onSkip }) {
  const [showSkip, setShowSkip] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setShowSkip(true), 1000);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div className="min-h-screen animated-bg flex items-center justify-center" dir="rtl">
      <div className="text-center">
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-gradient-to-br from-primary-500 to-secondary-500 mb-4 shadow-glow">
          <span className="text-3xl animate-pulse">✨</span>
        </div>
        <p className="text-gray-400 text-sm mb-2">{message}</p>
        <div className="flex justify-center mt-3">
          <div className="w-6 h-6 border-2 border-primary-500/30 border-t-primary-500 rounded-full animate-spin" />
        </div>
        {showSkip && onSkip && (
          <button
            onClick={onSkip}
            className="mt-4 px-5 py-2 text-xs text-gray-500 hover:text-primary-400 hover:bg-white/5 rounded-xl transition-all"
          >
            تخطي ←
          </button>
        )}
      </div>
    </div>
  );
}

export default function HomePage() {
  // Phase 13.3: Subscribe to isAuthenticated reactively so the UI updates
  // immediately after demoLogin/login writes to the store (no router.push loop).
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const [hydrated, setHydrated] = useState(false);
  const mountRef = useRef(false);

  useEffect(() => {
    if (mountRef.current) return;
    mountRef.current = true;

    // Quick check: if store already hydrated, proceed immediately
    if (useAuthStore.getState()._hasHydrated) {
      setHydrated(true);
      return;
    }

    // Also check localStorage directly — if token exists, don't wait
    try {
      const stored = localStorage.getItem('lifeflow-auth');
      if (stored) {
        const parsed = JSON.parse(stored);
        // Token exists → proceed; the reactive subscription will re-render when
        // Zustand finishes hydrating the real isAuthenticated value
        if (parsed?.state?.isAuthenticated || !parsed?.state?.isAuthenticated) {
          setHydrated(true);
          return;
        }
      } else {
        // No stored auth at all → proceed immediately (no auth = show login)
        setHydrated(true);
        return;
      }
    } catch (_) {}

    // Wait for persist middleware hydration signal
    useAuthStore.waitForHydration().then(() => setHydrated(true));

    // Hard cap: never block more than 600ms
    const hardTimeout = setTimeout(() => setHydrated(true), 600);
    return () => clearTimeout(hardTimeout);
  }, []);

  // Background health check (never blocks rendering)
  useEffect(() => {
    if (!hydrated) return;
    if (useAuthStore.getState().isAuthenticated) {
      checkBackendHealth().catch(() => {});
    }
  }, [hydrated]);

  if (!hydrated) {
    return <LoadingScreen message="جاري التحميل..." onSkip={() => setHydrated(true)} />;
  }

  if (!isAuthenticated) {
    return <LoginPage />;
  }

  return <DashboardWithOnboarding />;
}

// ── Dashboard with Onboarding Wrapper ────────────────────────────────────
// Phase 13+: Onboarding state stored in DB (not localStorage) to prevent
//            repeat onboarding across sessions and devices.
function DashboardWithOnboarding() {
  const { user } = useAuthStore();
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [checked, setChecked] = useState(false);

  // The old trial button dropped everyone into one shared account
  // (demo@lifeflow.app) that still holds other people's rows. A session on it is
  // signed out here, so nobody lands on that board again; pressing "تجربة" then
  // creates a private trial account of his own.
  useEffect(() => {
    if (user?.email === 'demo@lifeflow.app') {
      try { localStorage.removeItem('lifeflow_token'); localStorage.removeItem('lifeflow_refresh_token'); } catch (_e) {}
      useAuthStore.getState().logout?.();
    }
  }, [user?.email]);

  useEffect(() => {
    let cancelled = false;

    async function checkOnboardingStatus() {
      // Fast path: if the auth store already has onboarding_completed = true, skip
      const authUser = useAuthStore.getState().user;
      if (authUser?.onboarding_completed === true) {
        if (!cancelled) { setShowOnboarding(false); setChecked(true); }
        return;
      }

      // Also check localStorage as a fast cache (set when we call the API)
      const localFlag = localStorage.getItem('lifeflow_onboarding_done');
      if (localFlag === 'true') {
        if (!cancelled) { setShowOnboarding(false); setChecked(true); }
        return;
      }

      // Check DB — the definitive source of truth
      try {
        const res = await profileAPI.getOnboardingStatus();
        const done = res?.data?.data?.onboarding_completed === true;
        if (done) {
          // Cache result locally for fast subsequent loads
          localStorage.setItem('lifeflow_onboarding_done', 'true');
        }
        if (!cancelled) {
          setShowOnboarding(!done);
          setChecked(true);
        }
      } catch {
        // If API fails (network error, etc.) fall back to localStorage only
        if (!cancelled) {
          setShowOnboarding(false); // Don't block the user if check fails
          setChecked(true);
        }
      }
    }

    checkOnboardingStatus();
    return () => { cancelled = true; };
  }, []);

  const handleOnboardingComplete = useCallback(async (data) => {
    setShowOnboarding(false);
    // Persist to DB (primary) and localStorage (cache)
    try {
      await profileAPI.completeOnboarding({
        role:        data?.role        || undefined,
        focus_areas: data?.focus_areas || undefined,
      });
      localStorage.setItem('lifeflow_onboarding_done', 'true');
    } catch {
      // Even if DB save fails, don't re-show onboarding — mark locally
      localStorage.setItem('lifeflow_onboarding_done', 'true');
    }
  }, []);

  if (!checked) return null;

  if (showOnboarding) {
    return (
      <OnboardingFlow
        onComplete={handleOnboardingComplete}
        userName={user?.name?.split(' ')[0]}
      />
    );
  }

  return <Dashboard />;
}
