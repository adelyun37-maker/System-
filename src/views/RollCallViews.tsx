import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  FileCheck2,
  FileSpreadsheet,
  History,
  Lock,
  Moon,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  ShieldAlert,
  Stethoscope,
  Sunrise,
  Sunset,
  Trash2,
  UploadCloud,
  UserPlus,
  X,
  XCircle,
} from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';
import { useHrms } from '../store/hrmsStore';
import {
  Employee,
  EmployeeStatus,
  RollCallPeriod,
  RollCallRecord,
  RollCallSession,
  RollCallStatus,
  SessionWorkflowStatus,
} from '../types/hrms';
import {
  downloadEmployeesExcelTemplate,
  downloadXlsxWorkbook,
  parseEmployeesFromExcelFile,
  ParsedEmployeeImportResult,
} from '../utils/excelWorkbook';
import {
  calculateRollCallMetrics,
  canApproveOrCloseRollCall,
  canDuplicateSessionOverride,
  canExceptionalOverride,
  canReviewRollCall,
  canViewMedicalNotes,
  filterScopedDepartments,
  filterScopedSites,
  getPeriodSchedule,
  getRollCallStatusLabel,
  resolveRollCallPersonnel,
  ROLLCALL_STATUS_LIST,
  validateSessionApproval,
  WORKFLOW_STATUS_LABELS,
} from '../utils/rollCallEngine';
import {
  filterRollCallRecordsForActor,
  filterRollCallSessionsForActor,
  getAllowedEmployeeIdSet,
  isRegularEmployeeRole,
} from '../utils/rbac';

interface DraftEditRow {
  status: RollCallStatus;
  absenceReasonId?: string;
  notes?: string;
  medicalNotes?: string;
}

const PeriodIcon: React.FC<{ period: RollCallPeriod; className?: string }> = ({
  period,
  className = 'w-4 h-4',
}) => {
  if (period === 'morning') return <Sunrise className={className} />;
  if (period === 'evening') return <Sunset className={className} />;
  return <Moon className={className} />;
};

// ============================================================================
// SHARED MODALS FOR SUPERVISOR PERSONNEL CRUD & EXCEL IMPORT IN ROLL-CALL
// ============================================================================
const RollCallEmployeeFormModal: React.FC<{
  open: boolean;
  editingEmployee: Employee | null;
  defaultSiteId?: string;
  defaultDepartmentId?: string;
  onClose: () => void;
  onSuccess: (msg: string) => void;
}> = ({ open, editingEmployee, defaultSiteId, defaultDepartmentId, onClose, onSuccess }) => {
  const { t, lang } = useI18n();
  const { db, currentUser, currentEmployee, hrCapabilities, addEmployee, updateEmployee } = useHrms();

  const scopedSites = useMemo(
    () => filterScopedSites(db.workLocations, currentUser, currentEmployee),
    [db.workLocations, currentUser, currentEmployee]
  );
  const scopedDepts = useMemo(
    () => filterScopedDepartments(db.departments, currentUser, currentEmployee),
    [db.departments, currentUser, currentEmployee]
  );

  const [err, setErr] = useState<string | null>(null);
  const [employeeNumber, setEmployeeNumber] = useState('');
  const [nationalId, setNationalId] = useState('');
  const [fullNameAr, setFullNameAr] = useState('');
  const [fullNameEn, setFullNameEn] = useState('');
  const [rankAr, setRankAr] = useState('جندي');
  const [rankEn, setRankEn] = useState('Private');
  const [phone, setPhone] = useState('+9665');
  const [email, setEmail] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [workLocationId, setWorkLocationId] = useState('');
  const [unitId, setUnitId] = useState('');
  const [jobTitleId, setJobTitleId] = useState('');
  const [shiftId, setShiftId] = useState('');
  const [status, setStatus] = useState<EmployeeStatus>('active');
  const [joinDate, setJoinDate] = useState(new Date().toISOString().slice(0, 10));
  const [administrativeNotes, setAdministrativeNotes] = useState('');

  useEffect(() => {
    if (!open) return;
    setErr(null);
    if (editingEmployee) {
      setEmployeeNumber(editingEmployee.employeeNumber);
      setNationalId(editingEmployee.nationalId);
      setFullNameAr(editingEmployee.fullNameAr);
      setFullNameEn(editingEmployee.fullNameEn);
      setRankAr(editingEmployee.rankAr);
      setRankEn(editingEmployee.rankEn);
      setPhone(editingEmployee.phone);
      setEmail(editingEmployee.email);
      setDepartmentId(editingEmployee.departmentId);
      setWorkLocationId(editingEmployee.workLocationId);
      setUnitId(editingEmployee.unitId || '');
      setJobTitleId(editingEmployee.jobTitleId);
      setShiftId(editingEmployee.shiftId);
      setStatus(editingEmployee.status);
      setJoinDate(editingEmployee.joinDate);
      setAdministrativeNotes(editingEmployee.administrativeNotes || '');
    } else {
      const activeEmployeesCount = db.employees.filter((emp) => !emp.isDeleted).length;
      const nextNum = `EF3-${1000 + activeEmployeesCount + 1}`;
      setEmployeeNumber(nextNum);
      setNationalId(`10${String(Date.now()).slice(-8)}`);
      setFullNameAr('');
      setFullNameEn('');
      setRankAr('جندي');
      setRankEn('Private');
      setPhone('+966500000000');
      setEmail(`${nextNum.toLowerCase()}@ef3.gov.sa`);
      setDepartmentId(
        defaultDepartmentId ||
          scopedDepts[0]?.id ||
          db.departments.find((d) => !d.isDeleted)?.id ||
          'dept_ops'
      );
      setWorkLocationId(
        defaultSiteId ||
          scopedSites[0]?.id ||
          db.workLocations.find((l) => !l.isDeleted)?.id ||
          'loc_hq'
      );
      setUnitId('');
      setJobTitleId(db.jobTitles[0]?.id || 'jt_field');
      setShiftId(db.shifts[0]?.id || 'sh_morning');
      setStatus('active');
      setJoinDate(new Date().toISOString().slice(0, 10));
      setAdministrativeNotes('');
    }
  }, [
    open,
    editingEmployee,
    defaultSiteId,
    defaultDepartmentId,
    db.employees,
    db.departments,
    db.workLocations,
    db.jobTitles,
    db.shifts,
    scopedDepts,
    scopedSites,
  ]);

  if (!open) return null;

  const deptObj = db.departments.find((d) => !d.isDeleted && d.id === departmentId);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    const payload: Omit<Employee, 'id'> = {
      employeeNumber: employeeNumber.trim(),
      nationalId: nationalId.trim(),
      fullNameAr: fullNameAr.trim(),
      fullNameEn: (fullNameEn || fullNameAr).trim(),
      rankAr: rankAr.trim() || 'جندي',
      rankEn: rankEn.trim() || 'Private',
      phone: phone.trim() || '+966500000000',
      email: (email || `${employeeNumber.trim().toLowerCase()}@ef3.gov.sa`).trim(),
      branchId: deptObj?.branchId || db.branches.find((b) => !b.isDeleted)?.id || 'br_hq',
      departmentId: departmentId || db.departments.find((d) => !d.isDeleted)?.id || 'dept_ops',
      unitId: unitId || undefined,
      jobTitleId: jobTitleId || db.jobTitles[0]?.id || 'jt_field',
      workLocationId: workLocationId || db.workLocations.find((l) => !l.isDeleted)?.id || 'loc_hq',
      shiftId: shiftId || db.shifts[0]?.id || 'sh_morning',
      baseSalary: editingEmployee?.baseSalary ?? 8500,
      housingAllowance: editingEmployee?.housingAllowance ?? 2000,
      transportAllowance: editingEmployee?.transportAllowance ?? 700,
      fieldAllowance: editingEmployee?.fieldAllowance ?? 1000,
      status,
      joinDate: joinDate || new Date().toISOString().slice(0, 10),
      photoUrl: editingEmployee?.photoUrl,
      photoStoragePath: editingEmployee?.photoStoragePath,
      administrativeNotes: administrativeNotes.trim() || undefined,
    };

    const res = editingEmployee
      ? updateEmployee(editingEmployee.id, payload)
      : addEmployee(payload);
    if (!res.ok) {
      setErr(t(res.messageAr, res.messageEn));
      return;
    }
    onSuccess(t(res.messageAr, res.messageEn));
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden my-auto max-h-[90vh] flex flex-col"
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-teal-700" />
              {editingEmployee
                ? t('تعديل بيانات الفرد ومزامنتها مع التحضير', 'Edit Personnel Record & Sync Sheet')
                : t('إضافة فرد جديد إلى قاعدة الموظفين والتحضير اليومي', 'Add New Personnel to DB & Roll-Call')}
            </h3>
            <p className="text-[11px] text-slate-500">
              {t(
                'أي إضافة أو تعديل ينعكس مباشرة في قاعدة بيانات الموظفين والأفراد وكشوف التحضير المفتوحة.',
                'Changes persist directly to the central Personnel DB and open roll-call sheets.'
              )}
            </p>
          </div>
          <button type="button" onClick={onClose}>
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3 text-xs overflow-y-auto">
          {err && (
            <div className="p-2.5 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300">
              {err}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium mb-1">{t('الرقم الوظيفي *', 'Employee Code *')}</label>
              <input
                required
                dir="ltr"
                disabled={Boolean(editingEmployee && !hrCapabilities.canManageEmpNumber)}
                value={employeeNumber}
                onChange={(e) => setEmployeeNumber(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">{t('رقم الهوية *', 'National ID *')}</label>
              <input
                required
                dir="ltr"
                value={nationalId}
                onChange={(e) => setNationalId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">{t('الحالة الوظيفية', 'Employment Status')}</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as EmployeeStatus)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="active">{t('نشط (على رأس العمل)', 'Active')}</option>
                <option value="on_leave">{t('في إجازة', 'On Leave')}</option>
                {(hrCapabilities.canSuspendAccount || editingEmployee?.status === 'suspended') && (
                  <option value="suspended" disabled={!hrCapabilities.canSuspendAccount}>
                    {t('موقوف إدارياً', 'Suspended')}
                  </option>
                )}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">{t('الاسم الكامل (عربي) *', 'Full Name (AR) *')}</label>
              <input
                required
                value={fullNameAr}
                onChange={(e) => setFullNameAr(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">{t('الاسم الكامل (إنجليزي)', 'Full Name (EN)')}</label>
              <input
                dir="ltr"
                value={fullNameEn}
                onChange={(e) => setFullNameEn(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">{t('الرتبة / المسمى (عربي)', 'Rank (AR)')}</label>
              <input
                disabled={Boolean(editingEmployee && !hrCapabilities.canManageRanks)}
                value={rankAr}
                onChange={(e) => setRankAr(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">{t('الرتبة / المسمى (إنجليزي)', 'Rank (EN)')}</label>
              <input
                dir="ltr"
                disabled={Boolean(editingEmployee && !hrCapabilities.canManageRanks)}
                value={rankEn}
                onChange={(e) => setRankEn(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:opacity-60"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium mb-1">{t('الموقع الإداري *', 'Admin Site *')}</label>
              <select
                value={workLocationId}
                onChange={(e) => setWorkLocationId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {scopedSites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {lang === 'ar' ? s.nameAr : s.nameEn}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">{t('الإدارة / القسم *', 'Department *')}</label>
              <select
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {scopedDepts.map((d) => (
                  <option key={d.id} value={d.id}>
                    {lang === 'ar' ? d.nameAr : d.nameEn}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">{t('الوحدة الإدارية', 'Admin Unit')}</label>
              <select
                value={unitId}
                onChange={(e) => setUnitId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="">{t('— اختياري —', '— Optional —')}</option>
                {(db.administrativeUnits || [])
                  .filter((u) => !u.isDeleted && (!departmentId || u.departmentId === departmentId))
                  .map((u) => (
                    <option key={u.id} value={u.id}>
                      {lang === 'ar' ? u.nameAr : u.nameEn}
                    </option>
                  ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium mb-1">{t('رقم الجوال', 'Phone')}</label>
              <input
                dir="ltr"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">{t('البريد الإلكتروني', 'Email')}</label>
              <input
                dir="ltr"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">{t('تاريخ التعيين', 'Join Date')}</label>
              <input
                dir="ltr"
                type="date"
                value={joinDate}
                onChange={(e) => setJoinDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block font-medium mb-1">{t('ملاحظات إدارية', 'Administrative Notes')}</label>
            <input
              value={administrativeNotes}
              onChange={(e) => setAdministrativeNotes(e.target.value)}
              placeholder={t('ملاحظات إدارية أو توصيف ميداني...', 'Optional administrative note...')}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700"
            >
              {t('إلغاء', 'Cancel')}
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-semibold"
            >
              {editingEmployee
                ? t('حفظ التعديلات والمزامنة', 'Save & Sync Changes')
                : t('إضافة وحفظ بقاعدة الأفراد', 'Add & Save to DB')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

const RollCallExcelImportModal: React.FC<{
  open: boolean;
  targetSiteId?: string;
  targetSessionId?: string;
  onClose: () => void;
  onSuccess: (msg: string) => void;
}> = ({ open, targetSiteId, targetSessionId, onClose, onSuccess }) => {
  const { t, lang } = useI18n();
  const { db, importEmployeesBulk } = useHrms();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [filename, setFilename] = useState('');
  const [forceCurrentSite, setForceCurrentSite] = useState(Boolean(targetSiteId));
  const [parsed, setParsed] = useState<ParsedEmployeeImportResult | null>(null);

  useEffect(() => {
    if (open) {
      setErr(null);
      setParsed(null);
      setFilename('');
      setForceCurrentSite(Boolean(targetSiteId));
    }
  }, [open, targetSiteId]);

  if (!open) return null;

  const targetSite = targetSiteId ? db.workLocations.find((w) => w.id === targetSiteId) : undefined;

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setErr(null);
    setFilename(file.name);
    try {
      const existingNumbers = new Set(
        db.employees.filter((emp) => !emp.isDeleted).map((emp) => emp.employeeNumber.toUpperCase())
      );
      const res = await parseEmployeesFromExcelFile({
        file,
        departments: db.departments.filter((d) => !d.isDeleted),
        locations: db.workLocations.filter((l) => !l.isDeleted),
        shifts: db.shifts,
        defaultBranchId: db.branches.find((b) => !b.isDeleted)?.id || 'br_hq',
        defaultJobTitleId: db.jobTitles[0]?.id || 'jt_field',
        defaultWorkLocationId: targetSiteId,
        forceWorkLocationId: forceCurrentSite ? targetSiteId : undefined,
        existingNumbers,
      });
      setParsed(res);
    } catch {
      setErr(
        t(
          'تعذر قراءة الملف. تأكد أن الصيغة .xlsx أو .xls أو .csv وبأعمدة مطابقة للنموذج.',
          'Unable to parse Excel/CSV file. Ensure columns match template.'
        )
      );
      setParsed(null);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirm = () => {
    if (!parsed || parsed.validEmployees.length === 0) return;
    const res = importEmployeesBulk(parsed.validEmployees, filename || 'rollcall-import.xlsx', {
      syncToSessionId: targetSessionId,
    });
    if (!res.ok) {
      setErr(t(res.messageAr, res.messageEn));
      return;
    }
    onSuccess(t(res.messageAr, res.messageEn));
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
              {t('استيراد الأفراد من Excel وربطهم بقاعدة الموظفين والتحضير', 'Import Personnel from Excel into DB & Roll-Call')}
            </h3>
            <p className="text-[11px] text-slate-500">
              {t(
                'يضيف السجلات مباشرة إلى قاعدة الموظفين والأفراد ويدرجهم تلقائياً في كشوف التحضير المفتوحة.',
                'Persists imported rows to central Personnel DB and syncs into active open roll-call sheets.'
              )}
            </p>
          </div>
          <button type="button" onClick={onClose}>
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          {targetSite && (
            <label className="flex items-start gap-2.5 p-3 rounded-lg border border-teal-200 dark:border-teal-800 bg-teal-50/60 dark:bg-teal-950/30 cursor-pointer">
              <input
                type="checkbox"
                checked={forceCurrentSite}
                onChange={(e) => {
                  setForceCurrentSite(e.target.checked);
                  setParsed(null);
                  if (fileRef.current) fileRef.current.value = '';
                }}
                className="mt-0.5"
              />
              <span>
                <strong>
                  {t(
                    `ربط كافة المستوردين بموقع التحضير الحالي: ${targetSite.nameAr}`,
                    `Assign all imported personnel to current site: ${targetSite.nameEn}`
                  )}
                </strong>
                <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                  {t(
                    'عند التفعيل، سيتم تعيين الموقع الإداري الحالي لجميع الصفوف وإدراجهم مباشرة في الكشف المفتوح.',
                    'Assigns this administrative site to imported rows so they immediately appear in the open sheet.'
                  )}
                </span>
              </span>
            </label>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => downloadEmployeesExcelTemplate(lang)}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5 text-teal-700" />
              {t('تحميل نموذج Excel القياسي', 'Download Excel Template')}
            </button>

            <input
              ref={fileRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={busy}
              className="px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-teal-700 text-white font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <UploadCloud className="w-3.5 h-3.5" />
              {busy ? t('جاري التحليل...', 'Parsing...') : t('اختيار ملف Excel / CSV', 'Select Excel / CSV')}
            </button>
          </div>

          {err && (
            <div className="p-2.5 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300">
              {err}
            </div>
          )}

          {parsed && (
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 space-y-2">
              <div className="flex items-center justify-between font-semibold">
                <span>{filename}</span>
                <span className="text-emerald-700 dark:text-emerald-400">
                  {t(`صالح للاستيراد: ${parsed.validEmployees.length} من ${parsed.totalRows}`, `Valid: ${parsed.validEmployees.length} / ${parsed.totalRows}`)}
                </span>
              </div>
              {parsed.skippedReasons.length > 0 && (
                <div className="max-h-28 overflow-y-auto text-[11px] text-amber-700 dark:text-amber-300 space-y-0.5 border-t border-slate-200 dark:border-slate-800 pt-1.5">
                  <p className="font-semibold">{t('صفوف متجاهلة / مكررة:', 'Skipped Rows:')}</p>
                  {parsed.skippedReasons.slice(0, 8).map((r, i) => (
                    <p key={i}>• {r}</p>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700"
            >
              {t('إلغاء', 'Cancel')}
            </button>
            <button
              type="button"
              disabled={!parsed || parsed.validEmployees.length === 0}
              onClick={handleConfirm}
              className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-semibold disabled:opacity-40"
            >
              {t(
                `استيراد وحفظ (${parsed?.validEmployees.length || 0})`,
                `Import & Sync (${parsed?.validEmployees.length || 0})`
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 1. SESSIONS DIRECTORY & CREATION VIEW
// ============================================================================
export const RollCallSessionsView: React.FC<{
  onOpenSession?: (sessionId: string, period: RollCallPeriod) => void;
}> = ({ onOpenSession }) => {
  const { t, lang } = useI18n();
  const {
    db,
    currentUser,
    currentEmployee,
    hrCapabilities,
    createRollCallSession,
    deleteRollCallSession,
    hasPermission,
  } = useHrms();

  const isEmployeeOnly = isRegularEmployeeRole(currentUser?.roleCode);
  const today = new Date().toISOString().slice(0, 10);
  const scopedSites = useMemo(
    () => filterScopedSites(db.workLocations, currentUser, currentEmployee),
    [db.workLocations, currentUser, currentEmployee]
  );
  const scopedDepts = useMemo(
    () => filterScopedDepartments(db.departments, currentUser, currentEmployee),
    [db.departments, currentUser, currentEmployee]
  );

  const [filterDate, setFilterDate] = useState<string>('');
  const [filterPeriod, setFilterPeriod] = useState<'all' | RollCallPeriod>('all');
  const [filterStatus, setFilterStatus] = useState<'all' | SessionWorkflowStatus>('all');
  const [filterSiteId, setFilterSiteId] = useState<string>('all');

  const [createOpen, setCreateOpen] = useState(false);
  const [newDate, setNewDate] = useState(today);
  const [newPeriod, setNewPeriod] = useState<RollCallPeriod>('morning');
  const [newSiteId, setNewSiteId] = useState(scopedSites[0]?.id || 'loc_hq');
  const [newDeptId, setNewDeptId] = useState('');
  const [newUnitId, setNewUnitId] = useState('');
  const [overrideReason, setOverrideReason] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [addEmpOpen, setAddEmpOpen] = useState(false);
  const [deleteSessTarget, setDeleteSessTarget] = useState<RollCallSession | null>(null);

  const canCreate = hasPermission('rollcall_sessions', 'create');
  const canDeleteSession = hasPermission('rollcall_sessions', 'delete');
  const canCreateEmployees = hrCapabilities.canCreateEmployee;
  const allowDuplicateOverride = canDuplicateSessionOverride(currentUser?.roleCode);

  const duplicateExists = useMemo(
    () =>
      (db.rollCallSessions || []).some(
        (s) => s.attendanceDate === newDate && s.period === newPeriod && s.siteId === newSiteId
      ),
    [db.rollCallSessions, newDate, newPeriod, newSiteId]
  );

  const scopedSessions = useMemo(
    () => filterRollCallSessionsForActor(db.rollCallSessions || [], currentUser, currentEmployee),
    [db.rollCallSessions, currentUser, currentEmployee]
  );

  const filteredSessions = useMemo(() => {
    return scopedSessions
      .filter((s) => {
        if (filterDate && s.attendanceDate !== filterDate) return false;
        if (filterPeriod !== 'all' && s.period !== filterPeriod) return false;
        if (filterStatus !== 'all' && s.workflowStatus !== filterStatus) return false;
        if (filterSiteId !== 'all' && s.siteId !== filterSiteId) return false;
        return true;
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [scopedSessions, filterDate, filterPeriod, filterStatus, filterSiteId]);

  if (isEmployeeOnly) {
    return (
      <div className="p-6 rounded-xl border border-red-200 dark:border-red-900 bg-red-50/70 dark:bg-red-950/30 text-xs text-red-800 dark:text-red-200 flex items-center gap-3">
        <Lock className="w-5 h-5 shrink-0" />
        <div>
          <p className="font-bold">
            {t('الوصول إلى جلسات التحضير الإدارية محظور', 'Roll-Call Administration Restricted')}
          </p>
          <p className="mt-1">
            {t(
              'يظهر لك سجل حضورك الشخصي فقط في لوحة الموظف ولا يمكنك استعراض كشوف الآخرين.',
              'Only your personal attendance log is accessible; team roll-call sheets are restricted.'
            )}
          </p>
        </div>
      </div>
    );
  }

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const res = createRollCallSession({
      attendanceDate: newDate,
      period: newPeriod,
      siteId: newSiteId,
      departmentId: newDeptId || undefined,
      unitId: newUnitId || undefined,
      duplicateOverrideReason: duplicateExists ? overrideReason : undefined,
    });
    setFeedback({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
    if (res.ok) {
      setCreateOpen(false);
      setOverrideReason('');
      const created = res.data as RollCallSession | undefined;
      if (created && onOpenSession) {
        onOpenSession(created.id, created.period);
      }
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            {t('جلسات التحضير اليومي للفترات الثلاث', 'Daily 3-Period Roll-Call Sessions')}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t(
              'إدارة جلسات التحضير الصباحي والمسائي والليلي لكل موقع إداري وتاريخ، مع منع التكرار غير المصرح.',
              'Manage Morning, Evening, and Night roll-call sheets per site and date with strict duplicate protection.'
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canCreateEmployees && (
            <>
              <button
                type="button"
                onClick={() => setImportOpen(true)}
                className="px-3 py-2 rounded-lg border border-emerald-600/40 bg-emerald-50/70 dark:bg-emerald-950/30 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 text-emerald-900 dark:text-emerald-200 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <UploadCloud className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                {t('استيراد أفراد Excel', 'Import Personnel Excel')}
              </button>
              <button
                type="button"
                onClick={() => setAddEmpOpen(true)}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <UserPlus className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                {t('إضافة فرد للقاعدة', 'Add Personnel')}
              </button>
            </>
          )}
          {canCreate && (
            <button
              type="button"
              onClick={() => {
                setCreateOpen(true);
                setFeedback(null);
              }}
              className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              {t('فتح جلسة تحضير جديدة', 'Open New Roll-Call Session')}
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-lg border text-xs flex items-center justify-between gap-2 ${
            feedback.ok
              ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              : 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-800 text-red-800 dark:text-red-200'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Filters */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
        <div>
          <label className="block text-[11px] text-slate-500 mb-1">{t('التاريخ', 'Date')}</label>
          <input
            type="date"
            value={filterDate}
            onChange={(e) => setFilterDate(e.target.value)}
            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
        </div>
        <div>
          <label className="block text-[11px] text-slate-500 mb-1">{t('الفترة', 'Period')}</label>
          <select
            value={filterPeriod}
            onChange={(e) => setFilterPeriod(e.target.value as 'all' | RollCallPeriod)}
            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            <option value="all">{t('جميع الفترات', 'All Periods')}</option>
            {(db.settings.periodSchedules || []).map((ps) => (
              <option key={ps.period} value={ps.period}>
                {lang === 'ar' ? ps.labelAr : ps.labelEn} ({ps.startTime}-{ps.endTime})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11px] text-slate-500 mb-1">{t('الموقع الإداري', 'Admin Site')}</label>
          <select
            value={filterSiteId}
            onChange={(e) => setFilterSiteId(e.target.value)}
            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            <option value="all">{t('كل المواقع المخولة', 'All Authorized Sites')}</option>
            {scopedSites.map((s) => (
              <option key={s.id} value={s.id}>
                {lang === 'ar' ? s.nameAr : s.nameEn}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11px] text-slate-500 mb-1">{t('حالة الاعتماد', 'Workflow Status')}</label>
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value as 'all' | SessionWorkflowStatus)}
            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            <option value="all">{t('كل الحالات', 'All Statuses')}</option>
            {(Object.keys(WORKFLOW_STATUS_LABELS) as SessionWorkflowStatus[]).map((st) => (
              <option key={st} value={st}>
                {lang === 'ar' ? WORKFLOW_STATUS_LABELS[st].ar : WORKFLOW_STATUS_LABELS[st].en}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Sessions Grid */}
      {filteredSessions.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center text-xs text-slate-500">
          {t('لا توجد جلسات تحضير مطابقة لمرشحات البحث الحالية.', 'No roll-call sessions match current filters.')}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {filteredSessions.map((sess) => {
            const recs = (db.rollCallRecords || []).filter((r) => r.sessionId === sess.id);
            const m = calculateRollCallMetrics(recs);
            const sched = getPeriodSchedule(sess.period, db.settings.periodSchedules);
            const site = db.workLocations.find((w) => w.id === sess.siteId);
            const wf = WORKFLOW_STATUS_LABELS[sess.workflowStatus];

            return (
              <div
                key={sess.id}
                className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-9 h-9 rounded-lg bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-400 flex items-center justify-center shrink-0">
                      <PeriodIcon period={sess.period} className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {lang === 'ar' ? sched.labelAr : sched.labelEn} ·{' '}
                        {site ? (lang === 'ar' ? site.nameAr : site.nameEn) : sess.siteId}
                      </p>
                      <p className="text-[11px] font-mono text-slate-500">
                        {sess.attendanceDate} · {sched.startTime}–{sched.endTime} · {t('المسؤول:', 'Officer:')} {sess.officerName}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold shrink-0 ${wf.colorClass}`}
                  >
                    {lang === 'ar' ? wf.ar : wf.en}
                  </span>
                </div>

                {/* Progress & Numbers */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-600 dark:text-slate-300">
                      {t('الاكتمال:', 'Completion:')}{' '}
                      <strong className="font-mono">{m.completedCount}/{m.total}</strong> ({m.completionPercent}%)
                    </span>
                    <span className="text-emerald-700 dark:text-emerald-400 font-semibold font-mono">
                      {t('الحضور من المكتمل:', 'Present:')}{' '}
                      {m.present}/{m.completedCount} ({m.attendancePercentOverCompleted}%)
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
                    {m.total > 0 && (
                      <>
                        <div
                          style={{ width: `${(m.present / m.total) * 100}%` }}
                          className="bg-emerald-600 h-full"
                        />
                        <div
                          style={{ width: `${(m.absent / m.total) * 100}%` }}
                          className="bg-red-600 h-full"
                        />
                        <div
                          style={{ width: `${((m.leave + m.sick) / m.total) * 100}%` }}
                          className="bg-amber-500 h-full"
                        />
                      </>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px]">
                  <div className="flex flex-wrap gap-2">
                    <span className="text-emerald-700 dark:text-emerald-400">
                      {t('حاضر', 'Pres')}: <strong>{m.present}</strong>
                    </span>
                    <span className="text-red-700 dark:text-red-400">
                      {t('غائب', 'Abs')}: <strong>{m.absent}</strong>
                    </span>
                    <span className="text-amber-700 dark:text-amber-400">
                      {t('إجازة/مرضي', 'L/S')}: <strong>{m.leave + m.sick}</strong>
                    </span>
                    {m.notRecorded > 0 && (
                      <span className="text-slate-600 dark:text-slate-300 font-semibold">
                        {t('غير مكتمل:', 'Unrec:')}{' '}
                        <strong className="text-amber-600">{m.notRecorded}</strong>
                      </span>
                    )}
                    {sess.syncState === 'pending_sync' && (
                      <span className="text-amber-700 dark:text-amber-400 font-semibold">
                        · {t('مسودة غير متزامنة', 'Pending Sync')}
                      </span>
                    )}
                    {sess.syncState === 'conflict' && (
                      <span className="text-red-700 dark:text-red-400 font-semibold">
                        · {t('تعارض مزامنة', 'Sync Conflict')}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {canDeleteSession &&
                      (sess.workflowStatus === 'DRAFT' || sess.workflowStatus === 'REJECTED') && (
                        <button
                          type="button"
                          onClick={() => setDeleteSessTarget(sess)}
                          title={t('حذف مسودة الكشف', 'Delete Draft Sheet')}
                          className="p-1.5 rounded-lg border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    {onOpenSession && (
                      <button
                        type="button"
                        onClick={() => onOpenSession(sess.id, sess.period)}
                        className="px-3 py-1 rounded-lg bg-slate-900 dark:bg-teal-700 text-white text-xs font-semibold hover:opacity-90"
                      >
                        {t('فتح الكشف', 'Open Sheet')}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Session Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setCreateOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {t('فتح جلسة تحضير جديدة', 'Open New Roll-Call Session')}
              </h3>
              <button type="button" onClick={() => setCreateOpen(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">{t('تاريخ التحضير', 'Date')}</label>
                  <input
                    type="date"
                    required
                    value={newDate}
                    onChange={(e) => setNewDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">{t('فترة التحضير', 'Period')}</label>
                  <select
                    value={newPeriod}
                    onChange={(e) => setNewPeriod(e.target.value as RollCallPeriod)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    {(db.settings.periodSchedules || []).map((ps) => (
                      <option key={ps.period} value={ps.period}>
                        {lang === 'ar' ? ps.labelAr : ps.labelEn} ({ps.startTime}-{ps.endTime})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-medium mb-1">{t('الموقع الإداري', 'Administrative Site')}</label>
                <select
                  value={newSiteId}
                  onChange={(e) => setNewSiteId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {scopedSites.map((s) => (
                    <option key={s.id} value={s.id}>
                      {lang === 'ar' ? s.nameAr : s.nameEn}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">
                    {t('تصفية حسب الإدارة (اختياري)', 'Filter Department (Optional)')}
                  </label>
                  <select
                    value={newDeptId}
                    onChange={(e) => setNewDeptId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="">{t('جميع الإدارات بالموقع', 'All Departments at Site')}</option>
                    {scopedDepts.map((d) => (
                      <option key={d.id} value={d.id}>
                        {lang === 'ar' ? d.nameAr : d.nameEn}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">
                    {t('الوحدة الإدارية (اختياري)', 'Admin Unit (Optional)')}
                  </label>
                  <select
                    value={newUnitId}
                    onChange={(e) => setNewUnitId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="">{t('كل الوحدات', 'All Units')}</option>
                    {(db.administrativeUnits || [])
                      .filter((u) => !u.isDeleted && (!newDeptId || u.departmentId === newDeptId))
                      .map((u) => (
                        <option key={u.id} value={u.id}>
                          {lang === 'ar' ? u.nameAr : u.nameEn}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              {duplicateExists && (
                <div className="p-3 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 space-y-2">
                  <div className="flex items-start gap-2 text-amber-900 dark:text-amber-200">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <p>
                      {allowDuplicateOverride
                        ? t(
                            'توجد جلسة مسجلة مسبقاً لهذا الموقع والتاريخ والفترة. لإنشاء جلسة إضافية، يرجى توثيق المبرر الإداري أدناه.',
                            'A session already exists for this site, date, and period. Document an authorized override reason below.'
                          )
                        : t(
                            'توجد جلسة مسجلة مسبقاً لهذا الموقع والتاريخ والفترة. لا تملك صلاحية فتح جلسة مكررة.',
                            'Duplicate session already exists. Administrative override privilege is required.'
                          )}
                    </p>
                  </div>
                  {allowDuplicateOverride && (
                    <input
                      type="text"
                      required
                      minLength={4}
                      value={overrideReason}
                      onChange={(e) => setOverrideReason(e.target.value)}
                      placeholder={t('أدخل المبرر الإداري لفتح الجلسة الإضافية...', 'Enter documented override reason...')}
                      className="w-full px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-950"
                    />
                  )}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700"
                >
                  {t('إلغاء', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={duplicateExists && !allowDuplicateOverride}
                  className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-semibold disabled:opacity-40"
                >
                  {t('إنشاء وتحميل الأفراد', 'Create & Load Personnel')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Sessions View Modals: Excel Import, Quick Add Employee, Delete Draft Session */}
      <RollCallExcelImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onSuccess={(msg) => setFeedback({ ok: true, text: msg })}
      />
      <RollCallEmployeeFormModal
        open={addEmpOpen}
        editingEmployee={null}
        onClose={() => setAddEmpOpen(false)}
        onSuccess={(msg) => setFeedback({ ok: true, text: msg })}
      />
      {deleteSessTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
          onClick={() => setDeleteSessTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 text-xs"
          >
            <h3 className="text-sm font-bold text-red-700 dark:text-red-400 flex items-center gap-2">
              <Trash2 className="w-4 h-4" />
              {t('تأكيد حذف مسودة جلسة التحضير', 'Confirm Delete Draft Session')}
            </h3>
            <p className="text-slate-600 dark:text-slate-300">
              {t(
                `هل تريد حذف مسودة كشف التحضير (${deleteSessTarget.attendanceDate} · ${deleteSessTarget.period})؟ لن تتأثر سجلات قاعدة بيانات الموظفين.`,
                `Delete draft roll-call session (${deleteSessTarget.attendanceDate} · ${deleteSessTarget.period})? Central personnel records remain safe.`
              )}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteSessTarget(null)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700"
              >
                {t('إلغاء', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={() => {
                  const res = deleteRollCallSession(deleteSessTarget.id);
                  setFeedback({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
                  setDeleteSessTarget(null);
                }}
                className="px-4 py-1.5 rounded-lg bg-red-700 hover:bg-red-800 text-white font-semibold"
              >
                {t('تأكيد الحذف', 'Confirm Delete')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 2. DAILY ROLL-CALL RECORDING SHEET (MORNING / EVENING / NIGHT)
// ============================================================================
export const RollCallPeriodView: React.FC<{
  defaultPeriod?: RollCallPeriod;
  initialSessionId?: string;
}> = ({ defaultPeriod = 'morning', initialSessionId }) => {
  const { t, lang } = useI18n();
  const {
    db,
    currentUser,
    currentEmployee,
    hrCapabilities,
    recordSecurityAudit,
    isOnline,
    firebaseSyncStats,
    hasPermission,
    createRollCallSession,
    saveRollCallRecordsDraft,
    bulkMarkRollCallStatus,
    submitRollCallSession,
    approveRollCallSession,
    closeRollCallSession,
    exceptionalEditClosedRecord,
    syncSessionPersonnelFromEmployees,
    removeRecordFromDraftSession,
    deleteRollCallSession,
    deleteEmployees,
    syncOfflineQueueNow,
    requestBiometricStepUp,
  } = useHrms();

  const isEmployeeOnly = isRegularEmployeeRole(currentUser?.roleCode);
  const scopedSessions = useMemo(
    () => filterRollCallSessionsForActor(db.rollCallSessions || [], currentUser, currentEmployee),
    [db.rollCallSessions, currentUser, currentEmployee]
  );

  const initialSession = initialSessionId
    ? scopedSessions.find((s) => s.id === initialSessionId)
    : undefined;

  const scopedSites = useMemo(
    () => filterScopedSites(db.workLocations, currentUser, currentEmployee),
    [db.workLocations, currentUser, currentEmployee]
  );

  const [selectedDate, setSelectedDate] = useState<string>(
    initialSession?.attendanceDate || new Date().toISOString().slice(0, 10)
  );
  const [selectedPeriod, setSelectedPeriod] = useState<RollCallPeriod>(
    initialSession?.period || defaultPeriod
  );
  const [selectedSiteId, setSelectedSiteId] = useState<string>(
    initialSession?.siteId || scopedSites[0]?.id || 'loc_hq'
  );
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | RollCallStatus>('all');
  const [selectedEmpIds, setSelectedEmpIds] = useState<string[]>([]);
  const [bulkStatus, setBulkStatus] = useState<RollCallStatus>('PRESENT');
  const [bulkNote, setBulkNote] = useState('');
  const [draftEdits, setDraftEdits] = useState<Record<string, DraftEditRow>>({});
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const [overrideTarget, setOverrideTarget] = useState<RollCallRecord | null>(null);
  const [overrideStatus, setOverrideStatus] = useState<RollCallStatus>('PRESENT');
  const [overrideNotes, setOverrideNotes] = useState('');
  const [overrideMedNotes, setOverrideMedNotes] = useState('');
  const [overrideReason, setOverrideReason] = useState('');

  const [empFormOpen, setEmpFormOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [deleteTargetRec, setDeleteTargetRec] = useState<RollCallRecord | null>(null);
  const [bulkDeleteConfirmOpen, setBulkDeleteConfirmOpen] = useState(false);
  const [deleteDraftSessionConfirm, setDeleteDraftSessionConfirm] = useState(false);

  useEffect(() => {
    if (!initialSessionId) {
      setSelectedPeriod(defaultPeriod);
    }
  }, [defaultPeriod, initialSessionId]);

  const activeSession = useMemo(() => {
    if (
      initialSession &&
      initialSession.period === selectedPeriod &&
      initialSession.siteId === selectedSiteId &&
      initialSession.attendanceDate === selectedDate
    ) {
      return initialSession;
    }
    return (
      scopedSessions.find(
        (s) =>
          s.attendanceDate === selectedDate &&
          s.period === selectedPeriod &&
          s.siteId === selectedSiteId
      ) || null
    );
  }, [scopedSessions, selectedDate, selectedPeriod, selectedSiteId, initialSession]);

  const sessionRecords = useMemo(
    () =>
      activeSession
        ? (db.rollCallRecords || []).filter((r) => r.sessionId === activeSession.id)
        : [],
    [db.rollCallRecords, activeSession]
  );

  useEffect(() => {
    const nextDraft: Record<string, DraftEditRow> = {};
    for (const r of sessionRecords) {
      nextDraft[r.employeeId] = {
        status: r.status,
        absenceReasonId: r.absenceReasonId,
        notes: r.notes || '',
        medicalNotes: r.medicalNotes || '',
      };
    }
    setDraftEdits(nextDraft);
    setSelectedEmpIds([]);
  }, [activeSession?.id, sessionRecords]);

  // Compute live metrics using unsaved local draft selections
  const liveRecords = useMemo<RollCallRecord[]>(() => {
    return sessionRecords.map((r) => {
      const d = draftEdits[r.employeeId];
      if (!d) return r;
      return {
        ...r,
        status: d.status,
        absenceReasonId: d.absenceReasonId,
        notes: d.notes,
        medicalNotes: d.medicalNotes,
      };
    });
  }, [sessionRecords, draftEdits]);

  const metrics = useMemo(() => calculateRollCallMetrics(liveRecords), [liveRecords]);

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    return liveRecords.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (!q) return true;
      const empInfo = resolveRollCallPersonnel(r, db.employees);
      return (
        empInfo.employeeNumber.toLowerCase().includes(q) ||
        empInfo.fullNameAr.toLowerCase().includes(q) ||
        empInfo.fullNameEn.toLowerCase().includes(q)
      );
    });
  }, [liveRecords, db.employees, search, statusFilter]);

  const medicalAllowed = canViewMedicalNotes(currentUser?.roleCode);
  const canApprove = canApproveOrCloseRollCall(currentUser?.roleCode);
  const canOverride = canExceptionalOverride(currentUser?.roleCode);
  const canCreateEmployees = hrCapabilities.canCreateEmployee;
  const canEditEmployees = hrCapabilities.canEditEmployee;
  const canDeleteEmployees = hrCapabilities.canDeleteEmployee;
  const canExportData = hrCapabilities.canExportData;
  const canDeleteSession = hasPermission('rollcall_sessions', 'delete');
  const isDraftOrRejected =
    activeSession?.workflowStatus === 'DRAFT' || activeSession?.workflowStatus === 'REJECTED';
  const isLocked =
    activeSession?.workflowStatus === 'APPROVED' || activeSession?.workflowStatus === 'CLOSED';
  const isSubmittedForOther =
    (activeSession?.workflowStatus === 'SUBMITTED' ||
      activeSession?.workflowStatus === 'UNDER_REVIEW') &&
    !canReviewRollCall(currentUser?.roleCode);
  const canEditRows = Boolean(activeSession) && !isLocked && !isSubmittedForOther;
  const showManageColumn = canEditEmployees || canDeleteEmployees || (canDeleteSession && isDraftOrRejected);

  const sched = getPeriodSchedule(selectedPeriod, db.settings.periodSchedules);

  const handleSaveDraft = () => {
    if (!activeSession) return;
    const updates = Object.entries(draftEdits).map(([employeeId, d]) => ({
      employeeId,
      status: d.status,
      absenceReasonId: d.absenceReasonId,
      notes: d.notes,
      medicalNotes: d.medicalNotes,
    }));
    const res = saveRollCallRecordsDraft({ sessionId: activeSession.id, updates });
    setFeedback({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
  };

  const handleBulkApply = () => {
    if (!activeSession || selectedEmpIds.length === 0) return;
    const res = bulkMarkRollCallStatus({
      sessionId: activeSession.id,
      employeeIds: selectedEmpIds,
      status: bulkStatus,
      notes: bulkNote || undefined,
    });
    setFeedback({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
    if (res.ok) setSelectedEmpIds([]);
  };

  const handleSubmitSheet = () => {
    if (!activeSession) return;
    // Save pending draft edits first before submit
    const updates = Object.entries(draftEdits).map(([employeeId, d]) => ({
      employeeId,
      status: d.status,
      absenceReasonId: d.absenceReasonId,
      notes: d.notes,
      medicalNotes: d.medicalNotes,
    }));
    saveRollCallRecordsDraft({ sessionId: activeSession.id, updates });
    const res = submitRollCallSession(activeSession.id);
    setFeedback({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
  };

  const handleExceptionalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!overrideTarget) return;
    const res = exceptionalEditClosedRecord({
      recordId: overrideTarget.id,
      newStatus: overrideStatus,
      newNotes: overrideNotes,
      newMedicalNotes: overrideMedNotes,
      reason: overrideReason,
    });
    setFeedback({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
    if (res.ok) {
      setOverrideTarget(null);
      setOverrideReason('');
    }
  };

  if (isEmployeeOnly) {
    return (
      <div className="p-6 rounded-xl border border-red-200 dark:border-red-900 bg-red-50/70 dark:bg-red-950/30 text-xs text-red-800 dark:text-red-200 flex items-center gap-3">
        <Lock className="w-5 h-5 shrink-0" />
        <div>
          <p className="font-bold">
            {t('الوصول إلى كشف التحضير الجماعي محظور', 'Roll-Call Sheet Restricted')}
          </p>
          <p className="mt-1">
            {t(
              'لا يُسمح للموظف العادي باستعراض كشوف التحضير أو أسماء الأفراد الآخرين.',
              'Regular employees cannot open group roll-call sheets or view colleague records.'
            )}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Period Selector & Filters Header */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 no-print">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {(db.settings.periodSchedules || []).map((ps) => {
              const active = ps.period === selectedPeriod;
              return (
                <button
                  key={ps.period}
                  type="button"
                  onClick={() => {
                    setSelectedPeriod(ps.period);
                    setFeedback(null);
                  }}
                  className={`px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-2 border transition-colors ${
                    active
                      ? 'bg-teal-700 text-white border-teal-700'
                      : 'bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <PeriodIcon period={ps.period} className="w-4 h-4" />
                  <span>{lang === 'ar' ? ps.labelAr : ps.labelEn}</span>
                  <span className="font-mono text-[11px] opacity-80">
                    ({ps.startTime}-{ps.endTime})
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {(!isOnline || firebaseSyncStats.hasPendingWrites) && (
              <span className="px-2.5 py-1 rounded-md bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-semibold">
                {!isOnline
                  ? t('وضع عدم الاتصال نشط (IndexedDB)', 'Offline Mode (IndexedDB)')
                  : t('مزامنة الكاش جارية...', 'Syncing Cache...')}
              </span>
            )}
            {canCreateEmployees && (
              <>
                <button
                  type="button"
                  onClick={() => setImportModalOpen(true)}
                  className="px-3 py-1.5 rounded-lg border border-emerald-600/40 bg-emerald-50/70 dark:bg-emerald-950/30 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 text-emerald-900 dark:text-emerald-200 text-xs font-semibold inline-flex items-center gap-1"
                >
                  <UploadCloud className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                  {t('استيراد Excel', 'Import Excel')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingEmployee(null);
                    setEmpFormOpen(true);
                  }}
                  className="px-3 py-1.5 rounded-lg border border-teal-600/40 bg-teal-50/70 dark:bg-teal-950/30 hover:bg-teal-100 dark:hover:bg-teal-900/40 text-teal-900 dark:text-teal-200 text-xs font-semibold inline-flex items-center gap-1"
                >
                  <UserPlus className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                  {t('إضافة فرد', 'Add Personnel')}
                </button>
              </>
            )}
            <button
              type="button"
              onClick={async () => {
                const res = await syncOfflineQueueNow();
                setFeedback({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
              }}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium"
            >
              {t('مزامنة المسودات', 'Sync Queue')}
            </button>
            {activeSession && canExportData && (
              <button
                type="button"
                onClick={() => {
                  const siteName =
                    db.workLocations.find((w) => w.id === activeSession.siteId)?.nameAr ||
                    activeSession.siteId;
                  recordSecurityAudit({
                    action: 'export_rollcall_xlsx',
                    entity: 'rollcall_sessions',
                    entityId: activeSession.id,
                    outcome: 'allowed',
                    detailsAr: `تصدير كشف التحضير Excel (${filteredRecords.length} سجل)`,
                    detailsEn: `Exported roll-call sheet Excel (${filteredRecords.length} rows)`,
                  });
                  downloadXlsxWorkbook({
                    filename: `rollcall-${activeSession.attendanceDate}-${activeSession.period}.xlsx`,
                    sheetName: 'RollCallSheet',
                    headers: [
                      t('الرقم الوظيفي', 'Code'),
                      t('الاسم الكامل', 'Full Name'),
                      t('القسم', 'Department'),
                      t('الحالة', 'Status'),
                      t('ملاحظات إدارية', 'Admin Notes'),
                      t('المسجّل', 'Recorder'),
                    ],
                    rows: filteredRecords.map((rec) => {
                      const dept = db.departments.find((dp) => dp.id === rec.departmentId);
                      const empInfo = resolveRollCallPersonnel(rec, db.employees);
                      return [
                        empInfo.employeeNumber,
                        lang === 'ar' ? empInfo.fullNameAr : empInfo.fullNameEn,
                        dept ? (lang === 'ar' ? dept.nameAr : dept.nameEn) : rec.departmentId,
                        getRollCallStatusLabel(rec.status, lang),
                        rec.notes || '',
                        rec.recordedByName || siteName,
                      ];
                    }),
                    rtl: lang === 'ar',
                  });
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
                {t('تصدير Excel', 'Export Excel')}
              </button>
            )}
            {canExportData && (
              <button
                type="button"
                onClick={() => {
                  recordSecurityAudit({
                    action: 'print_rollcall_pdf',
                    entity: 'rollcall_sessions',
                    entityId: activeSession?.id || selectedDate,
                    outcome: 'allowed',
                    detailsAr: 'طباعة / تصدير PDF لكشف التحضير',
                    detailsEn: 'Printed / exported roll-call PDF',
                  });
                  window.print();
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1"
              >
                <Printer className="w-3.5 h-3.5" />
                {t('طباعة PDF', 'Print PDF')}
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-2 border-t border-slate-100 dark:border-slate-800">
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">{t('التاريخ', 'Date')}</label>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">{t('الموقع الإداري', 'Admin Site')}</label>
            <select
              value={selectedSiteId}
              onChange={(e) => setSelectedSiteId(e.target.value)}
              className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              {scopedSites.map((s) => (
                <option key={s.id} value={s.id}>
                  {lang === 'ar' ? s.nameAr : s.nameEn}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-end">
            {activeSession ? (
              <div className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/50 flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-500">{t('حالة الكشف:', 'Status:')}</span>
                <span
                  className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${
                    WORKFLOW_STATUS_LABELS[activeSession.workflowStatus].colorClass
                  }`}
                >
                  {lang === 'ar'
                    ? WORKFLOW_STATUS_LABELS[activeSession.workflowStatus].ar
                    : WORKFLOW_STATUS_LABELS[activeSession.workflowStatus].en}
                </span>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  const res = createRollCallSession({
                    attendanceDate: selectedDate,
                    period: selectedPeriod,
                    siteId: selectedSiteId,
                  });
                  setFeedback({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
                }}
                className="w-full py-2 px-3 rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                {t(`فتح جلسة ${sched.labelAr} الآن`, `Open ${sched.labelEn} Sheet`)}
              </button>
            )}
          </div>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-lg border text-xs flex items-center justify-between gap-2 no-print ${
            feedback.ok
              ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              : 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-800 text-red-800 dark:text-red-200'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {!activeSession ? (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center space-y-2 text-xs text-slate-500">
          <Clock className="w-8 h-8 mx-auto text-slate-400" />
          <p className="font-semibold text-slate-700 dark:text-slate-200">
            {t(
              `لا توجد جلسة مفتوحة لفترة ${sched.labelAr} في هذا الموقع بتاريخ ${selectedDate}.`,
              `No session opened yet for ${sched.labelEn} at this site on ${selectedDate}.`
            )}
          </p>
          <p>
            {t(
              'اضغط على زر "فتح جلسة" أعلاه لتحميل قائمة الأفراد والبدء بالتحضير.',
              'Click "Open Sheet" above to load personnel and begin roll-call.'
            )}
          </p>
        </div>
      ) : (
        <>
          {activeSession.rejectionReason && (
            <div className="p-3 rounded-lg border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/30 text-xs text-red-800 dark:text-red-200 flex items-center gap-2">
              <XCircle className="w-4 h-4 shrink-0" />
              <span>
                <strong>{t('سبب الرفض من المراجع:', 'Reviewer Rejection Reason:')}</strong>{' '}
                {activeSession.rejectionReason}
              </span>
            </div>
          )}

          {/* 7-Status Summary & Denominator Integrity Box */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 text-xs">
            {ROLLCALL_STATUS_LIST.map((st) => {
              const count =
                st.code === 'PRESENT'
                  ? metrics.present
                  : st.code === 'ABSENT'
                  ? metrics.absent
                  : st.code === 'LEAVE'
                  ? metrics.leave
                  : st.code === 'SICK'
                  ? metrics.sick
                  : st.code === 'OFFICIAL_ASSIGNMENT'
                  ? metrics.officialAssignment
                  : st.code === 'SUSPENDED'
                  ? metrics.suspended
                  : metrics.notRecorded;
              const isSelected = statusFilter === st.code;
              return (
                <button
                  key={st.code}
                  type="button"
                  onClick={() => setStatusFilter(isSelected ? 'all' : st.code)}
                  className={`p-2.5 rounded-xl border text-start transition-colors ${
                    isSelected
                      ? 'border-teal-600 bg-teal-50/70 dark:bg-teal-950/30'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                  }`}
                >
                  <p className="text-[11px] text-slate-500 truncate">
                    {lang === 'ar' ? st.labelAr : st.labelEn}
                  </p>
                  <p className={`text-lg font-bold font-mono tabular-nums ${st.textClass}`}>
                    {count}
                  </p>
                </button>
              );
            })}

            <div className="p-2.5 rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50/60 dark:bg-teal-950/30">
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                {t('الحضور / المكتمل', 'Att / Completed')}
              </p>
              <p className="text-lg font-bold font-mono tabular-nums text-teal-800 dark:text-teal-300">
                {metrics.attendancePercentOverCompleted}%
              </p>
              <p className="text-[10px] font-mono text-slate-500">
                {metrics.present}/{metrics.completedCount} ({t('المقام', 'Denom')}: {metrics.completedCount})
              </p>
            </div>
          </div>

          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {t(
              `ملاحظة الدقة: حالة "لم يتم التحضير" (${metrics.notRecorded}) لا تتحول تلقائياً إلى غياب، وتُحسب نسبة الحضور (${metrics.attendancePercentOverCompleted}%) على أساس السجلات المكتملة فقط (المقام = ${metrics.total} − ${metrics.notRecorded} = ${metrics.completedCount}).`,
              `Integrity Rule: NOT_RECORDED (${metrics.notRecorded}) is never auto-converted to ABSENT. Attendance % is computed strictly over completed records (denominator = ${metrics.total} - ${metrics.notRecorded} = ${metrics.completedCount}).`
            )}
          </p>

          {/* Search & Bulk Actions */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-2.5 no-print">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute start-3 top-2.5" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t('بحث فوري بالاسم أو الرقم الوظيفي...', 'Instant search by name or code...')}
                  className="w-full ps-8 pe-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                {canEditRows && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        const res = syncSessionPersonnelFromEmployees(activeSession.id);
                        setFeedback({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
                      }}
                      className="px-3 py-1.5 rounded-lg border border-teal-300 dark:border-teal-800 text-teal-800 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/30 font-semibold inline-flex items-center gap-1"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      {t('مزامنة مع قاعدة الأفراد', 'Sync Employees DB')}
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveDraft}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold inline-flex items-center gap-1"
                    >
                      <Save className="w-3.5 h-3.5 text-teal-700" />
                      {t('حفظ مؤقت', 'Save Draft')}
                    </button>
                    {isDraftOrRejected && canDeleteSession && (
                      <button
                        type="button"
                        onClick={() => setDeleteDraftSessionConfirm(true)}
                        className="px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 font-semibold inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        {t('حذف المسودة', 'Delete Draft')}
                      </button>
                    )}
                    {isDraftOrRejected && (
                      <button
                        type="button"
                        onClick={handleSubmitSheet}
                        className="px-3.5 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-800 text-white font-semibold inline-flex items-center gap-1"
                      >
                        <Send className="w-3.5 h-3.5" />
                        {t('إرسال للمراجعة والتحقق', 'Submit for Review')}
                      </button>
                    )}
                  </>
                )}

                {canApprove &&
                  activeSession.workflowStatus !== 'APPROVED' &&
                  activeSession.workflowStatus !== 'CLOSED' && (
                    <button
                      type="button"
                      onClick={async () => {
                        const ok = await requestBiometricStepUp({
                          action: 'rollcall_approve',
                          titleAr: 'اعتماد كشف التحضير اليومي',
                          titleEn: 'Approve Daily Roll-Call Sheet',
                          descriptionAr:
                            'يتطلب اعتماد كشف التحضير اليومي التحقق الإضافي ببصمة الجهاز.',
                          descriptionEn:
                            'Approving a daily roll-call sheet requires device biometric step-up verification.',
                        });
                        if (!ok) {
                          setFeedback({
                            ok: false,
                            text: t('تم إلغاء الاعتماد لعدم اكتمال التحقق البيومتري.', 'Approval cancelled without biometric verification.'),
                          });
                          return;
                        }
                        const res = approveRollCallSession(activeSession.id);
                        setFeedback({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
                      }}
                      className="px-3.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold inline-flex items-center gap-1"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {t('اعتماد الكشف', 'Approve Sheet')}
                    </button>
                  )}

                {canApprove && activeSession.workflowStatus === 'APPROVED' && (
                  <button
                    type="button"
                    onClick={() => {
                      const res = closeRollCallSession(activeSession.id);
                      setFeedback({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
                    }}
                    className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white font-semibold inline-flex items-center gap-1"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    {t('إغلاق نهائي', 'Close & Lock')}
                  </button>
                )}
              </div>
            </div>

            {canEditRows && selectedEmpIds.length > 0 && (
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-teal-700 dark:text-teal-400">
                  {t(`تطبيق جماعي على ${selectedEmpIds.length} فرد:`, `Bulk update ${selectedEmpIds.length}:`)}
                </span>
                <select
                  value={bulkStatus}
                  onChange={(e) => setBulkStatus(e.target.value as RollCallStatus)}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {ROLLCALL_STATUS_LIST.map((st) => (
                    <option key={st.code} value={st.code}>
                      {lang === 'ar' ? st.labelAr : st.labelEn}
                    </option>
                  ))}
                </select>
                <input
                  value={bulkNote}
                  onChange={(e) => setBulkNote(e.target.value)}
                  placeholder={t('ملاحظة جماعية اختيارية...', 'Optional bulk note...')}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <button
                  type="button"
                  onClick={handleBulkApply}
                  className="px-3 py-1 rounded-lg bg-teal-700 text-white font-semibold"
                >
                  {t('تطبيق وحفظ', 'Apply & Save')}
                </button>
                {canDeleteEmployees && isDraftOrRejected && (
                  <button
                    type="button"
                    onClick={() => setBulkDeleteConfirmOpen(true)}
                    className="px-3 py-1 rounded-lg bg-red-700 hover:bg-red-800 text-white font-semibold inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {t(`حذف المحدد من القاعدة (${selectedEmpIds.length})`, `Delete Selected (${selectedEmpIds.length})`)}
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Records Table */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500">
                <tr>
                  {canEditRows && (
                    <th className="py-2.5 px-3 text-center w-9 no-print">
                      <input
                        type="checkbox"
                        checked={
                          filteredRecords.length > 0 &&
                          filteredRecords.every((r) => selectedEmpIds.includes(r.employeeId))
                        }
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedEmpIds(filteredRecords.map((r) => r.employeeId));
                          } else {
                            setSelectedEmpIds([]);
                          }
                        }}
                      />
                    </th>
                  )}
                  <th className="py-2.5 px-3 text-start">{t('الرقم الوظيفي', 'Code')}</th>
                  <th className="py-2.5 px-3 text-start">{t('الفرد / الموظف', 'Personnel')}</th>
                  <th className="py-2.5 px-3 text-start">{t('الحالة', 'Status')}</th>
                  <th className="py-2.5 px-3 text-start">{t('سبب الغياب / العذر', 'Reason')}</th>
                  <th className="py-2.5 px-3 text-start">{t('ملاحظات إدارية', 'Admin Notes')}</th>
                  <th className="py-2.5 px-3 text-start">{t('التفاصيل الطبية', 'Medical Detail')}</th>
                  <th className="py-2.5 px-3 text-start">{t('المسجّل / الوقت', 'Recorder')}</th>
                  {showManageColumn && (
                    <th className="py-2.5 px-3 text-center no-print">{t('إدارة الفرد', 'Personnel')}</th>
                  )}
                  {isLocked && canOverride && (
                    <th className="py-2.5 px-3 text-end no-print">{t('تصحيح استثنائي', 'Override')}</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredRecords.map((rec) => {
                  const d = draftEdits[rec.employeeId] || {
                    status: rec.status,
                    absenceReasonId: rec.absenceReasonId,
                    notes: rec.notes || '',
                    medicalNotes: rec.medicalNotes || '',
                  };
                  const dept = db.departments.find((dp) => dp.id === rec.departmentId);
                  const stMeta = ROLLCALL_STATUS_LIST.find((s) => s.code === d.status);
                  const empInfo = resolveRollCallPersonnel(rec, db.employees);

                  return (
                    <tr key={rec.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      {canEditRows && (
                        <td className="py-2 px-3 text-center no-print">
                          <input
                            type="checkbox"
                            checked={selectedEmpIds.includes(rec.employeeId)}
                            onChange={() =>
                              setSelectedEmpIds((prev) =>
                                prev.includes(rec.employeeId)
                                  ? prev.filter((id) => id !== rec.employeeId)
                                  : [...prev, rec.employeeId]
                              )
                            }
                          />
                        </td>
                      )}
                      <td className="py-2 px-3 font-mono font-semibold whitespace-nowrap">
                        {empInfo.employeeNumber}
                      </td>
                      <td className="py-2 px-3 min-w-[160px]">
                        <p className="font-semibold text-slate-900 dark:text-white">
                          {lang === 'ar' ? empInfo.fullNameAr : empInfo.fullNameEn}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {dept ? (lang === 'ar' ? dept.nameAr : dept.nameEn) : ''}
                        </p>
                      </td>
                      <td className="py-2 px-3">
                        {canEditRows ? (
                          <select
                            value={d.status}
                            onChange={(e) =>
                              setDraftEdits((prev) => ({
                                ...prev,
                                [rec.employeeId]: {
                                  ...d,
                                  status: e.target.value as RollCallStatus,
                                },
                              }))
                            }
                            className={`px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-semibold ${stMeta?.textClass || ''}`}
                          >
                            {ROLLCALL_STATUS_LIST.map((st) => (
                              <option key={st.code} value={st.code}>
                                {lang === 'ar' ? st.labelAr : st.labelEn}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className={`font-semibold ${stMeta?.textClass || ''}`}>
                            {getRollCallStatusLabel(d.status, lang)}
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3">
                        {canEditRows && d.status !== 'PRESENT' && d.status !== 'NOT_RECORDED' ? (
                          <select
                            value={d.absenceReasonId || ''}
                            onChange={(e) =>
                              setDraftEdits((prev) => ({
                                ...prev,
                                [rec.employeeId]: {
                                  ...d,
                                  absenceReasonId: e.target.value || undefined,
                                },
                              }))
                            }
                            className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 max-w-[160px]"
                          >
                            <option value="">{t('— اختياري —', '— Optional —')}</option>
                            {(db.absenceReasons || [])
                              .filter((ar) => ar.isActive)
                              .map((ar) => (
                                <option key={ar.id} value={ar.id}>
                                  {lang === 'ar' ? ar.nameAr : ar.nameEn}
                                </option>
                              ))}
                          </select>
                        ) : (
                          <span className="text-slate-500">
                            {rec.absenceReasonId
                              ? (() => {
                                  const ar = (db.absenceReasons || []).find(
                                    (x) => x.id === rec.absenceReasonId
                                  );
                                  return ar ? (lang === 'ar' ? ar.nameAr : ar.nameEn) : '—';
                                })()
                              : '—'}
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3 min-w-[150px]">
                        {canEditRows ? (
                          <input
                            value={d.notes || ''}
                            onChange={(e) =>
                              setDraftEdits((prev) => ({
                                ...prev,
                                [rec.employeeId]: { ...d, notes: e.target.value },
                              }))
                            }
                            placeholder={t('ملاحظة إدارية...', 'Admin note...')}
                            className="w-full px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                          />
                        ) : (
                          <span className="text-slate-600 dark:text-slate-300">
                            {rec.notes || '—'}
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3 min-w-[140px]">
                        {d.status === 'SICK' ? (
                          medicalAllowed ? (
                            canEditRows ? (
                              <input
                                value={d.medicalNotes || ''}
                                onChange={(e) =>
                                  setDraftEdits((prev) => ({
                                    ...prev,
                                    [rec.employeeId]: { ...d, medicalNotes: e.target.value },
                                  }))
                                }
                                placeholder={t('تشخيص/ملاحظة طبية سرية', 'Confidential medical note')}
                                className="w-full px-2 py-1 rounded border border-rose-200 dark:border-rose-900 bg-white dark:bg-slate-950"
                              />
                            ) : (
                              <span className="text-rose-700 dark:text-rose-300 inline-flex items-center gap-1">
                                <Stethoscope className="w-3.5 h-3.5 shrink-0" />
                                {rec.medicalNotes || t('بدون تفاصيل', 'No detail')}
                              </span>
                            )
                          ) : (
                            <span className="text-slate-400 italic inline-flex items-center gap-1">
                              <Lock className="w-3 h-3" />
                              {t('مقيد طبياً (سري)', 'Medical Restricted')}
                            </span>
                          )
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-[11px] text-slate-500 whitespace-nowrap">
                        <p>{rec.recordedByName || '—'}</p>
                        {rec.recordedAt && (
                          <p className="font-mono text-[10px]">{rec.recordedAt.slice(11, 16)}</p>
                        )}
                      </td>
                      {showManageColumn && (
                        <td className="py-2 px-3 text-center no-print">
                          <div className="inline-flex items-center gap-1">
                            {canEditEmployees && (
                              <button
                                type="button"
                                title={t('تعديل بيانات الفرد', 'Edit Personnel')}
                                onClick={() => {
                                  const empObj = db.employees.find((e) => e.id === rec.employeeId);
                                  if (!empObj) {
                                    setFeedback({
                                      ok: false,
                                      text: t('ملف الفرد غير موجود في قاعدة البيانات الحالية.', 'Employee record not found in central DB.'),
                                    });
                                    return;
                                  }
                                  setEditingEmployee(empObj);
                                  setEmpFormOpen(true);
                                }}
                                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {(canDeleteEmployees || (canDeleteSession && isDraftOrRejected)) && (
                              <button
                                type="button"
                                title={t('حذف من الكشف أو القاعدة', 'Remove from Sheet or DB')}
                                onClick={() => setDeleteTargetRec(rec)}
                                className="p-1.5 rounded-lg border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                      {isLocked && canOverride && (
                        <td className="py-2 px-3 text-end no-print">
                          <button
                            type="button"
                            onClick={() => {
                              setOverrideTarget(rec);
                              setOverrideStatus(rec.status);
                              setOverrideNotes(rec.notes || '');
                              setOverrideMedNotes(rec.medicalNotes || '');
                              setOverrideReason('');
                            }}
                            className="px-2.5 py-1 rounded-lg border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30 font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            <ShieldAlert className="w-3.5 h-3.5" />
                            {t('تصحيح استثنائي', 'Override')}
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Exceptional Override Modal */}
      {overrideTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setOverrideTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4" />
                {t('تصحيح استثنائي موثق بعد الإغلاق', 'Documented Post-Close Override')}
              </h3>
              <button type="button" onClick={() => setOverrideTarget(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleExceptionalSubmit} className="p-5 space-y-3 text-xs">
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                {(() => {
                  const empInfo = resolveRollCallPersonnel(overrideTarget, db.employees);
                  return (
                    <p className="font-bold">
                      {empInfo.employeeNumber} ·{' '}
                      {lang === 'ar' ? empInfo.fullNameAr : empInfo.fullNameEn}
                    </p>
                  );
                })()}
                <p className="text-[11px] text-slate-500">
                  {t('الحالة السابقة:', 'Previous Status:')}{' '}
                  <strong>{getRollCallStatusLabel(overrideTarget.status, lang)}</strong>
                </p>
              </div>
              <div>
                <label className="block font-medium mb-1">{t('الحالة الجديدة', 'New Status')}</label>
                <select
                  value={overrideStatus}
                  onChange={(e) => setOverrideStatus(e.target.value as RollCallStatus)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {ROLLCALL_STATUS_LIST.map((st) => (
                    <option key={st.code} value={st.code}>
                      {lang === 'ar' ? st.labelAr : st.labelEn}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">{t('ملاحظات إدارية', 'Administrative Notes')}</label>
                <input
                  value={overrideNotes}
                  onChange={(e) => setOverrideNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              {overrideStatus === 'SICK' && medicalAllowed && (
                <div>
                  <label className="block font-medium mb-1">{t('تفاصيل طبية سرية', 'Confidential Medical Note')}</label>
                  <input
                    value={overrideMedNotes}
                    onChange={(e) => setOverrideMedNotes(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              )}
              <div>
                <label className="block font-medium mb-1 text-red-700 dark:text-red-400">
                  {t('مبرر التعديل الاستثنائي (إلزامي للتدقيق)', 'Mandatory Audit Reason')}
                </label>
                <textarea
                  required
                  minLength={4}
                  rows={2}
                  value={overrideReason}
                  onChange={(e) => setOverrideReason(e.target.value)}
                  placeholder={t('اذكر السبب الرسمي ورقم التوجيه الإداري...', 'Document official correction reason...')}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setOverrideTarget(null)}
                  className="px-4 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700"
                >
                  {t('إلغاء', 'Cancel')}
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white font-semibold"
                >
                  {t('تنفيذ وتوثيق التعديل', 'Execute & Audit Override')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Supervisor Add/Edit Employee Modal */}
      <RollCallEmployeeFormModal
        open={empFormOpen}
        editingEmployee={editingEmployee}
        defaultSiteId={selectedSiteId}
        defaultDepartmentId={activeSession?.departmentId}
        onClose={() => {
          setEmpFormOpen(false);
          setEditingEmployee(null);
        }}
        onSuccess={(msg) => setFeedback({ ok: true, text: msg })}
      />

      {/* Supervisor Excel Import Modal */}
      <RollCallExcelImportModal
        open={importModalOpen}
        targetSiteId={selectedSiteId}
        targetSessionId={activeSession?.id}
        onClose={() => setImportModalOpen(false)}
        onSuccess={(msg) => setFeedback({ ok: true, text: msg })}
      />

      {/* Delete Individual Record / Employee Modal */}
      {deleteTargetRec && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
          onClick={() => setDeleteTargetRec(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 text-xs"
          >
            <h3 className="text-sm font-bold text-red-700 dark:text-red-400 flex items-center gap-2">
              <Trash2 className="w-4 h-4" />
              {t('خيارات الحذف للفرد', 'Personnel Removal Options')}
            </h3>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
              {(() => {
                const empInfo = resolveRollCallPersonnel(deleteTargetRec, db.employees);
                return (
                  <>
                    <p className="font-bold">
                      {lang === 'ar' ? empInfo.fullNameAr : empInfo.fullNameEn}
                    </p>
                    <p className="font-mono text-[11px] text-slate-500">{empInfo.employeeNumber}</p>
                  </>
                );
              })()}
            </div>
            <div className="space-y-2">
              {activeSession && isDraftOrRejected && (
                <button
                  type="button"
                  onClick={() => {
                    const res = removeRecordFromDraftSession(
                      activeSession.id,
                      deleteTargetRec.employeeId
                    );
                    setFeedback({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
                    setDeleteTargetRec(null);
                  }}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 font-semibold text-start hover:opacity-90"
                >
                  {t(
                    '1. إزالة من مسودة كشف التحضير الحالي فقط (يبقى في قاعدة الموظفين)',
                    '1. Remove from this Draft Roll-Call Sheet Only (Keep in DB)'
                  )}
                </button>
              )}
              {canDeleteEmployees && (
                <button
                  type="button"
                  onClick={() => {
                    const res = deleteEmployees([deleteTargetRec.employeeId]);
                    setFeedback({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
                    setDeleteTargetRec(null);
                  }}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-red-700 hover:bg-red-800 text-white font-semibold text-start"
                >
                  {t(
                    '2. حذف نهائي من قاعدة بيانات الموظفين والأفراد وكشوف التحضير المفتوحة',
                    '2. Delete Permanently from Personnel DB & Open Sheets'
                  )}
                </button>
              )}
            </div>
            <div className="flex justify-end pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setDeleteTargetRec(null)}
                className="px-4 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700"
              >
                {t('إلغاء', 'Cancel')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Delete Employees Confirmation Modal */}
      {bulkDeleteConfirmOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
          onClick={() => setBulkDeleteConfirmOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 text-xs"
          >
            <h3 className="text-sm font-bold text-red-700 dark:text-red-400 flex items-center gap-2">
              <Trash2 className="w-4 h-4" />
              {t('تأكيد الحذف الجماعي من قاعدة الأفراد', 'Confirm Bulk Personnel Deletion')}
            </h3>
            <p className="text-slate-600 dark:text-slate-300">
              {t(
                `سيتم حذف (${selectedEmpIds.length}) فرداً محدداً من قاعدة بيانات الموظفين والأفراد وإزالتهم من الكشوف المفتوحة (مع بقاء الكشوف التاريخية المعتمدة محفوظة).`,
                `This will permanently delete (${selectedEmpIds.length}) selected personnel from the database and open roll-call sheets.`
              )}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setBulkDeleteConfirmOpen(false)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700"
              >
                {t('إلغاء', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={() => {
                  const res = deleteEmployees(selectedEmpIds);
                  setFeedback({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
                  setSelectedEmpIds([]);
                  setBulkDeleteConfirmOpen(false);
                }}
                className="px-4 py-1.5 rounded-lg bg-red-700 hover:bg-red-800 text-white font-semibold"
              >
                {t('تأكيد الحذف الجماعي', 'Confirm Bulk Delete')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Active Draft Session Confirmation Modal */}
      {deleteDraftSessionConfirm && activeSession && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
          onClick={() => setDeleteDraftSessionConfirm(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 text-xs"
          >
            <h3 className="text-sm font-bold text-red-700 dark:text-red-400 flex items-center gap-2">
              <Trash2 className="w-4 h-4" />
              {t('تأكيد حذف مسودة كشف التحضير', 'Confirm Delete Draft Sheet')}
            </h3>
            <p className="text-slate-600 dark:text-slate-300">
              {t(
                `هل تريد حذف مسودة كشف ${sched.labelAr} ليوم ${activeSession.attendanceDate}؟`,
                `Delete draft ${sched.labelEn} sheet for ${activeSession.attendanceDate}?`
              )}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteDraftSessionConfirm(false)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700"
              >
                {t('إلغاء', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={() => {
                  const res = deleteRollCallSession(activeSession.id);
                  setFeedback({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
                  setDeleteDraftSessionConfirm(false);
                }}
                className="px-4 py-1.5 rounded-lg bg-red-700 hover:bg-red-800 text-white font-semibold"
              >
                {t('حذف المسودة', 'Delete Draft')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 3. REVIEW, APPROVAL & CLOSE CONSOLE
// ============================================================================
export const RollCallReviewView: React.FC = () => {
  const { t, lang } = useI18n();
  const {
    db,
    currentUser,
    currentEmployee,
    startReviewRollCallSession,
    approveRollCallSession,
    rejectRollCallSession,
    closeRollCallSession,
    requestBiometricStepUp,
  } = useHrms();

  const isEmployeeOnly = isRegularEmployeeRole(currentUser?.roleCode);
  const sessions = useMemo(
    () =>
      [...filterRollCallSessionsForActor(db.rollCallSessions || [], currentUser, currentEmployee)].sort(
        (a, b) => b.updatedAt.localeCompare(a.updatedAt)
      ),
    [db.rollCallSessions, currentUser, currentEmployee]
  );

  const [selectedSessionId, setSelectedSessionId] = useState<string>(sessions[0]?.id || '');
  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  if (isEmployeeOnly) {
    return (
      <div className="p-6 rounded-xl border border-red-200 dark:border-red-900 bg-red-50/70 dark:bg-red-950/30 text-xs text-red-800 dark:text-red-200 flex items-center gap-3">
        <Lock className="w-5 h-5 shrink-0" />
        <p className="font-bold">
          {t('مراجعة واعتماد كشوف التحضير مقتصرة على المشرفين والقيادة فقط.', 'Roll-call review is restricted to authorized supervisors and leadership.')}
        </p>
      </div>
    );
  }

  const activeSession = sessions.find((s) => s.id === selectedSessionId) || sessions[0] || null;
  const activeRecords = useMemo(
    () =>
      activeSession
        ? (db.rollCallRecords || []).filter((r) => r.sessionId === activeSession.id)
        : [],
    [db.rollCallRecords, activeSession]
  );
  const metrics = useMemo(() => calculateRollCallMetrics(activeRecords), [activeRecords]);
  const approvalCheck = useMemo(() => validateSessionApproval(activeRecords), [activeRecords]);
  const canReview = canReviewRollCall(currentUser?.roleCode);
  const canApprove = canApproveOrCloseRollCall(currentUser?.roleCode);
  const medicalAllowed = canViewMedicalNotes(currentUser?.roleCode);

  const handleReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSession) return;
    const ok = await requestBiometricStepUp({
      action: 'rollcall_approve',
      titleAr: 'رفض وإعادة كشف التحضير للمراجعة',
      titleEn: 'Reject & Return Roll-Call Sheet',
      descriptionAr: 'يرجى التحقق ببصمة الجهاز لتأكيد رفض كشف التحضير وإعادته.',
      descriptionEn: 'Verify device biometric to confirm rejecting this roll-call sheet.',
    });
    if (!ok) {
      setFeedback({
        ok: false,
        text: t('تم إلغاء الرفض لعدم اكتمال التحقق البيومتري.', 'Rejection cancelled without biometric verification.'),
      });
      return;
    }
    const res = rejectRollCallSession(activeSession.id, rejectReason);
    setFeedback({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
    if (res.ok) {
      setRejectModalOpen(false);
      setRejectReason('');
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          {t('مراجعة واعتماد وإغلاق كشوف التحضير', 'Roll-Call Review, Approval & Closure')}
        </h2>
        <p className="text-xs text-slate-500">
          {t(
            'دورة الاعتماد الإداري: DRAFT ← SUBMITTED ← UNDER_REVIEW ← APPROVED / REJECTED ← CLOSED. لا يقبل الاعتماد عند وجود سجلات لم تُحضَّر.',
            'Workflow: DRAFT -> SUBMITTED -> UNDER_REVIEW -> APPROVED / REJECTED -> CLOSED. Incomplete sheets are blocked from approval.'
          )}
        </p>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-lg border text-xs flex items-center justify-between ${
            feedback.ok
              ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              : 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-800 text-red-800 dark:text-red-200'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Queue List */}
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 max-h-[600px] overflow-y-auto no-print">
          {sessions.map((sess) => {
            const site = db.workLocations.find((w) => w.id === sess.siteId);
            const sched = getPeriodSchedule(sess.period, db.settings.periodSchedules);
            const wf = WORKFLOW_STATUS_LABELS[sess.workflowStatus];
            const selected = activeSession?.id === sess.id;
            return (
              <button
                key={sess.id}
                type="button"
                onClick={() => setSelectedSessionId(sess.id)}
                className={`w-full text-start p-3 space-y-1 transition-colors ${
                  selected ? 'bg-teal-50/70 dark:bg-teal-950/30' : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                    {lang === 'ar' ? sched.labelAr : sched.labelEn}
                  </span>
                  <span className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${wf.colorClass}`}>
                    {lang === 'ar' ? wf.ar : wf.en}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 truncate">
                  {site ? (lang === 'ar' ? site.nameAr : site.nameEn) : sess.siteId} ·{' '}
                  <span className="font-mono">{sess.attendanceDate}</span>
                </p>
              </button>
            );
          })}
        </div>

        {/* Active Sheet Inspector */}
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-4">
          {!activeSession ? (
            <p className="text-xs text-slate-500 text-center py-8">
              {t('اختر جلسة من القائمة للمراجعة.', 'Select a session to review.')}
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {getPeriodSchedule(activeSession.period, db.settings.periodSchedules).labelAr} ·{' '}
                    {activeSession.attendanceDate}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {t('المسؤول:', 'Officer:')} {activeSession.officerName} ·{' '}
                    {t('نسبة الحضور (من المكتمل):', 'Present / Completed:')}{' '}
                    <strong className="font-mono text-emerald-700 dark:text-emerald-400">
                      {metrics.present}/{metrics.completedCount} ({metrics.attendancePercentOverCompleted}%)
                    </strong>
                  </p>
                </div>

                <div className="flex flex-wrap gap-2 text-xs no-print">
                  {canReview && activeSession.workflowStatus === 'SUBMITTED' && (
                    <button
                      type="button"
                      onClick={() => {
                        const res = startReviewRollCallSession(activeSession.id);
                        setFeedback({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
                      }}
                      className="px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300 font-semibold"
                    >
                      {t('بدء المراجعة', 'Start Review')}
                    </button>
                  )}
                  {canReview &&
                    activeSession.workflowStatus !== 'CLOSED' &&
                    activeSession.workflowStatus !== 'APPROVED' && (
                      <button
                        type="button"
                        onClick={() => setRejectModalOpen(true)}
                        className="px-3 py-1.5 rounded-lg border border-red-300 dark:border-red-800 text-red-700 dark:text-red-400 font-semibold inline-flex items-center gap-1"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        {t('رفض وإعادة', 'Reject')}
                      </button>
                    )}
                  {canApprove &&
                    activeSession.workflowStatus !== 'APPROVED' &&
                    activeSession.workflowStatus !== 'CLOSED' && (
                      <button
                        type="button"
                        disabled={!approvalCheck.ok}
                        onClick={async () => {
                          const ok = await requestBiometricStepUp({
                            action: 'rollcall_approve',
                            titleAr: 'اعتماد كشف التحضير للمعسكر',
                            titleEn: 'Approve Roll-Call Sheet',
                            descriptionAr:
                              'يرجى تأكيد الهوية ببصمة الجهاز لاعتماد كشف التحضير النهائي.',
                            descriptionEn:
                              'Verify your device biometric to approve this roll-call sheet.',
                          });
                          if (!ok) {
                            setFeedback({
                              ok: false,
                              text: t('لم يكتمل التحقق البيومتري لاعتماد الكشف.', 'Biometric step-up verification required for approval.'),
                            });
                            return;
                          }
                          const res = approveRollCallSession(activeSession.id);
                          setFeedback({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
                        }}
                        className="px-3.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold inline-flex items-center gap-1 disabled:opacity-40"
                      >
                        <FileCheck2 className="w-3.5 h-3.5" />
                        {t('اعتماد الكشف', 'Approve')}
                      </button>
                    )}
                  {canApprove && activeSession.workflowStatus === 'APPROVED' && (
                    <button
                      type="button"
                      onClick={() => {
                        const res = closeRollCallSession(activeSession.id);
                        setFeedback({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
                      }}
                      className="px-3.5 py-1.5 rounded-lg bg-slate-900 dark:bg-teal-700 text-white font-semibold inline-flex items-center gap-1"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      {t('إغلاق وتأمين', 'Close & Lock')}
                    </button>
                  )}
                </div>
              </div>

              {!approvalCheck.ok && activeSession.workflowStatus !== 'CLOSED' && (
                <div className="p-3 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>
                    {t(
                      `لا يمكن اعتماد الكشف: يوجد ${approvalCheck.incompleteCount} سجلات بحالة "لم يتم التحضير" (لا تُحوّل تلقائياً إلى غياب).`,
                      `Approval blocked: ${approvalCheck.incompleteCount} record(s) still NOT_RECORDED.`
                    )}
                  </span>
                </div>
              )}

              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500">
                    <tr>
                      <th className="py-2 px-2.5 text-start">{t('الرقم', 'Code')}</th>
                      <th className="py-2 px-2.5 text-start">{t('الاسم', 'Name')}</th>
                      <th className="py-2 px-2.5 text-start">{t('الحالة', 'Status')}</th>
                      <th className="py-2 px-2.5 text-start">{t('ملاحظات', 'Notes')}</th>
                      <th className="py-2 px-2.5 text-start">{t('طبي', 'Medical')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {activeRecords.map((r) => {
                      const empInfo = resolveRollCallPersonnel(r, db.employees);
                      return (
                        <tr key={r.id}>
                          <td className="py-2 px-2.5 font-mono">{empInfo.employeeNumber}</td>
                          <td className="py-2 px-2.5 font-medium">
                            {lang === 'ar' ? empInfo.fullNameAr : empInfo.fullNameEn}
                          </td>
                          <td className="py-2 px-2.5 font-semibold">
                            {getRollCallStatusLabel(r.status, lang)}
                          </td>
                        <td className="py-2 px-2.5 text-slate-500">{r.notes || '—'}</td>
                        <td className="py-2 px-2.5 text-slate-500">
                          {r.status === 'SICK'
                            ? medicalAllowed
                              ? r.medicalNotes || '—'
                              : t('مقيد', 'Restricted')
                            : '—'}
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Reject Reason Modal */}
      {rejectModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
          onClick={() => setRejectModalOpen(false)}
        >
          <form
            onSubmit={handleReject}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs"
          >
            <h3 className="text-sm font-bold text-red-700 dark:text-red-400">
              {t('رفض وإعادة كشف التحضير', 'Reject & Return Roll-Call Sheet')}
            </h3>
            <textarea
              required
              minLength={3}
              rows={3}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder={t('اذكر سبب الرفض ليتم إشعار مسؤول التحضير وتعديله...', 'Specify rejection reason...')}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectModalOpen(false)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700"
              >
                {t('إلغاء', 'Cancel')}
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-red-700 text-white font-semibold"
              >
                {t('تأكيد الرفض', 'Confirm Rejection')}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 4. HISTORICAL LOGS & REVISION TRAIL
// ============================================================================
export const RollCallHistoryView: React.FC = () => {
  const { t, lang } = useI18n();
  const { db, currentUser, currentEmployee } = useHrms();
  const isEmployeeOnly = isRegularEmployeeRole(currentUser?.roleCode);
  const [search, setSearch] = useState('');
  const [onlyModified, setOnlyModified] = useState(false);

  const medicalAllowed = canViewMedicalNotes(currentUser?.roleCode);
  const allowedEmpIds = useMemo(
    () =>
      getAllowedEmployeeIdSet({
        employees: db.employees,
        actor: currentUser,
        actorEmployee: currentEmployee,
        roles: db.roles,
        overrides: db.userPermissionOverrides,
      }),
    [db.employees, currentUser, currentEmployee, db.roles, db.userPermissionOverrides]
  );
  const scopedRecords = useMemo(
    () => filterRollCallRecordsForActor(db.rollCallRecords || [], allowedEmpIds, currentUser),
    [db.rollCallRecords, allowedEmpIds, currentUser]
  );

  const records = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedRecords
      .filter((r) => {
        if (onlyModified && (!r.revisions || r.revisions.length === 0)) return false;
        if (!q) return true;
        const empInfo = resolveRollCallPersonnel(r, db.employees);
        return (
          empInfo.employeeNumber.toLowerCase().includes(q) ||
          empInfo.fullNameAr.toLowerCase().includes(q) ||
          empInfo.fullNameEn.toLowerCase().includes(q) ||
          r.attendanceDate.includes(q)
        );
      })
      .sort((a, b) => b.attendanceDate.localeCompare(a.attendanceDate));
  }, [scopedRecords, db.employees, search, onlyModified]);

  if (isEmployeeOnly) {
    return (
      <div className="p-6 rounded-xl border border-red-200 dark:border-red-900 bg-red-50/70 dark:bg-red-950/30 text-xs text-red-800 dark:text-red-200 flex items-center gap-3">
        <Lock className="w-5 h-5 shrink-0" />
        <p className="font-bold">
          {t('السجل التاريخي للتحضير الجماعي محظور على حساب الموظف العادي.', 'Historical group roll-call audit is restricted for regular employees.')}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <History className="w-4 h-4 text-teal-700" />
            {t('السجل التاريخي للتحضير وتوثيق التعديلات', 'Roll-Call History & Revision Audit')}
          </h2>
          <p className="text-xs text-slate-500">
            {t(
              'عرض كافة سجلات التحضير التاريخية بما في ذلك الأفراد الموقوفة حساباتهم، مع القيمة القديمة والجديدة لكل تعديل.',
              'Historical attendance trail preserved even for disabled accounts, showing before/after revision diffs.'
            )}
          </p>
        </div>

        <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
          <input
            type="checkbox"
            checked={onlyModified}
            onChange={(e) => setOnlyModified(e.target.checked)}
          />
          <span>{t('عرض السجلات المعدلة استثنائياً / المحدّثة فقط', 'Modified Records Only')}</span>
        </label>
      </div>

      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-slate-400 absolute start-3 top-2.5" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('بحث بالرقم الوظيفي، الاسم، أو التاريخ...', 'Search by code, name, or date...')}
          className="w-full ps-9 pe-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
        />
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500">
            <tr>
              <th className="py-2.5 px-3 text-start">{t('التاريخ / الفترة', 'Date / Period')}</th>
              <th className="py-2.5 px-3 text-start">{t('الموقع', 'Site')}</th>
              <th className="py-2.5 px-3 text-start">{t('الفرد', 'Personnel')}</th>
              <th className="py-2.5 px-3 text-start">{t('الحالة المعتمدة', 'Status')}</th>
              <th className="py-2.5 px-3 text-start">{t('سجل التعديلات (قديم ← جديد)', 'Revisions (Old -> New)')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {records.slice(0, 120).map((r) => {
              const site = db.workLocations.find((w) => w.id === r.siteId);
              const sched = getPeriodSchedule(r.period, db.settings.periodSchedules);
              const empInfo = resolveRollCallPersonnel(r, db.employees);
              return (
                <tr key={r.id}>
                  <td className="py-2.5 px-3 font-mono whitespace-nowrap">
                    <p>{r.attendanceDate}</p>
                    <p className="text-[11px] text-slate-500">
                      {lang === 'ar' ? sched.labelAr : sched.labelEn}
                    </p>
                  </td>
                  <td className="py-2.5 px-3">
                    {site ? (lang === 'ar' ? site.nameAr : site.nameEn) : r.siteId}
                  </td>
                  <td className="py-2.5 px-3">
                    <p className="font-semibold">
                      {lang === 'ar' ? empInfo.fullNameAr : empInfo.fullNameEn}
                    </p>
                    <p className="font-mono text-[11px] text-slate-500">{empInfo.employeeNumber}</p>
                  </td>
                  <td className="py-2.5 px-3">
                    <p className="font-semibold">{getRollCallStatusLabel(r.status, lang)}</p>
                    {r.status === 'SICK' && r.medicalNotes && medicalAllowed && (
                      <p className="text-[11px] text-rose-600">{r.medicalNotes}</p>
                    )}
                    {r.notes && <p className="text-[11px] text-slate-500">{r.notes}</p>}
                  </td>
                  <td className="py-2.5 px-3 space-y-1">
                    {!r.revisions || r.revisions.length === 0 ? (
                      <span className="text-slate-400">{t('لا توجد تعديلات', 'No revisions')}</span>
                    ) : (
                      r.revisions.map((rev) => (
                        <div
                          key={rev.id}
                          className={`p-1.5 rounded border text-[11px] ${
                            rev.isExceptionalOverride
                              ? 'border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30'
                              : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40'
                          }`}
                        >
                          <p className="font-semibold">
                            {getRollCallStatusLabel(rev.oldStatus, lang)} →{' '}
                            {getRollCallStatusLabel(rev.newStatus, lang)}
                            {rev.isExceptionalOverride && (
                              <span className="ms-1.5 text-amber-700 dark:text-amber-400">
                                ({t('استثنائي', 'Override')})
                              </span>
                            )}
                          </p>
                          <p className="text-slate-500">
                            {rev.actorName} · {rev.changedAt.slice(0, 16).replace('T', ' ')} ·{' '}
                            {rev.reason}
                          </p>
                        </div>
                      ))
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
