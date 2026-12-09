import * as XLSX from 'xlsx';
import { Department, Employee, Shift, WorkLocation } from '../types/hrms';

/**
 * Exports rows to a real .xlsx Microsoft Excel workbook with RTL sheet view option.
 */
export function downloadXlsxWorkbook(params: {
  filename: string;
  sheetName: string;
  headers: string[];
  rows: Array<Array<string | number | boolean | null | undefined>>;
  rtl?: boolean;
}): void {
  const { filename, sheetName, headers, rows, rtl = true } = params;
  const safeRows = rows.map((row) =>
    row.map((cell) => {
      if (cell === null || cell === undefined) return '';
      if (typeof cell === 'string' && /^[=+\-@\t\r]/.test(cell)) {
        return `'${cell}`;
      }
      return cell;
    })
  );

  const ws = XLSX.utils.aoa_to_sheet([headers, ...safeRows]);
  ws['!views'] = [{ rightToLeft: rtl }];
  ws['!cols'] = headers.map((h, i) => {
    const maxLen = Math.max(
      String(h).length + 4,
      ...safeRows.slice(0, 100).map((r) => String(r[i] ?? '').length + 2)
    );
    return { wch: Math.min(42, Math.max(12, maxLen)) };
  });

  const wb = XLSX.utils.book_new();
  wb.Workbook = { Views: [{ RTL: rtl }] };
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31) || 'Sheet1');
  XLSX.writeFile(wb, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

export function downloadEmployeesExcelTemplate(lang: 'ar' | 'en'): void {
  const headers = [
    'employee_code',
    'full_name_ar',
    'full_name_en',
    'national_id',
    'rank_ar',
    'rank_en',
    'department_code',
    'site_name',
    'phone',
    'email',
    'employment_status',
    'join_date',
    'base_salary',
    'notes',
  ];
  const sampleRow = [
    'EF3-1099',
    'الجندي محمد بن سالم العمري',
    'Pvt. Mohammed Salem Al-Omari',
    '1099887766',
    'جندي',
    'Private',
    'OPS',
    'HQ',
    '+966501119999',
    'm.alomari@ef3.gov.sa',
    'active',
    new Date().toISOString().slice(0, 10),
    7500,
    lang === 'ar' ? 'نموذج استيراد قياسي' : 'Standard import template',
  ];
  downloadXlsxWorkbook({
    filename: 'ef3-employees-import-template.xlsx',
    sheetName: 'EmployeesTemplate',
    headers,
    rows: [sampleRow],
    rtl: lang === 'ar',
  });
}

export interface ParsedEmployeeImportResult {
  validEmployees: Array<Omit<Employee, 'id'>>;
  skippedReasons: string[];
  totalRows: number;
}

export async function parseEmployeesFromExcelFile(params: {
  file: File;
  departments: Department[];
  locations: WorkLocation[];
  shifts: Shift[];
  defaultBranchId: string;
  defaultJobTitleId: string;
  defaultDepartmentId?: string;
  defaultWorkLocationId?: string;
  forceDepartmentId?: string;
  forceWorkLocationId?: string;
  existingNumbers: Set<string>;
}): Promise<ParsedEmployeeImportResult> {
  const {
    file,
    departments,
    locations,
    shifts,
    defaultBranchId,
    defaultJobTitleId,
    defaultDepartmentId,
    defaultWorkLocationId,
    forceDepartmentId,
    forceWorkLocationId,
    existingNumbers,
  } = params;

  const buf = await file.arrayBuffer();
  const workbook = XLSX.read(buf, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    return { validEmployees: [], skippedReasons: ['Empty workbook'], totalRows: 0 };
  }

  const sheet = workbook.Sheets[firstSheetName];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });

  const validEmployees: Array<Omit<Employee, 'id'>> = [];
  const skippedReasons: string[] = [];
  const batchSeenNumbers = new Set<string>();

  const defaultDeptId = defaultDepartmentId || departments[0]?.id || 'dept_ops';
  const defaultLocId = defaultWorkLocationId || locations[0]?.id || 'loc_hq';
  const defaultShiftId = shifts[0]?.id || 'sh_morning';

  rawRows.forEach((row, index) => {
    const normalized: Record<string, string> = {};
    for (const [k, v] of Object.entries(row)) {
      normalized[k.trim().toLowerCase().replace(/\s+/g, '_')] = String(v ?? '').trim();
    }

    const empNumber = (
      normalized.employee_code ||
      normalized.employee_number ||
      normalized['الرقم_الوظيفي'] ||
      normalized.code ||
      ''
    ).toUpperCase();

    const fullNameAr =
      normalized.full_name_ar ||
      normalized.full_name ||
      normalized['الاسم_الكامل'] ||
      normalized['الاسم'] ||
      normalized.name ||
      '';

    const fullNameEn =
      normalized.full_name_en ||
      normalized.name_en ||
      fullNameAr;

    if (!empNumber || !fullNameAr) {
      skippedReasons.push(`Row ${index + 2}: missing employee_code or full_name`);
      return;
    }

    if (existingNumbers.has(empNumber) || batchSeenNumbers.has(empNumber)) {
      skippedReasons.push(`Row ${index + 2} (${empNumber}): duplicate employee code`);
      return;
    }
    batchSeenNumbers.add(empNumber);

    const deptQuery = (
      normalized.department_code ||
      normalized.department_id ||
      normalized.department ||
      normalized['الإدارة'] ||
      normalized['القسم'] ||
      ''
    ).toLowerCase();

    const matchedDept = forceDepartmentId
      ? departments.find((d) => d.id === forceDepartmentId)
      : deptQuery
      ? departments.find(
          (d) =>
            d.id.toLowerCase() === deptQuery ||
            d.code.toLowerCase() === deptQuery ||
            d.nameAr.toLowerCase().includes(deptQuery) ||
            d.nameEn.toLowerCase().includes(deptQuery)
        ) || departments.find((d) => d.id === defaultDeptId)
      : departments.find((d) => d.id === defaultDeptId);

    const siteQuery = (
      normalized.site_id ||
      normalized.site_name ||
      normalized.work_location ||
      normalized['الموقع_الإداري'] ||
      normalized['الموقع'] ||
      ''
    ).toLowerCase();

    const matchedSite = forceWorkLocationId
      ? locations.find((l) => l.id === forceWorkLocationId)
      : siteQuery
      ? locations.find(
          (l) =>
            l.id.toLowerCase() === siteQuery ||
            l.nameAr.toLowerCase().includes(siteQuery) ||
            l.nameEn.toLowerCase().includes(siteQuery)
        ) || locations.find((l) => l.id === defaultLocId)
      : locations.find((l) => l.id === defaultLocId);

    const rawStatus = (
      normalized.employment_status ||
      normalized.status ||
      normalized['الحالة_الوظيفية'] ||
      'active'
    ).toLowerCase();

    const status: Employee['status'] =
      rawStatus === 'on_leave' || rawStatus.includes('إجازة')
        ? 'on_leave'
        : rawStatus === 'suspended' || rawStatus.includes('موقوف')
        ? 'suspended'
        : 'active';

    const joinDateRaw = normalized.join_date || normalized['تاريخ_التعيين'] || '';
    const joinDate = /^\d{4}-\d{2}-\d{2}$/.test(joinDateRaw)
      ? joinDateRaw
      : new Date().toISOString().slice(0, 10);

    const baseSalaryNum = Number(normalized.base_salary || normalized.salary || 7500);

    validEmployees.push({
      employeeNumber: empNumber,
      nationalId: normalized.national_id || normalized['رقم_الهوية'] || `10${Math.floor(10000000 + Math.random() * 89999999)}`,
      fullNameAr,
      fullNameEn,
      rankAr: normalized.rank_ar || normalized.job_title || normalized['المسمى_الوظيفي'] || 'فرد ميداني',
      rankEn: normalized.rank_en || 'Field Trooper',
      phone: normalized.phone || normalized['رقم_الهاتف'] || '+966500000000',
      email: normalized.email || normalized['البريد_الإلكتروني'] || `${empNumber.toLowerCase()}@ef3.gov.sa`,
      branchId: matchedDept?.branchId || defaultBranchId || 'br_hq',
      departmentId: matchedDept?.id || defaultDeptId,
      jobTitleId: defaultJobTitleId || 'jt_field',
      workLocationId: matchedSite?.id || defaultLocId,
      shiftId: defaultShiftId,
      baseSalary: Number.isFinite(baseSalaryNum) && baseSalaryNum >= 0 ? baseSalaryNum : 7500,
      housingAllowance: 1800,
      transportAllowance: 600,
      fieldAllowance: 1500,
      status,
      joinDate,
      administrativeNotes: normalized.notes || normalized['ملاحظات_إدارية'] || undefined,
    });
  });

  return {
    validEmployees,
    skippedReasons,
    totalRows: rawRows.length,
  };
}
