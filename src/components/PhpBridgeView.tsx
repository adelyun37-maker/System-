import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Copy, Download, Server, Terminal } from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';
import {
  AUTH_RBAC_MIGRATION_SQL,
  ENV_TEMPLATE,
  HRMS_SQL_SCHEMA,
  PHP_API_ENDPOINTS,
} from '../data/phpSqlBlueprint';
import { useHrms } from '../store/hrmsStore';

export const PhpBridgeView: React.FC = () => {
  const { t, lang } = useI18n();
  const { db, updateDbConfig } = useHrms();
  const [activeTab, setActiveTab] = useState<'health' | 'schema' | 'migration' | 'env'>('health');
  const [copied, setCopied] = useState(false);
  const [healthResult, setHealthResult] = useState<{
    checkedAt: string;
    mode: 'live' | 'simulated';
    payload: Record<string, unknown>;
  } | null>(null);
  const [checking, setChecking] = useState(false);

  const handleCheckHealth = async () => {
    setChecking(true);
    const targetUrl = `${db.dbConfig.phpApiBaseUrl}?action=health`;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      const res = await fetch(targetUrl, { signal: controller.signal });
      clearTimeout(timer);
      if (res.ok) {
        const json = await res.json();
        setHealthResult({
          checkedAt: new Date().toISOString(),
          mode: 'live',
          payload: json,
        });
        setChecking(false);
        return;
      }
    } catch {
      // Fallback to local parity telemetry report when external Cloud Run URL isn't deployed yet
    }

    setHealthResult({
      checkedAt: new Date().toISOString(),
      mode: 'simulated',
      payload: {
        status: 'ready_for_bridge',
        php_version_target: '8.3.x',
        db_driver: db.dbConfig.activeEngine,
        schema_tables: 37,
        storage_driver: db.dbConfig.storageDriver,
        spa_records_active: {
          employees: db.employees.length,
          attendance: db.attendanceRecords.length,
          roles: db.roles.length,
        },
        note: 'External PHP API endpoint unreachable from browser sandbox; SPA parity engine active.',
      },
    });
    setChecking(false);
  };

  const currentCodeText =
    activeTab === 'schema'
      ? HRMS_SQL_SCHEMA
      : activeTab === 'migration'
      ? AUTH_RBAC_MIGRATION_SQL
      : ENV_TEMPLATE;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(currentCodeText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleDownloadSql = (filename: string, content: string) => {
    const blob = new Blob([content], { type: 'text/sql;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Server className="w-5 h-5 text-teal-700 dark:text-teal-400" />
            <div>
              <h3 className="text-base font-semibold">
                {t('جسر خادم PHP 8.3 والربط البرمجي', 'PHP 8.3 & Backend API Bridge')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t(
                  'ربط الواجهة الأمامية مع خادم php-hrms وفحص نقطة /api.php?action=health ومخطط 37 جدولاً.',
                  'Connect SPA to standalone php-hrms backend, probe /api.php?action=health, and inspect 37-table MySQL 8 schema.'
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            {(
              [
                { id: 'health', ar: 'فحص الجاهزية وAPI', en: 'Health & API' },
                { id: 'schema', ar: 'مخطط hrms.sql (37)', en: 'hrms.sql (37)' },
                { id: 'migration', ar: 'ترقية 2026_11', en: '2026_11 Migration' },
                { id: 'env', ar: 'قالب .env', en: '.env Template' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`relative px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === tab.id
                    ? 'text-slate-900 dark:text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                }`}
              >
                {activeTab === tab.id && (
                  <motion.span
                    layoutId="php-bridge-tab"
                    transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                    className="absolute inset-0 rounded-md bg-white dark:bg-slate-900 shadow-sm"
                  />
                )}
                <span className="relative z-10">{t(tab.ar, tab.en)}</span>
              </button>
            ))}
          </div>
        </div>

        <AnimatePresence mode="wait">
          {activeTab === 'health' ? (
            <motion.div
              key="health"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="space-y-5"
            >
              <div className="flex flex-wrap items-end gap-3">
                <div className="flex-1 min-w-64">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    {t('رابط نقطة PHP API', 'PHP API Endpoint URL')}
                  </label>
                  <input
                    type="url"
                    value={db.dbConfig.phpApiBaseUrl}
                    onChange={(e) => updateDbConfig({ phpApiBaseUrl: e.target.value })}
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleCheckHealth}
                  disabled={checking}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-teal-700 hover:bg-teal-800 text-white whitespace-nowrap shrink-0"
                >
                  {checking
                    ? t('جاري الفحص...', 'Probing...')
                    : t('فحص /api.php?action=health', 'Probe /api.php?action=health')}
                </button>
              </div>

              {healthResult && (
                <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      {healthResult.mode === 'live'
                        ? t('استجابة حية من الخادم', 'Live Endpoint Response')
                        : t('تقرير التوافق المحلي (وضع الجاهزية)', 'Local Parity Report (Bridge Ready)')}
                    </span>
                    <span className="font-mono tabular-nums">{healthResult.checkedAt}</span>
                  </div>
                  <pre className="text-xs font-mono overflow-x-auto text-slate-800 dark:text-slate-200" dir="ltr">
                    {JSON.stringify(healthResult.payload, null, 2)}
                  </pre>
                </div>
              )}

              <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300">
                    <tr>
                      <th className="py-2.5 px-3 text-start">Method</th>
                      <th className="py-2.5 px-3 text-start">api.php?action=</th>
                      <th className="py-2.5 px-3 text-start">{t('الحماية', 'Security')}</th>
                      <th className="py-2.5 px-3 text-start">{t('الوصف الوظيفي', 'Description')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {PHP_API_ENDPOINTS.map((ep) => (
                      <tr key={ep.action} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-2 px-3 font-mono font-semibold text-teal-700 dark:text-teal-400">
                          {ep.method}
                        </td>
                        <td className="py-2 px-3 font-mono">{ep.action}</td>
                        <td className="py-2 px-3 text-slate-500 dark:text-slate-400">{ep.auth}</td>
                        <td className="py-2 px-3 text-slate-700 dark:text-slate-200">
                          {lang === 'ar' ? ep.descAr : ep.descEn}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <Terminal className="w-3.5 h-3.5" />
                  {activeTab === 'schema'
                    ? 'hrms.sql · MySQL 8 / InnoDB · 37 Tables'
                    : activeTab === 'migration'
                    ? '2026_11_auth_rbac.sql'
                    : '.env (Container / Docker Compose)'}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? t('تم النسخ', 'Copied') : t('نسخ', 'Copy')}
                  </button>
                  {activeTab === 'schema' && (
                    <button
                      type="button"
                      onClick={() => handleDownloadSql('hrms.sql', HRMS_SQL_SCHEMA)}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium bg-teal-700 hover:bg-teal-800 text-white inline-flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      {t('تنزيل hrms.sql', 'Download hrms.sql')}
                    </button>
                  )}
                </div>
              </div>

              <pre
                dir="ltr"
                className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-950 text-slate-100 text-xs font-mono overflow-x-auto max-h-96 leading-relaxed"
              >
                {currentCodeText}
              </pre>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};
