/**
 * Auth Store - Zustand
 * =====================
 * إدارة حالة المصادقة والمستخدم
 *
 * HYDRATION FIX: Uses onRehydrateStorage + _hasHydrated flag
 * so index.js knows exactly when persist has finished restoring
 * from localStorage — eliminates the 50ms race condition.
 */

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { authAPI } from '../utils/api';

const useAuthStore = create(
  persist(
    (set, get) => ({
      user: null,
      token: null,
      refreshToken: null,
      isAuthenticated: false,
      isLoading: false,

      // Login — email + password only (Phase 13.1)
      login: async (email, password) => {
        set({ isLoading: true });
        try {
          const response = await authAPI.login({ email, password });
          // Axios response shape: { data: { success, message, data: { user, accessToken, refreshToken } } }
          const outer = response?.data || response;  // { success, message, data: {...} }
          const payload = outer?.data || outer;       // { user, accessToken, refreshToken }
          const { user, accessToken, refreshToken } = payload;

          if (!accessToken) throw new Error('لم يتم استلام رمز المصادقة');

          localStorage.setItem('lifeflow_token', accessToken);
          if (refreshToken) localStorage.setItem('lifeflow_refresh_token', refreshToken);

          set({
            user,
            token: accessToken,
            refreshToken: refreshToken || null,
            isAuthenticated: true,
            isLoading: false,
          });

          return { success: true };
        } catch (error) {
          set({ isLoading: false });
          const msg = error.message || 'فشل تسجيل الدخول';
          return { success: false, message: msg };
        }
      },

      // Register — email only (Phase 13.1)
      register: async (data) => {
        set({ isLoading: true });
        try {
          const response = await authAPI.register(data);
          const outer = response?.data || response;
          const payload = outer?.data || outer;
          const { user, accessToken, refreshToken, verify_required, _sandbox_otp } = payload;

          if (!accessToken) throw new Error('لم يتم استلام رمز المصادقة');

          localStorage.setItem('lifeflow_token', accessToken);
          if (refreshToken) localStorage.setItem('lifeflow_refresh_token', refreshToken);

          set({
            user,
            token: accessToken,
            refreshToken: refreshToken || null,
            isAuthenticated: true,
            isLoading: false,
          });

          return { success: true, verify_required, _sandbox_otp };
        } catch (error) {
          set({ isLoading: false });
          const msg = error?.response?.data?.message || error.message || 'فشل إنشاء الحساب';
          return { success: false, message: msg };
        }
      },

      // Demo Login — instant sandbox access
      demoLogin: async () => {
        set({ isLoading: true });
        try {
          // Each browser gets its own trial account. The id lives in localStorage
          // so reopening the trial brings back the same tasks instead of dropping
          // him into a shared account full of somebody else's demo rows.
          let trialId = null;
          try {
            trialId = localStorage.getItem('lifeflow_trial_id');
            if (!trialId) {
              trialId = (window.crypto?.randomUUID?.() || `t${Date.now()}${Math.random().toString(16).slice(2)}`);
              localStorage.setItem('lifeflow_trial_id', trialId);
            }
          } catch (_e) { trialId = null; }

          const response = await authAPI.demo(trialId);
          const outer = response?.data || response;
          const payload = outer?.data || outer;
          const { user, accessToken, refreshToken } = payload;

          if (!accessToken) throw new Error('فشل الحصول على رمز تجريبي');
          if (payload?.trial_id) {
            try { localStorage.setItem('lifeflow_trial_id', payload.trial_id); } catch (_e) {}
          }

          localStorage.setItem('lifeflow_token', accessToken);
          if (refreshToken) localStorage.setItem('lifeflow_refresh_token', refreshToken);

          set({
            user,
            token: accessToken,
            refreshToken: refreshToken || null,
            isAuthenticated: true,
            isLoading: false,
          });

          return { success: true };
        } catch (error) {
          set({ isLoading: false });
          return { success: false, message: error.message || 'فشل الدخول التجريبي' };
        }
      },

      // Logout
      logout: async () => {
        try {
          await authAPI.logout();
        } catch (e) {}
        localStorage.removeItem('lifeflow_token');
        localStorage.removeItem('lifeflow_refresh_token');
        set({ user: null, token: null, refreshToken: null, isAuthenticated: false });
      },

      // Update user
      updateUser: (userData) => {
        set({ user: { ...get().user, ...userData } });
      },
    }),
    {
      name: 'lifeflow-auth',
      partialize: (state) => ({
        user: state.user,
        token: state.token,
        isAuthenticated: state.isAuthenticated,
      }),
      onRehydrateStorage: () => {
        return () => {
          // Called when Zustand persist finishes restoring from localStorage
          useAuthStore.setState({ _hasHydrated: true });
        };
      },
    }
  )
);

// ── Hydration helpers (no re-render subscription needed) ────────────────────
/**
 * Returns a promise that resolves once the auth store has rehydrated.
 * Safe to call multiple times — resolves immediately if already hydrated.
 * Includes a 2-second safety-net timeout to prevent infinite waiting.
 */
useAuthStore.waitForHydration = () =>
  new Promise((resolve) => {
    if (useAuthStore.getState()._hasHydrated) return resolve();

    const safety = setTimeout(() => {
      unsub();
      resolve(); // proceed even if hydration signal never fired
    }, 2000);

    const unsub = useAuthStore.subscribe((state) => {
      if (state._hasHydrated) {
        clearTimeout(safety);
        unsub();
        resolve();
      }
    });
  });

export default useAuthStore;
