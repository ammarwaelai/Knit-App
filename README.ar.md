<div dir="rtl">

<div align="center">

<p>
  <a href="./README.md">English</a> &nbsp;|&nbsp; <strong>العربية 🇪🇬</strong> &nbsp;|&nbsp; <a href="./SECURITY.md">🛡️ سياسة الأمان</a> &nbsp;|&nbsp; <a href="./CONTRIBUTING.md">🤝 المساهمة في المشروع</a> &nbsp;|&nbsp; <a href="./THIRD_PARTY_NOTICES.md">📄 إشعارات الطرف الثالث</a>
</p>

<h1>Knit v1.0.1 Beta</h1>

<p>
  <strong>منظومة ربط وتحكم مفتوحة المصدر 100% (GNU GPL-3.0)، محصّنة أمنياً، وخفيفة جدًا بين كمبيوتر ويندوز وموبايل أندرويد.</strong><br/>
  <strong>اتحكم في جهازك بالكامل عن بُعد (PC Remote) حتى لو بعيد عنه بكيلومترات على 4G/5G</strong>، وانقل الملفات والفولدرات الكاملة محلياً بـ <strong>0 ميجا إنترنت (ميزة تجريبية — Experimental)</strong>، واعرض شاشة الموبايل 60fps، وحوّل كاميرا موبايلك لويب كام 1080p 60fps، واتحكم في الميديا وديسكورد وتنبيهات الذكاء الاصطناعي — <strong>مجاني بالكامل، بدون حسابات، بدون تتبع، وبدون أي تشويش للكود (Zero Obfuscation).</strong>
</p>

<p>
  <a href="./LICENSE">
    <img src="https://img.shields.io/badge/Open%20Source-GNU%20GPL--3.0-10b981?style=for-the-badge&logo=gnu&logoColor=white" alt="مفتوح المصدر: GNU GPL-3.0" />
  </a>
  <a href="https://github.com/ammarwaelai/Knit-App/actions/workflows/security-ci.yml">
    <img src="https://img.shields.io/github/actions/workflow/status/ammarwaelai/Knit-App/security-ci.yml?style=for-the-badge&logo=githubactions&logoColor=white&label=Security%20CI%20(21%2F21)" alt="حالة فحص الأمان التلقائي" />
  </a>
  <a href="https://github.com/ammarwaelai/Knit-App/releases/latest">
    <img src="https://img.shields.io/github/v/release/ammarwaelai/Knit-App?include_prereleases&style=for-the-badge&color=e83b4a&label=%D8%A7%D9%84%D8%A5%D8%B5%D8%AF%D8%A7%D8%B1" alt="أحدث إصدار" />
  </a>
  <img src="https://img.shields.io/badge/Windows-10%20%2F%2011-0078D6?style=for-the-badge&logo=windows&logoColor=white" alt="ويندوز 10 و 11" />
  <img src="https://img.shields.io/badge/Android-7.0%2B-3DDC84?style=for-the-badge&logo=android&logoColor=white" alt="أندرويد 7.0+" />
  <img src="https://img.shields.io/badge/%D8%AA%D8%AD%D9%83%D9%85%20%D8%B9%D9%86%20%D8%A8%D9%8F%D8%B9%D8%AF-%D9%85%D9%86%20%D8%A3%D9%8A%20%D9%85%D9%83%D8%A7%D9%86%20(4G%20%2F%205G)-7c3aed?style=for-the-badge&logo=cloudflare&logoColor=white" alt="تحكم عن بُعد من أي مكان (4G / 5G)" />
  <img src="https://img.shields.io/badge/%D9%86%D9%82%D9%84%20%D9%85%D9%84%D9%81%D8%A7%D8%AA%20%D9%85%D8%AD%D9%84%D9%8A-0%20MB%20%D9%86%D8%AA%20(Experimental)-f59e0b?style=for-the-badge" alt="نقل ملفات محلي 0 ميجا نت (تجريبي)" />
  <img src="https://img.shields.io/badge/%D8%B5%D9%8F%D9%86%D8%B9%20%D9%81%D9%8A-%D9%85%D8%B5%D8%B1%20%F0%9F%87%AA%F0%9F%87%AC-1f2937?style=for-the-badge" alt="صُنع في مصر" />
</p>

<p>
  <a href="https://github.com/ammarwaelai/Knit-App/releases/latest/download/Knit-v1.0.1-Beta-Setup.exe">
    <strong>⬇️ تحميل نسخة الكمبيوتر — Windows (.exe)</strong>
  </a>
  &nbsp;&nbsp;•&nbsp;&nbsp;
  <a href="https://github.com/ammarwaelai/Knit-App/releases/latest/download/Knit-v1.0.1-Beta.apk">
    <strong>📱 تحميل نسخة الأندرويد — Android (.apk)</strong>
  </a>
  &nbsp;&nbsp;•&nbsp;&nbsp;
  <a href="https://github.com/ammarwaelai/Knit-App/releases">
    <strong>📦 الإصدارات وسجل التحديثات</strong>
  </a>
  &nbsp;&nbsp;•&nbsp;&nbsp;
  <a href="#security-architecture">
    <strong>🛡️ تفاصيل الحماية والأمان</strong>
  </a>
</p>

</div>

<img width="2400" height="1350" alt="عرض Knit v1.0.1 Beta" src="https://github.com/user-attachments/assets/c7a25a94-359d-4549-bca5-2d46465f9b1b" />

---

## ليه تستخدم Knit؟

في العادي، عشان تربط موبايلك الأندرويد بكمبيوتر ويندوز هتحتاج **6 برامج تقيلة منفصلة** (وأغلبها باشتراكات مدفوعة أو علامة مائية) — برنامج للتحكم في الكمبيوتر، برنامج لنقل الملفات محلياً، برنامج لعرض شاشة الموبايل، برنامج للويب كام الافتراضية، برنامج للتحكم في الصوت وديسكورد، وكمان أداة لمشاركة الكليب بورد.

**Knit بيجمعلك كل ده في برنامج واحد سريع، مفتوح المصدر بالكامل، وخفيف جدًا** مستوحى من فن الحبر الياباني (**Sumi-e**) باستهلاك رامات بسيط جدًا (`~90–160 MB`)، ودعم فوري للغتين **العربية (RTL)** و**الإنجليزية (LTR)**، ووضع داكن وفاتح، وسرعة واي فاي محلي فورية في البيت **وكمان تحكم كامل عن بُعد من أي مكان في العالم**.

---

<a id="security-architecture"></a>

## 🛡️ البنية الأمنية ومفتوح المصدر 100%

> [!NOTE]
> **مش مطلوب منك تثق عمياني — راجع كل سطر كود بنفسك:**  
> لأن Knit بيدّي موبايلك تحكم مباشر في الكمبيوتر، قررنا نخلي المشروع بالكامل **مفتوح المصدر 100% برخصة GNU GPL-3.0** بدون أي تشويش أو Obfuscation. كل سطر في السيرفر ([`server.mjs`](./server.mjs), [`lib/`](./lib))، والجسر الأصلي لويندوز ([`native/KnitLauncher.cs`](./native/KnitLauncher.cs), [`native/WinBridge.cs`](./native/WinBridge.cs))، والواجهة ([`public/`](./public))، وتطبيق أندرويد ([`android/`](./android)) متاح للمراجعة العامة، ومحمّي بـ **21 اختبار أمان حي تلقائي** ([`tests/security-audit.mjs`](./tests/security-audit.mjs)) بيشتغلوا أوتوماتيك على [GitHub Actions CI](./.github/workflows/security-ci.yml) مع كل تحديث.

### خريطة الشبكة وحدود الحماية

```mermaid
flowchart LR
    subgraph PHONE["📱 موبايل أندرويد (allowBackup=false • صفر Accessibility Service)"]
        A1["تطبيق Knit أندرويد\nتثبيت شهادة SHA-256 (TlsPinning.java)\nفحص RFC 6455 • منع Cleartext"]
    end

    subgraph LAN["🏠 واي فاي البيت / USB (0 ميجا نت)"]
        L1["اتصال محلي مشفّر HTTPS / WSS :7778\nشهادة TLS 2048-bit\nتوكن 256-bit + موافقة بضغطة من الكمبيوتر"]
    end

    subgraph TUNNEL["🌍 خارج البيت — اختياري (مقفول افتراضياً)"]
        T1["نفق خاص مشفّر Cloudflare / Tailscale\nHTTPS/WSS من الطرف للطرف\n⚠️ معزول أمنياً (ممنوع الإقران / تغيير PIN / نقل الملفات)"]
    end

    subgraph PC["💻 كمبيوتر ويندوز (جهازك فقط — صفر سيرفر مركزي)"]
        S1["سيرفر Knit المحلي (server.mjs)\nحماية Host/Origin • Strict CSP • صد التخمين"]
        S2["قفل NTFS لحسابك فقط (icacls)\nconfig.json ومفتاح certs/key.pem"]
        S3["عزل أصلي على ويندوز\nWebView2 محصور في localhost:7777\nPipeSecurity خاص بمستخدمك (WinBridge.cs)"]
    end

    A1 <-->|"واي فاي محلي / USB"| L1 <--> S1
    A1 -.->|"اختياري على 4G/5G"| T1 -.-> S1
    S1 <--> S2
    S1 <--> S3
```

### تفاصيل طبقات الحماية الـ 17 (موثّقة ومختبرة بالكود)

| # | طبقة الحماية | التفاصيل التقنية (قابلة للمراجعة في الكود) |
| :-: | :--- | :--- |
| **1** | **مفاتيح عشوائية لكل تثبيت** | عند أول تشغيل بيولّد **توكن عشوائي 256-bit** (`crypto.randomBytes(32)`) و**PIN عشوائي 6 أرقام** (`crypto.randomInt`). صفر باسوردات ثابتة في الكود. |
| **2** | **صلاحيات NTFS لحسابك فقط (`icacls`)** | ملف الإعدادات `%LOCALAPPDATA%\Knit\config.json` ومفتاح التشفير `certs/key.pem` مقفولين على مستخدم ويندوز الحالي فقط بحيث مفيش أي حساب تاني على نفس الجهاز يقدر يقرأهم. |
| **3** | **مقارنة ثابتة الزمن + تدوير فوري للتوكن** | كل فحوصات التوكن والـ PIN بتستخدم `crypto.timingSafeEqual`، وضغطة **تدوير التوكن** بتلغي التوكن القديم فورًا (`401`) وتفصل كل الجلسات البعيدة. |
| **4** | **تشفير TLS 2048-bit + تثبيت SHA-256** | كل ترافيك الواي فاي المحلي شغال عبر HTTPS/WSS (`:7778`)، وتطبيق أندرويد بيثبّت بصمة شهادة جهازك بالظبط ([`TlsPinning.java`](./android/app/src/main/java/eg/ammarwael/knit/TlsPinning.java)) وبيمنع `cleartext` بالكامل ([`network_security_config.xml`](./android/app/src/main/res/xml/network_security_config.xml)). |
| **5** | **فحص WebSocket RFC 6455 بالكامل** | [`SimpleWsClient.java`](./android/app/src/main/java/eg/ammarwael/knit/SimpleWsClient.java) بيتحقق من `HTTP/1.1 101` وبصمة `Sec-WebSocket-Accept` (SHA-1) وينضّف `\r\n\0` لمنع حقن الهيدرز. |
| **6** | **حماية ضد DNS Rebinding** | رفض أي طلب HTTP أو WebSocket يحمل `Host` مزوّر (`403`) خارج `localhost` أو IP الشبكة المحلية أو رابط النفق النشط. |
| **7** | **حماية ضد Cross-Origin CSRF** | رفض أي طلب يحمل `Origin` خارجي (`403`) على `GET` و`POST` و`OPTIONS` وWebSocket. |
| **8** | **Strict CSP ومنع Clickjacking وحماية الكوكيز** | تفعيل `X-Frame-Options: DENY` و`Cross-Origin-Resource-Policy: same-origin` و`X-Content-Type-Options: nosniff` و`Referrer-Policy: no-referrer` و`Content-Security-Policy` صارم (`object-src 'none'`, `frame-ancestors 'none'`)، وترقية `?token=` فورًا لـ `HttpOnly; SameSite=Strict` cookie وحذفه من شريط العنوان. |
| **9** | **عزل كامل لنفق الإنترنت (Cloudflare Tunnel)** | أي طلب فيه أي هيدر بروكسي (`CF-Connecting-IP`, `CF-Ray`, `X-Forwarded-For`, `CDN-Loop`, `Forwarded`... إلخ) **ممنوع تماماً (`403`)** من الموافقة على أجهزة جديدة، تغيير PIN أو التوكن، تشغيل ويندوز التلقائي، تثبيت الكاميرا، بيانات Discord OAuth، ونقل الملفات 100% — وكمان الـ PIN عمره ما بيتبعت لعميل غير محلي. |
| **10** | **صد تخمين الـ PIN + قفل شامل (Circuit Breaker)** | سياسة 6–8 أرقام للـ PIN + حظر لكل IP بعد 5 محاولات (15 دقيقة) + **قفل عام شامل** بعد 20 محاولة غلط بحيث مستحيل تخطيه حتى لو حد زوّر هيدر `CF-Connecting-IP`. |
| **11** | **منع Path Traversal وأسماء ويندوز المحجوزة** | فحص صارم لمسارات رفع الملفات والفولدرات (`isPathInsideDir`) وتحييد `../` وأسماء ويندوز المحجوزة (`CON`, `PRN`, `AUX`, `NUL`, `COM1-9`, `LPT1-9`). |
| **12** | **صفر Shell Injection** | كل الأدوات الخارجية (`adb`, `scrcpy`, `ffmpeg`, `cloudflared`, `WinBridge.exe`) بتشتغل بـ `shell: false` وقوائم Regex صارمة، وتوليد شهادة الـ TLS 2048-bit بيتم 100% داخل Node.js بدون تشغيل PowerShell نهائياً ([`lib/tls-cert.mjs`](./lib/tls-cert.mjs)). |
| **13** | **حصر تحميل `cloudflared` على GitHub HTTPS فقط** | التحميل التلقائي الاختياري لـ `cloudflared.exe` محصور صارمًا على HTTPS ونطاقات `github.com` و`*.githubusercontent.com` فقط ([`lib/tunnel-manager.mjs`](./lib/tunnel-manager.mjs)). |
| **14** | **صد SSRF و Prototype Pollution وهجمات DoS** | محلّل mDNS بيرفض أي IP عام لمنع SSRF ([`lib/adb-mdns.mjs`](./lib/adb-mdns.mjs))، وحفظ الإعدادات بيشيل `__proto__`/`constructor`/`prototype`، وحد أقصى `16 MB` لطلبات JSON (`413`)، و`24` اتصال WebSocket (`503`)، و`16` رفع متوازي. |
| **15** | **عزل ويندوز الأصلي وقناة الكاميرا** | قناة الكاميرا (`NexusHub_VCamNV12`) مقفولة بـ `PipeSecurity` لمستخدمك الحالي فقط ([`native/WinBridge.cs`](./native/WinBridge.cs))، وWebView2 محبوس داخل `localhost:7777` فقط ([`native/KnitLauncher.cs`](./native/KnitLauncher.cs)). |
| **16** | **تحصين أندرويد وصفر Accessibility Service** | `android:allowBackup="false"`، **صفر Accessibility Service**، ونشاط واحد فقط `exported`، وصلاحيات الكاميرا/المايك جوا WebView محصورة على عناوين Knit الموثّقة فقط. |
| **17** | **فايروول محصور على الشبكة المحلية وصفر تتبع** | قواعد الفايروول مفتوحة **فقط على شبكات البيت المحلية RFC1918** (`localsubnet, 192.168.0.0/16, 10.0.0.0/8, 172.16.0.0/12`) ومش مفتوحة للإنترنت العام أبدًا. **صفر إعلانات، صفر تحليلات، صفر سيرفر مركزي.** |

<details>
<summary><strong>❓ أسئلة مهمة عن الأمان والثقة (رسالة SmartScreen، الصلاحيات، أمان النفق، المراجعة)</strong></summary>

#### س1: ليه ممكن يظهر تحذير Windows SmartScreen (Unknown Publisher) وقت التثبيت؟
لأن Knit مشروع **مفتوح المصدر ومجاني 100%** من مطوّر فردي ولسه مافيهوش شهادة توقيع تجارية EV (تكلفتها مئات الدولارات سنوياً). أي برنامج ويندوز مستقل بدون شهادة EV مدفوعة بيطلعله التحذير ده تلقائيًا. عشان تطمن 100%:
1. راجع شارة **Security CI (21/21)** الخضراء فوق.
2. قارن بصمة **SHA-256** بالملف اللي حملته.
3. أو ابني الملفين (`Setup.exe` و`APK`) بنفسك مباشرة من الكود المفتوح هنا!

#### س2: هل فيه أي سيرفر مركزي أو تسجيل دخول أو جمع بيانات؟
**لأ نهائياً.** الاتصال مباشر بين كمبيوترك وموبايلك. جوا البيت الترافيك مابيخرجش برة الراوتر (`0 ميجا نت`). وبرة البيت لو شغّلت النفق اختيارياً بيكون نفق **Cloudflare Quick Tunnel** خاص بيك أو **Tailscale** — مفيش أي سيرفر لـ Knit في النص.

#### س3: ليه تطبيق أندرويد بيطلب صلاحية الكاميرا أو المايك أو الإشعارات؟
كل صلاحية مربوطة بميزة واضحة إنت اللي بتشغلها: الكاميرا لـ **Live Cam**، الإشعارات لتنبيهات الـ AI وإشعار الخلفية اللي فيه زر **Exit**، والأهم إن التطبيق **مابيستخدمش Accessibility Service إطلاقاً**.

#### س4: لو حد عرف رابط الـ Cloudflare Tunnel بتاعي بالغلط، هل يقدر يدخل جهازي؟
**مستحيل!** لأسباب ثلاثية:
1. أي أمر محتاج **التوكن العشوائي 256-bit** أو **الـ PIN المكون من 6 أرقام** (ومحمي بحظر فوري ضد التخمين).
2. نفق الإنترنت **ممنوع برمجياً (`403`)** من إضافة أجهزة جديدة أو تغيير PIN أو التوكن أو نقل الملفات أو تعديل الإعدادات الحساسة.
3. بضغطة واحدة على **تدوير التوكن** أو إيقاف النفق بتطرد أي اتصال في ثانية.

#### س5: إزاي أختبر الأمان بنفسي دلوقتي؟
```bash
git clone https://github.com/ammarwaelai/Knit-App.git
cd Knit-App
npm install
npm run test:security
```
ولمزيد من التفاصيل أو الإبلاغ الخاص عن أي ملاحظة أمنية راجع [`SECURITY.md`](./SECURITY.md).

</details>

---

## 🌍 اتحكم في كمبيوترك حتى لو بعيد عنه بكيلومترات — من أي مكان!

> [!IMPORTANT]
> **Knit مش مقتصر على شبكة الواي فاي في البيت بس!** تقدر تفتح التطبيق وتستخدم **التحكم في الكمبيوتر (PC Remote)** حتى لو إنت **بعيد عن جهازك بكيلومترات** — في الشغل، الجامعة، كافيه، مسافر، أو على **باقة الموبايل (4G / 5G)**!

- **تحكم كامل في جهازك على أي شبكة**: اعرض واتحكم في شاشة ويندوز لايف، اكتب بكيبورد موبايلك، اسمع صوت الكمبيوتر، وافق على طلبات وأذونات الذكاء الاصطناعي، راقب حرارة وأداء جهازك، قفّل أو اطفي الشاشة، وانقل الكليب بورد (نصوص + صور) — وإنت **على بُعد كيلومترات** كأنك قاعد قدام المكتب بالظبط.
- **رابط خاص مشفّر بضغطة زر واحدة (بدون أي إعدادات راوتر)**: من **الإعدادات ← التحكم عبر الإنترنت** على الكمبيوتر، اضغط **تشغيل رابط الإنترنت** وهيتفتحلك نفق مشفّر آمن عبر **Cloudflare Tunnel** (وكمان دعم تلقائي لـ **Tailscale**) — **بدون فتح بورتات، بدون Static IP، بدون اشتراكات مدفوعة، ومجاني 100%**.
- **أفضل تجربة في الحالتين**: سرعة فورية مباشرة على الواي فاي وإنت في البيت + تحكم مشفّر مستمر أول ما تخرج برة!

---

## ⚡ نقل الملفات والفولدرات الكاملة محلياً (واي فاي + USB Turbo) — **ميزة تجريبية (EXPERIMENTAL)**

> [!WARNING]
> **ميزة تجريبية — EXPERIMENTAL:** قسم نقل الملفات عبر الواي فاي و USB لا يزال في **المرحلة التجريبية (Experimental)** وجاري تطويره وتحسين سرعته باستمرار — لكنه شغال فعلياً بين الكمبيوتر والموبايل بـ **0 ميجا استهلاك إنترنت**.

- **استهلاك `0 ميجا` من باقة الإنترنت 100%**: النقل مقفول بالكامل على الشبكة المحلية (الواي فاي الداخلي أو كابل USB فقط — وممنوع تلقائياً عبر الإنترنت/Tunnel) يعني تنقل عشرات الجيجات من غير ما تسحب ميجا واحدة من الباقة!
- **ملفات وفولدرات كاملة حتى `100 جيجا` للملف الواحد**: ابعت صور، فيديوهات، مستندات (بواجهة اختيار شيك زي الواتساب على الموبايل)، أو **مجلد كامل بكل اللي جواه من فولدرات فرعية** في الاتجاهين — مع زر **حفظ المجلد بالكامل بضغطة واحدة** على الموبايل!
- **محرك نقل متوازي `4×` + وضع `USB Turbo` التلقائي (`35–100+ MB/s`)**: الملفات الكبيرة بتتقسّم تلقائياً على **4 قنوات Raw LAN TCP متوازية** لأقصى سرعة ممكنة على الواي فاي — ولو وصلت كابل USB بين الجهازين بيدخل تلقائياً وضع **USB Turbo** لسرعة كابل مباشرة تتخطى قيود الراوتر والواي فاي!
- **اختيار مكان الحفظ قبل النقل + نافذة موافقة ورفض + متابعة حية على الجهازين**: اختار مجلد الحفظ قبل ما تبدأ، ووافق أو ارفض الملفات الجاية من الموبايل عبر إشعار فوري على الكمبيوتر، وتابع **حالة النقل والسرعة (`MB/s`) واسم الملف والوقت المتبقي والنسبة لحظياً على الموبايل والكمبيوتر مع بعض!**

---

## جولة مصوّرة داخل مميزات البرنامج

### تطبيق الكمبيوتر (Windows)

#### 1. لوحة التحكم الرئيسية — الصوت، ديسكورد، حرارة الجهاز وشحن الموبايل
<img width="2560" height="1640" alt="لوحة التحكم الرئيسية" src="https://github.com/user-attachments/assets/d701dbd8-604c-4dcb-8d70-ad58d55d3490" />

- **تحكم شامل في الميديا والصوت**: بدّل بضغطة بين **الجهاز كله** (يوتيوب، متصفح، VLC، ألعاب) أو **سبوتفاي فقط** مع عرض صورة الألبوم، شريط تقديم وتأخير تفاعلي، ومؤشر صوت حي.
- **مزامنة ديسكورد لايف (Discord Live Sync)**: اعمل ميوت للمايك، ديفن للصوت، أو اخرج من المكالمة بضغطة واحدة — مع ظهور اسم الروم الصوتي والأشخاص اللي بيتكلموا لحظياً.
- **مراقب موارد الكمبيوتر**: متابعة مباشرة لاستخدام وحرارة المعالج (CPU)، استهلاك الرامات (RAM)، واستخدام وحرارة كارت الشاشة (GPU) والـ VRAM.
- **مؤشر بطارية الموبايل لايف**: يعرض نسبة شحن موبايلك المتصل في الشريط العلوي مباشرة — بيلوّن **أخضر مع أيقونة برق ⚡** أثناء الشحن، ويحذرك باللون **الأحمر عند ≤ 20%**، ويختفي تلقائيًا عند الفصل، وبضغطة واحدة يفتحلك شاشة الموبايل.
- **أوامر سريعة ومشاركة الحافظة (نصوص + صور)**: قفل الشاشة، طفي الشاشة، ونسخ/إرسال النصوص والصور بين الكمبيوتر والموبايل في ثانية.

---

#### 2. مركز الذكاء الاصطناعي (Multi-AI Hub) والتنبيهات التفاعلية
<img width="2560" height="1640" alt="مركز الذكاء الاصطناعي" src="https://github.com/user-attachments/assets/94ecde9f-cefb-4795-90c3-0e93c90d2651" />

- **اكتشاف تلقائي لأدوات الـ AI**: يرصد تلقائيًا **Antigravity** و**Claude** و**ChatGPT** و**Gemini** سواء كتطبيقات سطح مكتب أو تبويبات متصفح أو جلسات CLI — ويعرض حالتهم لحظياً (`شغال دلوقتي / مفتوح / جاهز`) مع استهلاك المعالج والرام والجلسات النشطة.
- **كروت الموافقة والأسئلة التفاعلية**: أول ما مساعد الذكاء الاصطناعي يطلب إذن (`Permission`) لتشغيل أمر أو يسألك سؤال باختيارات، بتظهرلك أزرار **موافقة / رفض** والاختيارات فورًا جوا Knit (وبتتبعت في نفس اللحظة لموبايلك!).
- **تنبيه انتهاء المهمة**: بينبّهك فورًا أول ما الـ AI يخلص شغله بالكامل عشان ماتفضلش تتابع الشاشة طول الوقت.

---

#### 3. عرض والتحكم في شاشة الموبايل لايف + نقل صوت الموبايل للكمبيوتر (Phone Mirror)
<img width="2560" height="1640" alt="عرض شاشة الموبايل لايف" src="https://github.com/user-attachments/assets/3a8221b2-4f93-48c2-92a6-cdba45565aa5" />

- **بث لاسلكي فائق السلاسة 60fps**: اعرض شاشة موبايلك الأندرويد على الكمبيوتر عبر الواي فاي بجودة عالية وتأخير شبه معدوم (`H.264`).
- **توجيه صوت الموبايل للكمبيوتر**: فعّل زر **صوت الموبايل** عشان تسمع صوت الموبايل على سماعات الكمبيوتر فقط (مع كتم تلقائي لسماعة الموبايل عشان ميبقاش فيه صدى ومزامنة كاملة لمستوى الصوت).
- **وضعين حسب احتياجك**:
  - **وضع المشاهدة السريع (بدون USB)**: شغّل شاشة موبايلك فورًا على الواي فاي بدون أي إعدادات أو تفعيل خيارات المطورين.
  - **التحكم الكامل (Wireless ADB / scrcpy)**: اتحكم في الموبايل بالماوس والكيبورد، استخدم أزرار الرجوع والرئيسية والصوت والباور، وخد لقطة شاشة بضغطة.
- **نافذة عائمة (Floating PiP)**: افصل شاشة الموبايل في نافذة صغيرة تفضل فوق كل البرامج وانت شغال أو بتلعب على الكمبيوتر.

---

#### 4. كاميرا ويب افتراضية بدقة 1080p 60fps (`Knit Camera`)
<img width="2560" height="1640" alt="كاميرا Knit الافتراضية 1080p 60fps" src="https://github.com/user-attachments/assets/e3e96da3-36f2-4278-b37a-e51df84925dd" />

- **كاميرا افتراضية أصلية لويندوز**: بتظهر تلقائياً باسم **`Knit Camera`** جوا **Discord وOBS Studio وZoom وGoogle Meet وTeams** وتطبيق الكاميرا على ويندوز 10 وويندوز 11.
- **جودة حتى 1080p @ 60fps (واي فاي أو USB فائق السرعة)**: استخدم كاميرا موبايلك الخلفية أو الأمامية بتسريع هاردوير — والأجمل إنها **بتكمل بث حتى لو قفلت شاشة الموبايل** لتوفير البطارية!
- **زووم فوري وتعديل الألوان والعدسة لايف**: زووم سلس بدون أي تجميد، فلاش، عكس وتدوير فوري، تعديل السطوع والتباين والتشبع، وفلاتر جاهزة (**استوديو، سينمائي، حبر B&W**) مع زر نسخ رابط مباشر لـ OBS.

---

#### 5. نقل الملفات والفولدرات عبر الواي فاي و USB — الكمبيوتر ↔ الموبايل (**تجريبي — EXPERIMENTAL**)
<img width="2400" height="1350" alt="نقل الملفات بين الكمبيوتر والموبايل" src="https://github.com/user-attachments/assets/c94c8327-a448-4711-87d8-bd3f26f036d2" />

- **⚠️ ميزة تجريبية (EXPERIMENTAL)**: موضّح بالخط العريض داخل التطبيق إنها في المرحلة التجريبية وجاري تحسين الأداء والسرعة باستمرار.
- **واي فاي محلي 100% و USB Turbo (`0 ميجا` إنترنت)**: النقل مباشر بين جهازيك بدون أي سيرفرات سحابية أو سحب من باقة الإنترنت.
- **تزامن حي لتفاصيل النقل على الجهازين مع بعض**: سواء بتنقل من **الموبايل للكمبيوتر** أو من **الكمبيوتر للموبايل**، بيظهر على الشاشتين لحظياً اسم الملف، اتجاه النقل، السرعة الفعلية (`MB/s`)، وضع القناة (`LAN 4x` أو `USB Turbo 4x`)، شريط التقدم، الوقت المتبقي، وزر إلغاء فوري يعمل من أي جهاز — مع شريط عائم صغير لو فتحت أي تبويب تاني أثناء النقل!
- **مجلدات كاملة حتى `100 جيجا` + موافقة فورية على الكمبيوتر**: اختار مكان الحفظ الأول، جهّز ملفاتك أو مجلد كامل واضغط **ابدأ النقل**، وافق أو ارفض من الكمبيوتر بضغطة، واحفظ الفولدرات المستلمة على الموبايل بضغطة واحدة.

---

### تطبيق الموبايل (Android)

#### 6. لوحة التحكم السريعة على الموبايل (بدون سكرول)
<p align="center">
  <img width="780" height="1688" alt="لوحة التحكم على الموبايل" src="https://github.com/user-attachments/assets/34676b74-2a13-4a5c-9b60-a62c7aa97f63" />
</p>

- **كل حاجة قدام عينك في شاشة واحدة**: تحكّم في صوت الكمبيوتر وسبوتفاي، مكالمات ديسكورد، راقب حرارة وأداء جهازك، وقفل أو طفي الشاشة أو انقل الكليب بورد بدون ما تلف في قوائم كتير.
- **اتصال مستمر في الخلفية + زر إغلاق نهائي (Exit)**: يفضل متصل بسلاسة حتى لو قفلته من الـ Recent Apps مع إشعار ثابت فيه زر **Exit** لإيقافه تماماً وقت ما تحب.
- **التبديل بين أكثر من كمبيوتر**: بدّل بسهولة بين أجهزتك المحفوظة من الشريط العلوي (`KNIT-STUDIO-PC ⇄`).

---

#### 7. الرد والموافقة على تنبيهات الذكاء الاصطناعي من موبايلك
<p align="center">
  <img width="780" height="1688" alt="تنبيهات الذكاء الاصطناعي على الموبايل" src="https://github.com/user-attachments/assets/3d18d9d1-f2d8-49e0-9285-97a6d4e22f60" />
</p>

- **اتحرك براحتك — حتى لو برة البيت بكيلومترات**: سواء في الأوضة التانية أو بعيد عن جهازك على **باقة الموبايل (4G / 5G)**، هيوصلك إشعار فوري على تليفونك أول ما Antigravity أو Claude أو ChatGPT أو Gemini يخلّص التاسك أو يطلب إذن أو يسألك سؤال.
- **موافقة ورد بضغطة واحدة**: وافق أو ارفض الأوامر، اختار الإجابة المناسبة، أو ابعت رد مخصص من موبايلك وهيتنفذ على الكمبيوتر في نفس اللحظة.

---

#### 8. التحكم الكامل في شاشة الكمبيوتر (PC Remote) — في البيت أو على بُعد كيلومترات (4G / 5G)
<p align="center">
  <img width="780" height="1688" alt="التحكم في الكمبيوتر من الموبايل" src="https://github.com/user-attachments/assets/a09d6a7c-338c-4bdc-bea7-c0f0c44b7232" />
</p>

- **اتحكم في كمبيوترك من أي مكان**: شغّال بسلاسة على الواي فاي في البيت **وكمان وإنت بعيد عن الجهاز بكيلومترات على 4G / 5G أو أي واي فاي خارجي** عبر نفق Cloudflare Tunnel المدمج أو Tailscale — سيب كمبيوترك شغال في البيت واتحكم فيه من أي مكان!
- **تحكم كامل في ويندوز من تليفونك**: اختار بين **اللمس المباشر** أو **التراك باد**، بدّل بين الشاشات لو عندك أكثر من شاشة، اضبط جودة البث (`خفيف / متوازن / عالي`) عشان تناسب باقة الموبايل أو الواي فاي، اسمع **صوت الكمبيوتر** على موبايلك، أو افتح وضع **Fullscreen بالعرض** مع شريط تحكم جانبي قابل للإخفاء.
- **شريط اختصارات ويندوز الكامل**: أزرار فورية لـ `Win` و`Alt+Tab` و`Esc` و`سطر جديد` و`Enter` و`Ctrl+C / V / Z` و`سطح المكتب` والأسهم.
- **كتابة مباشرة بكيبورد موبايلك**: اكتب مباشرة في أي برنامج على الكمبيوتر بدون مربع نص إضافي — مع شريط عائم ذكي فيه زرار **إرسال** وتحته مباشرة زرار **سطر جديد (`Shift+Enter`)**.

---

## طريقة التثبيت والتشغيل (في أقل من دقيقتين)

| الخطوة | التنفيذ |
| :---: | :--- |
| **1. تثبيت نسخة الكمبيوتر** | حمّل وشغّل [`Knit-v1.0.1-Beta-Setup.exe`](https://github.com/ammarwaelai/Knit-App/releases/latest/download/Knit-v1.0.1-Beta-Setup.exe) — بيثبت البرنامج وكاميرا **Knit Camera** وقواعد الشبكة المحلية تلقائيًا. |
| **2. تثبيت نسخة الأندرويد** | حمّل وسطّب [`Knit-v1.0.1-Beta.apk`](https://github.com/ammarwaelai/Knit-App/releases/latest/download/Knit-v1.0.1-Beta.apk) على موبايلك (يدعم أندرويد 7.0 فأحدث). |
| **3. الاتصال على الواي فاي المحلي** | وصّل الكمبيوتر والموبايل على **نفس شبكة الواي فاي** وافتح Knit على الموبايل — هيلقط جهازك تلقائيًا، أو امسح كود الـ QR من صفحة **الإعدادات** مرة واحدة بس. |
| **4. نقل الملفات محلياً (تجريبي)** | افتح صفحة **نقل الملفات**، اختار مجلد الحفظ، اختار ملفاتك أو مجلد كامل واضغط **ابدأ النقل** (`0 ميجا نت` — أو وصّل كابل USB لوضع **USB Turbo 4×**!). |
| **5. التحكم من أي مكان بعيد (4G / 5G)** | افتح **الإعدادات ← التحكم عبر الإنترنت** على الكمبيوتر واضغط **تشغيل رابط الإنترنت** — احفظ أو افتح الرابط الخاص في Knit على موبايلك عشان تتحكم في كمبيوترك **حتى لو بعيد عنه بكيلومترات** من أي شبكة! |

### التحقق من سلامة الملفات الرسمية (`v1.0.1-beta` SHA-256)

كل ملفات الإصدارات الرسمية مبنية مباشرة من التاج المطابق لها في الكود المفتوح **بدون أي obfuscation**:

| الملف | الحجم | بصمة SHA-256 |
| :--- | :---: | :--- |
| `Knit-v1.0.1-Beta-Setup.exe` | `77.82 MB` | `2A67011F000AA091E75A3AA2348D9115C08294A7D406C83D289464BBF4CBAFCC` |
| `Knit-v1.0.1-Beta.apk` (`v43`) | `438 KB` | `D061BDAD24789A845C42EAAE61DC5BA1A4E59C5CA77E9D1C10D45669072BAECF` |

---

## هيكل المشروع والبناء من المصدر

```text
Knit-App/
├── server.mjs                 # السيرفر المحلي (HTTP/HTTPS/WebSocket) وطبقات الأمان
├── lib/                       # الوحدات الفرعية (شهادات TLS، النفق، ADB/mDNS، مراقب الـ AI، ديسكورد)
├── native/                    # واجهة ويندوز الأصلية WebView2 (KnitLauncher.cs) وWinBridge.cs
├── public/                    # واجهة عربية/إنجليزية مستضافة محلياً 100% (صفر روابط خارجية)
├── android/                   # تطبيق أندرويد الأصلي (Java, Camera2, TLS Pinning, محرك النقل المحلي)
├── vcam/                      # ملفات الكاميرا الافتراضية User-Mode (انظر THIRD_PARTY_NOTICES.md)
├── build/                     # سكريبتات البناء المفتوحة لويندوز وأندرويد
├── tests/security-audit.mjs   # مجموعة الـ 21 اختبار أمان حي تلقائي
├── .github/workflows/         # فحص الأمان التلقائي على GitHub Actions
├── SECURITY.md                # النموذج الأمني الكامل وسياسة الإبلاغ الآمن
└── LICENSE                    # رخصة GNU GPL-3.0
```

```bash
git clone https://github.com/ammarwaelai/Knit-App.git
cd Knit-App
npm install
npm run test:security
npm start
```

ولبناء نسخة الويندوز (`Setup.exe`) أو الأندرويد (`APK`) من المصدر، راجع [`CONTRIBUTING.md`](./CONTRIBUTING.md) و[`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md).

---

## الرخصة، عن المطوّر والتواصل

**Knit v1.0.1 Beta** مشروع مجاني ومفتوح المصدر بالكامل تحت رخصة **GNU GPL-3.0 ([`LICENSE`](./LICENSE))** — من تطوير **عمار وائل (Ammar Wael)** (**صُنع في مصر 🇪🇬**).  
لو واجهتك أي مشكلة، أو عندك اقتراح، أو عايز تساهم بكود، افتح [GitHub Issue](https://github.com/ammarwaelai/Knit-App/issues) أو Pull Request — وللإبلاغ الخاص عن أي ملاحظة أمنية راجع [`SECURITY.md`](./SECURITY.md):

<p align="center">
  <a href="https://github.com/ammarwaelai/Knit-App"><img src="https://img.shields.io/badge/GitHub-Knit--App-181717?style=for-the-badge&logo=github" alt="GitHub" /></a>
  <a href="https://www.linkedin.com/in/ammarwael19/"><img src="https://img.shields.io/badge/LinkedIn-ammarwael19-0A66C2?style=for-the-badge&logo=data:image/svg%2Bxml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0iI2ZmZmZmZiI+PHBhdGggZD0iTTE5IDNhMiAyIDAgMCAxIDIgMnYxNGEyIDIgMCAwIDEtMiAySDVhMiAyIDAgMCAxLTItMlY1YTIgMiAwIDAgMSAyLTJoMTRtLS41IDE1LjV2LTUuM2EzLjI2IDMuMjYgMCAwIDAtMy4yNi0zLjI2Yy0uODUgMC0xLjg0LjUyLTIuMjggMS4zdi0xLjExaC0yLjc5djguMzdoMi43OXYtNC45M2MwLS43Ny42Mi0xLjQgMS4zOS0xLjRhMS40IDEuNCAwIDAgMSAxLjQgMS40djQuOTNoMi43NU02Ljg4IDguNTZhMS42OCAxLjY4IDAgMCAwIDEuNjgtMS42OGMwLS45My0uNzUtMS42OS0xLjY4LTEuNjlhMS42OSAxLjY5IDAgMCAwLTEuNjkgMS42OWMwIC45My43NiAxLjY4IDEuNjkgMS42OG0xLjM5IDkuOTR2LTguMzdINS41djguMzdoMi43N3oiLz48L3N2Zz4=" alt="LinkedIn" /></a>
  <a href="https://www.instagram.com/ammarwael.ai/"><img src="https://img.shields.io/badge/Instagram-@ammarwael.ai-E4405F?style=for-the-badge&logo=instagram&logoColor=white" alt="Instagram" /></a>
  <a href="https://www.facebook.com/ammarwaelai"><img src="https://img.shields.io/badge/Facebook-ammarwaelai-1877F2?style=for-the-badge&logo=facebook&logoColor=white" alt="Facebook" /></a>
  <a href="https://www.reddit.com/user/ammarwaell19/"><img src="https://img.shields.io/badge/Reddit-u/ammarwaell19-FF4500?style=for-the-badge&logo=reddit&logoColor=white" alt="Reddit" /></a>
</p>

</div>
