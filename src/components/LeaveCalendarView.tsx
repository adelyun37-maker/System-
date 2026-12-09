import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';
import { Department, Employee, Holiday, LeaveRequest } from '../types/hrms';

interface LeaveCalendarViewProps {
  leaveRequests: LeaveRequest[];
  holidays: Holiday[];
  employees: Employee[];
  departments: Department[];
  onQuickCreateDay: (dateStr: string) => void;
}

export const LeaveCalendarView: React.FC<LeaveCalendarViewProps> = ({
  leaveRequests,
  holidays,
  employees,
  departments,
  onQuickCreateDay,
}) => {
  const { t, lang } = useI18n();
  const [cursorDate, setCursorDate] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [departmentFilter, setDepartmentFilter] = useState<string>('all');

  const year = cursorDate.getFullYear();
  const monthIdx = cursorDate.getMonth();
  const monthLabel = cursorDate.toLocaleDateString(lang === 'ar' ? 'ar-SA' : 'en-US', {
    month: 'long',
    year: 'numeric',
  });

  const filteredRequests = useMemo(() => {
    return leaveRequests.filter((r) => {
      if (r.status === 'rejected') return false;
      if (departmentFilter === 'all') return true;
      const emp = employees.find((e) => e.id === r.employeeId);
      return emp?.departmentId === departmentFilter;
    });
  }, [leaveRequests, departmentFilter, employees]);

  const calendarCells = useMemo(() => {
    const firstDayOfWeek = new Date(year, monthIdx, 1).getDay();
    const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();
    const cells: Array<{ dateStr: string | null; dayNum: number | null }> = [];
    for (let i = 0; i < firstDayOfWeek; i++) {
      cells.push({ dateStr: null, dayNum: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const mm = String(monthIdx + 1).padStart(2, '0');
      const dd = String(d).padStart(2, '0');
      cells.push({ dateStr: `${year}-${mm}-${dd}`, dayNum: d });
    }
    return cells;
  }, [year, monthIdx]);

  const weekdays =
    lang === 'ar'
      ? ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت']
      : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setCursorDate(new Date(year, monthIdx - 1, 1))}
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            aria-label={t('الشهر السابق', 'Previous Month')}
          >
            {lang === 'ar' ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
          <h3 className="text-base font-semibold min-w-36 text-center">{monthLabel}</h3>
          <button
            type="button"
            onClick={() => setCursorDate(new Date(year, monthIdx + 1, 1))}
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            aria-label={t('الشهر التالي', 'Next Month')}
          >
            {lang === 'ar' ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={departmentFilter}
            onChange={(e) => setDepartmentFilter(e.target.value)}
            className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            <option value="all">{t('كافة الأقسام', 'All Departments')}</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {lang === 'ar' ? d.nameAr : d.nameEn}
              </option>
            ))}
          </select>

          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600 inline-block" />
              {t('معتمدة', 'Approved')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-amber-500 inline-block" />
              {t('معلقة', 'Pending')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-sky-600 inline-block" />
              {t('عطلة رسمية', 'Holiday')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-red-600 inline-block" />
              {t('ذروة/تداخل (2+)', 'Peak Overlap (2+)')}
            </span>
          </div>
        </div>
      </div>

      <p className="text-xs text-slate-500 dark:text-slate-400">
        {t(
          'تلميح: انقر نقراً مزدوجاً على أي يوم (أو اضغط +) لفتح نافذة طلب إجازة سريع لذلك اليوم.',
          'Tip: Double-click any day (or click +) to open a quick leave request for that date.'
        )}
      </p>

      <div className="grid grid-cols-7 gap-px bg-slate-200 dark:bg-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        {weekdays.map((wd) => (
          <div
            key={wd}
            className="bg-slate-50 dark:bg-slate-900/90 py-2 px-2 text-center text-xs font-semibold text-slate-600 dark:text-slate-300"
          >
            {wd}
          </div>
        ))}

        {calendarCells.map((cell, idx) => {
          if (!cell.dateStr || !cell.dayNum) {
            return <div key={`empty_${idx}`} className="bg-slate-50/60 dark:bg-slate-950/60 min-h-24" />;
          }

          const dateStr = cell.dateStr;
          const dayLeaves = filteredRequests.filter(
            (r) => dateStr >= r.startDate && dateStr <= r.endDate
          );
          const dayHolidays = holidays.filter(
            (h) => dateStr >= h.date && dateStr <= h.endDate
          );
          const isOverlapPeak = dayLeaves.length >= 2;
          const isToday = dateStr === new Date().toISOString().slice(0, 10);

          return (
            <div
              key={dateStr}
              onDoubleClick={() => onQuickCreateDay(dateStr)}
              className={`group min-h-24 p-1.5 bg-white dark:bg-slate-900 flex flex-col justify-between transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer ${
                isOverlapPeak ? 'ring-1 ring-inset ring-red-500/40' : ''
              }`}
            >
              <div className="flex items-center justify-between">
                <span
                  className={`text-xs font-semibold tabular-nums px-1.5 py-0.5 rounded ${
                    isToday
                      ? 'bg-teal-700 text-white'
                      : 'text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {cell.dayNum}
                </span>

                <div className="flex items-center gap-1">
                  {isOverlapPeak && (
                    <span className="text-[10px] font-semibold text-red-700 dark:text-red-400 tabular-nums">
                      {dayLeaves.length}×
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onQuickCreateDay(dateStr);
                    }}
                    className="opacity-0 group-hover:opacity-100 p-0.5 rounded text-slate-500 hover:text-teal-700 hover:bg-teal-50 dark:hover:bg-teal-950/40 transition-opacity"
                    title={t('طلب سريع', 'Quick request')}
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="mt-1 space-y-1 overflow-hidden">
                {dayHolidays.map((h) => (
                  <div
                    key={h.id}
                    className="text-[11px] truncate px-1.5 py-0.5 rounded bg-sky-50 dark:bg-sky-950/50 text-sky-800 dark:text-sky-300 border border-sky-200 dark:border-sky-800"
                  >
                    {lang === 'ar' ? h.nameAr : h.nameEn}
                  </div>
                ))}
                {dayLeaves.slice(0, 2).map((lv) => {
                  const emp = employees.find((e) => e.id === lv.employeeId);
                  const isApproved = lv.status === 'approved';
                  return (
                    <div
                      key={lv.id}
                      className={`text-[11px] truncate px-1.5 py-0.5 rounded border ${
                        isApproved
                          ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                          : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                      }`}
                    >
                      {emp ? (lang === 'ar' ? emp.fullNameAr.split(' ').slice(0, 2).join(' ') : emp.fullNameEn.split(' ').slice(0, 2).join(' ')) : lv.employeeId}
                    </div>
                  );
                })}
                {dayLeaves.length > 2 && (
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 px-1 tabular-nums">
                    +{dayLeaves.length - 2} {t('أخرى', 'more')}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
