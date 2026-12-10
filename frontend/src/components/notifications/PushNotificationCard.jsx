/**
 * PushNotificationCard — turns phone notifications on/off from the app itself.
 *
 * It sits on top of the in-app notification center: the center keeps working
 * exactly as before, and this card adds the "reach the phone with the app
 * closed" part.
 */
import { useEffect, useState } from 'react';
import { Bell, BellOff, Send, Smartphone, CheckCircle2, AlertCircle } from 'lucide-react';
import toast from 'react-hot-toast';
import { pushState, enablePush, disablePush, sendTestPush, isIOS, isStandalone } from '../../utils/push';

export default function PushNotificationCard() {
  const [info, setInfo] = useState({ state: 'loading' });
  const [busy, setBusy] = useState(false);

  const refresh = async () => {
    try {
      setInfo(await pushState());
    } catch (_e) {
      setInfo({ state: 'error', message: 'تعذّر قراءة حالة الإشعارات' });
    }
  };

  useEffect(() => { refresh(); }, []);

  const onEnable = async () => {
    setBusy(true);
    try {
      const res = await enablePush();
      if (res.ok) toast.success(res.message); else toast.error(res.message);
    } catch (e) {
      toast.error(e?.response?.data?.message || 'فشل تفعيل الإشعارات');
    }
    setBusy(false);
    refresh();
  };

  const onDisable = async () => {
    setBusy(true);
    try {
      const res = await disablePush();
      toast.success(res.message);
    } catch (_e) {
      toast.error('فشل إيقاف الإشعارات');
    }
    setBusy(false);
    refresh();
  };

  const onTest = async () => {
    setBusy(true);
    try {
      const res = await sendTestPush();
      if (res.ok) toast.success(res.message || 'اتبعت — استنى الإشعار على الجهاز');
      else toast.error(res.message || 'مفيش جهاز مفعّل');
    } catch (e) {
      toast.error(e?.response?.data?.message || 'الإرسال فشل');
    }
    setBusy(false);
  };

  const subscribed = info.state === 'subscribed';
  const iosHint = isIOS() && !isStandalone();

  const headline = subscribed
    ? 'شغالة على الجهاز ده'
    : info.state === 'denied' ? 'المتصفح رافض الإشعارات'
    : info.state === 'server-off' ? 'مقفولة من السيرفر'
    : 'مقفولة';

  const detail = (() => {
    switch (info.state) {
      case 'subscribed':
        return 'التذكيرات اللي بتظبطها هتوصلك على الموبايل حتى لو التطبيق مقفول.';
      case 'denied':
        return 'افتح إعدادات الموقع في المتصفح واسمح بالإشعارات، وبعدها ارجع هنا.';
      case 'server-off':
        return 'مفاتيح VAPID مش متظبطة على السيرفر. شغّل ./start.sh مرة واحدة وهيولّدها.';
      case 'unsupported':
        return iosHint
          ? 'على الآيفون: اضغط زر المشاركة ← «إضافة إلى الشاشة الرئيسية»، وبعدها افتح التطبيق من الأيقونة وفعّل الإشعارات من هنا.'
          : 'المتصفح ده مش بيدعم الإشعارات. جرّب Chrome على أندرويد أو على الكمبيوتر.';
      case 'ios-needs-install':
        return 'على الآيفون: اضغط زر المشاركة ← «إضافة إلى الشاشة الرئيسية»، وبعدها افتح التطبيق من الأيقونة وفعّل الإشعارات من هنا.';
      case 'error':
        return info.message || 'حصل خطأ في قراءة الحالة.';
      case 'loading':
        return 'بنتحقق من حالة الإشعارات...';
      default:
        return 'فعّلها عشان التذكيرات توصلك والتطبيق مقفول — من غير ما تفتح التطبيق.';
    }
  })();

  const canEnable = ['off', 'ready'].includes(info.state);

  return (
    <div className="glass-card rounded-2xl p-4 border border-white/10">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${
            subscribed ? 'bg-green-500/15 text-green-400' : 'bg-primary-500/15 text-primary-400'
          }`}>
            {subscribed ? <CheckCircle2 size={20} /> : <Smartphone size={20} />}
          </div>
          <div>
            <p className="font-bold text-white text-sm flex items-center gap-2">
              الإشعارات على الموبايل
              <span className={`text-[10px] px-2 py-0.5 rounded-full ${
                subscribed ? 'bg-green-500/15 text-green-400' : 'bg-white/10 text-gray-400'
              }`}>{headline}</span>
            </p>
            <p className="text-xs text-gray-400 mt-1 leading-relaxed">{detail}</p>
            {subscribed && (
              <p className="text-[11px] text-gray-500 mt-1">
                أندرويد: بتشتغل والتطبيق مقفول · آيفون: بعد الإضافة للشاشة الرئيسية (iOS 16.4+)
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-2 flex-shrink-0">
          {subscribed ? (
            <button
              onClick={onDisable}
              disabled={busy}
              className="flex items-center gap-1.5 text-xs px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-gray-300 transition-colors disabled:opacity-50"
            >
              <BellOff size={13} /> إيقاف
            </button>
          ) : (
            <button
              onClick={onEnable}
              disabled={busy || !canEnable}
              className="flex items-center gap-1.5 text-xs px-3 py-2 rounded-xl bg-primary-500/20 hover:bg-primary-500/30 text-primary-300 transition-colors disabled:opacity-40"
            >
              <Bell size={13} /> تفعيل
            </button>
          )}
          <button
            onClick={onTest}
            disabled={busy}
            className="flex items-center gap-1.5 text-xs px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-gray-300 transition-colors disabled:opacity-40"
            title="يبعت إشعار حقيقي للجهاز"
          >
            <Send size={13} /> تجربة
          </button>
        </div>
      </div>

      {info.state === 'denied' && (
        <p className="flex items-center gap-1.5 text-[11px] text-yellow-400/90 mt-3">
          <AlertCircle size={12} /> لو مش لاقي الإعدادات: اضغط علامة القفل جنب العنوان في المتصفح ← الإشعارات ← السماح.
        </p>
      )}
    </div>
  );
}
