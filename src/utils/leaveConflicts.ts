import { Employee, LeaveRequest } from '../types/hrms';

export interface LeaveConflictReport {
  isValidRange: boolean;
  totalDays: number;
  rangeErrorAr?: string;
  rangeErrorEn?: string;
  selfOverlaps: LeaveRequest[];
  departmentOverlaps: Array<{
    request: LeaveRequest;
    employee: Employee;
  }>;
  hasBlockingConflict: boolean;
  hasDepartmentWarning: boolean;
}

export function enumerateDates(startDate: string, endDate: string): string[] {
  const result: string[] = [];
  if (!startDate || !endDate) return result;
  const start = new Date(`${startDate}T00:00:00`);
  const end = new Date(`${endDate}T00:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) {
    return result;
  }
  const cur = new Date(start);
  let guard = 0;
  while (cur <= end && guard < 366) {
    result.push(cur.toISOString().slice(0, 10));
    cur.setDate(cur.getDate() + 1);
    guard++;
  }
  return result;
}

export function rangesOverlap(
  aStart: string,
  aEnd: string,
  bStart: string,
  bEnd: string
): boolean {
  return aStart <= bEnd && bStart <= aEnd;
}

/**
 * Real-time Leave Conflict Engine (checkLeaveConflicts):
 * 1. Validates date range (start <= end).
 * 2. Detects overlapping approved or pending leave requests for the same employee.
 * 3. Detects overlapping approved or pending leaves for colleagues in the same department.
 */
export function checkLeaveConflicts(params: {
  employeeId: string;
  startDate: string;
  endDate: string;
  employees: Employee[];
  leaveRequests: LeaveRequest[];
}): LeaveConflictReport {
  const { employeeId, startDate, endDate, employees, leaveRequests } = params;

  if (!startDate || !endDate) {
    return {
      isValidRange: false,
      totalDays: 0,
      rangeErrorAr: 'يرجى تحديد تاريخ البداية والنهاية.',
      rangeErrorEn: 'Please select both start and end dates.',
      selfOverlaps: [],
      departmentOverlaps: [],
      hasBlockingConflict: true,
      hasDepartmentWarning: false,
    };
  }

  if (startDate > endDate) {
    return {
      isValidRange: false,
      totalDays: 0,
      rangeErrorAr: 'تاريخ نهاية الإجازة يجب أن يكون مساوياً أو لاحقاً لتاريخ البداية.',
      rangeErrorEn: 'End date must be on or after the start date.',
      selfOverlaps: [],
      departmentOverlaps: [],
      hasBlockingConflict: true,
      hasDepartmentWarning: false,
    };
  }

  const days = enumerateDates(startDate, endDate).length;
  const targetEmployee = employees.find((e) => e.id === employeeId);

  const activeRequests = leaveRequests.filter((r) => r.status !== 'rejected');

  const selfOverlaps = activeRequests.filter(
    (r) =>
      r.employeeId === employeeId &&
      rangesOverlap(startDate, endDate, r.startDate, r.endDate)
  );

  const departmentOverlaps: Array<{ request: LeaveRequest; employee: Employee }> = [];
  if (targetEmployee) {
    for (const r of activeRequests) {
      if (r.employeeId === employeeId) continue;
      const colleague = employees.find((e) => e.id === r.employeeId);
      if (
        colleague &&
        colleague.departmentId === targetEmployee.departmentId &&
        rangesOverlap(startDate, endDate, r.startDate, r.endDate)
      ) {
        departmentOverlaps.push({ request: r, employee: colleague });
      }
    }
  }

  return {
    isValidRange: true,
    totalDays: days,
    selfOverlaps,
    departmentOverlaps,
    hasBlockingConflict: selfOverlaps.length > 0,
    hasDepartmentWarning: departmentOverlaps.length > 0,
  };
}
