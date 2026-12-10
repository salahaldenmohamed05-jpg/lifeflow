/**
 * AI key settings — the hosted app cannot change its own environment variables,
 * so the key is entered here once and stored in the database.
 */
import { useEffect, useState } from 'react';
import Head from 'next/head';

export default function SettingsAI() {
  const [configured, setConfigured] = useState(null);
  const [key, setKey] = useState('');
  const [status, setStatus] = useState('');
  const [saving, setSaving] = useState(false);
  const [router, setRouter] = useState(null);

  const token = () => (typeof window !== 'undefined' ? localStorage.getItem('lifeflow_token') : null);

  useEffect(() => {
    fetch('/api/v1/settings/ai-key', { headers: { Authorization: `Bearer ${token() || ''}` } })
      .then((r) => r.json())
      .then((d) => setConfigured(Boolean(d?.data?.configured)))
      .catch(() => setConfigured(null));
    fetch('/api/v1/settings/router', { headers: { Authorization: `Bearer ${token() || ''}` } })
      .then((r) => r.json())
      .then((d) => setRouter(d?.data || null))
      .catch(() => setRouter(null));
  }, []);

  async function save(e) {
    e.preventDefault();
    setSaving(true);
    setStatus('');
    try {
      const res = await fetch('/api/v1/settings/ai-key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token() || ''}` },
        body: JSON.stringify({ key }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setConfigured(true);
        setKey('');
        setStatus('تم حفظ المفتاح. الذكاء الاصطناعي هيشتغل من الآن.');
      } else {
        setStatus(data.message || 'ماحصلش حفظ — جرّب تاني.');
      }
    } catch (err) {
      setStatus('مشكلة في الاتصال — جرّب تاني.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div dir="rtl" style={{ minHeight: '100vh', background: 'linear-gradient(135deg,#1A1A2E 0%,#16213E 50%,#0F3460 100%)', color: '#E2E8F0', fontFamily: 'Cairo, system-ui, sans-serif', padding: 20 }}>
      <Head><title>مفتاح الذكاء الاصطناعي — LifeFlow</title></Head>
      <div style={{ maxWidth: 420, margin: '0 auto' }}>
        <h1 style={{ fontSize: 20, fontWeight: 800, marginBottom: 6 }}>🔑 مفتاح الذكاء الاصطناعي</h1>
        <p style={{ fontSize: 13, color: '#94A3B8', marginBottom: 18, lineHeight: 1.7 }}>
          الصق مفتاح Gemini (يبدأ بـ AIza) أو مفتاح Groq (يبدأ بـ gsk_) هنا مرة واحدة. بيتخزن في قاعدة البيانات وبيشتغل فوراً.
        </p>
        <div style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 14, padding: 16, marginBottom: 16 }}>
          الحالة: {configured === null ? '…' : configured ? '✅ المفتاح متسجّل' : '⚠️ مفيش مفتاح — الردود جاهزة من غير موديل'}
        </div>
        <form onSubmit={save}>
          <input
            type="password"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            placeholder="AIza..."
            autoComplete="off"
            style={{ width: '100%', padding: 12, borderRadius: 12, border: '1px solid rgba(255,255,255,0.15)', background: 'rgba(0,0,0,0.25)', color: '#E2E8F0', fontSize: 14, marginBottom: 12 }}
          />
          <button type="submit" disabled={saving || !key} style={{ width: '100%', padding: 12, borderRadius: 12, border: 'none', background: saving ? '#4B5563' : '#6C63FF', color: '#fff', fontSize: 15, fontWeight: 700, fontFamily: 'inherit' }}>
            {saving ? 'جاري الحفظ…' : 'حفظ المفتاح'}
          </button>
        </form>
        {status && <p style={{ marginTop: 14, fontSize: 13, color: '#A78BFA' }}>{status}</p>}

        {router && (
          <div style={{ marginTop: 26, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 14, padding: 16 }}>
            <h2 style={{ fontSize: 15, fontWeight: 800, marginBottom: 4 }}>🧭 توزيع المهام على الموديلات</h2>
            <p style={{ fontSize: 11, color: '#94A3B8', marginBottom: 12, lineHeight: 1.7 }}>
              Groq للمهام السريعة القصيرة، Gemini للمهام الأعمق. كل واحد بديل للتاني لو فشل.
              الجدول ده بيتحسب من سجل آخر ٧ أيام: عدد المحاولات، نسبة النجاح، ومتوسط الزمن.
            </p>
            <table style={{ width: '100%', fontSize: 11, borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ color: '#94A3B8', textAlign: 'right' }}>
                  <th style={{ padding: '4px 6px' }}>نوع المهمة</th>
                  <th style={{ padding: '4px 6px' }}>الموديل</th>
                  <th style={{ padding: '4px 6px' }}>محاولات</th>
                  <th style={{ padding: '4px 6px' }}>نجاح</th>
                  <th style={{ padding: '4px 6px' }}>متوسط</th>
                </tr>
              </thead>
              <tbody>
                {Object.keys(router.rules || {}).map((kind) => {
                  const st = (router.stats || {})[kind] || {};
                  const chosen = (router.preferred || {})[kind];
                  const rows = ['groq', 'gemini'].filter((p) => st[p] || p === chosen);
                  return rows.map((p, i) => {
                    const v = st[p] || { n: 0, ok: 0, avgMs: null };
                    return (
                      <tr key={kind + p} style={{ borderTop: '1px solid rgba(255,255,255,0.06)', color: p === chosen ? '#E2E8F0' : '#94A3B8' }}>
                        <td style={{ padding: '5px 6px' }}>{i === 0 ? kind : ''}</td>
                        <td style={{ padding: '5px 6px' }}>{p === 'groq' ? '⚡ Groq' : '🤖 Gemini'}{p === chosen ? ' •' : ''}</td>
                        <td style={{ padding: '5px 6px' }}>{v.n || 0}</td>
                        <td style={{ padding: '5px 6px' }}>{v.n ? Math.round((v.ok / v.n) * 100) + '%' : '—'}</td>
                        <td style={{ padding: '5px 6px' }}>{v.avgMs ? v.avgMs + 'ms' : '—'}</td>
                      </tr>
                    );
                  });
                })}
              </tbody>
            </table>
            {router.lastRoute && (
              <p style={{ marginTop: 10, fontSize: 11, color: '#A78BFA' }}>
                آخر رد: {router.lastRoute.provider === 'groq' ? '⚡ Groq' : '🤖 Gemini'} · {router.lastRoute.taskKind} · {router.lastRoute.ms}ms
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
