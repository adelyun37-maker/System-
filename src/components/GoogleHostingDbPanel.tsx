import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  ArchiveRestore,
  CheckCircle2,
  Cloud,
  Copy,
  Database,
  Download,
  ExternalLink,
  Eye,
  Globe,
  HardDrive,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Terminal,
  Upload,
  XCircle,
} from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';
import { useHrms } from '../store/hrmsStore';
import { DbDriver, RestorePreviewSummary, StorageDriver } from '../types/hrms';
import { PWAInstallButton } from './PWAInstallButton';

const PERMANENT_HOSTING_URL = 'https://eminent-carver-x2bjt.web.app';

export const GoogleHostingDbPanel: React.FC = () => {
  const { t, lang } = useI18n();
  const {
    db,
    isOnline,
    firebaseSyncStats,
    pendingCloudMutationsCount,
    failedCloudMutationsCount,
    lastSyncError,
    retryFailedCloudWrites,
    loginWithGoogleFirebase,
    updateDbConfig,
    testDbConnection,
    exportSnapshotJson,
    importSnapshotJson,
    resetToFactorySeed,
    syncAllToCloudNow,
    cloudBackups,
    cloudBackupsLoading,
    canManageCloudBackups,
    loadCloudBackups,
    createCloudBackup,
    previewCloudBackupRestore,
    restoreCloudBackup,
  } = useHrms();
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const [syncingAll, setSyncingAll] = useState(false);
  const [retryingOps, setRetryingOps] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [backupLabel, setBackupLabel] = useState(
    () => `نسخة احتياطية — ${new Date().toISOString().slice(0, 10)}`
  );
  const [previewState, setPreviewState] = useState<{
    backupId: string;
    label: string;
    summary: RestorePreviewSummary;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const cfg = db.dbConfig;
  const effectiveEngine: DbDriver =
    cfg.activeEngine === 'localstorage' ? 'firestore' : cfg.activeEngine;

  const activeEmployeesCount = db.employees.filter((e) => !e.isDeleted).length;
  const activeLocationsCount = db.workLocations.filter((l) => !l.isDeleted).length;

  const handleTest = async () => {
    setTesting(true);
    const res = await testDbConnection();
    setFeedback({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
    setTesting(false);
  };

  const handleSyncAllToCloud = async () => {
    setSyncingAll(true);
    const res = await syncAllToCloudNow();
    setFeedback({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
    setSyncingAll(false);
  };

  const handleRetryFailedOps = async () => {
    setRetryingOps(true);
    const res = await retryFailedCloudWrites();
    setFeedback({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
    setRetryingOps(false);
  };

  const handleCopyHostingUrl = async () => {
    try {
      await navigator.clipboard.writeText(PERMANENT_HOSTING_URL);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      setFeedback({
        ok: false,
        text: t('تعذر نسخ الرابط تلقائياً، انسخه من الحقل الظاهر.', 'Unable to copy URL automatically.'),
      });
    }
  };

  const handleCreateBackup = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await createCloudBackup(backupLabel, 'manual');
    setFeedback({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
  };

  const handleRefreshBackups = async () => {
    const res = await loadCloudBackups();
    setFeedback({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
  };

  const handlePreviewBackup = (backupId: string, label: string) => {
    const res = previewCloudBackupRestore(backupId);
    if (!res.ok || !res.preview) {
      setFeedback({ ok: false, text: t(res.messageAr, res.messageEn) });
      return;
    }
    setPreviewState({ backupId, label, summary: res.preview });
  };

  const handleConfirmRestore = async () => {
    if (!previewState) return;
    const res = await restoreCloudBackup(previewState.backupId);
    setFeedback({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
    if (res.ok) setPreviewState(null);
  };

  const handleDownloadJson = () => {
    const json = exportSnapshotJson();
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ef3-hrms-snapshot-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setFeedback({
      ok: true,
      text: t('تم تصدير لقطة قاعدة البيانات JSON بنجاح.', 'Exported JSON database snapshot.'),
    });
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = importSnapshotJson(text);
    setFeedback({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
    e.target.value = '';
  };

  const handleReset = async () => {
    await resetToFactorySeed();
  };

  return (
    <div className="space-y-6">
      <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Database className="w-5 h-5 text-teal-700 dark:text-teal-400" />
            <div>
              <h3 className="text-base font-semibold">
                {t('قاعدة البيانات المركزية السحابية ومزامنة الأجهزة', 'Central Cloud Database & Multi-Device Engine')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t(
                  'Cloud Firestore هو مصدر البيانات المرجعي الوحيد؛ ويُستخدم IndexedDB / LocalStorage مؤقتاً لتحسين الأداء وطابور المزامنة عند انقطاع الإنترنت فقط.',
                  'Cloud Firestore is the single authoritative database; IndexedDB / LocalStorage acts strictly as an offline performance cache and retry queue.'
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleTest}
            disabled={testing}
            className="px-4 py-2 rounded-lg text-xs font-semibold bg-teal-700 hover:bg-teal-800 text-white transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-2 disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${testing ? 'animate-spin' : ''}`} />
            {t('اختبار الاتصال', 'Test Connection')}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              {t('محرك قاعدة البيانات المعتمد', 'Authoritative Database Engine')}
            </label>
            <select
              value={effectiveEngine}
              onChange={(e) => updateDbConfig({ activeEngine: e.target.value as DbDriver })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="firestore">
                {t('قاعدة البيانات السحابية المركزية الحية (Cloud Firestore)', 'Real-time Central Cloud Firestore')}
              </option>
              <option value="postgres">Cloud SQL — PostgreSQL</option>
              <option value="mysql">Cloud SQL — MySQL 8 (InnoDB)</option>
              <option value="php_api">{t('خادم PHP 8.3 المستقل (/api.php)', 'Standalone PHP 8.3 API (/api.php)')}</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              {t('محرك تخزين الوسائط (صور الموظفين والحضور)', 'Media Storage Driver (Photos & Selfies)')}
            </label>
            <select
              value={cfg.storageDriver}
              onChange={(e) => updateDbConfig({ storageDriver: e.target.value as StorageDriver })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="firebase_storage">
                {t('Firebase Cloud Storage المشفر', 'Encrypted Firebase Cloud Storage')}
              </option>
              <option value="gcs">{t('التخزين السحابي للأصول (Object Storage)', 'Cloud Object Storage')}</option>
              <option value="local">{t('تخزين مؤقت محلي عند عدم الاتصال', 'Offline Fallback Media Cache')}</option>
            </select>
          </div>
        </div>

        {(effectiveEngine === 'mysql' || effectiveEngine === 'postgres') && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div>
              <label className="block text-xs text-slate-500 mb-1">SQL Connection Identifier</label>
              <input
                type="text"
                value={cfg.cloudSqlConnectionName}
                onChange={(e) => updateDbConfig({ cloudSqlConnectionName: e.target.value })}
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Host / Unix Socket</label>
              <input
                type="text"
                value={cfg.cloudSqlHost}
                onChange={(e) => updateDbConfig({ cloudSqlHost: e.target.value })}
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Database Name</label>
              <input
                type="text"
                value={cfg.cloudSqlDbName}
                onChange={(e) => updateDbConfig({ cloudSqlDbName: e.target.value })}
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>
        )}

        {effectiveEngine === 'firestore' && (
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
            <label className="block text-xs text-slate-500 mb-1">Firebase Cloud Project ID</label>
            <input
              type="text"
              value={cfg.firestoreProjectId}
              onChange={(e) => updateDbConfig({ firestoreProjectId: e.target.value })}
              className="w-full max-w-md px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
        )}

        {effectiveEngine === 'php_api' && (
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
            <label className="block text-xs text-slate-500 mb-1">PHP Backend /api.php URL</label>
            <input
              type="url"
              value={cfg.phpApiBaseUrl}
              onChange={(e) => updateDbConfig({ phpApiBaseUrl: e.target.value })}
              className="w-full max-w-xl px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
        )}

        {feedback && (
          <div
            className={`p-3 rounded-lg border text-xs flex items-center gap-2 ${
              feedback.ok
                ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
                : 'border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-red-800 dark:text-red-300'
            }`}
          >
            {feedback.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <XCircle className="w-4 h-4 shrink-0" />}
            <span>{feedback.text}</span>
          </div>
        )}
      </div>

      {/* Live Cloud Sync + Permanent Cloud Hosting & Cross-Device PWA */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Cloud className="w-5 h-5 text-teal-700 dark:text-teal-400" />
              <h3 className="text-base font-semibold">
                {t('حالة الربط والمزامنة السحابية الحية', 'Live Cloud Database Sync')}
              </h3>
            </div>
            <span
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold ${
                failedCloudMutationsCount > 0 || lastSyncError
                  ? 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800'
                  : firebaseSyncStats.connected
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {failedCloudMutationsCount > 0 || lastSyncError
                ? t('تحتاج إعادة مزامنة', 'Sync Action Needed')
                : firebaseSyncStats.connected
                ? t('متصل ومزامَن', 'Connected')
                : t('غير موثّق سحابياً', 'Not Signed In')}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <p className="text-slate-500">{t('معرّف المنظومة', 'Project ID')}</p>
              <p className="font-mono font-semibold truncate">{cfg.firestoreProjectId || 'eminent-carver-x2bjt'}</p>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <p className="text-slate-500">{t('التخزين المؤقت دون اتصال', 'Offline Cache (IndexedDB)')}</p>
              <p className="font-mono text-[11px] truncate text-emerald-700 dark:text-emerald-400">
                {firebaseSyncStats.indexedDbEnabled
                  ? firebaseSyncStats.indexedDbMode === 'indexeddb-multi-tab'
                    ? t('IndexedDB (متعدد النوافذ)', 'IndexedDB (Multi-Tab)')
                    : t('IndexedDB مفعّل', 'IndexedDB Active')
                  : t('ذاكرة الجلسة', 'Memory Fallback')}
              </p>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <p className="text-slate-500">{t('طابور المزامنة السحابية', 'Cloud Write Queue')}</p>
              <p className="font-mono text-[11px] truncate">
                {failedCloudMutationsCount > 0
                  ? t(`فشل (${failedCloudMutationsCount}) / معلق (${pendingCloudMutationsCount})`, `Failed (${failedCloudMutationsCount})`)
                  : pendingCloudMutationsCount > 0 || firebaseSyncStats.hasPendingWrites
                  ? t(`قيد الإرسال (${pendingCloudMutationsCount})`, `Pending (${pendingCloudMutationsCount})`)
                  : firebaseSyncStats.cacheFromLocal
                  ? t('القراءة من الكاش المحلي', 'Serving From Cache')
                  : t('مؤكد سحابياً 100%', 'Confirmed on Cloud')}
              </p>
            </div>
          </div>

          {(failedCloudMutationsCount > 0 || pendingCloudMutationsCount > 0 || lastSyncError) && (
            <div className="p-3 rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/30 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="font-semibold text-amber-900 dark:text-amber-200">
                  {t(
                    `العمليات المعلقة: ${pendingCloudMutationsCount} · العمليات المتعثرة: ${failedCloudMutationsCount}`,
                    `Pending Cloud Ops: ${pendingCloudMutationsCount} · Failed Ops: ${failedCloudMutationsCount}`
                  )}
                </p>
                {lastSyncError && (
                  <p className="text-[11px] text-red-700 dark:text-red-300 truncate">{lastSyncError}</p>
                )}
              </div>
              <button
                type="button"
                disabled={!isOnline || retryingOps}
                onClick={handleRetryFailedOps}
                className="px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <RefreshCw className={`w-3 h-3 ${retryingOps ? 'animate-spin' : ''}`} />
                {t('إعادة إرسال العمليات المعلقة', 'Retry Cloud Queue')}
              </button>
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 text-center text-xs">
            <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
              <p className="text-lg font-bold tabular-nums">{activeEmployeesCount}</p>
              <p className="text-[11px] text-slate-500">{t('الموظفون', 'Employees')}</p>
            </div>
            <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
              <p className="text-lg font-bold tabular-nums text-teal-700 dark:text-teal-400">
                {firebaseSyncStats.usersCount ?? 0}
              </p>
              <p className="text-[11px] text-slate-500">{t('الحسابات', 'Accounts')}</p>
            </div>
            <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
              <p className="text-lg font-bold tabular-nums text-teal-700 dark:text-teal-400">
                {db.employees.filter((e) => !e.isDeleted && Boolean(e.photoUrl)).length}
              </p>
              <p className="text-[11px] text-slate-500">{t('الصور', 'Photos')}</p>
            </div>
            <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
              <p className="text-lg font-bold tabular-nums">{activeLocationsCount}</p>
              <p className="text-[11px] text-slate-500">{t('المواقع', 'Locations')}</p>
            </div>
            <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
              <p className="text-lg font-bold tabular-nums">{firebaseSyncStats.attendanceCount}</p>
              <p className="text-[11px] text-slate-500">{t('سجلات الحضور', 'Attendance')}</p>
            </div>
            <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
              <p className="text-lg font-bold tabular-nums">{firebaseSyncStats.leavesCount}</p>
              <p className="text-[11px] text-slate-500">{t('الإجازات', 'Leaves')}</p>
            </div>
            <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
              <p className="text-lg font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                {firebaseSyncStats.fcmTokensCount}
              </p>
              <p className="text-[11px] text-slate-500">{t('أجهزة التنبيهات', 'Push Devices')}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            {!firebaseSyncStats.connected ? (
              <button
                type="button"
                onClick={async () => {
                  const res = await loginWithGoogleFirebase();
                  setFeedback({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
                }}
                className="flex-1 py-2.5 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold transition-colors"
              >
                {t('ربط الجلسة الحالية بالمزامنة السحابية', 'Connect Current Session to Cloud Sync')}
              </button>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400 font-mono truncate flex-1">
                UID: {firebaseSyncStats.uid} · {firebaseSyncStats.email}
              </p>
            )}

            <button
              type="button"
              onClick={handleSyncAllToCloud}
              disabled={syncingAll}
              className="px-4 py-2.5 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 dark:bg-teal-700 dark:hover:bg-teal-600 text-white transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-2 disabled:opacity-60"
            >
              <Cloud className={`w-3.5 h-3.5 ${syncingAll ? 'animate-pulse' : ''}`} />
              {syncingAll
                ? t('جارٍ المزامنة والحفظ...', 'Syncing to Cloud...')
                : t('مزامنة وحفظ جميع البيانات في السحابة', 'Sync All Data to Cloud')}
            </button>
          </div>
        </div>

        {/* Permanent Cloud Hosting & Multi-Device HTTPS PWA */}
        <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Globe className="w-5 h-5 text-teal-700 dark:text-teal-400" />
              <h3 className="text-base font-semibold">
                {t('الاستضافة السحابية الدائمة وتعدد الأجهزة (HTTPS)', 'Permanent Cloud Hosting & Multi-Device Access')}
              </h3>
            </div>
            <PWAInstallButton compact />
          </div>

          <div className="p-3 rounded-lg border border-teal-200 dark:border-teal-900 bg-teal-50/50 dark:bg-teal-950/30 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-teal-900 dark:text-teal-200">
                {t('الرابط الثابت للإنتاج (SSL/HTTPS):', 'Permanent Production URL (SSL/HTTPS):')}
              </span>
              <span className="px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 text-[10px] font-semibold">
                Firebase Hosting
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <code
                dir="ltr"
                className="flex-1 px-2.5 py-1.5 rounded bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-xs text-slate-800 dark:text-slate-200 truncate"
              >
                {PERMANENT_HOSTING_URL}
              </code>
              <button
                type="button"
                onClick={handleCopyHostingUrl}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1"
              >
                <Copy className="w-3.5 h-3.5" />
                {copiedUrl ? t('تم النسخ', 'Copied') : t('نسخ الرابط', 'Copy')}
              </button>
              <a
                href={PERMANENT_HOSTING_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-medium inline-flex items-center gap-1"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                {t('فتح', 'Open')}
              </a>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
              {t(
                'يعمل عبر HTTPS بشهادة SSL على أجهزة Android و iPhone والكمبيوتر ومتصفحات Chrome و Firefox و Safari بشكل مستقل عن بيئة المعاينة، مع دعم التثبيت كتطبيق PWA وحزمة Capacitor APK.',
                'Accessible via SSL/HTTPS across Android, iPhone, and Desktop on Chrome, Firefox, and Safari independently of preview servers, with standalone PWA install and Capacitor APK packaging.'
              )}
            </p>
          </div>

          <div className="p-3 rounded-lg bg-slate-950 text-slate-200 font-mono text-[11px] space-y-1 overflow-x-auto" dir="ltr">
            <div className="flex items-center gap-1.5 text-teal-400 mb-1">
              <Terminal className="w-3.5 h-3.5" />
              <span>Firebase Hosting + Capacitor APK Commands</span>
            </div>
            <p>npm run build && firebase deploy --only hosting,firestore:rules</p>
            <p>npx cap sync android && npx cap open android</p>
          </div>
        </div>
      </div>

      {/* Central Cloud Backups & Safe Non-Destructive Restore */}
      <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-teal-700 dark:text-teal-400" />
            <div>
              <h3 className="text-base font-semibold">
                {t('النسخ الاحتياطي السحابي المركزي والاستعادة الآمنة (system_backups)', 'Central Cloud Backups & Merge Restore')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t(
                  'نسخ احتياطي تلقائي كل 24 ساعة ويدوي عند الطلب، مع معاينة الفروقات والدمج الآمن غير المدمر وحفظ نسخة أمان قبل الاستعادة.',
                  'Automatic 24h & on-demand immutable cloud snapshots with dry-run diff preview and non-destructive merge restore.'
                )}
              </p>
            </div>
          </div>

          {canManageCloudBackups && (
            <button
              type="button"
              disabled={cloudBackupsLoading || !isOnline}
              onClick={handleRefreshBackups}
              className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${cloudBackupsLoading ? 'animate-spin' : ''}`} />
              {t('تحديث النسخ السحابية', 'Refresh Cloud Backups')}
            </button>
          )}
        </div>

        {!canManageCloudBackups ? (
          <div className="p-3.5 rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              {t(
                'إدارة واستعادة النسخ الاحتياطية السحابية متاحة لمدير النظام الأعلى / مسؤول النظام الموثق سحابياً فقط.',
                'Cloud backup creation and restore require an authenticated Super Admin / System Admin cloud session.'
              )}
            </span>
          </div>
        ) : (
          <>
            <form onSubmit={handleCreateBackup} className="flex flex-wrap items-center gap-2.5">
              <input
                type="text"
                required
                minLength={3}
                value={backupLabel}
                onChange={(e) => setBackupLabel(e.target.value)}
                placeholder={t('تسمية النسخة الاحتياطية...', 'Backup label...')}
                className="flex-1 min-w-[220px] px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <button
                type="submit"
                disabled={cloudBackupsLoading || !isOnline}
                className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
              >
                <Cloud className="w-3.5 h-3.5" />
                {t('إنشاء نسخة احتياطية سحابية الآن', 'Create Cloud Backup Now')}
              </button>
            </form>

            {previewState && (
              <div className="p-4 rounded-xl border border-teal-300 dark:border-teal-800 bg-teal-50/60 dark:bg-teal-950/30 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-bold text-teal-900 dark:text-teal-100">
                      {t(`معاينة استعادة النسخة: ${previewState.label}`, `Dry-Run Merge Preview: ${previewState.label}`)}
                    </p>
                    <p className="text-[11px] text-teal-800 dark:text-teal-300">
                      {t(
                        'سيتم حفظ نسخة احتياطية وقائية تلقائياً ثم دمج السجلات الجديدة والمحدّثة دون مسح البيانات الأحدث.',
                        'A pre-restore safety backup will be saved first, then new & updated records will be safely merged without wiping newer entries.'
                      )}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPreviewState(null)}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-medium"
                    >
                      {t('إلغاء', 'Cancel')}
                    </button>
                    <button
                      type="button"
                      disabled={cloudBackupsLoading}
                      onClick={handleConfirmRestore}
                      className="px-3.5 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <ArchiveRestore className="w-3.5 h-3.5" />
                      {t('تأكيد الاستعادة الدمجية الآمنة', 'Confirm Safe Merge Restore')}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                  <div className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <p className="text-slate-500">{t('الموظفون', 'Employees')}</p>
                    <p className="font-mono font-bold">
                      +{previewState.summary.countsByCollection.employees?.netNew ?? 0} / ~
                      {previewState.summary.countsByCollection.employees?.updated ?? 0}
                    </p>
                  </div>
                  <div className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <p className="text-slate-500">{t('الإدارات والمواقع', 'Depts & Sites')}</p>
                    <p className="font-mono font-bold">
                      +
                      {(previewState.summary.countsByCollection.departments?.netNew ?? 0) +
                        (previewState.summary.countsByCollection.workLocations?.netNew ?? 0)}{' '}
                      / ~
                      {(previewState.summary.countsByCollection.departments?.updated ?? 0) +
                        (previewState.summary.countsByCollection.workLocations?.updated ?? 0)}
                    </p>
                  </div>
                  <div className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <p className="text-slate-500">{t('الحضور والتحضير', 'Attendance & Roll-Call')}</p>
                    <p className="font-mono font-bold">
                      +
                      {(previewState.summary.countsByCollection.attendanceRecords?.netNew ?? 0) +
                        (previewState.summary.countsByCollection.rollCallSessions?.netNew ?? 0)}{' '}
                      / ~
                      {(previewState.summary.countsByCollection.attendanceRecords?.updated ?? 0) +
                        (previewState.summary.countsByCollection.rollCallSessions?.updated ?? 0)}
                    </p>
                  </div>
                  <div className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <p className="text-slate-500">{t('الإجازات والرواتب', 'Leaves & Payroll')}</p>
                    <p className="font-mono font-bold">
                      +
                      {(previewState.summary.countsByCollection.leaveRequests?.netNew ?? 0) +
                        (previewState.summary.countsByCollection.payrollRuns?.netNew ?? 0)}{' '}
                      / ~
                      {(previewState.summary.countsByCollection.leaveRequests?.updated ?? 0) +
                        (previewState.summary.countsByCollection.payrollRuns?.updated ?? 0)}
                    </p>
                  </div>
                </div>
              </div>
            )}

            <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto">
              {cloudBackups.length === 0 ? (
                <p className="p-6 text-center text-xs text-slate-500">
                  {cloudBackupsLoading
                    ? t('جارٍ تحميل سجل النسخ الاحتياطية السحابية...', 'Loading cloud backups...')
                    : t(
                        'لا توجد نسخ احتياطية محملة حالياً. انقر على "إنشاء نسخة احتياطية" أو "تحديث النسخ السحابية".',
                        'No cloud backups loaded yet. Click "Create Cloud Backup Now" or "Refresh Cloud Backups".'
                      )}
                </p>
              ) : (
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                    <tr>
                      <th className="py-2.5 px-3 text-start">{t('النسخة والتاريخ', 'Label & Date')}</th>
                      <th className="py-2.5 px-3 text-start">{t('النوع', 'Trigger')}</th>
                      <th className="py-2.5 px-3 text-start">{t('المنشئ', 'Created By')}</th>
                      <th className="py-2.5 px-3 text-start">{t('الإحصاءات والتحقق', 'Counts & Checksum')}</th>
                      <th className="py-2.5 px-3 text-end">{t('استعادة', 'Restore')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {cloudBackups.map((bk) => (
                      <tr key={bk.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-3">
                          <p className="font-semibold text-slate-900 dark:text-white">{bk.label}</p>
                          <p className="text-[11px] font-mono text-slate-500">
                            {new Date(bk.createdAt).toLocaleString(lang === 'ar' ? 'ar-SA' : 'en-US')}
                          </p>
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                              bk.triggerType === 'auto'
                                ? 'bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300'
                                : bk.triggerType === 'pre_restore'
                                ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {bk.triggerType === 'auto'
                              ? t('تلقائي 24س', 'Auto 24h')
                              : bk.triggerType === 'pre_restore'
                              ? t('وقائي قبل الاستعادة', 'Pre-Restore Safety')
                              : t('يدوي', 'Manual')}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                          {bk.createdByName || bk.createdByUid}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[11px] text-slate-500">
                          <p>
                            {t('موظف', 'Emp')}: {bk.recordCounts?.employees ?? 0} · {t('حضور', 'Att')}:{' '}
                            {bk.recordCounts?.attendanceRecords ?? 0} · {((bk.sizeBytes ?? 0) / 1024).toFixed(1)} KB
                          </p>
                          <p className="text-[10px] text-teal-700 dark:text-teal-400">
                            SHA/FNV: {bk.checksum}
                          </p>
                        </td>
                        <td className="py-2.5 px-3 text-end">
                          <button
                            type="button"
                            onClick={() => handlePreviewBackup(bk.id, bk.label)}
                            className="px-3 py-1.5 rounded-lg border border-teal-600/40 text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/30 text-[11px] font-semibold inline-flex items-center gap-1"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            {t('معاينة واستعادة', 'Preview & Merge')}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </>
        )}
      </div>

      {/* JSON Archive Export / Import / Seed */}
      <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
        <div className="flex items-center gap-2">
          <HardDrive className="w-5 h-5 text-slate-600 dark:text-slate-300" />
          <h3 className="text-base font-semibold">
            {t('تصدير واستيراد أرشيف JSON خارجي (للحفظ المحلي الاحتياطي)', 'External JSON Snapshot Archive (Offline Portable Copy)')}
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleDownloadJson}
            className="px-4 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            {t('تصدير نسخة JSON', 'Export JSON Snapshot')}
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-4 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Upload className="w-3.5 h-3.5" />
            {t('استيراد ومزامنة JSON', 'Import & Sync JSON')}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            onChange={handleImportFile}
            className="hidden"
          />

          <button
            type="button"
            onClick={handleReset}
            className="px-4 py-2 rounded-lg text-xs font-medium border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            {t('إعادة التهيئة الافتراضية', 'Reset to Factory Seed')}
          </button>
        </div>
      </div>
    </div>
  );
};
