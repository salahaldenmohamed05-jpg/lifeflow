/**
 * Phone notifications (Web Push) — client side.
 *
 * The browser subscribes to its own push service with the server's VAPID
 * public key, and the server signs each message. No Firebase, no SDK.
 *
 * Where it works:
 *   Android Chrome / Edge / Firefox — yes, with the tab closed.
 *   Desktop Chrome / Edge / Firefox — yes, with the tab closed.
 *   iPhone / iPad — only after "Add to Home Screen" (iOS 16.4+). A normal
 *                   Safari tab cannot receive push at all, so we tell the
 *                   user that instead of showing a button that does nothing.
 */
import api from './api';

export function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export function isIOS() {
  if (typeof navigator === 'undefined') return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export function isStandalone() {
  if (typeof window === 'undefined') return false;
  return window.matchMedia?.('(display-mode: standalone)').matches ||
    window.navigator.standalone === true;
}

export function pushSupported() {
  if (typeof window === 'undefined') return false;
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

/** What the UI should say right now. */
export async function pushState() {
  if (!pushSupported()) return { state: isIOS() && !isStandalone() ? 'ios-needs-install' : 'unsupported' };

  let config = { enabled: false, publicKey: null, platformNotes: {} };
  try {
    const res = await api.get('/push/public-key');
    config = res.data?.data || config;
  } catch (_e) {
    return { state: 'error', message: 'تعذّر قراءة إعدادات الإشعارات' };
  }

  if (!config.enabled) {
    return { state: 'server-off', config, message: 'الإشعارات مش مفعّلة على السيرفر (مفاتيح VAPID ناقصة)' };
  }

  if (Notification.permission === 'denied') {
    return { state: 'denied', config, message: 'الإشعارات مرفوضة من إعدادات المتصفح' };
  }

  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    if (sub) return { state: 'subscribed', config, endpoint: sub.endpoint };
  } catch (_e) { /* fall through */ }

  return { state: Notification.permission === 'granted' ? 'ready' : 'off', config };
}

/** Ask permission, subscribe this device, and tell the server. */
export async function enablePush() {
  if (!pushSupported()) {
    return { ok: false, message: isIOS() ? 'لازم تضيف التطبيق للشاشة الرئيسية الأول' : 'المتصفح ده مش بيدعم الإشعارات' };
  }

  const configRes = await api.get('/push/public-key');
  const config = configRes.data?.data || {};
  if (!config.enabled || !config.publicKey) {
    return { ok: false, message: 'الإشعارات مش مفعّلة على السيرفر' };
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return { ok: false, message: 'من غير إذن المتصفح مفيش إشعارات توصلك' };
  }

  const reg = await navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready);
  const existing = await reg.pushManager.getSubscription();
  const sub = existing || await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(config.publicKey),
  });

  await api.post('/push/subscribe', {
    subscription: sub.toJSON ? sub.toJSON() : sub,
    platform: isIOS() ? 'ios' : /android/i.test(navigator.userAgent) ? 'android' : 'desktop',
  });

  return { ok: true, message: 'الإشعارات اتفعّلت على الجهاز ده' };
}

/** Stop notifications on this device and forget it on the server. */
export async function disablePush() {
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = reg ? await reg.pushManager.getSubscription() : null;
  if (sub) {
    await api.post('/push/unsubscribe', { endpoint: sub.endpoint }).catch(() => {});
    await sub.unsubscribe();
  } else {
    await api.post('/push/unsubscribe', {}).catch(() => {});
  }
  return { ok: true, message: 'الإشعارات اتوقفت على الجهاز ده' };
}

/** Send a real push right now, to prove the whole path works. */
export async function sendTestPush() {
  const res = await api.post('/push/test');
  return { ok: !!res.data?.success, message: res.data?.message || '', data: res.data?.data };
}
