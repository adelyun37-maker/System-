import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  Archive,
  Camera,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Fingerprint,
  KeyRound,
  MapPin,
  Pencil,
  Plus,
  Power,
  RotateCcw,
  Search,
  ShieldAlert,
  Smartphone,
  Trash2,
  UploadCloud,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { EmployeeAvatar } from '../components/EmployeeAvatar';
import { GoogleEarthMap } from '../components/GoogleEarthMap';
import { OrgStructureManager } from '../components/OrgStructureManager';
import { useI18n } from '../contexts/I18nContext';
import { uploadEmployeeProfilePhoto, validateProfilePhotoFile, mapFirebaseStorageError } from '../firebase/storage';
import { useHrms } from '../store/hrmsStore';
import { Employee, EmployeeStatus, RoleCode } from '../types/hrms';
import { downloadCsvWithBom } from '../utils/csvExport';
import {
  downloadEmployeesExcelTemplate,
  downloadXlsxWorkbook,
  parseEmployeesFromExcelFile,
  ParsedEmployeeImportResult,
} from '../utils/excelWorkbook';
import {
  canAccessEmployeeRecord,
  filterDepartmentsForActor,
  filterDevicesForActor,
  filterEmployeesForActor,
  filterRollCallRecordsForActor,
  filterSitesForActor,
  isRegularEmployeeRole,
} from '../utils/rbac';
import { getRollCallStatusLabel } from '../utils/rollCallEngine';

interface EmployeeFormState {
  employeeNumber: string;
  nationalId: string;
  fullNameAr: string;
  fullNameEn: string;
  rankAr: string;
  rankEn: string;
  phone: string;
  email: string;
  branchId: string;
  departmentId: string;
  unitId: string;
  jobTitleId: string;
  workLocationId: string;
  shiftId: string;
  baseSalary: number;
  housingAllowance: number;
  transportAllowance: number;
  fieldAllowance: number;
  status: EmployeeStatus;
  joinDate: string;
  administrativeNotes: string;
}

// 6. Employees View
export const EmployeesView: React.FC = () => {
  const { t, lang } = useI18n();
  const {
    db,
    currentUser,
    currentEmployee,
    hrCapabilities,
    firebaseSyncStats,
    isOnline,
    addEmployee,
    updateEmployee,
    deleteEmployees,
    restoreSoftDeletedRecord,
    uploadEmployeePhoto,
    removeEmployeePhoto,
    updateEmployeeStatus,
    createUserAccount,
    toggleUserActive,
    importEmployeesBulk,
    recordSecurityAudit,
    hasPermission,
    isBiometricStepUpUnlocked,
    requestBiometricStepUp,
  } = useHrms();
  const isEmployeeOnly = isRegularEmployeeRole(currentUser?.roleCode);
  const canView = hrCapabilities.canViewEmployees && !isEmployeeOnly;
  const canCreate = hrCapabilities.canCreateEmployee && !isEmployeeOnly;
  const canEdit = hrCapabilities.canEditEmployee && !isEmployeeOnly;
  const canDelete = hrCapabilities.canDeleteEmployee && !isEmployeeOnly;
  const canExport = hrCapabilities.canExportData && !isEmployeeOnly;
  const canSuspend = hrCapabilities.canSuspendAccount && !isEmployeeOnly;
  const canManageEmpNo = hrCapabilities.canManageEmpNumber && !isEmployeeOnly;
  const canManageRanks = hrCapabilities.canManageRanks && !isEmployeeOnly;
  const canViewSalary = hrCapabilities.canViewSalary && !isEmployeeOnly;
  const canCreateAccount = hasPermission('accounts', 'create') && !isEmployeeOnly;
  const canManageAccounts =
    (hrCapabilities.canSuspendAccount || hasPermission('accounts', 'edit')) && !isEmployeeOnly;

  const activeBranches = useMemo(() => db.branches.filter((b) => !b.isDeleted), [db.branches]);
  const activeUnits = useMemo(
    () => (db.administrativeUnits || []).filter((u) => !u.isDeleted),
    [db.administrativeUnits]
  );

  const scopedEmployees = useMemo(
    () =>
      filterEmployeesForActor({
        employees: db.employees,
        actor: currentUser,
        actorEmployee: currentEmployee,
        roles: db.roles,
        overrides: db.userPermissionOverrides,
        includeSelfForEmployee: false,
      }),
    [db.employees, currentUser, currentEmployee, db.roles, db.userPermissionOverrides]
  );

  const archivedEmployees = useMemo(
    () =>
      filterEmployeesForActor({
        employees: db.employees,
        actor: currentUser,
        actorEmployee: currentEmployee,
        roles: db.roles,
        overrides: db.userPermissionOverrides,
        includeSelfForEmployee: false,
        includeDeleted: true,
      }).filter((e) => e.isDeleted === true),
    [db.employees, currentUser, currentEmployee, db.roles, db.userPermissionOverrides]
  );

  const scopedAllowedIds = useMemo(
    () => new Set(scopedEmployees.map((e) => e.id)),
    [scopedEmployees]
  );

  const scopedDepartments = useMemo(
    () => filterDepartmentsForActor(db.departments, currentUser, currentEmployee),
    [db.departments, currentUser, currentEmployee]
  );

  const scopedWorkLocations = useMemo(
    () => filterSitesForActor(db.workLocations, currentUser, currentEmployee),
    [db.workLocations, currentUser, currentEmployee]
  );

  const createEmptyForm = (): EmployeeFormState => ({
    employeeNumber: '',
    nationalId: '',
    fullNameAr: '',
    fullNameEn: '',
    rankAr: 'جندي',
    rankEn: 'Private',
    phone: '+96650',
    email: '',
    branchId: scopedDepartments[0]?.branchId || activeBranches[0]?.id || 'br_hq',
    departmentId: scopedDepartments[0]?.id || '',
    unitId: activeUnits[0]?.id || '',
    jobTitleId: db.jobTitles[4]?.id || db.jobTitles[0]?.id || 'jt_field',
    workLocationId: scopedWorkLocations[0]?.id || '',
    shiftId: db.shifts[0]?.id || 'sh_morning',
    baseSalary: 8000,
    housingAllowance: 2000,
    transportAllowance: 700,
    fieldAllowance: 1500,
    status: 'active',
    joinDate: new Date().toISOString().slice(0, 10),
    administrativeNotes: '',
  });

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | EmployeeStatus>('all');
  const [departmentFilter, setDepartmentFilter] = useState<string>('all');
  const [showArchive, setShowArchive] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editingEmployeeId, setEditingEmployeeId] = useState<string | null>(null);
  const [viewingEmployeeId, setViewingEmployeeId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [deleteTargetIds, setDeleteTargetIds] = useState<string[] | null>(null);
  const [form, setForm] = useState<EmployeeFormState>(createEmptyForm);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importResult, setImportResult] = useState<ParsedEmployeeImportResult | null>(null);
  const [importFilename, setImportFilename] = useState('');
  const [importBusy, setImportBusy] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const excelInputRef = useRef<HTMLInputElement | null>(null);

  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [modalFeedback, setModalFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const [createLoginAccount, setCreateLoginAccount] = useState(false);
  const [accountUsername, setAccountUsername] = useState('');
  const [accountPassword, setAccountPassword] = useState('');
  const [showAccountPassword, setShowAccountPassword] = useState(false);
  const [accountRoleCode, setAccountRoleCode] = useState<RoleCode>('employee');
  const [accountMustChangePassword, setAccountMustChangePassword] = useState(true);

  useEffect(() => {
    return () => {
      if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    };
  }, [photoPreviewUrl]);

  useEffect(() => {
    const validSet = new Set(scopedEmployees.map((e) => e.id));
    setSelectedIds((prev) => prev.filter((id) => validSet.has(id)));
  }, [scopedEmployees]);

  const clearPendingPhoto = () => {
    if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    setPhotoFile(null);
    setPhotoPreviewUrl(null);
    setUploadProgress(null);
    if (photoInputRef.current) photoInputRef.current.value = '';
  };

  const currentEditingEmployee = editingEmployeeId
    ? scopedEmployees.find((e) => e.id === editingEmployeeId) || null
    : null;

  const viewingEmployee = useMemo(() => {
    if (!viewingEmployeeId) return null;
    const candidate = db.employees.find((e) => e.id === viewingEmployeeId) || null;
    if (
      !candidate ||
      !canAccessEmployeeRecord({
        actor: currentUser,
        actorEmployee: currentEmployee,
        targetEmployee: candidate,
        roles: db.roles,
        overrides: db.userPermissionOverrides,
      })
    ) {
      return null;
    }
    return candidate;
  }, [
    viewingEmployeeId,
    db.employees,
    currentUser,
    currentEmployee,
    db.roles,
    db.userPermissionOverrides,
  ]);

  const handleInspectEmployee = (emp: Employee) => {
    const allowed = canAccessEmployeeRecord({
      actor: currentUser,
      actorEmployee: currentEmployee,
      targetEmployee: emp,
      roles: db.roles,
      overrides: db.userPermissionOverrides,
    });
    if (!allowed) {
      recordSecurityAudit({
        action: 'ACCESS_EMPLOYEE_RECORD',
        entity: 'employees',
        entityId: emp.id,
        outcome: 'denied',
        detailsAr: `تم رفض محاولة عرض ملف الموظف (${emp.employeeNumber}) خارج نطاق الصلاحية`,
        detailsEn: `Denied attempt to inspect employee (${emp.employeeNumber}) outside authorized scope`,
      });
      setFeedback({
        ok: false,
        text: t('غير مصرح بعرض ملف هذا الموظف.', 'Unauthorized to inspect this employee record.'),
      });
      return;
    }
    recordSecurityAudit({
      action: 'VIEW_EMPLOYEE_PROFILE',
      entity: 'employees',
      entityId: emp.id,
      outcome: 'allowed',
      detailsAr: `استعراض ملف الموظف (${emp.employeeNumber})`,
      detailsEn: `Inspected employee profile (${emp.employeeNumber})`,
    });
    setViewingEmployeeId(emp.id);
  };

  const activeSuperAdminUsers = useMemo(
    () => db.users.filter((u) => u.roleCode === 'super_admin' && u.isActive && !u.isLocked),
    [db.users]
  );

  const getDeleteBlockReason = (emp: Employee): string | null => {
    if (currentEmployee && emp.id === currentEmployee.id) {
      return t(
        'لا يمكنك حذف ملفك الوظيفي النشط أثناء الجلسة الحالية',
        'Cannot delete your own active profile during the current session'
      );
    }
    const linkedActiveSuperAdmins = activeSuperAdminUsers.filter((u) => u.employeeId === emp.id);
    if (
      linkedActiveSuperAdmins.length > 0 &&
      activeSuperAdminUsers.length - linkedActiveSuperAdmins.length < 1
    ) {
      return t(
        'لا يمكن حذف آخر مدير نظام أعلى نشط في المنظومة',
        'Cannot delete the last active Super Administrator'
      );
    }
    return null;
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedEmployees.filter((e) => {
      if (statusFilter !== 'all' && e.status !== statusFilter) return false;
      if (departmentFilter !== 'all' && e.departmentId !== departmentFilter) return false;
      if (!q) return true;
      return (
        e.employeeNumber.toLowerCase().includes(q) ||
        e.fullNameAr.toLowerCase().includes(q) ||
        e.fullNameEn.toLowerCase().includes(q) ||
        e.rankAr.toLowerCase().includes(q) ||
        e.rankEn.toLowerCase().includes(q) ||
        e.nationalId.includes(q) ||
        e.phone.toLowerCase().includes(q) ||
        e.email.toLowerCase().includes(q)
      );
    });
  }, [scopedEmployees, search, statusFilter, departmentFilter]);

  const selectableFilteredIds = useMemo(
    () => filtered.filter((e) => !getDeleteBlockReason(e)).map((e) => e.id),
    [filtered, currentEmployee, activeSuperAdminUsers]
  );

  const allVisibleSelected =
    selectableFilteredIds.length > 0 &&
    selectableFilteredIds.every((id) => selectedIds.includes(id));

  const toggleSelectOne = (empId: string) => {
    setSelectedIds((prev) =>
      prev.includes(empId) ? prev.filter((id) => id !== empId) : [...prev, empId]
    );
  };

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      const visibleSet = new Set(selectableFilteredIds);
      setSelectedIds((prev) => prev.filter((id) => !visibleSet.has(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...selectableFilteredIds])));
    }
  };

  const openSingleDelete = (emp: Employee) => {
    if (!canDelete || getDeleteBlockReason(emp)) return;
    setDeleteTargetIds([emp.id]);
  };

  const openBulkDelete = () => {
    if (!canDelete || selectedIds.length === 0) return;
    setDeleteTargetIds([...selectedIds]);
  };

  const handleConfirmDeleteEmployees = () => {
    if (!deleteTargetIds || deleteTargetIds.length === 0) return;
    const res = deleteEmployees(deleteTargetIds);
    setFeedback({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
    if (res.ok) {
      const deletedSet = new Set(deleteTargetIds);
      setSelectedIds((prev) => prev.filter((id) => !deletedSet.has(id)));
      if (viewingEmployeeId && deletedSet.has(viewingEmployeeId)) {
        setViewingEmployeeId(null);
      }
    }
    setDeleteTargetIds(null);
  };

  const deleteTargets = useMemo(
    () =>
      deleteTargetIds
        ? scopedEmployees.filter((e) => deleteTargetIds.includes(e.id))
        : [],
    [scopedEmployees, deleteTargetIds]
  );

  const activeEmployeesCount = useMemo(
    () => scopedEmployees.filter((e) => e.status === 'active').length,
    [scopedEmployees]
  );
  const nonActiveEmployeesCount = scopedEmployees.length - activeEmployeesCount;

  const resetInlineAccountForm = () => {
    setCreateLoginAccount(false);
    setAccountUsername('');
    setAccountPassword('');
    setShowAccountPassword(false);
    setAccountRoleCode('employee');
    setAccountMustChangePassword(true);
  };

  const openAddModal = () => {
    if (!canCreate) {
      recordSecurityAudit({
        action: 'CREATE_EMPLOYEE',
        entity: 'employees',
        entityId: 'new',
        outcome: 'denied',
        detailsAr: 'محاولة فتح نموذج إضافة موظف بدون صلاحية الإنشاء',
        detailsEn: 'Unauthorized attempt to open Add Employee modal',
      });
      return;
    }
    setEditingEmployeeId(null);
    setForm({
      ...createEmptyForm(),
      departmentId: scopedDepartments[0]?.id || db.departments[0]?.id || '',
      workLocationId: scopedWorkLocations[0]?.id || db.workLocations[0]?.id || '',
    });
    clearPendingPhoto();
    resetInlineAccountForm();
    setModalFeedback(null);
    setFormOpen(true);
    setFeedback(null);
  };

  const openEditModal = (emp: Employee) => {
    if (
      !canEdit ||
      !canAccessEmployeeRecord({
        actor: currentUser,
        actorEmployee: currentEmployee,
        targetEmployee: emp,
        roles: db.roles,
        overrides: db.userPermissionOverrides,
      })
    ) {
      recordSecurityAudit({
        action: 'EDIT_EMPLOYEE',
        entity: 'employees',
        entityId: emp.id,
        outcome: 'denied',
        detailsAr: `محاولة تعديل ملف الموظف (${emp.employeeNumber}) دون صلاحية`,
        detailsEn: `Unauthorized attempt to edit employee (${emp.employeeNumber})`,
      });
      return;
    }
    setEditingEmployeeId(emp.id);
    setForm({
      employeeNumber: emp.employeeNumber,
      nationalId: emp.nationalId,
      fullNameAr: emp.fullNameAr,
      fullNameEn: emp.fullNameEn,
      rankAr: emp.rankAr,
      rankEn: emp.rankEn,
      phone: emp.phone,
      email: emp.email,
      branchId: emp.branchId,
      departmentId: emp.departmentId,
      unitId: emp.unitId || '',
      jobTitleId: emp.jobTitleId,
      workLocationId: emp.workLocationId,
      shiftId: emp.shiftId,
      baseSalary: emp.baseSalary,
      housingAllowance: emp.housingAllowance,
      transportAllowance: emp.transportAllowance,
      fieldAllowance: emp.fieldAllowance,
      status: emp.status,
      joinDate: emp.joinDate,
      administrativeNotes: emp.administrativeNotes || '',
    });
    clearPendingPhoto();
    resetInlineAccountForm();
    setModalFeedback(null);
    setFormOpen(true);
    setFeedback(null);
  };

  const closeModal = () => {
    clearPendingPhoto();
    resetInlineAccountForm();
    setModalFeedback(null);
    setFormOpen(false);
    setEditingEmployeeId(null);
  };

  const handlePhotoFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const check = validateProfilePhotoFile(file);
    if (!check.ok) {
      setModalFeedback({
        ok: false,
        text: t(check.errorAr || 'صورة غير صالحة', check.errorEn || 'Invalid image'),
      });
      e.target.value = '';
      return;
    }
    if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    setPhotoFile(file);
    setPhotoPreviewUrl(URL.createObjectURL(file));
    setModalFeedback(null);
  };

  const handleUploadExistingPhotoNow = async () => {
    if (!editingEmployeeId || !photoFile) return;
    setSaving(true);
    setModalFeedback(null);
    setUploadProgress(0);
    const res = await uploadEmployeePhoto(editingEmployeeId, photoFile, setUploadProgress);
    setSaving(false);
    if (res.ok) {
      clearPendingPhoto();
      setModalFeedback({ ok: true, text: t(res.messageAr, res.messageEn) });
    } else {
      setUploadProgress(null);
      setModalFeedback({ ok: false, text: t(res.messageAr, res.messageEn) });
    }
  };

  const handleRemoveExistingPhoto = async () => {
    if (!editingEmployeeId) return;
    setSaving(true);
    setModalFeedback(null);
    const res = await removeEmployeePhoto(editingEmployeeId);
    setSaving(false);
    setModalFeedback({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalFeedback(null);
    const dept = db.departments.find((d) => d.id === form.departmentId);
    const cleanEmpNo = form.employeeNumber.trim().toUpperCase();
    const cleanNatId = form.nationalId.trim();

    if (
      db.employees.some(
        (emp) =>
          !emp.isDeleted &&
          emp.id !== editingEmployeeId &&
          emp.employeeNumber.toUpperCase() === cleanEmpNo
      )
    ) {
      setModalFeedback({
        ok: false,
        text: t('الرقم الوظيفي مستخدم لموظف آخر', 'Employee number already belongs to another active employee'),
      });
      return;
    }
    if (
      db.employees.some(
        (emp) =>
          !emp.isDeleted && emp.id !== editingEmployeeId && emp.nationalId.trim() === cleanNatId
      )
    ) {
      setModalFeedback({
        ok: false,
        text: t('رقم الهوية الوطنية مسجل لموظف آخر', 'National ID already belongs to another active employee'),
      });
      return;
    }

    if (!editingEmployeeId && createLoginAccount && canCreateAccount) {
      const cleanUser = accountUsername.trim();
      const cleanEmail = form.email.trim().toLowerCase();
      const cleanPhone = form.phone.trim();
      if (!/^[a-zA-Z0-9._-]{2,64}$/.test(cleanUser)) {
        setModalFeedback({
          ok: false,
          text: t(
            'اسم المستخدم للحساب يجب أن يكون 2 إلى 64 حرفاً إنجليزياً أو أرقاماً أو (._-).',
            'Account username must be 2-64 alphanumeric/._- characters.'
          ),
        });
        return;
      }
      if (accountPassword.length < 8) {
        setModalFeedback({
          ok: false,
          text: t('كلمة مرور الحساب يجب أن لا تقل عن 8 أحرف.', 'Account password must be at least 8 characters.'),
        });
        return;
      }
      if (
        db.users.some(
          (u) =>
            u.username.toLowerCase() === cleanUser.toLowerCase() ||
            u.email.toLowerCase() === cleanEmail ||
            (cleanPhone && u.phone.toLowerCase() === cleanPhone.toLowerCase())
        )
      ) {
        setModalFeedback({
          ok: false,
          text: t(
            'اسم المستخدم أو البريد أو الجوال مسجل لحساب آخر بالفعل.',
            'Username, email, or phone already belongs to another user account.'
          ),
        });
        return;
      }
    }

    let uploadedPhotoUrl = currentEditingEmployee?.photoUrl;
    let uploadedStoragePath = currentEditingEmployee?.photoStoragePath;
    const newEmployeeId = editingEmployeeId || `emp_${Date.now()}`;

    if (photoFile) {
      if (!firebaseSyncStats.connected) {
        setModalFeedback({
          ok: false,
          text: t(
            'يرجى تسجيل الدخول بحساب المزامنة السحابية أولاً للرفع (أو إلغاء تحديد الصورة).',
            'Please sign in with a cloud account first to upload photos (or clear the selected photo).'
          ),
        });
        return;
      }
      setSaving(true);
      setUploadProgress(0);
      try {
        const uploaded = await uploadEmployeeProfilePhoto({
          employeeId: newEmployeeId,
          file: photoFile,
          previousStoragePath: currentEditingEmployee?.photoStoragePath,
          onProgress: setUploadProgress,
        });
        uploadedPhotoUrl = uploaded.photoUrl;
        uploadedStoragePath = uploaded.storagePath;
      } catch (err) {
        setSaving(false);
        setUploadProgress(null);
        const mapped = mapFirebaseStorageError(err);
        setModalFeedback({ ok: false, text: t(mapped.ar, mapped.en) });
        return;
      }
      setSaving(false);
    }

    if (editingEmployeeId && !canEdit) {
      recordSecurityAudit({
        action: 'EDIT_EMPLOYEE',
        entity: 'employees',
        entityId: editingEmployeeId,
        outcome: 'denied',
        detailsAr: 'محاولة حفظ تعديل بيانات موظف دون صلاحية التعديل',
        detailsEn: 'Denied attempt to save employee updates without employees:edit',
      });
      return;
    }
    if (!editingEmployeeId && !canCreate) {
      recordSecurityAudit({
        action: 'CREATE_EMPLOYEE',
        entity: 'employees',
        entityId: 'new',
        outcome: 'denied',
        detailsAr: 'محاولة إنشاء موظف دون صلاحية الإنشاء',
        detailsEn: 'Denied attempt to create employee without employees:create',
      });
      return;
    }

    const existing = currentEditingEmployee;
    const effectiveEmployeeNumber =
      existing && !canManageEmpNo ? existing.employeeNumber : form.employeeNumber.trim();
    const effectiveRankAr = existing && !canManageRanks ? existing.rankAr : form.rankAr;
    const effectiveRankEn = existing && !canManageRanks ? existing.rankEn : form.rankEn;
    const effectiveJobTitleId = existing && !canManageRanks ? existing.jobTitleId : form.jobTitleId;
    const effectiveStatus: EmployeeStatus =
      form.status === 'suspended' && !canSuspend && existing?.status !== 'suspended'
        ? existing?.status || 'active'
        : form.status;

    const payload: Omit<Employee, 'id'> = {
      ...form,
      employeeNumber: effectiveEmployeeNumber,
      rankAr: effectiveRankAr,
      rankEn: effectiveRankEn,
      jobTitleId: effectiveJobTitleId,
      status: effectiveStatus,
      fullNameEn: form.fullNameEn.trim() || form.fullNameAr.trim(),
      branchId: dept?.branchId || form.branchId || db.branches[0]?.id || 'br_hq',
      unitId: form.unitId || undefined,
      administrativeNotes: form.administrativeNotes.trim() || undefined,
      baseSalary: existing && !canViewSalary ? existing.baseSalary : Number(form.baseSalary) || 0,
      housingAllowance:
        existing && !canViewSalary ? existing.housingAllowance : Number(form.housingAllowance) || 0,
      transportAllowance:
        existing && !canViewSalary
          ? existing.transportAllowance
          : Number(form.transportAllowance) || 0,
      fieldAllowance:
        existing && !canViewSalary ? existing.fieldAllowance : Number(form.fieldAllowance) || 0,
      photoUrl: uploadedPhotoUrl,
      photoStoragePath: uploadedStoragePath,
    };

    const res = editingEmployeeId
      ? updateEmployee(editingEmployeeId, payload)
      : addEmployee(payload, newEmployeeId);

    if (!res.ok) {
      setFeedback({ ok: false, text: t(res.messageAr, res.messageEn) });
      setModalFeedback({ ok: false, text: t(res.messageAr, res.messageEn) });
      return;
    }

    if (!editingEmployeeId && createLoginAccount && canCreateAccount) {
      setSaving(true);
      const acctRes = await createUserAccount({
        employeeId: newEmployeeId,
        username: accountUsername.trim(),
        email: payload.email,
        phone: payload.phone,
        password: accountPassword,
        roleCode: accountRoleCode,
        mustChangePassword: accountMustChangePassword,
        employeeOverride: res.data as Employee,
      });
      setSaving(false);
      if (acctRes.ok) {
        setFeedback({
          ok: true,
          text: `${t(res.messageAr, res.messageEn)} — ${t(acctRes.messageAr, acctRes.messageEn)}`,
        });
      } else {
        setFeedback({
          ok: false,
          text: `${t(res.messageAr, res.messageEn)} (${t('تنبيه الحساب:', 'Account warning:')} ${t(acctRes.messageAr, acctRes.messageEn)})`,
        });
      }
      closeModal();
      return;
    }

    setFeedback({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
    closeModal();
  };

  const grossSalary =
    (Number(form.baseSalary) || 0) +
    (Number(form.housingAllowance) || 0) +
    (Number(form.transportAllowance) || 0) +
    (Number(form.fieldAllowance) || 0);

  const handleExportEmployeesCsv = () => {
    if (!canExport) {
      recordSecurityAudit({
        action: 'EXPORT_EMPLOYEES_CSV',
        entity: 'employees',
        entityId: 'collection',
        outcome: 'denied',
        detailsAr: 'محاولة تصدير قائمة الموظفين CSV دون تصريح التصدير',
        detailsEn: 'Unauthorized attempt to export employees CSV',
      });
      return;
    }
    const statusLabel = (st: EmployeeStatus) =>
      st === 'active'
        ? t('نشط', 'Active')
        : st === 'on_leave'
        ? t('في إجازة', 'On Leave')
        : t('موقوف', 'Suspended');

    const headers = [
      t('الرقم الوظيفي', 'Employee Number'),
      t('رقم الهوية الوطنية', 'National ID'),
      t('الاسم الكامل (عربي)', 'Full Name (AR)'),
      t('الاسم الكامل (إنجليزي)', 'Full Name (EN)'),
      t('الرتبة', 'Rank'),
      t('القسم / الوحدة', 'Department'),
      t('المسمى الوظيفي', 'Job Title'),
      t('موقع العمل', 'Work Location'),
      t('المناوبة', 'Shift'),
      t('رقم الجوال', 'Phone'),
      t('البريد الإلكتروني', 'Email'),
      ...(canViewSalary
        ? [
            t('الراتب الأساسي', 'Base Salary'),
            t('بدل السكن', 'Housing Allowance'),
            t('بدل النقل', 'Transport Allowance'),
            t('بدل الميدان', 'Field Allowance'),
            t('إجمالي الراتب', 'Gross Salary'),
          ]
        : []),
      t('الحالة الوظيفية', 'Status'),
      t('تاريخ الالتحاق', 'Join Date'),
    ];

    const rows = filtered.map((emp) => {
      const dept = db.departments.find((d) => d.id === emp.departmentId);
      const job = db.jobTitles.find((j) => j.id === emp.jobTitleId);
      const loc = db.workLocations.find((l) => l.id === emp.workLocationId);
      const shift = db.shifts.find((s) => s.id === emp.shiftId);
      const gross =
        emp.baseSalary + emp.housingAllowance + emp.transportAllowance + emp.fieldAllowance;
      return [
        emp.employeeNumber,
        emp.nationalId,
        emp.fullNameAr,
        emp.fullNameEn,
        lang === 'ar' ? emp.rankAr : emp.rankEn,
        dept ? (lang === 'ar' ? dept.nameAr : dept.nameEn) : '',
        job ? (lang === 'ar' ? job.titleAr : job.titleEn) : '',
        loc ? (lang === 'ar' ? loc.nameAr : loc.nameEn) : '',
        shift ? (lang === 'ar' ? shift.nameAr : shift.nameEn) : '',
        emp.phone,
        emp.email,
        ...(canViewSalary
          ? [emp.baseSalary, emp.housingAllowance, emp.transportAllowance, emp.fieldAllowance, gross]
          : []),
        statusLabel(emp.status),
        emp.joinDate,
      ];
    });

    const today = new Date().toISOString().slice(0, 10);
    downloadCsvWithBom(`ef3-employees-${today}.csv`, headers, rows);
    recordSecurityAudit({
      action: 'EXPORT_EMPLOYEES_CSV',
      entity: 'employees',
      entityId: 'collection',
      outcome: 'allowed',
      changesSummary: `Exported ${filtered.length} employee rows to CSV`,
      detailsAr: `تصدير قائمة الموظفين (${filtered.length} سجل) إلى CSV`,
      detailsEn: `Exported ${filtered.length} employee rows to CSV`,
    });
    setFeedback({
      ok: true,
      text: t(
        `تم تصدير جدول الموظفين (${filtered.length} سجل) إلى ملف CSV بترميز UTF-8-BOM.`,
        `Exported ${filtered.length} employee records to UTF-8-BOM CSV.`
      ),
    });
  };

  const handleExportEmployeesExcel = () => {
    if (!canExport) {
      recordSecurityAudit({
        action: 'EXPORT_EMPLOYEES_EXCEL',
        entity: 'employees',
        entityId: 'collection',
        outcome: 'denied',
        detailsAr: 'محاولة تصدير قائمة الموظفين Excel دون تصريح التصدير',
        detailsEn: 'Unauthorized attempt to export employees Excel',
      });
      return;
    }
    const statusLabel = (st: EmployeeStatus) =>
      st === 'active'
        ? t('نشط', 'Active')
        : st === 'on_leave'
        ? t('في إجازة', 'On Leave')
        : t('موقوف', 'Suspended');

    const headers = [
      t('الرقم الوظيفي', 'Employee Code'),
      t('الاسم الكامل (عربي)', 'Full Name (AR)'),
      t('الاسم الكامل (إنجليزي)', 'Full Name (EN)'),
      t('رقم الهوية', 'National ID'),
      t('الرتبة / المسمى', 'Rank / Title'),
      t('الإدارة / القسم', 'Department'),
      t('الموقع الإداري', 'Site'),
      t('رقم الجوال', 'Phone'),
      t('البريد الإلكتروني', 'Email'),
      t('الحالة الوظيفية', 'Status'),
      t('تاريخ التعيين', 'Join Date'),
      ...(canViewSalary ? [t('الراتب الأساسي', 'Base Salary')] : []),
      t('ملاحظات إدارية', 'Administrative Notes'),
    ];

    const rows = filtered.map((emp) => {
      const dept = db.departments.find((d) => d.id === emp.departmentId);
      const loc = db.workLocations.find((l) => l.id === emp.workLocationId);
      return [
        emp.employeeNumber,
        emp.fullNameAr,
        emp.fullNameEn,
        emp.nationalId,
        lang === 'ar' ? emp.rankAr : emp.rankEn,
        dept ? (lang === 'ar' ? dept.nameAr : dept.nameEn) : '',
        loc ? (lang === 'ar' ? loc.nameAr : loc.nameEn) : '',
        emp.phone,
        emp.email,
        statusLabel(emp.status),
        emp.joinDate,
        ...(canViewSalary ? [emp.baseSalary] : []),
        emp.administrativeNotes || '',
      ];
    });

    const today = new Date().toISOString().slice(0, 10);
    downloadXlsxWorkbook({
      filename: `ef3-employees-${today}.xlsx`,
      sheetName: lang === 'ar' ? 'الأفراد_والموظفون' : 'Employees',
      headers,
      rows,
      rtl: lang === 'ar',
    });
    recordSecurityAudit({
      action: 'EXPORT_EMPLOYEES_EXCEL',
      entity: 'employees',
      entityId: 'collection',
      outcome: 'allowed',
      changesSummary: `Exported ${filtered.length} employee rows to XLSX`,
      detailsAr: `تصدير قائمة الموظفين (${filtered.length} سجل) إلى Excel`,
      detailsEn: `Exported ${filtered.length} employee rows to Excel`,
    });
    setFeedback({
      ok: true,
      text: t(
        `تم تصدير قائمة الأفراد (${filtered.length} سجل) إلى ملف Excel (.xlsx).`,
        `Exported ${filtered.length} employees to Excel (.xlsx).`
      ),
    });
  };

  const handleExcelFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportBusy(true);
    setImportError(null);
    setImportFilename(file.name);
    try {
      const existingNumbers = new Set(
        db.employees.filter((emp) => !emp.isDeleted).map((emp) => emp.employeeNumber.toUpperCase())
      );
      const parsed = await parseEmployeesFromExcelFile({
        file,
        departments: db.departments.filter((d) => !d.isDeleted),
        locations: db.workLocations.filter((l) => !l.isDeleted),
        shifts: db.shifts,
        defaultBranchId: activeBranches[0]?.id || 'br_hq',
        defaultJobTitleId: db.jobTitles[0]?.id || 'jt_field',
        existingNumbers,
      });
      setImportResult(parsed);
    } catch {
      setImportError(
        t(
          'تعذر قراءة الملف. يرجى التأكد من أن الصيغة .xlsx أو .csv وبأعمدة صحيحة.',
          'Failed to parse workbook. Ensure it is a valid .xlsx or .csv file.'
        )
      );
      setImportResult(null);
    } finally {
      setImportBusy(false);
    }
  };

  const handleConfirmExcelImport = () => {
    if (!importResult || importResult.validEmployees.length === 0) return;
    const res = importEmployeesBulk(importResult.validEmployees, importFilename || 'import.xlsx');
    setFeedback({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
    if (res.ok) {
      setImportModalOpen(false);
      setImportResult(null);
      setImportFilename('');
      if (excelInputRef.current) excelInputRef.current.value = '';
    }
  };

  if (!canView) {
    return (
      <div className="p-8 rounded-xl border border-red-200 dark:border-red-900/60 bg-white dark:bg-slate-900 text-center space-y-2">
        <ShieldAlert className="w-8 h-8 text-red-700 dark:text-red-400 mx-auto" />
        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
          {t('وصول مقيد — حماية بيانات الموظفين', 'Restricted Access — Employee Data Privacy')}
        </h3>
        <p className="text-xs text-slate-600 dark:text-slate-400 max-w-md mx-auto">
          {t(
            'لا تملك صلاحية عرض قائمة الموظفين والأفراد أو البحث عنهم أو استعراض ملفاتهم الشخصية.',
            'You do not have permission to view the personnel directory, search colleagues, or inspect employee records.'
          )}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {(!isOnline || firebaseSyncStats.hasPendingWrites) && (
        <div
          className={`p-3 rounded-lg border text-xs flex items-center gap-2 ${
            !isOnline
              ? 'border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200'
              : 'border-teal-200 dark:border-teal-900 bg-teal-50 dark:bg-teal-950/30 text-teal-800 dark:text-teal-200'
          }`}
        >
          <Clock className="w-4 h-4 shrink-0" />
          <span>
            {!isOnline
              ? t(
                  'تعمل واجهة الموظفين حالياً من ذاكرة IndexedDB الدائمة دون اتصال؛ سيتم مزامنة جميع التعديلات والإضافات تلقائياً فور عودة الإنترنت.',
                  'Personnel management is running from persistent IndexedDB offline cache; all changes will sync automatically when online.'
                )
              : t(
                  'توجد تعديلات محلية محفوظة في الذاكرة الدائمة وجارٍ مزامنتها مع السحابة...',
                  'Local personnel updates queued in IndexedDB are syncing with cloud...'
                )}
          </span>
        </div>
      )}

      {/* Workforce Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {t('إجمالي الموظفين والأفراد', 'Total Personnel')}
            </p>
            <p className="text-xl font-bold tabular-nums text-slate-900 dark:text-white mt-0.5">
              {scopedEmployees.length}
            </p>
          </div>
          <Users className="w-5 h-5 text-teal-700 dark:text-teal-400 shrink-0" />
        </div>
        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {t('على رأس العمل (نشط)', 'Active on Duty')}
            </p>
            <p className="text-xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
              {activeEmployeesCount}
            </p>
          </div>
          <UserCheck className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0" />
        </div>
        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {t('في إجازة أو موقوف', 'On Leave / Suspended')}
            </p>
            <p className="text-xl font-bold tabular-nums text-amber-700 dark:text-amber-400 mt-0.5">
              {nonActiveEmployeesCount}
            </p>
          </div>
          <Clock className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0" />
        </div>
      </div>

      {/* Filter & Actions Toolbar */}
      <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3">
        <div className="flex-1 min-w-60 flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-52">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t(
                'بحث بالاسم، الرتبة، الرقم الوظيفي، الهوية، أو الجوال...',
                'Search by name, rank, employee ID, national ID, or phone...'
              )}
              className="w-full ps-8 pe-3.5 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <select
            value={departmentFilter}
            onChange={(e) => setDepartmentFilter(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            <option value="all">{t('كل الأقسام', 'All Units')}</option>
            {scopedDepartments.map((d) => (
              <option key={d.id} value={d.id}>
                {lang === 'ar' ? d.nameAr : d.nameEn}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | EmployeeStatus)}
            className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            <option value="all">{t('كل الحالات', 'All Statuses')} ({scopedEmployees.length})</option>
            <option value="active">{t('نشط', 'Active')}</option>
            <option value="on_leave">{t('في إجازة', 'On Leave')}</option>
            <option value="suspended">{t('موقوف', 'Suspended')}</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canCreate && (
            <button
              type="button"
              onClick={() => {
                setImportResult(null);
                setImportError(null);
                setImportModalOpen(true);
              }}
              className="min-h-[40px] px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <UploadCloud className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              {t('استيراد Excel', 'Import Excel')}
            </button>
          )}
          {canExport && (
            <>
              <button
                type="button"
                onClick={handleExportEmployeesExcel}
                disabled={filtered.length === 0}
                className="min-h-[40px] px-3.5 py-2 rounded-lg border border-emerald-600/40 bg-emerald-50/70 dark:bg-emerald-950/30 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 text-emerald-900 dark:text-emerald-200 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <FileSpreadsheet className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                {t(`تصدير Excel (${filtered.length})`, `Export Excel (${filtered.length})`)}
              </button>
              <button
                type="button"
                onClick={handleExportEmployeesCsv}
                disabled={filtered.length === 0}
                className="min-h-[40px] px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <Download className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                {t('CSV', 'CSV')}
              </button>
            </>
          )}
          {(canDelete || canEdit) && (archivedEmployees.length > 0 || showArchive) && (
            <button
              type="button"
              onClick={() => setShowArchive((v) => !v)}
              className={`min-h-[40px] px-3.5 py-2 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                showArchive
                  ? 'border-amber-600 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200'
                  : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200'
              }`}
            >
              <Archive className="w-4 h-4 text-amber-700 dark:text-amber-400" />
              {t(`الأرشيف (${archivedEmployees.length})`, `Archive (${archivedEmployees.length})`)}
            </button>
          )}
          {canCreate && (
            <button
              type="button"
              onClick={openAddModal}
              className="min-h-[40px] px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <UserPlus className="w-4 h-4" />
              {t('إضافة موظف جديد', 'Add Employee')}
            </button>
          )}
        </div>
      </div>

      {/* Archived (Soft-Deleted) Personnel Panel */}
      {showArchive && (canDelete || canEdit) && (
        <div className="p-4 rounded-xl border border-amber-200 dark:border-amber-900/70 bg-amber-50/50 dark:bg-amber-950/20 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Archive className="w-4 h-4 text-amber-700 dark:text-amber-400" />
              <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                {t('أرشيف الموظفين (المحذوفات المنطقية القابلة للاستعادة)', 'Soft-Deleted Personnel Archive')}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setShowArchive(false)}
              className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
            >
              {t('إغلاق الأرشيف', 'Close Archive')}
            </button>
          </div>
          {archivedEmployees.length === 0 ? (
            <p className="text-xs text-slate-500 py-3 text-center">
              {t('لا توجد سجلات موظفين مؤرشفة حالياً.', 'Archive is currently empty.')}
            </p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-amber-200 dark:border-amber-900/50 bg-white dark:bg-slate-900">
              <table className="w-full text-xs">
                <thead className="bg-amber-50/70 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="py-2 px-3 text-start">{t('الرقم الوظيفي', 'Employee No.')}</th>
                    <th className="py-2 px-3 text-start">{t('الاسم والرتبة', 'Name & Rank')}</th>
                    <th className="py-2 px-3 text-start">{t('تاريخ الأرشفة', 'Archived At')}</th>
                    <th className="py-2 px-3 text-start">{t('نُفذ بواسطة', 'Archived By')}</th>
                    <th className="py-2 px-3 text-end">{t('استعادة', 'Restore')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {archivedEmployees.map((emp) => (
                    <tr key={emp.id}>
                      <td className="py-2 px-3 font-mono">{emp.employeeNumber}</td>
                      <td className="py-2 px-3 font-semibold">
                        {lang === 'ar' ? emp.fullNameAr : emp.fullNameEn}{' '}
                        <span className="font-normal text-slate-500">
                          ({lang === 'ar' ? emp.rankAr : emp.rankEn})
                        </span>
                      </td>
                      <td className="py-2 px-3 font-mono text-[11px] text-slate-500">
                        {emp.deletedAt ? new Date(emp.deletedAt).toLocaleString(lang === 'ar' ? 'ar-SA' : 'en-US') : '—'}
                      </td>
                      <td className="py-2 px-3 text-slate-600 dark:text-slate-300">
                        {emp.deletedByName || emp.deletedByUid || '—'}
                      </td>
                      <td className="py-2 px-3 text-end">
                        <button
                          type="button"
                          onClick={() => {
                            const res = restoreSoftDeletedRecord('employee', emp.id);
                            setFeedback({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
                          }}
                          className="px-3 py-1 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                        >
                          <RotateCcw className="w-3 h-3" />
                          {t('استعادة إلى الخدمة', 'Restore')}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Bulk Selection Action Bar */}
      <AnimatePresence>
        {canDelete && selectedIds.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.15 }}
            className="px-4 py-3 rounded-xl border border-red-200 dark:border-red-900/70 bg-red-50/80 dark:bg-red-950/30 flex flex-wrap items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2.5 text-xs text-red-900 dark:text-red-200">
              <CheckCircle2 className="w-4 h-4 text-red-700 dark:text-red-400 shrink-0" />
              <span className="font-semibold tabular-nums">
                {t(
                  `تم تحديد (${selectedIds.length}) موظف للحذف الجماعي`,
                  `${selectedIds.length} personnel record(s) selected for bulk deletion`
                )}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {selectableFilteredIds.length > 0 && !allVisibleSelected && (
                <button
                  type="button"
                  onClick={toggleSelectAllVisible}
                  className="min-h-[34px] px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-800 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  {t(
                    `تحديد الكل الظاهر (${selectableFilteredIds.length})`,
                    `Select All Visible (${selectableFilteredIds.length})`
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="min-h-[34px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                {t('إلغاء التحديد', 'Clear Selection')}
              </button>
              <button
                type="button"
                onClick={openBulkDelete}
                className="min-h-[34px] px-3.5 py-1.5 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {t(`حذف المحدد (${selectedIds.length})`, `Delete Selected (${selectedIds.length})`)}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {feedback && (
        <div
          className={`p-3 rounded-lg border text-xs flex items-center justify-between gap-2 ${
            feedback.ok
              ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
              : 'border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-red-900 dark:text-red-200'
          }`}
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10"
            aria-label={t('إغلاق', 'Dismiss')}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Add / Edit Employee Modal */}
      {formOpen && (
        <div
          onClick={closeModal}
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-3xl w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl overflow-hidden my-auto max-h-[92vh] flex flex-col"
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {editingEmployeeId
                    ? t('تعديل بيانات الموظف', 'Edit Employee Profile')
                    : t('إضافة موظف جديد إلى القوة', 'Add New Personnel Record')}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t(
                    'استكمل بيانات الهوية، التعيين الإداري والميداني، وتفاصيل الراتب والبدلات.',
                    'Update identity, unit assignment, work schedule, and compensation details.'
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={closeModal}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label={t('إغلاق', 'Close')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-5">
              {/* Section 0: Profile Photo (Firebase Storage) */}
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 space-y-3">
                <div className="flex flex-wrap items-center gap-4">
                  <EmployeeAvatar
                    employee={{
                      fullNameAr: form.fullNameAr || currentEditingEmployee?.fullNameAr || 'موظف',
                      fullNameEn: form.fullNameEn || currentEditingEmployee?.fullNameEn || 'Employee',
                      photoUrl: photoPreviewUrl || currentEditingEmployee?.photoUrl,
                      status: form.status,
                    }}
                    size="xl"
                    showStatusDot
                  />

                  <div className="flex-1 min-w-52 space-y-2">
                    <div>
                      <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                        {t('الصورة الشخصية للموظف (التخزين السحابي)', 'Employee Profile Photo (Cloud Storage)')}
                      </h4>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {t(
                          'يتم ضغط الصورة ورفعها سحابياً وحفظ رابطها الآمن في سجل الموظف.',
                          'Compressed and uploaded to secure cloud storage with its HTTPS URL linked.'
                        )}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        ref={photoInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={handlePhotoFileSelected}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => photoInputRef.current?.click()}
                        disabled={saving}
                        className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
                      >
                        <Camera className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                        {photoFile || currentEditingEmployee?.photoUrl
                          ? t('تغيير الصورة', 'Change Photo')
                          : t('اختيار صورة', 'Select Photo')}
                      </button>

                      {editingEmployeeId && photoFile && (
                        <button
                          type="button"
                          onClick={handleUploadExistingPhotoNow}
                          disabled={saving}
                          className="min-h-[36px] px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                        >
                          <UploadCloud className="w-3.5 h-3.5" />
                          {t('رفع وحفظ الصورة الآن', 'Upload Photo Now')}
                        </button>
                      )}

                      {photoFile && (
                        <button
                          type="button"
                          onClick={clearPendingPhoto}
                          disabled={saving}
                          className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          {t('إلغاء الاختيار', 'Clear Selection')}
                        </button>
                      )}

                      {editingEmployeeId && currentEditingEmployee?.photoUrl && !photoFile && (
                        <button
                          type="button"
                          onClick={handleRemoveExistingPhoto}
                          disabled={saving}
                          className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 text-xs font-medium inline-flex items-center gap-1 disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          {t('حذف الصورة', 'Remove')}
                        </button>
                      )}
                    </div>

                    {uploadProgress !== null && (
                      <div className="space-y-1">
                        <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full bg-teal-600 transition-all duration-200"
                            style={{ width: `${uploadProgress}%` }}
                          />
                        </div>
                        <p className="text-[11px] font-mono text-teal-700 dark:text-teal-400">
                          {t('جاري الرفع إلى التخزين السحابي:', 'Uploading to cloud storage:')} {uploadProgress}%
                        </p>
                      </div>
                    )}

                    {!firebaseSyncStats.connected && (
                      <p className="text-[11px] text-amber-700 dark:text-amber-400">
                        {t(
                          'ملاحظة: يتطلب رفع الصور سحابياً تسجيل الدخول بحساب المزامنة السحابية (البريد أو الهاتف أو الدخول الموحّد).',
                          'Note: Cloud photo upload requires an active cloud auth session.'
                        )}
                      </p>
                    )}
                  </div>
                </div>

                {modalFeedback && (
                  <div
                    className={`p-2.5 rounded-lg border text-xs ${
                      modalFeedback.ok
                        ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200'
                        : 'border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-red-800 dark:text-red-200'
                    }`}
                  >
                    {modalFeedback.text}
                  </div>
                )}
              </div>

              {/* Section 1: Identity & Rank */}
              <div className="space-y-3">
                <h4 className="text-xs font-bold text-teal-700 dark:text-teal-400 uppercase">
                  {t('1. البيانات الشخصية والرتبة العسكرية/الوظيفية', '1. Identity & Rank')}
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {t('الرقم الوظيفي *', 'Employee Number *')}
                    </label>
                    <input
                      required
                      placeholder="EF3-1009"
                      value={form.employeeNumber}
                      disabled={Boolean(editingEmployeeId && !canManageEmpNo)}
                      onChange={(e) => setForm((f) => ({ ...f, employeeNumber: e.target.value }))}
                      dir="ltr"
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:opacity-60"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {t('رقم الهوية الوطنية *', 'National ID *')}
                    </label>
                    <input
                      required
                      placeholder="1098765432"
                      value={form.nationalId}
                      onChange={(e) => setForm((f) => ({ ...f, nationalId: e.target.value }))}
                      dir="ltr"
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {t('تاريخ الالتحاق *', 'Join Date *')}
                    </label>
                    <input
                      required
                      type="date"
                      value={form.joinDate}
                      onChange={(e) => setForm((f) => ({ ...f, joinDate: e.target.value }))}
                      dir="ltr"
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {t('الاسم الكامل (عربي) *', 'Full Name (Arabic) *')}
                    </label>
                    <input
                      required
                      value={form.fullNameAr}
                      onChange={(e) => setForm((f) => ({ ...f, fullNameAr: e.target.value }))}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {t('الاسم الكامل (إنجليزي)', 'Full Name (English)')}
                    </label>
                    <input
                      value={form.fullNameEn}
                      onChange={(e) => setForm((f) => ({ ...f, fullNameEn: e.target.value }))}
                      dir="ltr"
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {t('حالة الخدمة', 'Status')}
                    </label>
                    <select
                      value={form.status}
                      onChange={(e) => setForm((f) => ({ ...f, status: e.target.value as EmployeeStatus }))}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    >
                      <option value="active">{t('نشط في الميدان', 'active')}</option>
                      <option value="on_leave">{t('في إجازة', 'on_leave')}</option>
                      <option value="suspended" disabled={!canSuspend}>
                        {t('موقوف عن العمل', 'suspended')}
                      </option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {t('الرتبة (عربي) *', 'Rank (Arabic) *')}
                    </label>
                    <input
                      required
                      value={form.rankAr}
                      disabled={Boolean(editingEmployeeId && !canManageRanks)}
                      onChange={(e) => setForm((f) => ({ ...f, rankAr: e.target.value }))}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:opacity-60"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {t('الرتبة (إنجليزي) *', 'Rank (English) *')}
                    </label>
                    <input
                      required
                      value={form.rankEn}
                      disabled={Boolean(editingEmployeeId && !canManageRanks)}
                      onChange={(e) => setForm((f) => ({ ...f, rankEn: e.target.value }))}
                      dir="ltr"
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:opacity-60"
                    />
                  </div>
                </div>
              </div>

              {/* Section 2: Contact & Assignment */}
              <div className="space-y-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                <h4 className="text-xs font-bold text-teal-700 dark:text-teal-400 uppercase">
                  {t('2. التواصل والتعيين الإداري والميداني', '2. Contact & Organizational Assignment')}
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {t('رقم الجوال *', 'Phone *')}
                    </label>
                    <input
                      required
                      value={form.phone}
                      onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                      dir="ltr"
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {t('البريد الإلكتروني *', 'Email *')}
                    </label>
                    <input
                      required
                      type="email"
                      value={form.email}
                      onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                      dir="ltr"
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {t('المسمى الوظيفي', 'Job Title')}
                    </label>
                    <select
                      value={form.jobTitleId}
                      disabled={Boolean(editingEmployeeId && !canManageRanks)}
                      onChange={(e) => setForm((f) => ({ ...f, jobTitleId: e.target.value }))}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:opacity-60"
                    >
                      {db.jobTitles.map((jt) => (
                        <option key={jt.id} value={jt.id}>
                          {lang === 'ar' ? jt.titleAr : jt.titleEn} ({jt.grade})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {t('القسم / الوحدة', 'Department')}
                    </label>
                    <select
                      value={form.departmentId}
                      onChange={(e) => {
                        const dept = scopedDepartments.find((d) => d.id === e.target.value);
                        setForm((f) => ({
                          ...f,
                          departmentId: e.target.value,
                          branchId: dept?.branchId || f.branchId,
                        }));
                      }}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    >
                      {scopedDepartments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {lang === 'ar' ? d.nameAr : d.nameEn}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {t('موقع العمل الميداني GPS', 'Work Location Site')}
                    </label>
                    <select
                      value={form.workLocationId}
                      onChange={(e) => setForm((f) => ({ ...f, workLocationId: e.target.value }))}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    >
                      {scopedWorkLocations.map((l) => (
                        <option key={l.id} value={l.id}>
                          {lang === 'ar' ? l.nameAr : l.nameEn}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {t('المناوبة / الوردية', 'Assigned Shift')}
                    </label>
                    <select
                      value={form.shiftId}
                      onChange={(e) => setForm((f) => ({ ...f, shiftId: e.target.value }))}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    >
                      {db.shifts.map((s) => (
                        <option key={s.id} value={s.id}>
                          {lang === 'ar' ? s.nameAr : s.nameEn} ({s.startTime}-{s.endTime})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {t('الوحدة الإدارية (اختياري)', 'Administrative Unit')}
                    </label>
                    <select
                      value={form.unitId}
                      onChange={(e) => setForm((f) => ({ ...f, unitId: e.target.value }))}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    >
                      <option value="">{t('— غير محدد —', '— None —')}</option>
                      {(db.administrativeUnits || [])
                        .filter((u) => !u.isDeleted)
                        .map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.code} · {lang === 'ar' ? u.nameAr : u.nameEn}
                          </option>
                        ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {t('الملاحظات الإدارية', 'Administrative Notes')}
                    </label>
                    <input
                      value={form.administrativeNotes}
                      onChange={(e) => setForm((f) => ({ ...f, administrativeNotes: e.target.value }))}
                      placeholder={t('أي ملاحظات إدارية أو تكليفات خاصة...', 'Administrative notes or special assignments...')}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                </div>
              </div>

              {/* Section 3: Compensation & Allowances (Restricted by hr_view_salary capability) */}
              {canViewSalary && (
              <div className="space-y-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-teal-700 dark:text-teal-400 uppercase">
                    {t('3. تفاصيل الراتب والبدلات (ريال)', '3. Compensation & Allowances (SAR)')}
                  </h4>
                  <span className="text-xs font-mono font-bold text-slate-900 dark:text-white">
                    {t('إجمالي الراتب:', 'Gross Total:')} {grossSalary.toLocaleString()} SAR
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {t('الراتب الأساسي *', 'Base Salary *')}
                    </label>
                    <input
                      required
                      type="number"
                      min={0}
                      max={500000}
                      value={form.baseSalary}
                      onChange={(e) => {
                        const base = Number(e.target.value);
                        setForm((f) => ({
                          ...f,
                          baseSalary: base,
                          housingAllowance: editingEmployeeId ? f.housingAllowance : Math.round(base * 0.25),
                        }));
                      }}
                      dir="ltr"
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {t('بدل السكن', 'Housing Allowance')}
                    </label>
                    <input
                      required
                      type="number"
                      min={0}
                      max={250000}
                      value={form.housingAllowance}
                      onChange={(e) => setForm((f) => ({ ...f, housingAllowance: Number(e.target.value) }))}
                      dir="ltr"
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {t('بدل النقل', 'Transport Allowance')}
                    </label>
                    <input
                      required
                      type="number"
                      min={0}
                      max={100000}
                      value={form.transportAllowance}
                      onChange={(e) => setForm((f) => ({ ...f, transportAllowance: Number(e.target.value) }))}
                      dir="ltr"
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {t('بدل الميدان', 'Field Allowance')}
                    </label>
                    <input
                      required
                      type="number"
                      min={0}
                      max={100000}
                      value={form.fieldAllowance}
                      onChange={(e) => setForm((f) => ({ ...f, fieldAllowance: Number(e.target.value) }))}
                      dir="ltr"
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                </div>
              </div>
              )}

              {/* Section 4: Optional Login Account Provisioning (New Employees Only) */}
              {!editingEmployeeId && canCreateAccount && (
                <div className="space-y-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <KeyRound className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                      <h4 className="text-xs font-bold text-teal-700 dark:text-teal-400 uppercase">
                        {t('4. إنشاء حساب دخول للموظف الآن (اختياري)', '4. Create Login Account Now (Optional)')}
                      </h4>
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={createLoginAccount}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setCreateLoginAccount(checked);
                          if (checked && !accountUsername.trim()) {
                            const fromEmail = form.email.includes('@') ? form.email.split('@')[0] : '';
                            const candidate = (fromEmail || form.employeeNumber.toLowerCase())
                              .replace(/[^a-zA-Z0-9._-]/g, '.')
                              .replace(/^\.+|\.+$/g, '')
                              .slice(0, 32);
                            if (candidate) setAccountUsername(candidate);
                          }
                        }}
                        className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 accent-teal-700"
                      />
                      <span>{t('تفعيل إنشاء حساب الدخول مع الحفظ', 'Provision login account on save')}</span>
                    </label>
                  </div>

                  {createLoginAccount && (
                    <div className="p-3.5 rounded-xl border border-teal-200 dark:border-teal-900/60 bg-teal-50/40 dark:bg-teal-950/20 space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                            {t('اسم المستخدم *', 'Username *')}
                          </label>
                          <input
                            required={createLoginAccount}
                            dir="ltr"
                            placeholder="ahmed.1009"
                            value={accountUsername}
                            onChange={(e) => setAccountUsername(e.target.value)}
                            className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                            {t('كلمة المرور (8 أحرف فأكثر) *', 'Password (min 8 chars) *')}
                          </label>
                          <div className="relative">
                            <input
                              required={createLoginAccount}
                              type={showAccountPassword ? 'text' : 'password'}
                              minLength={8}
                              dir="ltr"
                              placeholder="••••••••"
                              value={accountPassword}
                              onChange={(e) => setAccountPassword(e.target.value)}
                              className="w-full ps-3 pe-8 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                            />
                            <button
                              type="button"
                              onClick={() => setShowAccountPassword((v) => !v)}
                              className="absolute inset-y-0 end-2 flex items-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                              aria-label={t('إظهار أو إخفاء كلمة المرور', 'Toggle password visibility')}
                            >
                              {showAccountPassword ? (
                                <EyeOff className="w-3.5 h-3.5" />
                              ) : (
                                <Eye className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                            {t('الدور والصلاحيات *', 'Role *')}
                          </label>
                          <select
                            value={accountRoleCode}
                            onChange={(e) => setAccountRoleCode(e.target.value as RoleCode)}
                            className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                          >
                            {db.roles.map((r) => (
                              <option key={r.id} value={r.code}>
                                {lang === 'ar' ? r.nameAr : r.nameEn}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                      <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={accountMustChangePassword}
                          onChange={(e) => setAccountMustChangePassword(e.target.checked)}
                          className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 accent-teal-700"
                        />
                        <span>
                          {t(
                            'إلزام الموظف بتغيير كلمة المرور عند أول تسجيل دخول (يستخدم البريد والجوال المسجلين أعلاه)',
                            'Require password change on first login (uses email and phone entered above)'
                          )}
                        </span>
                      </label>
                    </div>
                  )}
                </div>
              )}

              {modalFeedback && (
                <div
                  className={`p-3 rounded-lg border text-xs ${
                    modalFeedback.ok
                      ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200'
                      : 'border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-red-800 dark:text-red-200'
                  }`}
                >
                  {modalFeedback.text}
                </div>
              )}

              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={closeModal}
                  disabled={saving}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                >
                  {t('إلغاء', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold disabled:opacity-50"
                >
                  {saving
                    ? t('جاري الحفظ والمزامنة...', 'Saving & Syncing...')
                    : editingEmployeeId
                    ? t('حفظ التعديلات', 'Save Changes')
                    : createLoginAccount && canCreateAccount
                    ? t('حفظ الموظف وإنشاء الحساب', 'Save Employee & Create Account')
                    : t('حفظ وإضافة الموظف', 'Create Employee Record')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 overflow-x-auto">
        {filtered.length === 0 ? (
          <div className="p-10 text-center space-y-2.5">
            <Users className="w-8 h-8 text-slate-400 mx-auto" />
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              {t('لا توجد سجلات مطابقة لمعايير البحث', 'No matching personnel records found')}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t(
                'جرّب تعديل كلمات البحث أو الفلاتر، أو أضف موظفاً جديداً إلى السجل.',
                'Adjust your search or filters, or add a new personnel record.'
              )}
            </p>
            <div className="pt-1 flex items-center justify-center gap-2">
              {(search || statusFilter !== 'all' || departmentFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setStatusFilter('all');
                    setDepartmentFilter('all');
                  }}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  {t('إعادة ضبط الفلاتر', 'Reset Filters')}
                </button>
              )}
              {canCreate && (
                <button
                  type="button"
                  onClick={openAddModal}
                  className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  {t('إضافة موظف جديد', 'Add Employee')}
                </button>
              )}
            </div>
          </div>
        ) : (
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60">
              <tr>
                {canDelete && (
                  <th className="py-2.5 px-3 text-center w-10">
                    <input
                      type="checkbox"
                      checked={allVisibleSelected}
                      disabled={selectableFilteredIds.length === 0}
                      onChange={toggleSelectAllVisible}
                      aria-label={t('تحديد كافة الموظفين الظاهرين', 'Select all visible personnel')}
                      className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 accent-teal-700 cursor-pointer disabled:opacity-40"
                    />
                  </th>
                )}
                <th className="py-2.5 px-3 text-start">{t('الرقم', 'ID')}</th>
                <th className="py-2.5 px-3 text-start">{t('الموظف والرتبة', 'Personnel & Rank')}</th>
                <th className="py-2.5 px-3 text-start">{t('القسم والمقر والمناوبة', 'Unit, Site & Shift')}</th>
                <th className="py-2.5 px-3 text-start">{t('التواصل', 'Contact')}</th>
                {canViewSalary && (
                  <th className="py-2.5 px-3 text-end">{t('الأساسي / الإجمالي', 'Base / Gross')}</th>
                )}
                <th className="py-2.5 px-3 text-start">{t('الحالة', 'Status')}</th>
                <th className="py-2.5 px-3 text-end">{t('الإجراءات', 'Actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filtered.map((emp) => {
                const dept = db.departments.find((d) => d.id === emp.departmentId);
                const loc = db.workLocations.find((l) => l.id === emp.workLocationId);
                const shift = db.shifts.find((s) => s.id === emp.shiftId);
                const gross =
                  emp.baseSalary + emp.housingAllowance + emp.transportAllowance + emp.fieldAllowance;
                const deleteBlockReason = getDeleteBlockReason(emp);
                const isSelected = selectedIds.includes(emp.id);

                return (
                  <tr
                    key={emp.id}
                    className={`transition-colors ${
                      isSelected
                        ? 'bg-teal-50/60 dark:bg-teal-950/25'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    {canDelete && (
                      <td className="py-2.5 px-3 text-center">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          disabled={Boolean(deleteBlockReason)}
                          title={deleteBlockReason || t('تحديد للحذف الجماعي', 'Select for bulk delete')}
                          onChange={() => toggleSelectOne(emp.id)}
                          aria-label={t(`تحديد ${emp.fullNameAr}`, `Select ${emp.fullNameEn}`)}
                          className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 accent-teal-700 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                        />
                      </td>
                    )}
                    <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">
                      <p className="font-semibold">{emp.employeeNumber}</p>
                      <p className="text-[11px] text-slate-400">{emp.joinDate}</p>
                    </td>
                    <td className="py-2.5 px-3">
                      <button
                        type="button"
                        onClick={() => handleInspectEmployee(emp)}
                        className="flex items-center gap-2.5 text-start group w-full"
                      >
                        <EmployeeAvatar employee={emp} size="md" showStatusDot />
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 dark:text-white truncate group-hover:text-teal-700 dark:group-hover:text-teal-400 transition-colors">
                            {lang === 'ar' ? emp.fullNameAr : emp.fullNameEn}
                          </p>
                          <p className="text-slate-500 truncate">
                            {lang === 'ar' ? emp.rankAr : emp.rankEn} ·{' '}
                            <span className="font-mono tabular-nums">{emp.nationalId}</span>
                          </p>
                        </div>
                      </button>
                    </td>
                    <td className="py-2.5 px-3">
                      <p>{dept ? (lang === 'ar' ? dept.nameAr : dept.nameEn) : ''}</p>
                      <p className="text-slate-500 truncate max-w-48">
                        {loc ? (lang === 'ar' ? loc.nameAr : loc.nameEn) : ''}
                        {shift ? ` · ${lang === 'ar' ? shift.nameAr : shift.nameEn}` : ''}
                      </p>
                    </td>
                    <td className="py-2.5 px-3 font-mono">
                      <p>{emp.phone}</p>
                      <p className="text-slate-500">{emp.email}</p>
                    </td>
                    {canViewSalary && (
                      <td className="py-2.5 px-3 text-end font-mono tabular-nums whitespace-nowrap">
                        {isBiometricStepUpUnlocked ? (
                          <>
                            <p className="font-semibold">{emp.baseSalary.toLocaleString()}</p>
                            <p className="text-[11px] text-teal-700 dark:text-teal-400">
                              {gross.toLocaleString()} SAR
                            </p>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              void requestBiometricStepUp({
                                action: 'salary_view',
                                titleAr: `عرض راتب: ${emp.fullNameAr}`,
                                titleEn: `View Compensation: ${emp.fullNameEn}`,
                                descriptionAr:
                                  'بيانات الرواتب والبدلات محمية بالتحقق البيومتري. يرجى تأكيد البصمة لإظهار تفاصيل الراتب.',
                                descriptionEn:
                                  'Compensation details are biometric-protected. Verify your device biometric to reveal salary figures.',
                              })
                            }
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 text-[11px] font-semibold hover:bg-amber-100 dark:hover:bg-amber-900/40"
                          >
                            <Fingerprint className="w-3 h-3" />
                            •••••
                          </button>
                        )}
                      </td>
                    )}
                    <td className="py-2.5 px-3">
                      {canEdit ? (
                        <select
                          value={emp.status}
                          onChange={(e) =>
                            updateEmployeeStatus(emp.id, e.target.value as EmployeeStatus)
                          }
                          className="px-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                        >
                          <option value="active">{t('نشط', 'Active')}</option>
                          <option value="on_leave">{t('في إجازة', 'On Leave')}</option>
                          <option value="suspended" disabled={!canSuspend}>
                            {t('موقوف', 'Suspended')}
                          </option>
                        </select>
                      ) : (
                        <span
                          className={`text-xs font-medium ${
                            emp.status === 'active'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : emp.status === 'on_leave'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-red-700 dark:text-red-400'
                          }`}
                        >
                          {emp.status === 'active'
                            ? t('نشط', 'Active')
                            : emp.status === 'on_leave'
                            ? t('في إجازة', 'On Leave')
                            : t('موقوف', 'Suspended')}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-end">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {(canSuspend || canManageAccounts) && (() => {
                          const linkedUsr = db.users.find((u) => u.employeeId === emp.id);
                          if (!linkedUsr) return null;
                          return (
                            <button
                              type="button"
                              onClick={() => {
                                const res = toggleUserActive(linkedUsr.id);
                                setFeedback({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
                              }}
                              title={
                                linkedUsr.isActive
                                  ? t('إيقاف حساب الدخول مع بقاء السجلات التاريخية', 'Disable login account (preserves history)')
                                  : t('إعادة تفعيل حساب الدخول', 'Re-enable login account')
                              }
                              className={`min-h-[34px] px-2.5 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0 ${
                                linkedUsr.isActive
                                  ? 'border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30'
                                  : 'border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30'
                              }`}
                            >
                              <Power className="w-3.5 h-3.5" />
                              {linkedUsr.isActive ? t('إيقاف الحساب', 'Disable') : t('تفعيل الحساب', 'Enable')}
                            </button>
                          );
                        })()}
                        <button
                          type="button"
                          onClick={() => handleInspectEmployee(emp)}
                          className="min-h-[34px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                        >
                          <Eye className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" />
                          {t('استعراض', 'Inspect')}
                        </button>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => openEditModal(emp)}
                            className="min-h-[34px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                          >
                            <Pencil className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                            {t('تعديل', 'Edit')}
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => openSingleDelete(emp)}
                            disabled={Boolean(deleteBlockReason)}
                            title={deleteBlockReason || t('حذف بيانات الموظف', 'Delete employee record')}
                            className="min-h-[34px] px-2.5 py-1.5 rounded-lg border border-red-200 dark:border-red-900/70 hover:bg-red-50 dark:hover:bg-red-950/40 text-xs font-medium text-red-700 dark:text-red-400 inline-flex items-center gap-1 whitespace-nowrap shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            {t('حذف', 'Delete')}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Inspect / View Employee Profile Modal */}
      <AnimatePresence>
        {viewingEmployee && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4"
            onClick={() => setViewingEmployeeId(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.98, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.98, y: 8 }}
              transition={{ duration: 0.16 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl"
            >
              {(() => {
                const branch = db.branches.find((b) => b.id === viewingEmployee.branchId);
                const dept = db.departments.find((d) => d.id === viewingEmployee.departmentId);
                const job = db.jobTitles.find((j) => j.id === viewingEmployee.jobTitleId);
                const loc = db.workLocations.find((l) => l.id === viewingEmployee.workLocationId);
                const shift = db.shifts.find((s) => s.id === viewingEmployee.shiftId);
                const linkedAccount = db.users.find((u) => u.employeeId === viewingEmployee.id);
                const linkedRole = linkedAccount
                  ? db.roles.find((r) => r.code === linkedAccount.roleCode)
                  : null;
                const gross =
                  viewingEmployee.baseSalary +
                  viewingEmployee.housingAllowance +
                  viewingEmployee.transportAllowance +
                  viewingEmployee.fieldAllowance;
                const leaveBalance = db.leaveBalances.find(
                  (b) => b.employeeId === viewingEmployee.id && b.leaveTypeId === 'lt_annual'
                );
                const attendanceCount = db.attendanceRecords.filter(
                  (r) => r.employeeId === viewingEmployee.id
                ).length;
                const pendingRequests = db.approvals.filter(
                  (a) => a.requesterEmployeeId === viewingEmployee.id && a.status === 'pending'
                ).length;
                const blockReason = getDeleteBlockReason(viewingEmployee);

                return (
                  <>
                    <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3 sticky top-0 bg-white dark:bg-slate-900 z-10">
                      <div className="flex items-center gap-3.5 min-w-0">
                        <EmployeeAvatar employee={viewingEmployee} size="lg" showStatusDot />
                        <div className="min-w-0">
                          <h3 className="text-base font-bold text-slate-900 dark:text-white truncate">
                            {lang === 'ar' ? viewingEmployee.fullNameAr : viewingEmployee.fullNameEn}
                          </h3>
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {lang === 'ar' ? viewingEmployee.fullNameEn : viewingEmployee.fullNameAr}
                          </p>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                            <span className="font-mono font-semibold text-teal-700 dark:text-teal-400">
                              {viewingEmployee.employeeNumber}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {lang === 'ar' ? viewingEmployee.rankAr : viewingEmployee.rankEn}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span
                              className={`font-semibold ${
                                viewingEmployee.status === 'active'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : viewingEmployee.status === 'on_leave'
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-red-700 dark:text-red-400'
                              }`}
                            >
                              {viewingEmployee.status === 'active'
                                ? t('نشط في الخدمة', 'Active Duty')
                                : viewingEmployee.status === 'on_leave'
                                ? t('في إجازة', 'On Leave')
                                : t('موقوف عن العمل', 'Suspended')}
                            </span>
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setViewingEmployeeId(null)}
                        className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                        aria-label={t('إغلاق', 'Close')}
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="p-5 space-y-5">
                      {/* Identity & Organizational Assignment */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 space-y-1.5">
                          <p className="text-[11px] font-bold text-teal-700 dark:text-teal-400">
                            {t('الهوية والتعيين التنظيمي', 'Identity & Unit Assignment')}
                          </p>
                          <div className="flex justify-between gap-2">
                            <span className="text-slate-500">{t('الهوية الوطنية', 'National ID')}</span>
                            <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-white">
                              {viewingEmployee.nationalId}
                            </span>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span className="text-slate-500">{t('تاريخ الالتحاق', 'Join Date')}</span>
                            <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-white">
                              {viewingEmployee.joinDate}
                            </span>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span className="text-slate-500">{t('الفرع / القطاع', 'Branch')}</span>
                            <span className="font-medium text-slate-900 dark:text-white text-end">
                              {branch ? (lang === 'ar' ? branch.nameAr : branch.nameEn) : '—'}
                            </span>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span className="text-slate-500">{t('القسم / الإدارة', 'Department')}</span>
                            <span className="font-medium text-slate-900 dark:text-white text-end">
                              {dept ? (lang === 'ar' ? dept.nameAr : dept.nameEn) : '—'}
                            </span>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span className="text-slate-500">{t('المسمى الوظيفي', 'Job Title')}</span>
                            <span className="font-medium text-slate-900 dark:text-white text-end">
                              {job ? `${lang === 'ar' ? job.titleAr : job.titleEn} (${job.grade})` : '—'}
                            </span>
                          </div>
                        </div>

                        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 space-y-1.5">
                          <p className="text-[11px] font-bold text-teal-700 dark:text-teal-400">
                            {t('التواصل، الموقع الميداني، والحساب', 'Contact, Site & Account')}
                          </p>
                          <div className="flex justify-between gap-2">
                            <span className="text-slate-500">{t('رقم الجوال', 'Phone')}</span>
                            <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-white" dir="ltr">
                              {viewingEmployee.phone}
                            </span>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span className="text-slate-500">{t('البريد الإلكتروني', 'Email')}</span>
                            <span className="font-mono font-medium text-slate-900 dark:text-white truncate" dir="ltr">
                              {viewingEmployee.email}
                            </span>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span className="text-slate-500">{t('موقع العمل GPS', 'Work Site')}</span>
                            <span className="font-medium text-slate-900 dark:text-white text-end">
                              {loc ? (lang === 'ar' ? loc.nameAr : loc.nameEn) : '—'}
                            </span>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span className="text-slate-500">{t('المناوبة', 'Shift')}</span>
                            <span className="font-medium text-slate-900 dark:text-white text-end">
                              {shift
                                ? `${lang === 'ar' ? shift.nameAr : shift.nameEn} (${shift.startTime}-${shift.endTime})`
                                : '—'}
                            </span>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span className="text-slate-500">{t('حساب الدخول المرتبط', 'System Account')}</span>
                            <span className="font-mono font-medium text-slate-900 dark:text-white text-end">
                              {linkedAccount
                                ? `${linkedAccount.username} · ${
                                    linkedRole
                                      ? lang === 'ar'
                                        ? linkedRole.nameAr
                                        : linkedRole.nameEn
                                      : linkedAccount.roleCode
                                  }`
                                : t('غير مرتبط بحساب', 'No account linked')}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Compensation Breakdown (Only visible with hr_view_salary capability) */}
                      {canViewSalary && (
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <h4 className="font-bold text-slate-900 dark:text-white">
                            {t('تفاصيل الراتب والبدلات (ريال سعودي)', 'Compensation Breakdown (SAR)')}
                          </h4>
                          {isBiometricStepUpUnlocked ? (
                            <span className="font-mono tabular-nums font-bold text-teal-700 dark:text-teal-400">
                              {t('الإجمالي:', 'Gross Total:')} {gross.toLocaleString()} SAR
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                void requestBiometricStepUp({
                                  action: 'salary_view',
                                  titleAr: `كشف راتب: ${viewingEmployee.fullNameAr}`,
                                  titleEn: `Reveal Salary: ${viewingEmployee.fullNameEn}`,
                                  descriptionAr:
                                    'يلزم التحقق عبر بصمة الجهاز لإظهار الراتب الأساسي والبدلات.',
                                  descriptionEn:
                                    'Verify device biometric to unlock base salary and allowance breakdown.',
                                })
                              }
                              className="px-2.5 py-1 rounded-md bg-amber-700 hover:bg-amber-800 text-white text-[11px] font-semibold inline-flex items-center gap-1.5"
                            >
                              <Fingerprint className="w-3.5 h-3.5" />
                              {t('إظهار بالبصمة', 'Unlock with Biometric')}
                            </button>
                          )}
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                          <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                            <p className="text-[11px] text-slate-500">{t('الراتب الأساسي', 'Base Salary')}</p>
                            <p className="font-mono tabular-nums font-bold text-slate-900 dark:text-white mt-0.5">
                              {isBiometricStepUpUnlocked ? `${viewingEmployee.baseSalary.toLocaleString()} SAR` : '••••• SAR'}
                            </p>
                          </div>
                          <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                            <p className="text-[11px] text-slate-500">{t('بدل السكن', 'Housing')}</p>
                            <p className="font-mono tabular-nums font-bold text-slate-900 dark:text-white mt-0.5">
                              {isBiometricStepUpUnlocked ? `${viewingEmployee.housingAllowance.toLocaleString()} SAR` : '••••• SAR'}
                            </p>
                          </div>
                          <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                            <p className="text-[11px] text-slate-500">{t('بدل النقل', 'Transport')}</p>
                            <p className="font-mono tabular-nums font-bold text-slate-900 dark:text-white mt-0.5">
                              {isBiometricStepUpUnlocked ? `${viewingEmployee.transportAllowance.toLocaleString()} SAR` : '••••• SAR'}
                            </p>
                          </div>
                          <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                            <p className="text-[11px] text-slate-500">{t('بدل الميدان', 'Field')}</p>
                            <p className="font-mono tabular-nums font-bold text-slate-900 dark:text-white mt-0.5">
                              {isBiometricStepUpUnlocked ? `${viewingEmployee.fieldAllowance.toLocaleString()} SAR` : '••••• SAR'}
                            </p>
                          </div>
                        </div>
                      </div>
                      )}

                      {/* Operational Metrics */}
                      <div className="grid grid-cols-3 gap-2 text-center text-xs">
                        <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                          <p className="text-base font-bold tabular-nums text-slate-900 dark:text-white">
                            {leaveBalance ? leaveBalance.remainingDays : 30}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {t('رصيد الإجازة المتبقي (يوم)', 'Remaining Leave Days')}
                          </p>
                        </div>
                        <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                          <p className="text-base font-bold tabular-nums text-slate-900 dark:text-white">
                            {attendanceCount}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {t('سجلات الحضور المسجلة', 'Attendance Records')}
                          </p>
                        </div>
                        <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                          <p className="text-base font-bold tabular-nums text-slate-900 dark:text-white">
                            {pendingRequests}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {t('طلبات بانتظار الاعتماد', 'Pending Approvals')}
                          </p>
                        </div>
                      </div>

                      {viewingEmployee.administrativeNotes && (
                        <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 text-xs">
                          <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                            {t('الملاحظات الإدارية', 'Administrative Notes')}
                          </p>
                          <p className="text-slate-700 dark:text-slate-200">{viewingEmployee.administrativeNotes}</p>
                        </div>
                      )}

                      {/* Employee Roll-Call Attendance History */}
                      <div className="space-y-2">
                        <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                          {t('سجل التحضير السابق للفرد (الصباحي / المسائي / الليلي)', 'Historical 3-Period Roll-Call Log')}
                        </h4>
                        {(() => {
                          const empRollCalls = filterRollCallRecordsForActor(
                            db.rollCallRecords || [],
                            scopedAllowedIds,
                            currentUser
                          )
                            .filter((r) => r.employeeId === viewingEmployee.id)
                            .sort((a, b) => b.attendanceDate.localeCompare(a.attendanceDate))
                            .slice(0, 15);
                          if (empRollCalls.length === 0) {
                            return (
                              <p className="p-3 rounded-lg border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-500 text-center">
                                {t('لا توجد سجلات تحضير يومية مسجلة لهذا الفرد بعد.', 'No daily roll-call records yet.')}
                              </p>
                            );
                          }
                          return (
                            <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto max-h-48 overflow-y-auto">
                              <table className="w-full text-[11px]">
                                <thead className="bg-slate-50 dark:bg-slate-800/60 sticky top-0">
                                  <tr>
                                    <th className="py-1.5 px-2.5 text-start">{t('التاريخ', 'Date')}</th>
                                    <th className="py-1.5 px-2.5 text-start">{t('الفترة', 'Period')}</th>
                                    <th className="py-1.5 px-2.5 text-start">{t('الحالة', 'Status')}</th>
                                    <th className="py-1.5 px-2.5 text-start">{t('الموقع', 'Site')}</th>
                                    <th className="py-1.5 px-2.5 text-start">{t('ملاحظات', 'Notes')}</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                                  {empRollCalls.map((rec) => {
                                    const site = db.workLocations.find((l) => l.id === rec.siteId);
                                    const pLabel =
                                      rec.period === 'morning'
                                        ? t('الصباحي', 'Morning')
                                        : rec.period === 'evening'
                                        ? t('المسائي', 'Evening')
                                        : t('الليلي', 'Night');
                                    return (
                                      <tr key={rec.id}>
                                        <td className="py-1.5 px-2.5 font-mono tabular-nums">{rec.attendanceDate}</td>
                                        <td className="py-1.5 px-2.5">{pLabel}</td>
                                        <td className="py-1.5 px-2.5 font-semibold">
                                          {getRollCallStatusLabel(rec.status, lang)}
                                        </td>
                                        <td className="py-1.5 px-2.5">
                                          {site ? (lang === 'ar' ? site.nameAr : site.nameEn) : rec.siteId}
                                        </td>
                                        <td className="py-1.5 px-2.5 text-slate-500">{rec.notes || '—'}</td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          );
                        })()}
                      </div>
                    </div>

                    <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        {canDelete && (
                          <button
                            type="button"
                            disabled={Boolean(blockReason)}
                            title={blockReason || undefined}
                            onClick={() => {
                              setViewingEmployeeId(null);
                              openSingleDelete(viewingEmployee);
                            }}
                            className="min-h-[36px] px-3.5 py-1.5 rounded-lg border border-red-200 dark:border-red-900/70 hover:bg-red-50 dark:hover:bg-red-950/40 text-xs font-semibold text-red-700 dark:text-red-400 inline-flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            {t('حذف الملف', 'Delete Record')}
                          </button>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setViewingEmployeeId(null)}
                          className="min-h-[36px] px-4 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          {t('إغلاق', 'Close')}
                        </button>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => {
                              setViewingEmployeeId(null);
                              openEditModal(viewingEmployee);
                            }}
                            className="min-h-[36px] px-4 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            {t('تعديل البيانات', 'Edit Profile')}
                          </button>
                        )}
                      </div>
                    </div>
                  </>
                );
              })()}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Excel Import Modal */}
      {importModalOpen && (
        <div
          onClick={() => setImportModalOpen(false)}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {t('استيراد قائمة الأفراد والموظفين من Excel', 'Import Personnel from Excel (.xlsx / .csv)')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setImportModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <span className="text-slate-600 dark:text-slate-300">
                  {t('حمّل النموذج القياسي لتجهيز الأعمدة الصحيحة:', 'Download the standard template first:')}
                </span>
                <button
                  type="button"
                  onClick={() => downloadEmployeesExcelTemplate(lang)}
                  className="px-3 py-1.5 rounded-lg border border-teal-600/40 text-teal-700 dark:text-teal-400 font-semibold inline-flex items-center gap-1.5 hover:bg-teal-50 dark:hover:bg-teal-950/30"
                >
                  <Download className="w-3.5 h-3.5" />
                  {t('تحميل نموذج Excel (.xlsx)', 'Download Excel Template')}
                </button>
              </div>

              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  {t('اختر ملف Excel (.xlsx / .xls / .csv)', 'Select Workbook File')}
                </label>
                <input
                  ref={excelInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleExcelFileSelected}
                  className="block w-full text-xs text-slate-600 dark:text-slate-300 file:me-3 file:py-2 file:px-4 file:rounded-lg file:border-0 file:bg-teal-700 file:text-white file:text-xs file:font-semibold hover:file:bg-teal-800 cursor-pointer"
                />
              </div>

              {importBusy && (
                <p className="text-teal-700 dark:text-teal-400 font-medium">
                  {t('جاري قراءة وفحص الصفوف...', 'Parsing workbook rows...')}
                </p>
              )}

              {importError && (
                <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-red-800 dark:text-red-200">
                  {importError}
                </div>
              )}

              {importResult && (
                <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 space-y-2">
                  <div className="flex flex-wrap gap-4 font-semibold tabular-nums">
                    <span>{t('إجمالي الصفوف:', 'Total Rows:')} {importResult.totalRows}</span>
                    <span className="text-emerald-700 dark:text-emerald-400">
                      {t('جاهز للاستيراد:', 'Valid:')} {importResult.validEmployees.length}
                    </span>
                    <span className="text-amber-700 dark:text-amber-400">
                      {t('تم تخطيه:', 'Skipped:')} {importResult.skippedReasons.length}
                    </span>
                  </div>
                  {importResult.skippedReasons.length > 0 && (
                    <div className="max-h-28 overflow-y-auto text-[11px] font-mono text-amber-800 dark:text-amber-300 space-y-0.5 pt-1 border-t border-slate-200 dark:border-slate-800">
                      {importResult.skippedReasons.slice(0, 10).map((r, i) => (
                        <p key={i}>{r}</p>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setImportModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium"
              >
                {t('إلغاء', 'Cancel')}
              </button>
              <button
                type="button"
                disabled={!importResult || importResult.validEmployees.length === 0}
                onClick={handleConfirmExcelImport}
                className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold disabled:opacity-50"
              >
                {t(
                  `استيراد وحفظ (${importResult?.validEmployees.length || 0})`,
                  `Confirm Import (${importResult?.validEmployees.length || 0})`
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Single / Bulk Delete Confirmation Modal */}
      <AnimatePresence>
        {deleteTargets.length > 0 && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4"
            onClick={() => setDeleteTargetIds(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.98, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.98, y: 8 }}
              transition={{ duration: 0.16 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
            >
              <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <div className="flex items-center gap-2.5 text-red-700 dark:text-red-400">
                  <AlertTriangle className="w-5 h-5 shrink-0" />
                  <h3 className="text-sm font-bold">
                    {deleteTargets.length === 1
                      ? t('تأكيد أرشفة (حذف منطقي) سجل الموظف', 'Confirm Soft Delete & Archive')
                      : t(
                          `تأكيد الأرشفة الجماعية (${deleteTargets.length} موظفين)`,
                          `Confirm Bulk Archive (${deleteTargets.length} Personnel)`
                        )}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setDeleteTargetIds(null)}
                  className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                  aria-label={t('إغلاق', 'Close')}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-4 text-xs">
                <p className="text-slate-700 dark:text-slate-200 leading-relaxed">
                  {deleteTargets.length === 1
                    ? t(
                        'سيتم نقل الموظف إلى الأرشيف (حذف منطقي) مع إيقاف حساب الدخول وإزالة مسودات التحضير المفتوحة، مع الاحتفاظ الكامل بكافة سجلات الحضور والإجازات والرواتب وسجل التدقيق وإمكانية الاستعادة لاحقاً.',
                        'This will soft-delete and archive the selected employee, deactivate their login account, and keep all historical attendance, leave, payroll, and audit records intact and restorable.'
                      )
                    : t(
                        `سيتم نقل عدد (${deleteTargets.length}) موظفين إلى الأرشيف (حذف منطقي) مع إيقاف حساباتهم وإبقاء سجلاتهم التاريخية محفوظة وقابلة للاستعادة.`,
                        `This will soft-delete and archive ${deleteTargets.length} employees while keeping their historical records intact and restorable.`
                      )}
                </p>

                <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800 max-h-52 overflow-y-auto bg-slate-50/70 dark:bg-slate-950/40">
                  {deleteTargets.map((emp) => {
                    const dept = db.departments.find((d) => d.id === emp.departmentId);
                    return (
                      <div key={emp.id} className="px-3 py-2 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <EmployeeAvatar employee={emp} size="sm" />
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 dark:text-white truncate">
                              {lang === 'ar' ? emp.fullNameAr : emp.fullNameEn}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate">
                              {lang === 'ar' ? emp.rankAr : emp.rankEn}
                              {dept ? ` · ${lang === 'ar' ? dept.nameAr : dept.nameEn}` : ''}
                            </p>
                          </div>
                        </div>
                        <span className="font-mono text-[11px] font-semibold text-slate-600 dark:text-slate-300 shrink-0">
                          {emp.employeeNumber}
                        </span>
                      </div>
                    );
                  })}
                </div>

                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setDeleteTargetIds(null)}
                    className="min-h-[36px] px-4 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    {t('إلغاء', 'Cancel')}
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmDeleteEmployees}
                    className="min-h-[36px] px-4 py-1.5 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {deleteTargets.length === 1
                      ? t('تأكيد الأرشفة', 'Confirm Soft Delete')
                      : t(
                          `تأكيد أرشفة (${deleteTargets.length}) موظفين`,
                          `Confirm Archive (${deleteTargets.length})`
                        )}
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

// 7. Organizational Structure & Departments View
export const DepartmentsView: React.FC = () => <OrgStructureManager />;

// 8. Work Locations GPS (Leaflet click-to-pick)
export const LocationsView: React.FC = () => {
  const { t, lang } = useI18n();
  const { db, currentUser, currentEmployee, addWorkLocation, hasPermission } = useHrms();
  const canCreate = hasPermission('locations', 'create');

  const scopedLocations = useMemo(
    () => filterSitesForActor(db.workLocations, currentUser, currentEmployee),
    [db.workLocations, currentUser, currentEmployee]
  );

  const scopedDepartments = useMemo(
    () => filterDepartmentsForActor(db.departments, currentUser, currentEmployee),
    [db.departments, currentUser, currentEmployee]
  );

  const activeBranches = useMemo(() => db.branches.filter((b) => !b.isDeleted), [db.branches]);
  const [nameAr, setNameAr] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [branchId, setBranchId] = useState(() => db.branches.find((b) => !b.isDeleted)?.id || '');
  const [departmentId, setDepartmentId] = useState('');
  const [pickedLat, setPickedLat] = useState<number>(24.725);
  const [pickedLng, setPickedLng] = useState<number>(46.695);
  const [radiusMeters, setRadiusMeters] = useState<number>(150);
  const [focus, setFocus] = useState<{ latitude: number; longitude: number; zoom?: number } | null>(null);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    addWorkLocation({
      branchId,
      departmentId: departmentId || undefined,
      nameAr,
      nameEn: nameEn || nameAr,
      latitude: pickedLat,
      longitude: pickedLng,
      radiusMeters: Number(radiusMeters),
      isActive: true,
    });
    setNameAr('');
    setNameEn('');
    setDepartmentId('');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-5 space-y-4">
        {canCreate && (
          <form
            onSubmit={handleSave}
            className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3"
          >
            <h3 className="text-sm font-semibold">
              {t('إنشاء موقع عمل بالنقر على الخريطة', 'Create Geofence Site (Click Map)')}
            </h3>
            <input
              required
              placeholder={t('اسم الموقع بالعربية', 'Location Name (AR)')}
              value={nameAr}
              onChange={(e) => setNameAr(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <input
              placeholder={t('اسم الموقع بالإنجليزية', 'Location Name (EN)')}
              value={nameEn}
              onChange={(e) => setNameEn(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Lat</label>
                <input
                  type="number"
                  step="0.000001"
                  value={pickedLat}
                  onChange={(e) => setPickedLat(Number(e.target.value))}
                  className="w-full px-2 py-1.5 text-xs font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Lng</label>
                <input
                  type="number"
                  step="0.000001"
                  value={pickedLng}
                  onChange={(e) => setPickedLng(Number(e.target.value))}
                  className="w-full px-2 py-1.5 text-xs font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">{t('القطر (م)', 'Radius (m)')}</label>
                <input
                  type="number"
                  min={30}
                  max={5000}
                  value={radiusMeters}
                  onChange={(e) => setRadiusMeters(Number(e.target.value))}
                  className="w-full px-2 py-1.5 text-xs font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <select
                value={branchId}
                onChange={(e) => {
                  setBranchId(e.target.value);
                  setDepartmentId('');
                }}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {activeBranches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {lang === 'ar' ? b.nameAr : b.nameEn}
                  </option>
                ))}
              </select>
              <select
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="">{t('— الإدارة / القسم (اختياري) —', '— Department (Optional) —')}</option>
                {scopedDepartments
                  .filter((d) => !branchId || d.branchId === branchId)
                  .map((d) => (
                    <option key={d.id} value={d.id}>
                      {lang === 'ar' ? d.nameAr : d.nameEn} ({d.code})
                    </option>
                  ))}
              </select>
            </div>
            <button
              type="submit"
              className="w-full py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
            >
              {t('حفظ موقع العمل', 'Save Work Location')}
            </button>
          </form>
        )}

        <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5">
          <h3 className="text-sm font-semibold">{t('المواقع المعتمدة', 'Authorized Locations')}</h3>
          {scopedLocations.map((loc) => (
            <button
              key={loc.id}
              type="button"
              onClick={() => setFocus({ latitude: loc.latitude, longitude: loc.longitude, zoom: 15 })}
              className="w-full text-start p-3 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-teal-600 transition-colors flex items-start justify-between gap-2"
            >
              <div className="flex items-start gap-2">
                <MapPin className="w-4 h-4 text-teal-700 dark:text-teal-400 mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs font-semibold">{lang === 'ar' ? loc.nameAr : loc.nameEn}</p>
                  <p className="text-[11px] font-mono text-slate-500 tabular-nums">
                    {loc.latitude.toFixed(5)}, {loc.longitude.toFixed(5)}
                  </p>
                </div>
              </div>
              <span className="text-xs font-mono font-semibold tabular-nums text-teal-700 dark:text-teal-400 shrink-0">
                {loc.radiusMeters}m
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="lg:col-span-7 p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {t(
            'انقر على أي نقطة في الخريطة لتحديد إحداثيات الموقع الجديد ومعاينة دائرة النطاق.',
            'Click anywhere on the map to set new site coordinates and preview its geofence circle.'
          )}
        </p>
        <GoogleEarthMap
          locations={scopedLocations}
          selectedPosition={{ latitude: pickedLat, longitude: pickedLng }}
          selectedRadiusMeters={radiusMeters}
          onMapClick={(la, ln) => {
            setPickedLat(la);
            setPickedLng(ln);
          }}
          focusLocation={focus}
          heightClass="h-[500px]"
          defaultMode="hybrid"
        />
      </div>
    </div>
  );
};

// 9. Shifts View
export const ShiftsView: React.FC = () => {
  const { t, lang } = useI18n();
  const { db, addShift, hasPermission } = useHrms();
  const canCreate = hasPermission('shifts', 'create');
  const [code, setCode] = useState('');
  const [nameAr, setNameAr] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [startTime, setStartTime] = useState('08:00');
  const [endTime, setEndTime] = useState('16:00');
  const [graceMinutes, setGraceMinutes] = useState(15);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    addShift({
      code,
      nameAr,
      nameEn: nameEn || nameAr,
      startTime,
      endTime,
      graceMinutes: Number(graceMinutes),
    });
    setCode('');
    setNameAr('');
    setNameEn('');
  };

  return (
    <div className="space-y-5">
      {canCreate && (
        <form
          onSubmit={handleAdd}
          className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 grid grid-cols-2 sm:grid-cols-6 gap-3"
        >
          <input
            required
            placeholder={t('الرمز', 'Code')}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            className="px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <input
            required
            placeholder={t('اسم المناوبة (عربي)', 'Shift Name (AR)')}
            value={nameAr}
            onChange={(e) => setNameAr(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <input
            type="time"
            value={startTime}
            onChange={(e) => setStartTime(e.target.value)}
            className="px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <input
            type="time"
            value={endTime}
            onChange={(e) => setEndTime(e.target.value)}
            className="px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <input
            type="number"
            min={0}
            max={60}
            value={graceMinutes}
            onChange={(e) => setGraceMinutes(Number(e.target.value))}
            placeholder={t('السماح (د)', 'Grace (m)')}
            className="px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <button
            type="submit"
            className="py-2 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
          >
            {t('إضافة وردية', 'Add Shift')}
          </button>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {db.shifts.map((s) => (
          <div
            key={s.id}
            className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2"
          >
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs text-teal-700 dark:text-teal-400 font-semibold">
                {s.code}
              </span>
              <Clock className="w-4 h-4 text-slate-400" />
            </div>
            <h4 className="text-sm font-semibold">{lang === 'ar' ? s.nameAr : s.nameEn}</h4>
            <div className="text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800">
              <span>
                {s.startTime} → {s.endTime}
              </span>
              <span>
                {t('سماح:', 'Grace:')} {s.graceMinutes}m
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

// 10. Linked Field Devices View
export const DevicesView: React.FC = () => {
  const { t, lang } = useI18n();
  const { db, currentUser, updateDeviceStatus, registerFieldDevice, currentEmployee, hasPermission } = useHrms();
  const canApprove = hasPermission('devices', 'approve');
  const [model, setModel] = useState('');
  const [osVer, setOsVer] = useState('Android 15');

  const allowedEmpIds = useMemo(
    () =>
      new Set(
        filterEmployeesForActor({
          employees: db.employees,
          actor: currentUser,
          actorEmployee: currentEmployee,
          roles: db.roles,
          overrides: db.userPermissionOverrides,
          includeSelfForEmployee: true,
        }).map((e) => e.id)
      ),
    [db.employees, currentUser, currentEmployee, db.roles, db.userPermissionOverrides]
  );

  const scopedDevices = useMemo(
    () => filterDevicesForActor(db.attendanceDevices, allowedEmpIds, currentUser),
    [db.attendanceDevices, allowedEmpIds, currentUser]
  );

  const handleRegister = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentEmployee) return;
    registerFieldDevice(currentEmployee.id, model, osVer);
    setModel('');
  };

  return (
    <div className="space-y-4">
      {currentEmployee && (
        <form
          onSubmit={handleRegister}
          className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center gap-3"
        >
          <Smartphone className="w-4 h-4 text-teal-700 dark:text-teal-400" />
          <input
            required
            placeholder={t('طراز الجهاز الميداني (مثال Samsung S24)', 'Device Model (e.g. Samsung S24)')}
            value={model}
            onChange={(e) => setModel(e.target.value)}
            className="flex-1 min-w-52 px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <input
            required
            value={osVer}
            onChange={(e) => setOsVer(e.target.value)}
            className="w-36 px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
          >
            {t('تسجيل جهاز للاعتماد', 'Register Device')}
          </button>
        </form>
      )}

      <div className="border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 dark:bg-slate-800/60">
            <tr>
              <th className="py-2.5 px-3 text-start">{t('الفرد', 'Personnel')}</th>
              <th className="py-2.5 px-3 text-start">{t('معرف الجهاز', 'Device UID')}</th>
              <th className="py-2.5 px-3 text-start">{t('الطراز والنظام', 'Model & OS')}</th>
              <th className="py-2.5 px-3 text-start">{t('الحالة', 'Status')}</th>
              {canApprove && <th className="py-2.5 px-3 text-end">{t('إجراء', 'Action')}</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {scopedDevices.map((dev) => {
              const emp = db.employees.find((e) => e.id === dev.employeeId);
              return (
                <tr key={dev.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-2.5 px-3 font-medium">
                    {emp ? (lang === 'ar' ? emp.fullNameAr : emp.fullNameEn) : dev.employeeId}
                  </td>
                  <td className="py-2.5 px-3 font-mono">{dev.deviceUid}</td>
                  <td className="py-2.5 px-3">
                    {dev.deviceModel} · <span className="text-slate-500">{dev.osVersion}</span>
                  </td>
                  <td className="py-2.5 px-3 font-semibold">
                    <span
                      className={
                        dev.status === 'approved'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : dev.status === 'revoked'
                          ? 'text-red-700 dark:text-red-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }
                    >
                      {dev.status}
                    </span>
                  </td>
                  {canApprove && (
                    <td className="py-2.5 px-3 text-end space-x-2 rtl:space-x-reverse">
                      <button
                        type="button"
                        onClick={() => updateDeviceStatus(dev.id, 'approved')}
                        className="px-2.5 py-1 rounded border border-emerald-300 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
                      >
                        {t('اعتماد', 'Approve')}
                      </button>
                      <button
                        type="button"
                        onClick={() => updateDeviceStatus(dev.id, 'revoked')}
                        className="px-2.5 py-1 rounded border border-red-300 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                      >
                        {t('إلغاء', 'Revoke')}
                      </button>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
