---
title: LifeFlow
emoji: 🌱
colorFrom: green
colorTo: indigo
sdk: static
app_port: 7860
pinned: false
---

# LifeFlow — مساعدك الشخصي الذكي

تطبيق حياة يومي كامل: مهام، عادات، مزاج، أهداف، خطة يوم، ومساعد شخصي (VA) بيرد بالعربي،
بيسأل عن يومك، بيفتكر بين الجلسات، وبيمشي على خطة الأسبوع.

- **الواجهة:** Next.js 14 (عربي، RTL)
- **الخادم:** Express + Sequelize
- **قاعدة البيانات:** PostgreSQL (Neon)
- **الإشعارات:** Web Push (VAPID) — من غير Firebase

## تشغيل محلي

```bash
# الخادم
cd backend && npm install && npm start

# الواجهة
cd frontend && npm install && npm run dev
```

## النشر

الصورة واحدة: `Dockerfile` في الجذر يبني الواجهة والخادم، و`deploy/proxy.js` بيقدّم الاتنين على بورت واحد.

> ملاحظة: الـ Space ده **عام**، يعني الكود ظاهر لأي حد يفتح الصفحة. مفيش فيه أي بيانات شخصية
> ولا أي مفاتيح (الأسرار كلها متخزنة في Settings → Secrets). ينفع يتحوّل لريبو خاص بعدين
> من غير أي تغيير في الكود.
