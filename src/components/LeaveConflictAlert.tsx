import React from 'react';
import { AlertTriangle, CheckCircle2, ShieldAlert } from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';
import { LeaveConflictReport } from '../utils/leaveConflicts';

export const LeaveConflictAlert: React.FC<{ report: LeaveConflictReport | null }> = ({ report }) => {
  const { t, lang } = useI18n();
  if (!report) return null;

  if (!report.isValidRange) {
    return (
      <div className="p-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-red-800 dark:text-red-300 text-sm flex items-start gap-2.5">
        <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
        <div>
          <p className="font-semibold">{t('نطاق تواريخ غير صالح', 'Invalid Date Range')}</p>
          <p className="text-xs mt-0.5">{lang === 'ar' ? report.rangeErrorAr : report.rangeErrorEn}</p>
        </div>
      </div>
    );
  }

  if (report.hasBlockingConflict) {
    return (
      <div className="p-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-red-800 dark:text-red-300 text-sm flex items-start gap-2.5">
        <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
        <div>
          <p className="font-semibold">
            {t('تعارض حظر: يوجد طلب إجازة متداخل لنفس الموظف', 'Blocking Conflict: Self-Overlapping Leave Request')}
          </p>
          <ul className="mt-1 space-y-0.5 text-xs tabular-nums">
            {report.selfOverlaps.map((o) => (
              <li key={o.id}>
                {o.startDate} → {o.endDate} ({o.status})
              </li>
            ))}
          </ul>
        </div>
      </div>
    );
  }

  if (report.hasDepartmentWarning) {
    return (
      <div className="p-3 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-300 text-sm flex items-start gap-2.5">
        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
        <div>
          <p className="font-semibold">
            {t(
              `تنبيه تداخل قسمي (${report.departmentOverlaps.length} زملاء في نفس القسم)`,
              `Department Overlap Alert (${report.departmentOverlaps.length} colleague(s) in same unit)`
            )}
          </p>
          <ul className="mt-1 space-y-0.5 text-xs tabular-nums">
            {report.departmentOverlaps.map((item) => (
              <li key={item.request.id}>
                {lang === 'ar' ? item.employee.fullNameAr : item.employee.fullNameEn}:{' '}
                {item.request.startDate} → {item.request.endDate} ({item.request.status})
              </li>
            ))}
          </ul>
        </div>
      </div>
    );
  }

  return (
    <div className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 text-sm flex items-center gap-2.5">
      <CheckCircle2 className="w-4 h-4 shrink-0" />
      <span className="text-xs font-medium tabular-nums">
        {t(
          `النطاق سليم (${report.totalDays} أيام) ولا توجد تعارضات في القسم.`,
          `Valid range (${report.totalDays} day(s)) with zero department conflicts.`
        )}
      </span>
    </div>
  );
};
