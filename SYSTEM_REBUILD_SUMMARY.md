# الملخص الهندسي والمعماري لإعادة بناء النظام (System Architecture & Rebuild Blueprint)

**اسم النظام:** منظومة الموارد البشرية — قوات الطوارئ اليمنية (الفرقة الثالثة) | **HRMS**  
**الوصف:** منظومة موارد بشرية سحابية متكاملة ثنائية اللغة (`العربية RTL` / `الإنجليزية LTR`) لإدارة شؤون الأفراد، التحضير الميداني على 3 فترات، الحضور الجغرافي عبر `GPS` ومطابقة السيلفي، الإجازات والرصيد، العمل الإضافي، السلف والرواتب، الموافقات، التسجيل الذكي، الحوكمة وصلاحيات `RBAC`، والنسخ الاحتياطي السحابي المركزي.

---

## 1. البنية التقنية والحزمة البرمجية (Tech Stack)

| الطبقة | التقنية / الحزمة | الإصدار / الدور |
| :--- | :--- | :--- |
| **الواجهة الأمامية (Frontend)** | React + TypeScript + Vite | `react ^19.0.1`, `vite ^8.3.0`, `typescript ^7.0.2` |
| **التنسيق والحركة (Styling & Motion)** | Tailwind CSS v4 + Lucide + Motion | `@tailwindcss/vite ^4.3.3`, `lucide-react`, `motion` |
| **الخرائط الجغرافية (Maps & Geofence)** | Google Maps (`@vis.gl/react-google-maps`) + Leaflet | `GoogleEarthMap.tsx` + `LeafletMap.tsx` + حساب المسافة `Haversine` |
| **تصدير البيانات والتقارير** | SheetJS (`xlsx`) + طباعة/تصدير PDF منظّم | `xlsx ^0.18.5` + `MonthlyAttendanceLeavePdfReport.tsx` |
| **الخادم الخلفي (Backend Server)** | Express + `tsx` (مدمج مع Vite في التطوير) | `express ^4.21.2`, `tsx ^4.21.0`, `server.ts` على المنفذ `3000` |
| **قاعدة البيانات السحابية الأساسية** | Firebase Auth + Cloud Firestore + Storage + FCM | `firebase ^13.4.0` (مع تخزين محلي IndexedDB متعدد التبويبات) |
| **قاعدة البيانات العلائقية (Cloud SQL)** | PostgreSQL + Drizzle ORM (`pg`) | `drizzle-orm ^0.45.4`, `drizzle-kit ^0.31.11`, `pg ^8.23.1` |
| **التطبيق القابل للتثبيت (PWA & Android)** | `vite-plugin-pwa` + Capacitor Android | Workbox Service Worker + `capacitor.config.ts` (`sa.gov.ef3.hrms`) |
| **أمان القواعد والاختبارات** | `@firebase/eslint-plugin-security-rules` + `node:test` | `eslint.config.js` + `tests/*.test.ts` |

---

## 2. هيكل الملفات والمجلدات (Project Directory Blueprint)

```text
/
├── metadata.json                    # هوية التطبيق وأذونات الكاميرا والموقع الجغرافي
├── package.json                     # السكربتات (dev, build, start, lint) والاعتماديات
├── vite.config.ts                   # إعداد Vite + Tailwind v4 + VitePWA + حقن مفتاح الخرائط
├── capacitor.config.ts              # تغليف التطبيق لأندرويد (sa.gov.ef3.hrms)
├── firebase.json                    # إعدادات Firebase Hosting وFirestore Rules/Indexes
├── firebase-applet-config.json      # معرف مشروع Firebase ومعرف قاعدة Firestore المخصصة
├── firebase-blueprint.json          # مخطط الكيانات الـ 25+ ومسارات Firestore المرجعية
├── firestore.rules                  # قواعد أمان Firestore (Eight Pillars + RBAC + PII Isolation)
├── firestore.indexes.json           # الفهارس المركبة للاستعلامات
├── eslint.config.js                 # تدقيق أمان قواعد Firestore عبر @firebase/eslint-plugin-security-rules
├── server.ts                        # خادم Express الخلفي: المصادقة، OTP، RBAC، APIs، وخدمة الواجهة
├── .env.example                     # متغيرات البيئة المطلوبة
│
├── src/
│   ├── main.tsx                     # نقطة الدخول (تسجيل SW لـ PWA وتشغيل App)
│   ├── App.tsx                      # الموجه الرئيسي: AuthGate → FirstTimeOnboardingView → WorkspaceShell
│   ├── index.css                    # استيراد Tailwind CSS v4 وأنماط الطباعة والتصميم RTL/LTR
│   ├── types/hrms.ts                # جميع الأنواع والواجهات (35 وحدة، الأدوار، الجداول، التزامن)
│   ├── contexts/I18nContext.tsx     # إدارة اللغة (ar/en) واتجاه الصفحة (rtl/ltr)
│   ├── data/seedData.ts             # البيانات التأسيسية، تعريف الأدوار الافتراضية، والمصفوفة الأولية
│   │
│   ├── db/                          # طبقة Cloud SQL (PostgreSQL + Drizzle ORM)
│   │   ├── drizzle.config.ts        # اتصال PostgreSQL (SQL_HOST, SQL_DB_NAME, ...)
│   │   ├── index.ts                 # تجمع اتصالات pg Pool وتهيئة Drizzle
│   │   ├── schema.ts                # 9 جداول علائقية + العلاقات (Relations)
│   │   ├── users.ts                 # عمليات المستخدمين، التفعيل، الربط، واستكمال البيانات
│   │   └── hrmsRepository.ts        # استعلامات وعمليات الحضور، الإجازات، التدقيق، والموافقات
│   │
│   ├── middleware/                  # حوكمة الخادم الخلفي
│   │   ├── auth.ts                  # التحقق من Firebase ID Token وحالة الحساب النشط
│   │   └── rbacPolicy.ts            # فرض صلاحيات RBAC والقيود النطاقية في Express API
│   │
│   ├── firebase/                    # التكامل السحابي مع Firebase
│   │   ├── client.ts                # تهيئة App/Auth/Firestore (IndexedDB Multi-tab) + handleFirestoreError
│   │   ├── FirebaseErrorBoundary.tsx# حاجز الأخطاء لواجهة React
│   │   ├── hrmsSync.ts              # المزامنة الثنائية، المعاملات الذرية، البث اللحظي، والنسخ الاحتياطي
│   │   ├── messaging.ts             # Firebase Cloud Messaging (FCM) للإشعارات الفورية
│   │   └── storage.ts               # رفع صور الموظفين وسيلفي الحضور إلى Firebase Storage
│   │
│   ├── store/hrmsStore.tsx          # مخزن الحالة المركزي (HrmsProvider): يدير الحالة، التزامن، والعمليات
│   │
│   ├── utils/                       # محركات العمل والأمان المساعدة
│   │   ├── rbac.ts                  # تقييم الصلاحيات، القدرات التسع، وتصفية البيانات حسب النطاق
│   │   ├── biometricAuth.ts         # WebAuthn Platform Passkey + Step-Up التحقق الحيوي المؤقت
│   │   ├── cloudSyncEngine.ts       # طابور الكتابة السحابية (Deduplication + Retry Queue)
│   │   ├── onboardingHelpers.ts     # قواعد التسجيل الأول واستكمال البيانات (تُعرض مرة واحدة فقط)
│   │   ├── rollCallEngine.ts        # منطق التحضير الميداني على 3 فترات (صباحي/مسائي/ليلي) وقفل الجلسات
│   │   ├── haversine.ts             # حساب المسافة الجغرافية بالأمتار بين إحداثيات الموظف والموقع
│   │   ├── selfieVerification.ts    # التحقق من السيلفي ومطابقة الصورة الشخصية
│   │   ├── leaveConflicts.ts        # كشف تعارضات الإجازات مع الزملاء والرصيد
│   │   ├── crypto.ts                # تجزئة كلمات المرور (SHA-256 + Salt) والتحقق الآمن
│   │   ├── csvExport.ts             # تصدير CSV مع دعم BOM العربي
│   │   └── excelWorkbook.ts         # تصدير دفاتر Excel (.xlsx) متعددة الأوراق
│   │
│   ├── components/                  # المكونات التفاعلية المشتركة
│   │   ├── AuthGate.tsx             # بوابة الدخول والتسجيل الذكي بـ 3 خطوات + Google SSO + OTP + البصمة
│   │   ├── FirstTimeOnboardingView.tsx # شاشة استكمال البيانات وإنشاء كلمة السر لأول تسجيل دخول
│   │   ├── WorkspaceShell.tsx       # الهيكل الرئيسي، القائمة الجانبية المقيدة حسب RBAC، والإشعارات
│   │   ├── BiometricStepUpModal.tsx # نافذة التحقق الحيوي للعمليات الحساسة (الرواتب/الموافقات)
│   │   ├── MonthlyAttendanceLeavePdfReport.tsx # مولّد تقرير الحضور والإجازات الشهري للطباعة/PDF
│   │   ├── AuthRbacConsole.tsx      # وحدة إدارة الحسابات وطلبات التسجيل ومصفوفة الصلاحيات
│   │   ├── OrgStructureManager.tsx  # إدارة الفروع والإدارات والوحدات الإدارية الهرمية
│   │   ├── GoogleHostingDbPanel.tsx # لوحة مراقبة السحابة، النسخ الاحتياطي، والاستعادة الدمجية
│   │   ├── DashboardCharts.tsx      # الرسوم البيانية والمؤشرات اللحظية
│   │   ├── LeaveCalendarView.tsx & LeaveConflictAlert.tsx # تقويم الإجازات وتنبيهات التعارض
│   │   ├── GoogleEarthMap.tsx & LeafletMap.tsx # خرائط تحديد السياج الجغرافي والمواقع
│   │   ├── EmployeeAvatar.tsx, OfflineIndicator.tsx, PWAInstallButton.tsx, PhpBridgeView.tsx
│   │
│   └── views/                       # صفحات النظام المقسمة إلى 4 محاور + التحضير الميداني
│       ├── Axis1OperationsViews.tsx # لوحة القيادة، الحضور الذاتي/الجماعي، السجلات، والصور
│       ├── RollCallViews.tsx        # جلسات التحضير الميداني (صباحي/مسائي/ليلي)، المراجعة، والسجل
│       ├── Axis2OrgViews.tsx        # شؤون الأفراد (محجوب عن الموظف العادي)، الإدارات، المواقع، الورديات، الأجهزة
│       ├── Axis3LeavesPayrollViews.tsx # الإجازات، العطل، الإضافي، السلف، الرواتب، والموافقات
│       └── Axis4GovernanceViews.tsx # الملف الشخصي، الحسابات، الأدوار، التقارير، الإشعارات، التدقيق، الإعدادات
│
└── tests/                           # اختبارات التحقق التلقائي (node --test عبر tsx)
    ├── centralCloudSync.test.ts     # اختبار عزل الكاش عند الخروج، طابور المزامنة، الحذف المرن، النسخ الاحتياطي
    ├── firstTimeOnboarding.test.ts  # اختبار شاشة الاستكمال لمرة واحدة، ومنع تعديل الصلاحيات
    └── securityAccessControl.test.ts# اختبار سياسات RBAC وحماية بيانات الموظفين
```

---

## 3. نموذج البيانات المزدوج (Dual Database Architecture)

يعتمد النظام على **Firebase Cloud Firestore** كقاعدة بيانات سحابية حية متعددة الأجهزة (`multi-device real-time sync`) مع **Cloud SQL (PostgreSQL)** لعمليات التحقق الخلفية والتقارير العلائقية ومقاومة التلاعب (`Anti-Enumeration` & معاملات التسجيل).

### أ) جداول Cloud SQL (PostgreSQL — `src/db/schema.ts`)
1. `users`: حسابات المستخدمين (`uid`, `email`, `role_code`, `employee_id`, `employee_number`, `assigned_department_id`, `assigned_site_id`, `assigned_unit_id`, `approval_status`, `registration_status`, `profile_completed`, `profile_completed_at`, `phone`, `emergency_contact_name`, `emergency_contact_phone`, `address_ar`, `permissions_json`).
2. `registration_otp_challenges`: تحديات رمز التحقق للتسجيل الذكي (`otp_hash`, `expires_at`, `attempts`, `max_attempts`, `resend_available_at`, `verified`, `consumed_at`, `verification_token_hash`).
3. `departments`: الإدارات والأقسام المتدرجة (`branch_id`, `parent_department_id`, `level`, `code`, `name_ar`, `name_en`).
4. `sites`: مواقع العمل ونطاقات الجغرافية (`latitude`, `longitude`, `radius_meters`, `is_active`).
5. `employees`: السجل الرسمي للأفراد (`employee_number`, `national_id`, `full_name_ar`, `full_name_en`, `rank_ar`, `rank_en`, `phone`, `email`, `branch_id`, `department_id`, `unit_id`, `work_location_id`, `status`, `join_date`).
6. `attendance_sessions`: جلسات التحضير الميداني (`attendance_date`, `period`, `site_id`, `workflow_status`, `lock_version`).
7. `attendance_records`: سجلات حضور الأفراد داخل الجلسات.
8. `leave_requests`: طلبات الإجازات وحالات الاعتماد.
9. `audit_logs`: سجل العمليات الأمني والتشغيلي غير القابل للتعديل.

### ب) مجموعات Firebase Cloud Firestore (`firebase-blueprint.json` + `firestore.rules`)
- **المستخدمون وعزل البيانات الشخصية (PII Isolation):**
  - `/users/{userId}`: البيانات الإدارية ودور `roleCode` وحالة `profileCompleted` (محمية من التعديل الذاتي للصلاحيات).
  - `/users/{userId}/private/info`: البريد، الهاتف، رقم الهوية، جهة الطوارئ، والعنوان (تُقرأ فقط من المالك أو الأدمن).
  - `/users/{userId}/biometric_credentials/{credId}`: مفاتيح البصمة `WebAuthn` المرتبطة بالجهاز.
  - `/admins/{userId}`: قائمة المشرفين المعتمدين (`super_admin` التأسيسي `adelyun37@gmail.com`).
- **الهيكل والأفراد:** `/employees/{empId}`, `/branches/{branchId}`, `/departments/{deptId}`, `/administrative_units/{unitId}`, `/job_titles/{jobTitleId}`, `/shifts/{shiftId}`, `/sites/{siteId}`, `/work_locations/{locationId}`.
- **الحضور والتحضير الميداني:** `/attendance_sessions/{sessionId}`, `/attendance_records/{recordId}`, `/absence_reasons/{reasonId}`, `/attendance_logs/{recordId}`, `/attendance_devices/{deviceId}`.
- **الإجازات والرواتب:** `/leave_requests/{leaveId}`, `/leave_balances/{balanceId}`, `/holidays/{holidayId}`, `/overtime_requests/{overtimeId}`, `/advances/{advanceId}`, `/payroll_runs/{payrollId}`, `/approvals/{approvalId}`.
- **الحوكمة والإشعارات والنسخ الاحتياطي:** `/roles/{roleId}`, `/user_permission_overrides/{overrideId}`, `/audit_logs/{logId}` (إضافة فقط `allow update, delete: if false`), `/system_settings/{settingId}`, `/notifications/{notifId}`, `/fcm_tokens/{tokenId}`, `/push_notifications/{notifId}`, `/system_backups/{backupId}`.

---

## 4. التدفقات الأمنية والوظيفية الحرجة (Core Flows)

### 1) التسجيل الذكي ومنع كشف البيانات (`Smart Auto-Registration`)
1. **الخطوة 1 (إدخال البريد الرسمي):** إزالة المسافات وتوحيد الصيغة ثم إرسال الطلب إلى `POST /api/auth/auto-register/request-otp`. يستجيب الخادم برسالة موحدة (`Anti-Enumeration`) دون كشف وجود الموظف قبل التحقق.
2. **الخطوة 2 (التحقق عبر OTP):** إدخال الرمز ذي الـ 6 أرقام (`POST /api/auth/auto-register/verify-otp`). عند النجاح فقط يتم استخراج البيانات الرسمية للعرض فقط (الاسم، الرقم الوظيفي، الرتبة، الإدارة، القسم، الموقع، الحالة الوظيفية) مع منع المستخدم من تعديلها.
3. **الخطوة 3 (إنشاء الحساب والربط الذري):** إتمام التسجيل (`POST /api/auth/auto-register/complete` + `commitAutoRegistrationFirestoreTransaction`)؛ يُمنع تكرار الحساب لنفس الموظف أو البريد أو الرقم الوظيفي، ويُنشأ الحساب بدور `employee` وحالة `pending_approval` و`profileCompleted: false` حتى يفعّله المسؤول من لوحة الحسابات.

### 2) استكمال البيانات الشخصية لأول مرة فقط (`First-Time Onboarding`)
- الدالة `shouldShowFirstTimeOnboarding(currentUser)` في `src/utils/onboardingHelpers.ts` تعرض شاشة `FirstTimeOnboardingView` **مرة واحدة فقط** عندما يكون الحساب نشطاً ومفعّلاً و`profileCompleted === false` (سواء تم التسجيل بالبريد الإلكتروني أو عبر البوابة الموحدة Google SSO).
- يتيح النموذج تحديث البيانات الشخصية (الاسم، اسم المستخدم، الجوال، الهوية، جهة الطوارئ، العنوان) وإنشاء كلمة سر شخصية (تُربط في Firebase Auth عبر `linkWithCredential` أو `updatePassword`)، مع فرض منع تعديل `roleCode` أو التعيينات الرسمية عبر `POST /api/me/complete-onboarding` و`completeOwnOnboardingInFirestore`.
- بمجرد الحفظ يصبح `profileCompleted = true` للأبد في Cloud SQL وFirestore ولا تظهر الشاشة في أي دخول لاحق على أي جهاز.

### 3) حوكمة الصلاحيات وحماية الخصوصية (`RBAC & Privacy Enforcement`)
- **الأدوار الأساسية (7+ أدوار):** `super_admin`, `system_admin`, `hr_manager`, `hr_officer`, `unit_commander`, `supervisor`, `employee` (بالإضافة إلى `camp_manager`, `admin`, `department_manager`, `attendance_officer`, `reviewer`, `report_viewer`, `payroll_officer`).
- **فصل الصلاحيات المستقلة (9 قدرات في `rbac.ts`):** لا يؤدي منح صلاحية إلى فتح أخرى تلقائياً.
- **حماية الموظف العادي (`employee`):**
  - في الواجهة (`WorkspaceShell.tsx`): إخفاء قائمة الموظفين والتقارير الإدارية وكل الوحدات الإدارية في `EMPLOYEE_RESTRICTED_MODULES`.
  - في الخادم (`server.ts` + `rbacPolicy.ts`): رفض استدعاءات `/api/hrms/employees`, `/api/hrms/reports`, `/api/hrms/payroll` لغير المخولين (`403 Forbidden`).
  - في قواعد Firestore (`firestore.rules`): منع `list` على `/employees` و`/users` للموظف العادي، وحصر `get` في سجله الشخصي فقط.
- **التحقق الحيوي الخطوي (`WebAuthn Biometric Step-Up`):**
  - العمليات الحساسة (`salary_view`, `payroll_approve`, `leave_approve`, `rollcall_approve`) تطلب مصادقة بصمة الجهاز/Passkey عبر `BiometricStepUpModal.tsx` مع صلاحية مؤقتة قابلة للضبط (`biometricStepUpTtlMinutes`).

### 4) الحضور الميداني والنسخ الاحتياطي وتصدير التقارير
- **التحضير الميداني على 3 فترات:** صباحي، مسائي، ليلي مع دورة اعتماد (`DRAFT` → `SUBMITTED` → `UNDER_REVIEW` → `APPROVED` / `REJECTED`) وقفل تعديلات ما بعد الاعتماد مع سجل تدقيق إلزامي للاستثناءات.
- **تصدير PDF الشهري للحضور والإجازات:** `MonthlyAttendanceLeavePdfReport.tsx` يدعم الفلترة بالموظف والشهر والنطاق الزمني بتنسيق جاهز للطباعة (`A4` مع ترويسة رسمية).
- **النسخ الاحتياطي السحابي والاستعادة غير الهدامة:** حفظ لقطة مضغوطة في `/system_backups` مع بصمة تحقق `FNV-64 checksum` ومعاينة تجريبية (`Dry-Run Preview`) قبل الدمج الآمن.
- **عزل الجلسة عند تسجيل الخروج (`Shared-Device Cache Isolation`):** تنظيف بيانات الموظفين والرواتب والتدقيق من `localStorage` فور تسجيل الخروج مع الإبقاء على الكتالوجات العامة فقط.

---

## 5. خريطة نقاط نهاية الخادم الخلفي (`server.ts` API Surface)

| المسار (Endpoint) | الطريقة | الحماية | الوظيفة |
| :--- | :---: | :--- | :--- |
| `/api/me` | `GET` | `requireAuth` | جلب ملف المستخدم الفعلي ودوره من Cloud SQL |
| `/api/me/complete-onboarding` | `POST` | `requireAuth + requireActiveAccount` | حفظ استكمال البيانات الشخصية لأول مرة ومنع تعديل الصلاحيات |
| `/api/auth/auto-register/request-otp` | `POST` | عام (Anti-Enumeration) | إرسال OTP للبريد الرسمي بعد توحيده |
| `/api/auth/auto-register/verify-otp` | `POST` | عام + حد محاولات | التحقق من OTP وإرجاع بيانات الموظف الرسمية للقراءة فقط |
| `/api/auth/auto-register/complete` | `POST` | `requireAuth` | إنشاء/ربط الحساب الذري بحالة `pending_approval` |
| `/api/auth/smart-register/validate` & `/complete` | `POST` | عام / `requireAuth` | مسار التحقق بالبريد والرقم الوظيفي (التسجيل الذكي) |
| `/api/users` & `PATCH /api/users/:uid` | `GET / PATCH` | `requireAuth + RBAC` | إدارة المستخدمين، التفعيل، التعليق، وتعديل الأدوار |
| `/api/hrms/overview` | `GET` | `requireAuth + Active` | ملخص لوحة القيادة حسب نطاق صلاحية المستخدم |
| `/api/hrms/employees`, `/:id`, `/export` | `GET / POST` | `RBAC + Scope` | إدارة سجل الموظفين مع حجب كامل عن الموظف العادي |
| `/api/hrms/attendance` & `/api/hrms/leaves` | `GET / POST` | `requireAuth + Scope` | تسجيل واسترجاع الحضور والإجازات |
| `/api/hrms/payroll` & `/api/hrms/approvals/decide` | `GET / POST` | `RBAC Authority` | استعراض مسيرات الرواتب واعتماد/رفض الموافقات |
| `/api/hrms/reports` & `/api/hrms/reports/export` | `GET` | `reports:view / export` | تقارير شاملة وإحصائية قابلة للتصدير |
| `/api/hrms/audit` | `GET / POST` | `audit:view` / `Auth` | قراءة وتسجيل سجل التدقيق (منع `PATCH/DELETE` بـ `403`) |

---

## 6. متطلبات البيئة وخطوات إعادة البناء والنشر من الصفر

### أ) متغيرات البيئة المطلوبة (`.env` / Secrets)
```env
GEMINI_API_KEY="..."
APP_URL="https://your-domain.example.com"
VITE_FIREBASE_VAPID_KEY="..."
VITE_GOOGLE_MAPS_API_KEY="..."
# متغيرات Cloud SQL (PostgreSQL)
SQL_HOST="..."
SQL_DB_NAME="..."
SQL_ADMIN_USER="..."
SQL_ADMIN_PASSWORD="..."
```

### ب) تسلسل أوامر إعادة البناء والتشغيل
1. **تثبيت الاعتماديات:**
   ```bash
   npm install
   ```
2. **تهيئة قاعدة Cloud SQL ومزامنة الجداول (`src/db/schema.ts`):**
   ```bash
   npx drizzle-kit push
   ```
3. **تدقيق قواعد أمان Firestore والاختبارات الآلية:**
   ```bash
   npx eslint firestore.rules
   npx tsx --test tests/centralCloudSync.test.ts tests/firstTimeOnboarding.test.ts tests/securityAccessControl.test.ts
   ```
4. **فحص الأنواع وبناء حزمة الإنتاج (`dist/`):**
   ```bash
   npm run lint
   npm run build
   ```
5. **نشر الواجهة وقواعد Firestore على Firebase:**
   ```bash
   firebase deploy --only hosting,firestore:rules
   ```
6. **تشغيل الخادم الإنتاجي (Full-Stack Node + Express):**
   ```bash
   npm start
   ```
   *(وللتطوير المحلي يعمل `npm run dev` عبر `tsx server.ts` على المنفذ `3000`، ولحزمة أندرويد تُبنى الواجهة أولاً ثم `npx cap sync android` باستخدام `capacitor.config.ts`).*
