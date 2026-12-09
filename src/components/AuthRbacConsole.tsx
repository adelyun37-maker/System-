import React, { useState } from 'react';
import { CheckCircle2, KeyRound, ShieldCheck, XCircle } from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';
import { ALL_PERMISSION_ACTIONS, MODULES_META } from '../data/seedData';
import { useHrms } from '../store/hrmsStore';
import { ModuleKey, PermissionAction } from '../types/hrms';

export const AuthRbacConsole: React.FC = () => {
  const { t, lang } = useI18n();
  const { db, currentUser, currentSession, hasPermission, getEffectivePermissions } = useHrms();
  const [probeUserId, setProbeUserId] = useState<string>(currentUser?.id || db.users[0]?.id || '');
  const [probeModule, setProbeModule] = useState<ModuleKey>('payroll');
  const [probeAction, setProbeAction] = useState<PermissionAction>('approve');

  const targetUser = db.users.find((u) => u.id === probeUserId) || currentUser;
  const isAllowed = targetUser ? hasPermission(probeModule, probeAction, targetUser) : false;
  const effectivePerms = targetUser ? getEffectivePermissions(targetUser) : null;

  return (
    <div className="space-y-6">
      {/* Live Session & Security Baseline */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t('الجلسة النشطة / رمز CSRF', 'Active Session / CSRF Token')}
          </p>
          <p className="mt-1 font-mono text-xs text-slate-900 dark:text-slate-100 truncate tabular-nums">
            {currentSession?.id || '—'}
          </p>
          <p className="mt-1 font-mono text-[11px] text-teal-700 dark:text-teal-400 truncate">
            CSRF: {currentSession?.csrfToken || '—'}
          </p>
        </div>

        <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t('مواصفات OTP & HMAC-SHA256', 'OTP & HMAC-SHA256 Policy')}
          </p>
          <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
            {t('6 أرقام · 5 دقائق · 5 محاولات · مهلة 60ث', '6 digits · 5m TTL · 5 tries · 60s resend')}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            WhatsApp Business Cloud API · SMTP STARTTLS
          </p>
        </div>

        <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t('حسابك الحالي والدور الفعلي', 'Current Account & Role')}
          </p>
          <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
            {currentUser?.username} · <span className="font-mono text-xs">{currentUser?.roleCode}</span>
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {t('استثناءات فردية نشطة:', 'Active overrides:')}{' '}
            <span className="tabular-nums font-medium">
              {db.userPermissionOverrides.filter((o) => o.userId === currentUser?.id).length}
            </span>
          </p>
        </div>
      </div>

      {/* Live RBAC Permission Probe */}
      <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-teal-700 dark:text-teal-400" />
          <h3 className="text-base font-semibold">
            {t('مسبار فحص الصلاحيات الفوري (RBAC + User Overrides)', 'Live RBAC + User Overrides Probe')}
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              {t('الحساب المستهدف', 'Target User Account')}
            </label>
            <select
              value={probeUserId}
              onChange={(e) => setProbeUserId(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              {db.users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.username} ({u.roleCode})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              {t('الوحدة الوظيفية', 'Functional Module')}
            </label>
            <select
              value={probeModule}
              onChange={(e) => setProbeModule(e.target.value as ModuleKey)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              {MODULES_META.map((m) => (
                <option key={m.key} value={m.key}>
                  {lang === 'ar' ? m.titleAr : m.titleEn} ({m.key})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              {t('الإجراء التفصيلي', 'Permission Action')}
            </label>
            <select
              value={probeAction}
              onChange={(e) => setProbeAction(e.target.value as PermissionAction)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              {ALL_PERMISSION_ACTIONS.map((act) => (
                <option key={act} value={act}>
                  {act}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div
          className={`p-3.5 rounded-lg border flex items-center justify-between gap-3 ${
            isAllowed
              ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
              : 'border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-red-900 dark:text-red-200'
          }`}
        >
          <div className="flex items-center gap-2.5 text-sm font-medium">
            {isAllowed ? <CheckCircle2 className="w-5 h-5 shrink-0" /> : <XCircle className="w-5 h-5 shrink-0" />}
            <span>
              {isAllowed
                ? t('مسموح بتنفيذ هذا الإجراء', 'Action PERMITTED for selected user')
                : t('مرفوض — لا يملك صلاحية تنفيذ هذا الإجراء', 'DENIED — Missing permission for action')}
            </span>
          </div>
          <span className="font-mono text-xs">
            {targetUser?.roleCode} · {probeModule}:{probeAction}
          </span>
        </div>

        {effectivePerms && (
          <div className="pt-2">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2 flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5" />
              {t('ملخص الصلاحيات الفعلية للحساب المختار:', 'Effective Permissions Summary for Selected User:')}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-60 overflow-y-auto">
              {MODULES_META.map((m) => {
                const acts = effectivePerms[m.key] || [];
                return (
                  <div
                    key={m.key}
                    className="px-3 py-2 rounded border border-slate-200 dark:border-slate-800 text-xs flex items-center justify-between gap-2"
                  >
                    <span className="truncate font-medium text-slate-700 dark:text-slate-200">
                      {lang === 'ar' ? m.titleAr : m.titleEn}
                    </span>
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                      {acts.length > 0 ? acts.join(', ') : '—'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
