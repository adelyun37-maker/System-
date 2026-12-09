import React, { useState } from 'react';
import { motion } from 'motion/react';

export interface GeoPresenceItem {
  id: string;
  label: string;
  subLabel?: string;
  radiusMeters?: number;
  presentCount: number;
  assignedCount: number;
  rejectedCount: number;
  presentNames: string[];
}

interface GeoPresenceBarChartProps {
  items: GeoPresenceItem[];
  labels: {
    present: string;
    assigned: string;
    rejected: string;
    empty: string;
    occupancy: string;
    radius: string;
    staffPresentList: string;
    noOnePresent: string;
  };
}

export const GeoPresenceBarChart: React.FC<GeoPresenceBarChartProps> = ({ items, labels }) => {
  const [activeId, setActiveId] = useState<string | null>(items[0]?.id ?? null);

  if (items.length === 0) {
    return (
      <div className="h-56 flex items-center justify-center text-xs text-slate-500 dark:text-slate-400">
        {labels.empty}
      </div>
    );
  }

  const maxVal = Math.max(
    1,
    ...items.map((it) => Math.max(it.assignedCount, it.presentCount + it.rejectedCount))
  );
  const selectedItem = items.find((it) => it.id === activeId) || items[0];

  return (
    <div className="space-y-4">
      {/* Legend */}
      <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-300">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-teal-600 dark:bg-teal-500 inline-block" />
          {labels.present}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-slate-300 dark:bg-slate-600 inline-block" />
          {labels.assigned}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-red-600 dark:bg-red-500 inline-block" />
          {labels.rejected}
        </span>
      </div>

      {/* Horizontal Bar Rows */}
      <div className="space-y-3">
        {items.map((item, idx) => {
          const isSelected = selectedItem?.id === item.id;
          const assignedWidth = Math.round((item.assignedCount / maxVal) * 100);
          const presentWidth = Math.round((item.presentCount / maxVal) * 100);
          const rejectedWidth = Math.round((item.rejectedCount / maxVal) * 100);
          const rate =
            item.assignedCount > 0
              ? Math.round((item.presentCount / item.assignedCount) * 100)
              : item.presentCount > 0
              ? 100
              : 0;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveId(item.id)}
              onMouseEnter={() => setActiveId(item.id)}
              className={`w-full text-start p-2.5 rounded-lg border transition-colors ${
                isSelected
                  ? 'border-teal-600/50 dark:border-teal-500/50 bg-slate-50 dark:bg-slate-800/50'
                  : 'border-transparent hover:bg-slate-50/70 dark:hover:bg-slate-800/30'
              }`}
            >
              <div className="flex items-baseline justify-between gap-3 mb-1.5">
                <div className="min-w-0">
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate block">
                    {item.label}
                  </span>
                  {item.subLabel && (
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      {item.subLabel}
                      {item.radiusMeters ? ` · ${item.radiusMeters}m` : ''}
                    </span>
                  )}
                </div>
                <div className="text-end shrink-0 text-xs tabular-nums font-mono">
                  <span className="font-bold text-teal-700 dark:text-teal-400">
                    {item.presentCount}
                  </span>
                  <span className="text-slate-400"> / {item.assignedCount}</span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 ms-2">
                    ({rate}%)
                  </span>
                </div>
              </div>

              {/* Track */}
              <div className="space-y-1">
                <div className="h-2.5 w-full rounded bg-slate-100 dark:bg-slate-800 relative overflow-hidden">
                  {/* Assigned baseline */}
                  <div
                    style={{ width: `${assignedWidth}%` }}
                    className="h-full bg-slate-300/80 dark:bg-slate-600/70 rounded transition-all duration-300"
                  />
                  {/* Currently Present */}
                  <motion.div
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: 1 }}
                    transition={{ duration: 0.35, delay: idx * 0.04 }}
                    style={{ width: `${presentWidth}%` }}
                    className="h-full bg-teal-600 dark:bg-teal-500 rounded absolute inset-y-0 start-0 ltr:origin-left rtl:origin-right"
                  />
                </div>
                {item.rejectedCount > 0 && (
                  <div className="h-1.5 w-full rounded bg-slate-100 dark:bg-slate-800 relative overflow-hidden">
                    <div
                      style={{ width: `${rejectedWidth}%` }}
                      className="h-full bg-red-600 dark:bg-red-500 rounded transition-all duration-300"
                    />
                  </div>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Selected Site Inspector Strip */}
      {selectedItem && (
        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 text-xs flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <span className="text-slate-500 dark:text-slate-400">{labels.staffPresentList}: </span>
            <span className="font-medium text-slate-900 dark:text-slate-100">
              {selectedItem.presentNames.length > 0
                ? selectedItem.presentNames.join(' · ')
                : labels.noOnePresent}
            </span>
          </div>
          {selectedItem.radiusMeters !== undefined && (
            <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
              {labels.radius}: {selectedItem.radiusMeters}m
            </span>
          )}
        </div>
      )}
    </div>
  );
};

export interface LeaveStatusSegment {
  key: 'pending' | 'approved' | 'rejected';
  label: string;
  count: number;
  days: number;
  color: string;
}

interface LeaveStatusDonutChartProps {
  segments: LeaveStatusSegment[];
  totalLabel: string;
  daysSuffix: string;
  emptyLabel: string;
  onSelectSegment?: (key: 'pending' | 'approved' | 'rejected') => void;
}

export const LeaveStatusDonutChart: React.FC<LeaveStatusDonutChartProps> = ({
  segments,
  totalLabel,
  daysSuffix,
  emptyLabel,
  onSelectSegment,
}) => {
  const [hoveredKey, setHoveredKey] = useState<'pending' | 'approved' | 'rejected' | null>(null);
  const total = segments.reduce((sum, seg) => sum + seg.count, 0);

  const radius = 56;
  const strokeWidth = 16;
  const circumference = 2 * Math.PI * radius;

  let cumulativePercent = 0;
  const arcs = segments.map((seg) => {
    const pct = total > 0 ? seg.count / total : 0;
    const dashLength = pct * circumference;
    const dashOffset = -cumulativePercent * circumference;
    cumulativePercent += pct;
    return {
      ...seg,
      pct,
      dashLength,
      dashOffset,
    };
  });

  const activeSegment = hoveredKey ? arcs.find((a) => a.key === hoveredKey) : null;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-6">
      {/* SVG Donut */}
      <div className="relative w-40 h-40 shrink-0 flex items-center justify-center">
        <svg viewBox="0 0 144 144" className="w-full h-full -rotate-90">
          <circle
            cx="72"
            cy="72"
            r={radius}
            fill="transparent"
            className="stroke-slate-100 dark:stroke-slate-800"
            strokeWidth={strokeWidth}
          />
          {total > 0 &&
            arcs.map((arc) => {
              if (arc.count === 0) return null;
              const isHovered = hoveredKey === arc.key;
              return (
                <circle
                  key={arc.key}
                  cx="72"
                  cy="72"
                  r={radius}
                  fill="transparent"
                  stroke={arc.color}
                  strokeWidth={isHovered ? strokeWidth + 3 : strokeWidth}
                  strokeDasharray={`${arc.dashLength} ${circumference}`}
                  strokeDashoffset={arc.dashOffset}
                  strokeLinecap="butt"
                  className="transition-all duration-200 cursor-pointer"
                  onMouseEnter={() => setHoveredKey(arc.key)}
                  onMouseLeave={() => setHoveredKey(null)}
                  onClick={() => onSelectSegment?.(arc.key)}
                />
              );
            })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-4">
          <span className="text-2xl font-bold tabular-nums text-slate-900 dark:text-white leading-none">
            {activeSegment ? activeSegment.count : total}
          </span>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 truncate max-w-full">
            {activeSegment ? activeSegment.label : totalLabel}
          </span>
        </div>
      </div>

      {/* Breakdown Rows */}
      <div className="flex-1 w-full space-y-2.5">
        {total === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">{emptyLabel}</p>
        ) : (
          arcs.map((arc) => {
            const pctRound = total > 0 ? Math.round((arc.count / total) * 100) : 0;
            const isHovered = hoveredKey === arc.key;
            return (
              <button
                key={arc.key}
                type="button"
                onMouseEnter={() => setHoveredKey(arc.key)}
                onMouseLeave={() => setHoveredKey(null)}
                onClick={() => onSelectSegment?.(arc.key)}
                className={`w-full text-start px-3 py-2 rounded-lg border transition-colors flex items-center justify-between gap-3 ${
                  isHovered
                    ? 'border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800/60'
                    : 'border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-sm shrink-0"
                    style={{ backgroundColor: arc.color }}
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {arc.label}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {arc.days} {daysSuffix}
                    </p>
                  </div>
                </div>
                <div className="text-end shrink-0 font-mono tabular-nums">
                  <span className="text-sm font-bold text-slate-900 dark:text-white">
                    {arc.count}
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 ms-1.5">
                    ({pctRound}%)
                  </span>
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
};

export interface DepartmentStackItem {
  id: string;
  code: string;
  name: string;
  present: number;
  activeNotPunched: number;
  onLeaveOrSuspended: number;
}

interface DepartmentWorkforceChartProps {
  items: DepartmentStackItem[];
  labels: {
    present: string;
    notPunched: string;
    unavailable: string;
    empty: string;
  };
}

export const DepartmentWorkforceChart: React.FC<DepartmentWorkforceChartProps> = ({
  items,
  labels,
}) => {
  if (items.length === 0) {
    return (
      <div className="h-44 flex items-center justify-center text-xs text-slate-500 dark:text-slate-400">
        {labels.empty}
      </div>
    );
  }

  const maxTotal = Math.max(
    1,
    ...items.map((it) => it.present + it.activeNotPunched + it.onLeaveOrSuspended)
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-300">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600 dark:bg-emerald-500 inline-block" />
          {labels.present}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-slate-400 dark:bg-slate-500 inline-block" />
          {labels.notPunched}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-amber-500 dark:bg-amber-400 inline-block" />
          {labels.unavailable}
        </span>
      </div>

      <div className="space-y-3">
        {items.map((dept) => {
          const total = dept.present + dept.activeNotPunched + dept.onLeaveOrSuspended;
          const totalPct = Math.round((total / maxTotal) * 100);
          const pPct = total > 0 ? (dept.present / total) * 100 : 0;
          const aPct = total > 0 ? (dept.activeNotPunched / total) * 100 : 0;
          const uPct = total > 0 ? (dept.onLeaveOrSuspended / total) * 100 : 0;

          return (
            <div key={dept.id} className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0 truncate">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {dept.name}
                  </span>
                  <span className="font-mono text-[11px] text-slate-400 ms-1.5">
                    ({dept.code})
                  </span>
                </div>
                <div className="font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-300 shrink-0">
                  <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                    {dept.present}
                  </span>
                  {' · '}
                  <span>{dept.activeNotPunched}</span>
                  {' · '}
                  <span className="text-amber-700 dark:text-amber-400">
                    {dept.onLeaveOrSuspended}
                  </span>
                  {' / '}
                  <strong className="text-slate-900 dark:text-white">{total}</strong>
                </div>
              </div>

              <div className="h-3 w-full rounded bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  style={{ width: `${totalPct}%` }}
                  className="h-full flex rounded overflow-hidden transition-all duration-300"
                >
                  {dept.present > 0 && (
                    <div
                      style={{ width: `${pPct}%` }}
                      className="h-full bg-emerald-600 dark:bg-emerald-500"
                      title={`${labels.present}: ${dept.present}`}
                    />
                  )}
                  {dept.activeNotPunched > 0 && (
                    <div
                      style={{ width: `${aPct}%` }}
                      className="h-full bg-slate-400 dark:bg-slate-500"
                      title={`${labels.notPunched}: ${dept.activeNotPunched}`}
                    />
                  )}
                  {dept.onLeaveOrSuspended > 0 && (
                    <div
                      style={{ width: `${uPct}%` }}
                      className="h-full bg-amber-500 dark:bg-amber-400"
                      title={`${labels.unavailable}: ${dept.onLeaveOrSuspended}`}
                    />
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export interface AttendanceTrendDay {
  date: string;
  shortLabel: string;
  accepted: number;
  rejected: number;
}

interface AttendanceTrendChartProps {
  days: AttendanceTrendDay[];
  labels: {
    accepted: string;
    rejected: string;
    total: string;
  };
}

export const AttendanceTrendChart: React.FC<AttendanceTrendChartProps> = ({ days, labels }) => {
  const [hoveredDate, setHoveredDate] = useState<string | null>(
    days[days.length - 1]?.date || null
  );

  const maxDayTotal = Math.max(2, ...days.map((d) => d.accepted + d.rejected));
  const activeDay = days.find((d) => d.date === hoveredDate) || days[days.length - 1];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-4 text-slate-600 dark:text-slate-300">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-teal-600 dark:bg-teal-500 inline-block" />
            {labels.accepted}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-red-600 dark:bg-red-500 inline-block" />
            {labels.rejected}
          </span>
        </div>

        {activeDay && (
          <div className="font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-300">
            <span>{activeDay.date}</span>
            {' · '}
            <span className="text-teal-700 dark:text-teal-400 font-semibold">
              {activeDay.accepted}
            </span>
            {' / '}
            <span className="text-red-700 dark:text-red-400 font-semibold">
              {activeDay.rejected}
            </span>
          </div>
        )}
      </div>

      {/* 7-day vertical column chart */}
      <div className="grid grid-cols-7 gap-2 items-end h-40 pt-3 border-b border-slate-200 dark:border-slate-800 pb-2">
        {days.map((d) => {
          const acceptedH = Math.round((d.accepted / maxDayTotal) * 100);
          const rejectedH = Math.round((d.rejected / maxDayTotal) * 100);
          const isSelected = activeDay?.date === d.date;

          return (
            <button
              key={d.date}
              type="button"
              onMouseEnter={() => setHoveredDate(d.date)}
              onFocus={() => setHoveredDate(d.date)}
              onClick={() => setHoveredDate(d.date)}
              className={`h-full flex flex-col items-center justify-end gap-1.5 rounded-md px-1 py-1 transition-colors ${
                isSelected
                  ? 'bg-slate-100/90 dark:bg-slate-800/70'
                  : 'hover:bg-slate-50 dark:hover:bg-slate-800/30'
              }`}
            >
              <span className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {d.accepted + d.rejected}
              </span>
              <div className="w-full max-w-[26px] flex-1 flex flex-col justify-end gap-0.5">
                {d.rejected > 0 && (
                  <div
                    style={{ height: `${Math.max(8, rejectedH)}%` }}
                    className="w-full bg-red-600 dark:bg-red-500 rounded-t-sm transition-all duration-200"
                  />
                )}
                {d.accepted > 0 ? (
                  <div
                    style={{ height: `${Math.max(10, acceptedH)}%` }}
                    className="w-full bg-teal-600 dark:bg-teal-500 rounded-t-sm transition-all duration-200"
                  />
                ) : (
                  <div className="w-full h-1 bg-slate-200 dark:bg-slate-700 rounded-sm" />
                )}
              </div>
              <span className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate max-w-full">
                {d.shortLabel}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export interface PeriodComparisonItem {
  period: 'morning' | 'evening' | 'night';
  label: string;
  timeRange: string;
  present: number;
  absent: number;
  leaveOrSick: number;
  notRecorded: number;
  attendancePercent: number;
}

export const PeriodComparisonChart: React.FC<{
  items: PeriodComparisonItem[];
  labels: {
    present: string;
    absent: string;
    leaveOrSick: string;
    notRecorded: string;
  };
}> = ({ items, labels }) => {
  const maxVal = Math.max(
    1,
    ...items.map((i) => i.present + i.absent + i.leaveOrSick + i.notRecorded)
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-300">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600 inline-block" />
          {labels.present}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-red-600 inline-block" />
          {labels.absent}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-amber-500 inline-block" />
          {labels.leaveOrSick}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-slate-400 inline-block" />
          {labels.notRecorded}
        </span>
      </div>

      <div className="space-y-3">
        {items.map((item) => {
          const total = item.present + item.absent + item.leaveOrSick + item.notRecorded;
          const totalW = Math.round((total / maxVal) * 100);
          const pW = total > 0 ? (item.present / total) * 100 : 0;
          const aW = total > 0 ? (item.absent / total) * 100 : 0;
          const lW = total > 0 ? (item.leaveOrSick / total) * 100 : 0;
          const nW = total > 0 ? (item.notRecorded / total) * 100 : 0;

          return (
            <div key={item.period} className="space-y-1">
              <div className="flex items-center justify-between text-xs gap-2">
                <div>
                  <span className="font-semibold text-slate-900 dark:text-white">{item.label}</span>
                  <span className="ms-2 font-mono text-[11px] text-slate-500">
                    ({item.timeRange})
                  </span>
                </div>
                <div className="font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-300">
                  <span className="text-emerald-700 dark:text-emerald-400 font-bold">
                    {item.present}
                  </span>
                  {' · '}
                  <span className="text-red-700 dark:text-red-400">{item.absent}</span>
                  {' · '}
                  <span className="text-amber-700 dark:text-amber-400">{item.leaveOrSick}</span>
                  {' · '}
                  <strong className="text-teal-700 dark:text-teal-400">
                    {item.attendancePercent}%
                  </strong>
                </div>
              </div>
              <div className="h-3 w-full rounded bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div style={{ width: `${totalW}%` }} className="h-full flex rounded overflow-hidden">
                  {item.present > 0 && (
                    <div style={{ width: `${pW}%` }} className="h-full bg-emerald-600" />
                  )}
                  {item.absent > 0 && (
                    <div style={{ width: `${aW}%` }} className="h-full bg-red-600" />
                  )}
                  {item.leaveOrSick > 0 && (
                    <div style={{ width: `${lW}%` }} className="h-full bg-amber-500" />
                  )}
                  {item.notRecorded > 0 && (
                    <div style={{ width: `${nW}%` }} className="h-full bg-slate-400" />
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

