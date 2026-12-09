import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  Archive,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FolderTree,
  GitBranch,
  Layers,
  Link2,
  MapPin,
  Network,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { EmployeeAvatar } from './EmployeeAvatar';
import { useI18n } from '../contexts/I18nContext';
import { useHrms } from '../store/hrmsStore';
import {
  AdministrativeUnit,
  Branch,
  Department,
  Employee,
  WorkLocation,
} from '../types/hrms';

type WorkspaceTab = 'explorer' | 'binding' | 'catalog' | 'archive';
type CatalogSubTab = 'departments' | 'units' | 'sites' | 'branches';

type SelectedNode =
  | { kind: 'branch'; id: string }
  | { kind: 'department'; id: string }
  | { kind: 'unit'; id: string }
  | { kind: 'site'; id: string };

interface PathDiagnostics {
  valid: boolean;
  issuesAr: string[];
  issuesEn: string[];
  branch?: Branch;
  department?: Department;
  parentDepartment?: Department;
  unit?: AdministrativeUnit;
  site?: WorkLocation;
}

export const OrgStructureManager: React.FC = () => {
  const { t, lang } = useI18n();
  const {
    db,
    hasPermission,
    addBranch,
    updateBranch,
    deleteBranch,
    addDepartment,
    updateDepartment,
    deleteDepartment,
    addAdministrativeUnit,
    updateAdministrativeUnit,
    deleteAdministrativeUnit,
    addWorkLocation,
    updateWorkLocation,
    deleteWorkLocation,
    assignEmployeesHierarchyPath,
    restoreSoftDeletedRecord,
  } = useHrms();

  const canCreateDept = hasPermission('departments', 'create');
  const canEditDept = hasPermission('departments', 'edit');
  const canDeleteDept = hasPermission('departments', 'delete');
  const canCreateSite = hasPermission('locations', 'create');
  const canEditSite = hasPermission('locations', 'edit');
  const canDeleteSite = hasPermission('locations', 'delete');
  const canBindStaff = hasPermission('employees', 'edit') || canEditDept;

  const activeBranches = useMemo(() => db.branches.filter((b) => !b.isDeleted), [db.branches]);
  const activeDepartments = useMemo(() => db.departments.filter((d) => !d.isDeleted), [db.departments]);
  const units = useMemo(
    () => (db.administrativeUnits || []).filter((u) => !u.isDeleted),
    [db.administrativeUnits]
  );
  const activeWorkLocations = useMemo(
    () => db.workLocations.filter((l) => !l.isDeleted),
    [db.workLocations]
  );
  const activeEmployees = useMemo(() => db.employees.filter((e) => !e.isDeleted), [db.employees]);

  const archivedEntities = useMemo(() => {
    const items: Array<{
      entityType: 'branch' | 'department' | 'unit' | 'location';
      id: string;
      code: string;
      nameAr: string;
      nameEn: string;
      deletedAt?: string;
      deletedByName?: string;
    }> = [];
    for (const b of db.branches) {
      if (b.isDeleted) {
        items.push({
          entityType: 'branch',
          id: b.id,
          code: b.code,
          nameAr: b.nameAr,
          nameEn: b.nameEn,
          deletedAt: b.deletedAt,
          deletedByName: b.deletedByName,
        });
      }
    }
    for (const d of db.departments) {
      if (d.isDeleted) {
        items.push({
          entityType: 'department',
          id: d.id,
          code: d.code,
          nameAr: d.nameAr,
          nameEn: d.nameEn,
          deletedAt: d.deletedAt,
          deletedByName: d.deletedByName,
        });
      }
    }
    for (const u of db.administrativeUnits || []) {
      if (u.isDeleted) {
        items.push({
          entityType: 'unit',
          id: u.id,
          code: u.code,
          nameAr: u.nameAr,
          nameEn: u.nameEn,
          deletedAt: u.deletedAt,
          deletedByName: u.deletedByName,
        });
      }
    }
    for (const l of db.workLocations) {
      if (l.isDeleted) {
        items.push({
          entityType: 'location',
          id: l.id,
          code: l.code || l.id,
          nameAr: l.nameAr,
          nameEn: l.nameEn,
          deletedAt: l.deletedAt,
          deletedByName: l.deletedByName,
        });
      }
    }
    return items.sort((a, b) => (b.deletedAt || '').localeCompare(a.deletedAt || ''));
  }, [db.branches, db.departments, db.administrativeUnits, db.workLocations]);

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('explorer');
  const [catalogSubTab, setCatalogSubTab] = useState<CatalogSubTab>('departments');
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Explorer Tree State
  const [treeSearch, setTreeSearch] = useState('');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(
    () =>
      new Set([
        ...db.branches.filter((b) => !b.isDeleted).map((b) => `br:${b.id}`),
        ...db.departments.filter((d) => !d.isDeleted).map((d) => `dept:${d.id}`),
      ])
  );
  const [selectedNode, setSelectedNode] = useState<SelectedNode | null>(() => {
    const firstBr = db.branches.find((b) => !b.isDeleted);
    if (firstBr) return { kind: 'branch', id: firstBr.id };
    const firstDept = db.departments.find((d) => !d.isDeleted);
    return firstDept ? { kind: 'department', id: firstDept.id } : null;
  });

  // Binding Matrix State
  const [bindingSearch, setBindingSearch] = useState('');
  const [bindingStatusFilter, setBindingStatusFilter] = useState<'all' | 'issues' | 'valid'>('all');
  const [bindingDeptFilter, setBindingDeptFilter] = useState<string>('all');
  const [bindingSiteFilter, setBindingSiteFilter] = useState<string>('all');
  const [selectedEmpIds, setSelectedEmpIds] = useState<string[]>([]);

  // Catalog Search
  const [catalogSearch, setCatalogSearch] = useState('');

  // Modal: Branch Form & Delete
  const [branchModalOpen, setBranchModalOpen] = useState(false);
  const [editingBranchId, setEditingBranchId] = useState<string | null>(null);
  const [branchForm, setBranchForm] = useState({
    code: '',
    nameAr: '',
    nameEn: '',
    cityAr: 'الرياض',
    cityEn: 'Riyadh',
  });
  const [branchError, setBranchError] = useState<string | null>(null);
  const [deletingBranchId, setDeletingBranchId] = useState<string | null>(null);
  const [reassignBranchId, setReassignBranchId] = useState<string>('');

  // Modal: Department / Section Form & Delete
  const [deptModalOpen, setDeptModalOpen] = useState(false);
  const [editingDeptId, setEditingDeptId] = useState<string | null>(null);
  const [deptForm, setDeptForm] = useState({
    branchId: activeBranches[0]?.id || '',
    parentDepartmentId: '',
    level: 'directorate' as 'directorate' | 'section',
    defaultSiteId: '',
    code: '',
    nameAr: '',
    nameEn: '',
    managerEmployeeId: '',
  });
  const [deptError, setDeptError] = useState<string | null>(null);
  const [deletingDeptId, setDeletingDeptId] = useState<string | null>(null);
  const [reassignDeptId, setReassignDeptId] = useState<string>('');

  // Modal: Administrative Unit Form
  const [unitModalOpen, setUnitModalOpen] = useState(false);
  const [editingUnitId, setEditingUnitId] = useState<string | null>(null);
  const [unitForm, setUnitForm] = useState({
    departmentId: activeDepartments[0]?.id || '',
    siteId: '',
    code: '',
    nameAr: '',
    nameEn: '',
    commanderEmployeeId: '',
  });
  const [unitError, setUnitError] = useState<string | null>(null);

  // Modal: Work Location / Site Form & Delete
  const [siteModalOpen, setSiteModalOpen] = useState(false);
  const [editingSiteId, setEditingSiteId] = useState<string | null>(null);
  const [siteForm, setSiteForm] = useState({
    branchId: activeBranches[0]?.id || '',
    departmentId: '',
    code: '',
    nameAr: '',
    nameEn: '',
    latitude: 24.713552,
    longitude: 46.675296,
    radiusMeters: 150,
    isActive: true,
  });
  const [siteError, setSiteError] = useState<string | null>(null);
  const [deletingSiteId, setDeletingSiteId] = useState<string | null>(null);
  const [reassignSiteId, setReassignSiteId] = useState<string>('');

  // Modal: Personnel Path Assignment (for selected employees OR quick link from Node Inspector)
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [assignEmpIds, setAssignEmpIds] = useState<string[]>([]);
  const [assignPickerSearch, setAssignPickerSearch] = useState('');
  const [assignShowPickerList, setAssignShowPickerList] = useState(false);
  const [assignBranchId, setAssignBranchId] = useState<string>(activeBranches[0]?.id || '');
  const [assignDeptId, setAssignDeptId] = useState<string>(activeDepartments[0]?.id || '');
  const [assignUnitId, setAssignUnitId] = useState<string>('');
  const [assignSiteId, setAssignSiteId] = useState<string>(activeWorkLocations[0]?.id || '');
  const [assignSyncOpenRollCall, setAssignSyncOpenRollCall] = useState(true);
  const [assignError, setAssignError] = useState<string | null>(null);

  // Helpers: Department Lineage & Diagnostics
  const getDepartmentLabel = (dept: Department): string =>
    lang === 'ar' ? dept.nameAr : dept.nameEn;

  const getDepartmentPathText = (dept: Department): string => {
    const chain: string[] = [];
    const seen = new Set<string>();
    let cursor: Department | undefined = dept;
    while (cursor && !seen.has(cursor.id)) {
      seen.add(cursor.id);
      chain.unshift(getDepartmentLabel(cursor));
      cursor = cursor.parentDepartmentId
        ? activeDepartments.find((d) => d.id === cursor!.parentDepartmentId)
        : undefined;
    }
    const br = activeBranches.find((b) => b.id === dept.branchId);
    if (br) chain.unshift(lang === 'ar' ? br.nameAr : br.nameEn);
    return chain.join(' / ');
  };

  const evaluateEmployeePath = (emp: Employee): PathDiagnostics => {
    const branch = activeBranches.find((b) => b.id === emp.branchId);
    const department = activeDepartments.find((d) => d.id === emp.departmentId);
    const parentDepartment = department?.parentDepartmentId
      ? activeDepartments.find((d) => d.id === department.parentDepartmentId)
      : undefined;
    const unit = emp.unitId ? units.find((u) => u.id === emp.unitId) : undefined;
    const site = activeWorkLocations.find((l) => l.id === emp.workLocationId);

    const issuesAr: string[] = [];
    const issuesEn: string[] = [];

    if (!branch) {
      issuesAr.push('القطاع غير محدد أو محذوف');
      issuesEn.push('Branch missing');
    }
    if (!department) {
      issuesAr.push('الإدارة غير محددة أو محذوفة');
      issuesEn.push('Department missing');
    } else if (branch && department.branchId !== branch.id) {
      issuesAr.push('تعارض بين قطاع الفرد وقطاع الإدارة');
      issuesEn.push('Employee branch differs from department branch');
    }
    if (!site) {
      issuesAr.push('الموقع الإداري غير محدد أو محذوف');
      issuesEn.push('Administrative site missing');
    } else {
      if (!site.isActive) {
        issuesAr.push('الموقع الإداري المرتبط معطل');
        issuesEn.push('Assigned site is inactive');
      }
      if (branch && site.branchId && site.branchId !== branch.id) {
        issuesAr.push('الموقع الإداري يتبع قطاعاً مختلفاً');
        issuesEn.push('Site belongs to a different branch');
      }
    }
    if (emp.unitId && !unit) {
      issuesAr.push('الوحدة الإدارية غير موجودة');
      issuesEn.push('Unit missing');
    } else if (unit && department && unit.departmentId !== department.id) {
      issuesAr.push('الوحدة الإدارية تتبع إدارة مختلفة');
      issuesEn.push('Unit belongs to another department');
    } else if (unit?.siteId && site && unit.siteId !== site.id) {
      issuesAr.push('موقع الفرد لا يطابق موقع الوحدة الإدارية');
      issuesEn.push('Employee site differs from unit site');
    }

    return {
      valid: issuesAr.length === 0,
      issuesAr,
      issuesEn,
      branch,
      department,
      parentDepartment,
      unit,
      site,
    };
  };

  const employeeDiagnosticsMap = useMemo(() => {
    const m = new Map<string, PathDiagnostics>();
    for (const emp of activeEmployees) {
      m.set(emp.id, evaluateEmployeePath(emp));
    }
    return m;
  }, [activeEmployees, activeBranches, activeDepartments, activeWorkLocations, units]);

  const metrics = useMemo(() => {
    const directoratesCount = activeDepartments.filter((d) => !d.parentDepartmentId).length;
    const sectionsCount = activeDepartments.filter((d) => Boolean(d.parentDepartmentId)).length;
    const activeSitesCount = activeWorkLocations.filter((l) => l.isActive).length;
    let validStaff = 0;
    for (const emp of activeEmployees) {
      if (employeeDiagnosticsMap.get(emp.id)?.valid) validStaff += 1;
    }
    const issueStaff = activeEmployees.length - validStaff;
    const compliancePct =
      activeEmployees.length > 0 ? Math.round((validStaff / activeEmployees.length) * 100) : 100;
    return {
      directoratesCount,
      sectionsCount,
      activeSitesCount,
      validStaff,
      issueStaff,
      compliancePct,
    };
  }, [activeDepartments, activeWorkLocations, activeEmployees, employeeDiagnosticsMap]);

  const toggleExpand = (key: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const expandAll = () => {
    setExpandedIds(
      new Set([
        ...activeBranches.map((b) => `br:${b.id}`),
        ...activeDepartments.map((d) => `dept:${d.id}`),
      ])
    );
  };

  const collapseAll = () => {
    setExpandedIds(new Set());
  };

  // Filtered Binding Matrix rows
  const filteredBindingEmployees = useMemo(() => {
    const q = bindingSearch.trim().toLowerCase();
    return activeEmployees.filter((emp) => {
      const diag = employeeDiagnosticsMap.get(emp.id);
      if (bindingStatusFilter === 'issues' && diag?.valid) return false;
      if (bindingStatusFilter === 'valid' && !diag?.valid) return false;
      if (bindingDeptFilter !== 'all' && emp.departmentId !== bindingDeptFilter) return false;
      if (bindingSiteFilter !== 'all' && emp.workLocationId !== bindingSiteFilter) return false;
      if (!q) return true;
      return (
        emp.employeeNumber.toLowerCase().includes(q) ||
        emp.fullNameAr.toLowerCase().includes(q) ||
        emp.fullNameEn.toLowerCase().includes(q) ||
        emp.rankAr.toLowerCase().includes(q) ||
        (diag?.department?.nameAr.toLowerCase().includes(q) ?? false) ||
        (diag?.site?.nameAr.toLowerCase().includes(q) ?? false)
      );
    });
  }, [
    activeEmployees,
    employeeDiagnosticsMap,
    bindingSearch,
    bindingStatusFilter,
    bindingDeptFilter,
    bindingSiteFilter,
  ]);

  // Modal Launchers
  const openAddBranch = () => {
    setEditingBranchId(null);
    setBranchError(null);
    setBranchForm({ code: '', nameAr: '', nameEn: '', cityAr: 'الرياض', cityEn: 'Riyadh' });
    setBranchModalOpen(true);
  };

  const openEditBranch = (br: Branch) => {
    setEditingBranchId(br.id);
    setBranchError(null);
    setBranchForm({
      code: br.code,
      nameAr: br.nameAr,
      nameEn: br.nameEn,
      cityAr: br.cityAr,
      cityEn: br.cityEn,
    });
    setBranchModalOpen(true);
  };

  const openAddDepartment = (preset?: {
    branchId?: string;
    parentDepartmentId?: string;
    level?: 'directorate' | 'section';
  }) => {
    setEditingDeptId(null);
    setDeptError(null);
    const parentDept = preset?.parentDepartmentId
      ? activeDepartments.find((d) => d.id === preset.parentDepartmentId)
      : undefined;
    setDeptForm({
      branchId: parentDept?.branchId || preset?.branchId || activeBranches[0]?.id || '',
      parentDepartmentId: preset?.parentDepartmentId || '',
      level: preset?.level || (preset?.parentDepartmentId ? 'section' : 'directorate'),
      defaultSiteId: parentDept?.defaultSiteId || '',
      code: '',
      nameAr: '',
      nameEn: '',
      managerEmployeeId: '',
    });
    setDeptModalOpen(true);
  };

  const openEditDepartment = (dept: Department) => {
    setEditingDeptId(dept.id);
    setDeptError(null);
    setDeptForm({
      branchId: dept.branchId,
      parentDepartmentId: dept.parentDepartmentId || '',
      level: dept.level || (dept.parentDepartmentId ? 'section' : 'directorate'),
      defaultSiteId: dept.defaultSiteId || '',
      code: dept.code,
      nameAr: dept.nameAr,
      nameEn: dept.nameEn,
      managerEmployeeId: dept.managerEmployeeId || '',
    });
    setDeptModalOpen(true);
  };

  const openAddUnit = (presetDeptId?: string, presetSiteId?: string) => {
    setEditingUnitId(null);
    setUnitError(null);
    const dId = presetDeptId || activeDepartments[0]?.id || '';
    const dObj = activeDepartments.find((d) => d.id === dId);
    setUnitForm({
      departmentId: dId,
      siteId: presetSiteId || dObj?.defaultSiteId || '',
      code: '',
      nameAr: '',
      nameEn: '',
      commanderEmployeeId: '',
    });
    setUnitModalOpen(true);
  };

  const openEditUnit = (u: AdministrativeUnit) => {
    setEditingUnitId(u.id);
    setUnitError(null);
    setUnitForm({
      departmentId: u.departmentId,
      siteId: u.siteId || '',
      code: u.code,
      nameAr: u.nameAr,
      nameEn: u.nameEn,
      commanderEmployeeId: u.commanderEmployeeId || '',
    });
    setUnitModalOpen(true);
  };

  const openAddSite = (preset?: { branchId?: string; departmentId?: string }) => {
    setEditingSiteId(null);
    setSiteError(null);
    const dept = preset?.departmentId
      ? activeDepartments.find((d) => d.id === preset.departmentId)
      : undefined;
    setSiteForm({
      branchId: dept?.branchId || preset?.branchId || activeBranches[0]?.id || '',
      departmentId: preset?.departmentId || '',
      code: '',
      nameAr: '',
      nameEn: '',
      latitude: 24.713552,
      longitude: 46.675296,
      radiusMeters: 150,
      isActive: true,
    });
    setSiteModalOpen(true);
  };

  const openEditSite = (site: WorkLocation) => {
    setEditingSiteId(site.id);
    setSiteError(null);
    setSiteForm({
      branchId: site.branchId || activeBranches[0]?.id || '',
      departmentId: site.departmentId || '',
      code: site.code || '',
      nameAr: site.nameAr,
      nameEn: site.nameEn,
      latitude: site.latitude,
      longitude: site.longitude,
      radiusMeters: site.radiusMeters,
      isActive: site.isActive,
    });
    setSiteModalOpen(true);
  };

  const openAssignPathModal = (opts: {
    empIds: string[];
    showPicker?: boolean;
    branchId?: string;
    departmentId?: string;
    unitId?: string;
    workLocationId?: string;
  }) => {
    setAssignError(null);
    setAssignPickerSearch('');
    setAssignShowPickerList(Boolean(opts.showPicker));
    setAssignEmpIds(opts.empIds);

    const resolvedDept =
      (opts.departmentId && activeDepartments.find((d) => d.id === opts.departmentId)) ||
      activeDepartments.find((d) => d.branchId === opts.branchId) ||
      activeDepartments[0];
    const resolvedBranchId = resolvedDept?.branchId || opts.branchId || activeBranches[0]?.id || '';
    const resolvedSite =
      (opts.workLocationId && activeWorkLocations.find((l) => l.id === opts.workLocationId)) ||
      (resolvedDept?.defaultSiteId &&
        activeWorkLocations.find((l) => l.id === resolvedDept.defaultSiteId)) ||
      activeWorkLocations.find((l) => l.departmentId === resolvedDept?.id) ||
      activeWorkLocations.find((l) => l.branchId === resolvedBranchId) ||
      activeWorkLocations[0];

    setAssignBranchId(resolvedBranchId);
    setAssignDeptId(resolvedDept?.id || '');
    setAssignUnitId(opts.unitId || '');
    setAssignSiteId(resolvedSite?.id || '');
    setAssignSyncOpenRollCall(true);
    setAssignModalOpen(true);
  };

  // Form Submit Handlers
  const handleSaveBranch = (e: React.FormEvent) => {
    e.preventDefault();
    setBranchError(null);
    const res = editingBranchId
      ? updateBranch(editingBranchId, branchForm)
      : addBranch(branchForm);
    if (!res.ok) {
      setBranchError(t(res.messageAr, res.messageEn));
      return;
    }
    setFeedback({ ok: true, text: t(res.messageAr, res.messageEn) });
    setBranchModalOpen(false);
    const created = res.data as Branch | undefined;
    if (created?.id) {
      setExpandedIds((prev) => new Set([...prev, `br:${created.id}`]));
      setSelectedNode({ kind: 'branch', id: created.id });
    }
  };

  const handleConfirmDeleteBranch = () => {
    if (!deletingBranchId) return;
    const res = deleteBranch(deletingBranchId, reassignBranchId || undefined);
    setFeedback({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
    if (res.ok) {
      if (selectedNode?.kind === 'branch' && selectedNode.id === deletingBranchId) {
        const nextBr = activeBranches.find((b) => b.id !== deletingBranchId);
        setSelectedNode(nextBr ? { kind: 'branch', id: nextBr.id } : null);
      }
      setDeletingBranchId(null);
    }
  };

  const handleSaveDepartment = (e: React.FormEvent) => {
    e.preventDefault();
    setDeptError(null);
    const payload: Omit<Department, 'id'> = {
      branchId: deptForm.branchId,
      parentDepartmentId: deptForm.parentDepartmentId || undefined,
      level: deptForm.parentDepartmentId ? 'section' : deptForm.level,
      defaultSiteId: deptForm.defaultSiteId || undefined,
      code: deptForm.code,
      nameAr: deptForm.nameAr,
      nameEn: deptForm.nameEn || deptForm.nameAr,
      managerEmployeeId: deptForm.managerEmployeeId || undefined,
    };
    const res = editingDeptId
      ? updateDepartment(editingDeptId, payload)
      : addDepartment(payload);
    if (!res.ok) {
      setDeptError(t(res.messageAr, res.messageEn));
      return;
    }
    setFeedback({ ok: true, text: t(res.messageAr, res.messageEn) });
    setDeptModalOpen(false);
    const created = res.data as Department | undefined;
    if (created?.id) {
      setExpandedIds((prev) => new Set([...prev, `br:${created.branchId}`, `dept:${created.id}`]));
      setSelectedNode({ kind: 'department', id: created.id });
    }
  };

  const handleConfirmDeleteDept = () => {
    if (!deletingDeptId) return;
    const res = deleteDepartment(deletingDeptId, reassignDeptId || undefined);
    setFeedback({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
    if (res.ok) {
      if (selectedNode?.kind === 'department' && selectedNode.id === deletingDeptId) {
        const nextDept = activeDepartments.find((d) => d.id !== deletingDeptId);
        setSelectedNode(nextDept ? { kind: 'department', id: nextDept.id } : null);
      }
      setDeletingDeptId(null);
    }
  };

  const handleSaveUnit = (e: React.FormEvent) => {
    e.preventDefault();
    setUnitError(null);
    const payload: Omit<AdministrativeUnit, 'id'> = {
      departmentId: unitForm.departmentId,
      siteId: unitForm.siteId || undefined,
      code: unitForm.code,
      nameAr: unitForm.nameAr,
      nameEn: unitForm.nameEn || unitForm.nameAr,
      commanderEmployeeId: unitForm.commanderEmployeeId || undefined,
    };
    const res = editingUnitId
      ? updateAdministrativeUnit(editingUnitId, payload)
      : addAdministrativeUnit(payload);
    if (!res.ok) {
      setUnitError(t(res.messageAr, res.messageEn));
      return;
    }
    setFeedback({ ok: true, text: t(res.messageAr, res.messageEn) });
    setUnitModalOpen(false);
    const created = res.data as AdministrativeUnit | undefined;
    if (created?.id) {
      setExpandedIds((prev) => new Set([...prev, `dept:${created.departmentId}`]));
      setSelectedNode({ kind: 'unit', id: created.id });
    }
  };

  const handleSaveSite = (e: React.FormEvent) => {
    e.preventDefault();
    setSiteError(null);
    const payload: Omit<WorkLocation, 'id'> = {
      branchId: siteForm.branchId,
      departmentId: siteForm.departmentId || undefined,
      code: siteForm.code ? siteForm.code.trim().toUpperCase() : undefined,
      nameAr: siteForm.nameAr,
      nameEn: siteForm.nameEn || siteForm.nameAr,
      latitude: Number(siteForm.latitude),
      longitude: Number(siteForm.longitude),
      radiusMeters: Number(siteForm.radiusMeters),
      isActive: siteForm.isActive,
    };
    const res = editingSiteId ? updateWorkLocation(editingSiteId, payload) : addWorkLocation(payload);
    if (!res.ok) {
      setSiteError(t(res.messageAr, res.messageEn));
      return;
    }
    setFeedback({ ok: true, text: t(res.messageAr, res.messageEn) });
    setSiteModalOpen(false);
    const created = res.data as WorkLocation | undefined;
    if (created?.id) {
      setSelectedNode({ kind: 'site', id: created.id });
    }
  };

  const handleConfirmDeleteSite = () => {
    if (!deletingSiteId) return;
    const res = deleteWorkLocation(deletingSiteId, reassignSiteId || undefined);
    setFeedback({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
    if (res.ok) {
      if (selectedNode?.kind === 'site' && selectedNode.id === deletingSiteId) {
        const nextSite = activeWorkLocations.find((l) => l.id !== deletingSiteId);
        setSelectedNode(nextSite ? { kind: 'site', id: nextSite.id } : null);
      }
      setDeletingSiteId(null);
    }
  };

  const handleAssignSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setAssignError(null);
    const res = assignEmployeesHierarchyPath({
      employeeIds: assignEmpIds,
      branchId: assignBranchId,
      departmentId: assignDeptId,
      unitId: assignUnitId || undefined,
      workLocationId: assignSiteId,
      syncOpenRollCall: assignSyncOpenRollCall,
    });
    if (!res.ok) {
      setAssignError(t(res.messageAr, res.messageEn));
      return;
    }
    setFeedback({ ok: true, text: t(res.messageAr, res.messageEn) });
    setAssignModalOpen(false);
    setSelectedEmpIds([]);
  };

  // Tree filtering matcher
  const qTree = treeSearch.trim().toLowerCase();
  const matchesBranchSubtree = (br: Branch): boolean => {
    if (!qTree) return true;
    if (
      br.nameAr.toLowerCase().includes(qTree) ||
      br.nameEn.toLowerCase().includes(qTree) ||
      br.code.toLowerCase().includes(qTree)
    ) {
      return true;
    }
    const brDepts = activeDepartments.filter((d) => d.branchId === br.id);
    if (
      brDepts.some(
        (d) =>
          d.nameAr.toLowerCase().includes(qTree) ||
          d.nameEn.toLowerCase().includes(qTree) ||
          d.code.toLowerCase().includes(qTree)
      )
    ) {
      return true;
    }
    const brDeptIds = new Set(brDepts.map((d) => d.id));
    if (
      units.some(
        (u) =>
          brDeptIds.has(u.departmentId) &&
          (u.nameAr.toLowerCase().includes(qTree) ||
            u.nameEn.toLowerCase().includes(qTree) ||
            u.code.toLowerCase().includes(qTree))
      )
    ) {
      return true;
    }
    return activeWorkLocations.some(
      (l) =>
        l.branchId === br.id &&
        (l.nameAr.toLowerCase().includes(qTree) ||
          l.nameEn.toLowerCase().includes(qTree) ||
          (l.code || '').toLowerCase().includes(qTree))
    );
  };

  // Recursive department tree renderer
  const renderDepartmentTreeNodes = (parentId: string | undefined, branchId: string, depth: number) => {
    const nodes = activeDepartments.filter(
      (d) =>
        d.branchId === branchId &&
        (parentId ? d.parentDepartmentId === parentId : !d.parentDepartmentId)
    );
    if (nodes.length === 0) return null;

    return (
      <div className="space-y-1">
        {nodes.map((dept) => {
          const childDepts = activeDepartments.filter((d) => d.parentDepartmentId === dept.id);
          const deptUnits = units.filter((u) => u.departmentId === dept.id);
          const deptSites = activeWorkLocations.filter((l) => l.departmentId === dept.id);
          const hasChildren =
            childDepts.length > 0 || deptUnits.length > 0 || deptSites.length > 0;
          const expandKey = `dept:${dept.id}`;
          const isExpanded = Boolean(qTree) || expandedIds.has(expandKey);
          const isSelected = selectedNode?.kind === 'department' && selectedNode.id === dept.id;
          const directStaffCount = activeEmployees.filter((e) => e.departmentId === dept.id).length;

          return (
            <div key={dept.id} className="space-y-1">
              <div
                className={`group flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border text-xs transition-colors ${
                  isSelected
                    ? 'border-teal-600 bg-teal-50/70 dark:bg-teal-950/40 text-slate-900 dark:text-white'
                    : 'border-transparent hover:bg-slate-100/80 dark:hover:bg-slate-800/60 text-slate-700 dark:text-slate-200'
                }`}
              >
                <div className="flex items-center gap-1.5 min-w-0 flex-1">
                  {hasChildren ? (
                    <button
                      type="button"
                      onClick={() => toggleExpand(expandKey)}
                      className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 shrink-0"
                      aria-label={t('توسيع أو طي', 'Toggle expand')}
                    >
                      {isExpanded ? (
                        <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
                      ) : lang === 'ar' ? (
                        <ChevronLeft className="w-3.5 h-3.5 text-slate-500" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
                      )}
                    </button>
                  ) : (
                    <span className="w-4 shrink-0" />
                  )}

                  <button
                    type="button"
                    onClick={() => setSelectedNode({ kind: 'department', id: dept.id })}
                    className="flex items-center gap-2 min-w-0 flex-1 text-start"
                  >
                    {dept.level === 'section' || dept.parentDepartmentId ? (
                      <Layers className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                    ) : (
                      <Building2 className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0" />
                    )}
                    <span className="font-semibold truncate">
                      {lang === 'ar' ? dept.nameAr : dept.nameEn}
                    </span>
                    <span className="font-mono text-[11px] text-slate-400 shrink-0">
                      {dept.code}
                    </span>
                  </button>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-[11px] font-mono tabular-nums text-slate-500">
                    {directStaffCount}
                  </span>
                  {canCreateDept && (
                    <button
                      type="button"
                      onClick={() =>
                        openAddDepartment({
                          branchId: dept.branchId,
                          parentDepartmentId: dept.id,
                          level: 'section',
                        })
                      }
                      title={t('إضافة قسم فرعي', 'Add Sub-Section')}
                      className="opacity-70 group-hover:opacity-100 p-1 rounded hover:bg-teal-100 dark:hover:bg-teal-900/50 text-teal-700 dark:text-teal-400"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {isExpanded && hasChildren && (
                <div className="ps-5 ms-3 border-s border-slate-200 dark:border-slate-800 space-y-1">
                  {depth < 4 && renderDepartmentTreeNodes(dept.id, branchId, depth + 1)}

                  {deptUnits.map((u) => {
                    const isUnitSelected =
                      selectedNode?.kind === 'unit' && selectedNode.id === u.id;
                    const unitStaffCount = activeEmployees.filter((e) => e.unitId === u.id).length;
                    return (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => setSelectedNode({ kind: 'unit', id: u.id })}
                        className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-xs text-start transition-colors ${
                          isUnitSelected
                            ? 'border-teal-600 bg-teal-50/70 dark:bg-teal-950/40 text-slate-900 dark:text-white'
                            : 'border-transparent hover:bg-slate-100/80 dark:hover:bg-slate-800/60 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <GitBranch className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                          <span className="truncate font-medium">
                            {lang === 'ar' ? u.nameAr : u.nameEn}
                          </span>
                          <span className="font-mono text-[11px] text-slate-400 shrink-0">
                            {u.code}
                          </span>
                        </span>
                        <span className="text-[11px] font-mono tabular-nums text-slate-500 shrink-0">
                          {unitStaffCount}
                        </span>
                      </button>
                    );
                  })}

                  {deptSites.map((site) => {
                    const isSiteSelected =
                      selectedNode?.kind === 'site' && selectedNode.id === site.id;
                    const siteStaffCount = activeEmployees.filter(
                      (e) => e.workLocationId === site.id
                    ).length;
                    return (
                      <button
                        key={site.id}
                        type="button"
                        onClick={() => setSelectedNode({ kind: 'site', id: site.id })}
                        className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-xs text-start transition-colors ${
                          isSiteSelected
                            ? 'border-teal-600 bg-teal-50/70 dark:bg-teal-950/40 text-slate-900 dark:text-white'
                            : 'border-transparent hover:bg-slate-100/80 dark:hover:bg-slate-800/60 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <MapPin className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                          <span className="truncate font-medium">
                            {lang === 'ar' ? site.nameAr : site.nameEn}
                          </span>
                          {site.code && (
                            <span className="font-mono text-[11px] text-slate-400 shrink-0">
                              {site.code}
                            </span>
                          )}
                        </span>
                        <span className="text-[11px] font-mono tabular-nums text-slate-500 shrink-0">
                          {siteStaffCount}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  // Inspector Panel Renderer for Selected Tree Node
  const renderSelectedNodeInspector = () => {
    if (!selectedNode) {
      return (
        <div className="h-full min-h-[320px] flex flex-col items-center justify-center p-8 text-center text-xs text-slate-500">
          <FolderTree className="w-8 h-8 text-slate-300 dark:text-slate-600 mb-2" />
          <p className="font-semibold text-slate-700 dark:text-slate-300">
            {t('اختر أي عنصر من الشجرة لعرض مساره الهرمي وتعديل ارتباطاته', 'Select any node in the hierarchy tree to inspect and edit its path')}
          </p>
        </div>
      );
    }

    if (selectedNode.kind === 'branch') {
      const br = activeBranches.find((b) => b.id === selectedNode.id);
      if (!br) return null;
      const brDepts = activeDepartments.filter((d) => d.branchId === br.id);
      const brSites = activeWorkLocations.filter((l) => l.branchId === br.id);
      const brStaff = activeEmployees.filter((e) => e.branchId === br.id);

      return (
        <div className="p-5 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div className="space-y-1">
              <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                <span>{t('المستوى الأول', 'Tier 1')}</span>
                <span>·</span>
                <span className="font-mono">{br.code}</span>
                <span>·</span>
                <span>{lang === 'ar' ? br.cityAr : br.cityEn}</span>
              </div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {lang === 'ar' ? br.nameAr : br.nameEn}
              </h3>
              <p className="text-xs text-slate-500">{lang === 'ar' ? br.nameEn : br.nameAr}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {canCreateDept && (
                <button
                  type="button"
                  onClick={() => openAddDepartment({ branchId: br.id, level: 'directorate' })}
                  className="px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {t('إضافة إدارة', 'Add Directorate')}
                </button>
              )}
              {canCreateSite && (
                <button
                  type="button"
                  onClick={() => openAddSite({ branchId: br.id })}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <MapPin className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                  {t('إضافة موقع', 'Add Site')}
                </button>
              )}
              {canEditDept && (
                <button
                  type="button"
                  onClick={() => openEditBranch(br)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  {t('تعديل', 'Edit')}
                </button>
              )}
              {canDeleteDept && activeBranches.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    const alt = activeBranches.find((b) => b.id !== br.id)?.id || '';
                    setReassignBranchId(alt);
                    setDeletingBranchId(br.id);
                  }}
                  className="px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-900/70 hover:bg-red-50 dark:hover:bg-red-950/40 text-red-700 dark:text-red-400 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {t('أرشفة / حذف', 'Archive')}
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
              <p className="text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                {brDepts.length}
              </p>
              <p className="text-[11px] text-slate-500">{t('إدارات وأقسام', 'Depts & Sections')}</p>
            </div>
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
              <p className="text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                {brSites.length}
              </p>
              <p className="text-[11px] text-slate-500">{t('مواقع إدارية', 'Admin Sites')}</p>
            </div>
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
              <p className="text-lg font-bold tabular-nums text-teal-700 dark:text-teal-400">
                {brStaff.length}
              </p>
              <p className="text-[11px] text-slate-500">{t('أفراد مرتبطون', 'Linked Staff')}</p>
            </div>
          </div>

          {renderLinkedStaffSection(brStaff, {
            branchId: br.id,
            departmentId: brDepts[0]?.id,
            workLocationId: brSites[0]?.id,
          })}
        </div>
      );
    }

    if (selectedNode.kind === 'department') {
      const dept = activeDepartments.find((d) => d.id === selectedNode.id);
      if (!dept) return null;
      const mgr = dept.managerEmployeeId
        ? activeEmployees.find((e) => e.id === dept.managerEmployeeId)
        : undefined;
      const defSite = dept.defaultSiteId
        ? activeWorkLocations.find((l) => l.id === dept.defaultSiteId)
        : undefined;
      const childSections = activeDepartments.filter((d) => d.parentDepartmentId === dept.id);
      const deptUnits = units.filter((u) => u.departmentId === dept.id);
      const deptSites = activeWorkLocations.filter((l) => l.departmentId === dept.id);
      const deptStaff = activeEmployees.filter((e) => e.departmentId === dept.id);

      return (
        <div className="p-5 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div className="space-y-1 min-w-0">
              <p className="text-[11px] text-slate-500 truncate">{getDepartmentPathText(dept)}</p>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {lang === 'ar' ? dept.nameAr : dept.nameEn}
                </h3>
                <span className="font-mono text-xs text-teal-700 dark:text-teal-400 font-semibold">
                  {dept.code}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span>
                  {dept.parentDepartmentId || dept.level === 'section'
                    ? t('قسم فرعي', 'Sub-Section')
                    : t('إدارة رئيسية', 'Directorate')}
                </span>
                <span>·</span>
                <span>
                  {t('المسؤول:', 'Head:')}{' '}
                  {mgr ? (lang === 'ar' ? mgr.fullNameAr : mgr.fullNameEn) : t('غير محدد', 'Unassigned')}
                </span>
                <span>·</span>
                <span>
                  {t('الموقع الافتراضي:', 'Default Site:')}{' '}
                  {defSite
                    ? lang === 'ar'
                      ? defSite.nameAr
                      : defSite.nameEn
                    : t('غير محدد', 'None')}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {canCreateDept && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      openAddDepartment({
                        branchId: dept.branchId,
                        parentDepartmentId: dept.id,
                        level: 'section',
                      })
                    }
                    className="px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {t('إضافة قسم فرعي', 'Add Section')}
                  </button>
                  <button
                    type="button"
                    onClick={() => openAddUnit(dept.id, dept.defaultSiteId)}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <GitBranch className="w-3.5 h-3.5 text-amber-600" />
                    {t('إضافة وحدة', 'Add Unit')}
                  </button>
                </>
              )}
              {canCreateSite && (
                <button
                  type="button"
                  onClick={() => openAddSite({ branchId: dept.branchId, departmentId: dept.id })}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <MapPin className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                  {t('ربط موقع جديد', 'Add Site')}
                </button>
              )}
              {canEditDept && (
                <button
                  type="button"
                  onClick={() => openEditDepartment(dept)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  {t('تعديل المسار', 'Edit Path')}
                </button>
              )}
              {canDeleteDept && activeDepartments.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    const alt = activeDepartments.find((d) => d.id !== dept.id)?.id || '';
                    setReassignDeptId(alt);
                    setDeletingDeptId(dept.id);
                  }}
                  className="px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-900/70 hover:bg-red-50 dark:hover:bg-red-950/40 text-red-700 dark:text-red-400 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {t('أرشفة / حذف', 'Archive')}
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-4 gap-2.5 text-center">
            <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
              <p className="text-base font-bold tabular-nums">{childSections.length}</p>
              <p className="text-[11px] text-slate-500">{t('أقسام فرعية', 'Sub-Sections')}</p>
            </div>
            <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
              <p className="text-base font-bold tabular-nums">{deptUnits.length}</p>
              <p className="text-[11px] text-slate-500">{t('وحدات إدارية', 'Admin Units')}</p>
            </div>
            <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
              <p className="text-base font-bold tabular-nums">{deptSites.length}</p>
              <p className="text-[11px] text-slate-500">{t('مواقع مرتبطة', 'Linked Sites')}</p>
            </div>
            <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
              <p className="text-base font-bold tabular-nums text-teal-700 dark:text-teal-400">
                {deptStaff.length}
              </p>
              <p className="text-[11px] text-slate-500">{t('إجمالي الأفراد', 'Personnel')}</p>
            </div>
          </div>

          {renderLinkedStaffSection(deptStaff, {
            branchId: dept.branchId,
            departmentId: dept.id,
            workLocationId: dept.defaultSiteId || deptSites[0]?.id,
          })}
        </div>
      );
    }

    if (selectedNode.kind === 'unit') {
      const unit = units.find((u) => u.id === selectedNode.id);
      if (!unit) return null;
      const parentDept = activeDepartments.find((d) => d.id === unit.departmentId);
      const unitSite = unit.siteId
        ? activeWorkLocations.find((l) => l.id === unit.siteId)
        : undefined;
      const cmdr = unit.commanderEmployeeId
        ? activeEmployees.find((e) => e.id === unit.commanderEmployeeId)
        : undefined;
      const unitStaff = activeEmployees.filter((e) => e.unitId === unit.id);

      return (
        <div className="p-5 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div className="space-y-1">
              <p className="text-[11px] text-slate-500">
                {parentDept ? getDepartmentPathText(parentDept) : t('غير مربوط بإدارة', 'No parent department')}
              </p>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {lang === 'ar' ? unit.nameAr : unit.nameEn}
                </h3>
                <span className="font-mono text-xs text-teal-700 dark:text-teal-400 font-semibold">
                  {unit.code}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                {t('الموقع الإداري المرتبط:', 'Linked Site:')}{' '}
                {unitSite
                  ? lang === 'ar'
                    ? unitSite.nameAr
                    : unitSite.nameEn
                  : t('غير محدد', 'Unassigned')}
                {' · '}
                {t('القائد/المسؤول:', 'Commander:')}{' '}
                {cmdr ? (lang === 'ar' ? cmdr.fullNameAr : cmdr.fullNameEn) : t('غير محدد', 'None')}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {canEditDept && (
                <button
                  type="button"
                  onClick={() => openEditUnit(unit)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  {t('تعديل الوحدة', 'Edit Unit')}
                </button>
              )}
              {canDeleteDept && (
                <button
                  type="button"
                  onClick={() => {
                    const res = deleteAdministrativeUnit(unit.id);
                    setFeedback({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
                    if (res.ok) setSelectedNode(parentDept ? { kind: 'department', id: parentDept.id } : null);
                  }}
                  className="px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-900/70 hover:bg-red-50 dark:hover:bg-red-950/40 text-red-700 dark:text-red-400 text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {t('أرشفة', 'Archive')}
                </button>
              )}
            </div>
          </div>

          {renderLinkedStaffSection(unitStaff, {
            branchId: parentDept?.branchId,
            departmentId: unit.departmentId,
            unitId: unit.id,
            workLocationId: unit.siteId || parentDept?.defaultSiteId,
          })}
        </div>
      );
    }

    if (selectedNode.kind === 'site') {
      const site = activeWorkLocations.find((l) => l.id === selectedNode.id);
      if (!site) return null;
      const br = activeBranches.find((b) => b.id === site.branchId);
      const dept = site.departmentId
        ? activeDepartments.find((d) => d.id === site.departmentId)
        : undefined;
      const siteStaff = activeEmployees.filter((e) => e.workLocationId === site.id);

      return (
        <div className="p-5 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div className="space-y-1">
              <div className="text-[11px] text-slate-500 flex items-center gap-1.5 flex-wrap">
                <span>{br ? (lang === 'ar' ? br.nameAr : br.nameEn) : t('قطاع غير محدد', 'Unassigned Sector')}</span>
                <span>/</span>
                <span>
                  {dept
                    ? lang === 'ar'
                      ? dept.nameAr
                      : dept.nameEn
                    : t('موقع مشترك بدون إدارة محددة', 'Shared Site (No Specific Dept)')}
                </span>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {lang === 'ar' ? site.nameAr : site.nameEn}
                </h3>
                {site.code && (
                  <span className="font-mono text-xs text-teal-700 dark:text-teal-400 font-semibold">
                    {site.code}
                  </span>
                )}
              </div>
              <p className="text-xs font-mono tabular-nums text-slate-500">
                {site.latitude.toFixed(5)}, {site.longitude.toFixed(5)} · {t('النطاق:', 'Radius:')}{' '}
                {site.radiusMeters}m ·{' '}
                <span className={site.isActive ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600'}>
                  {site.isActive ? t('موقع نشط', 'Active') : t('موقع معطل', 'Inactive')}
                </span>
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {canEditSite && (
                <button
                  type="button"
                  onClick={() => openEditSite(site)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  {t('تعديل الموقع وربطه', 'Edit Site & Path')}
                </button>
              )}
              {canDeleteSite && activeWorkLocations.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    const alt = activeWorkLocations.find((l) => l.id !== site.id)?.id || '';
                    setReassignSiteId(alt);
                    setDeletingSiteId(site.id);
                  }}
                  className="px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-900/70 hover:bg-red-50 dark:hover:bg-red-950/40 text-red-700 dark:text-red-400 text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {t('أرشفة / حذف', 'Archive')}
                </button>
              )}
            </div>
          </div>

          {renderLinkedStaffSection(siteStaff, {
            branchId: site.branchId,
            departmentId: site.departmentId || activeDepartments.find((d) => d.branchId === site.branchId)?.id,
            workLocationId: site.id,
          })}
        </div>
      );
    }

    return null;
  };

  const renderLinkedStaffSection = (
    staffList: Employee[],
    assignPreset: {
      branchId?: string;
      departmentId?: string;
      unitId?: string;
      workLocationId?: string;
    }
  ) => (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
          <Users className="w-4 h-4 text-teal-700 dark:text-teal-400" />
          <span>{t('الأفراد المرتبطون بهذا المسار', 'Personnel Linked to This Path')}</span>
          <span className="font-mono tabular-nums text-slate-500">({staffList.length})</span>
        </h4>
        {canBindStaff && (
          <button
            type="button"
            onClick={() =>
              openAssignPathModal({
                empIds: [],
                showPicker: true,
                ...assignPreset,
              })
            }
            className="px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Link2 className="w-3.5 h-3.5" />
            {t('ربط / نقل أفراد إلى هنا', 'Link / Reassign Personnel')}
          </button>
        )}
      </div>

      {staffList.length === 0 ? (
        <div className="p-6 rounded-lg border border-dashed border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500">
          {t(
            'لا يوجد أفراد مرتبطون بهذا المسار حالياً. استخدم زر "ربط / نقل أفراد" لإلحاقهم.',
            'No personnel linked to this path yet. Use "Link / Reassign Personnel" to assign staff.'
          )}
        </div>
      ) : (
        <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800 max-h-72 overflow-y-auto">
          {staffList.map((emp) => {
            const diag = employeeDiagnosticsMap.get(emp.id);
            return (
              <div
                key={emp.id}
                className="px-3 py-2 flex items-center justify-between gap-3 text-xs hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <EmployeeAvatar employee={emp} size="sm" />
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 dark:text-white truncate">
                      {lang === 'ar' ? emp.fullNameAr : emp.fullNameEn}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">
                      <span className="font-mono">{emp.employeeNumber}</span>
                      {' · '}
                      {diag?.site
                        ? lang === 'ar'
                          ? diag.site.nameAr
                          : diag.site.nameEn
                        : t('بدون موقع إداري', 'No site')}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {!diag?.valid && (
                    <span className="text-[11px] text-amber-700 dark:text-amber-400 font-medium">
                      {t('تعارض مسار', 'Mismatch')}
                    </span>
                  )}
                  {canBindStaff && (
                    <button
                      type="button"
                      onClick={() =>
                        openAssignPathModal({
                          empIds: [emp.id],
                          showPicker: false,
                          branchId: emp.branchId,
                          departmentId: emp.departmentId,
                          unitId: emp.unitId,
                          workLocationId: emp.workLocationId,
                        })
                      }
                      className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium whitespace-nowrap"
                    >
                      {t('تعديل المسار', 'Edit Path')}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  const unlinkedSites = useMemo(
    () =>
      activeWorkLocations.filter(
        (l) => !l.departmentId || !activeDepartments.some((d) => d.id === l.departmentId)
      ),
    [activeWorkLocations, activeDepartments]
  );

  // Filtered Lists for Catalog SubTabs
  const qCat = catalogSearch.trim().toLowerCase();

  return (
    <div className="space-y-5">
      {/* 1. Compact 4-Column Metric Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {t('المعسكرات والقطاعات', 'Camps & Sectors')}
          </p>
          <p className="text-xl font-bold tabular-nums text-slate-900 dark:text-white mt-0.5">
            {activeBranches.length}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">{t('المستوى القيادي الأعلى', 'Top-tier commands')}</p>
        </div>

        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {t('الإدارات والأقسام والوحدات', 'Directorates, Sections & Units')}
          </p>
          <p className="text-xl font-bold tabular-nums text-slate-900 dark:text-white mt-0.5">
            {activeDepartments.length + units.length}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
            {metrics.directoratesCount} {t('إدارات', 'directorates')} · {metrics.sectionsCount}{' '}
            {t('أقسام', 'sections')} · {units.length} {t('وحدات', 'units')}
          </p>
        </div>

        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {t('المواقع الإدارية المعتمدة', 'Administrative Sites')}
          </p>
          <p className="text-xl font-bold tabular-nums text-slate-900 dark:text-white mt-0.5">
            {activeWorkLocations.length}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
            {metrics.activeSitesCount} {t('نشط', 'active')} · {unlinkedSites.length}{' '}
            {t('بحاجة لربط إدارة', 'unlinked to dept')}
          </p>
        </div>

        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {t('سلامة ربط الأفراد بالمواقع', 'Hierarchy Binding Health')}
          </p>
          <p
            className={`text-xl font-bold tabular-nums mt-0.5 ${
              metrics.issueStaff === 0
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-amber-700 dark:text-amber-400'
            }`}
          >
            {metrics.compliancePct}%
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
            {metrics.validStaff}/{activeEmployees.length} {t('متطابق', 'aligned')}
            {metrics.issueStaff > 0 && ` · ${metrics.issueStaff} ${t('يتطلب مراجعة', 'needs review')}`}
          </p>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`px-4 py-2.5 rounded-lg border text-xs flex items-center justify-between gap-3 ${
            feedback.ok
              ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200'
              : 'border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200'
          }`}
        >
          <span>{feedback.text}</span>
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

      {/* 2. Workspace Navigation Tabs & Creation Actions */}
      <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-950">
          <button
            type="button"
            onClick={() => setActiveTab('explorer')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
              activeTab === 'explorer'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Network className="w-3.5 h-3.5" />
            {t('شجرة المسارات الهرمية', 'Hierarchy Tree & Editor')}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('binding')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
              activeTab === 'binding'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Link2 className="w-3.5 h-3.5" />
            {t('ربط الأفراد بالمواقع الإدارية', 'Personnel Path Binding')}
            {metrics.issueStaff > 0 && (
              <span className="font-mono tabular-nums text-amber-700 dark:text-amber-400">
                ({metrics.issueStaff})
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('catalog')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
              activeTab === 'catalog'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            {t('دليل الإدارات والأقسام والمواقع', 'Structure Catalog')}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('archive')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
              activeTab === 'archive'
                ? 'bg-white dark:bg-slate-800 text-amber-800 dark:text-amber-300 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Archive className="w-3.5 h-3.5" />
            {t('الأرشيف', 'Archive')}
            {archivedEntities.length > 0 && (
              <span className="font-mono tabular-nums text-amber-700 dark:text-amber-400">
                ({archivedEntities.length})
              </span>
            )}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canCreateDept && (
            <>
              <button
                type="button"
                onClick={openAddBranch}
                className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                {t('قطاع / معسكر', 'Sector')}
              </button>
              <button
                type="button"
                onClick={() => openAddDepartment({ level: 'directorate' })}
                className="min-h-[36px] px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                {t('إضافة إدارة / قسم', 'Add Dept / Section')}
              </button>
            </>
          )}
          {canCreateSite && (
            <button
              type="button"
              onClick={() => openAddSite()}
              className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <MapPin className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
              {t('موقع إداري', 'Add Site')}
            </button>
          )}
        </div>
      </div>

      {/* 3A. Tab 1: Hierarchy Tree Explorer & Node Inspector */}
      {activeTab === 'explorer' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left Pane: Tree */}
          <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="p-3.5 border-b border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                  {t('المسارات الهرمية للمنظومة', 'System Hierarchy Paths')}
                </h3>
                <div className="flex items-center gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={expandAll}
                    className="text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap"
                  >
                    {t('توسيع الكل', 'Expand All')}
                  </button>
                  <span className="text-slate-300 dark:text-slate-700">|</span>
                  <button
                    type="button"
                    onClick={collapseAll}
                    className="text-slate-500 hover:underline whitespace-nowrap"
                  >
                    {t('طي الكل', 'Collapse')}
                  </button>
                </div>
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
                <input
                  type="text"
                  value={treeSearch}
                  onChange={(e) => setTreeSearch(e.target.value)}
                  placeholder={t(
                    'تصفية الشجرة بالاسم أو الرمز...',
                    'Filter hierarchy by name or code...'
                  )}
                  className="w-full ps-8 pe-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>

            <div className="p-3 space-y-2 max-h-[620px] overflow-y-auto">
              {activeBranches.filter(matchesBranchSubtree).map((br) => {
                const brKey = `br:${br.id}`;
                const isBrExpanded = Boolean(qTree) || expandedIds.has(brKey);
                const isBrSelected = selectedNode?.kind === 'branch' && selectedNode.id === br.id;
                const brStaffCount = activeEmployees.filter((e) => e.branchId === br.id).length;

                return (
                  <div key={br.id} className="space-y-1">
                    <div
                      className={`group flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border text-xs transition-colors ${
                        isBrSelected
                          ? 'border-teal-600 bg-teal-50/70 dark:bg-teal-950/40 text-slate-900 dark:text-white'
                          : 'border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 text-slate-900 dark:text-slate-100 hover:bg-slate-100/80 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => toggleExpand(brKey)}
                          className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 shrink-0"
                        >
                          {isBrExpanded ? (
                            <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
                          ) : lang === 'ar' ? (
                            <ChevronLeft className="w-3.5 h-3.5 text-slate-500" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedNode({ kind: 'branch', id: br.id })}
                          className="flex items-center gap-2 min-w-0 flex-1 text-start"
                        >
                          <FolderTree className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
                          <span className="font-bold truncate">
                            {lang === 'ar' ? br.nameAr : br.nameEn}
                          </span>
                          <span className="font-mono text-[11px] text-slate-400 shrink-0">
                            {br.code}
                          </span>
                        </button>
                      </div>
                      <span className="text-[11px] font-mono tabular-nums text-slate-500 shrink-0">
                        {brStaffCount}
                      </span>
                    </div>

                    {isBrExpanded && (
                      <div className="ps-3 ms-3 border-s border-slate-200 dark:border-slate-800 space-y-1">
                        {renderDepartmentTreeNodes(undefined, br.id, 1)}
                      </div>
                    )}
                  </div>
                );
              })}

              {unlinkedSites.length > 0 && (
                <div className="pt-3 mt-2 border-t border-slate-200 dark:border-slate-800 space-y-1">
                  <p className="px-2 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                    {t('مواقع غير مربوطة بإدارة مباشرة', 'Sites Not Linked to a Department')} (
                    <span className="font-mono tabular-nums">{unlinkedSites.length}</span>)
                  </p>
                  {unlinkedSites.map((site) => {
                    const isSiteSel =
                      selectedNode?.kind === 'site' && selectedNode.id === site.id;
                    return (
                      <button
                        key={site.id}
                        type="button"
                        onClick={() => setSelectedNode({ kind: 'site', id: site.id })}
                        className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-xs text-start ${
                          isSiteSel
                            ? 'border-teal-600 bg-teal-50/70 dark:bg-teal-950/40'
                            : 'border-transparent hover:bg-slate-100 dark:hover:bg-slate-800/60'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <MapPin className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          <span className="truncate">{lang === 'ar' ? site.nameAr : site.nameEn}</span>
                        </span>
                        <span className="font-mono text-[11px] tabular-nums text-slate-500 shrink-0">
                          {activeEmployees.filter((e) => e.workLocationId === site.id).length}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Right Pane: Selected Node Inspector */}
          <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            {renderSelectedNodeInspector()}
          </div>
        </div>
      )}

      {/* 3B. Tab 2: Personnel-to-Site & Hierarchy Binding Matrix */}
      {activeTab === 'binding' && (
        <div className="space-y-4">
          <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
              <div className="relative flex-1 min-w-[200px] max-w-xs">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
                <input
                  type="text"
                  value={bindingSearch}
                  onChange={(e) => setBindingSearch(e.target.value)}
                  placeholder={t('بحث بالاسم أو الرقم الوظيفي...', 'Search personnel...')}
                  className="w-full ps-8 pe-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-950">
                {(
                  [
                    { key: 'all', label: t('الكل', 'All') },
                    {
                      key: 'issues',
                      label: t(`يحتاج مراجعة (${metrics.issueStaff})`, `Issues (${metrics.issueStaff})`),
                    },
                    { key: 'valid', label: t('متطابق', 'Aligned') },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setBindingStatusFilter(item.key)}
                    className={`px-2.5 py-1 rounded text-[11px] font-semibold whitespace-nowrap ${
                      bindingStatusFilter === item.key
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <select
                value={bindingDeptFilter}
                onChange={(e) => setBindingDeptFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="all">{t('كل الإدارات والأقسام', 'All Departments')}</option>
                {activeDepartments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {lang === 'ar' ? d.nameAr : d.nameEn}
                  </option>
                ))}
              </select>

              <select
                value={bindingSiteFilter}
                onChange={(e) => setBindingSiteFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="all">{t('كل المواقع الإدارية', 'All Sites')}</option>
                {activeWorkLocations.map((l) => (
                  <option key={l.id} value={l.id}>
                    {lang === 'ar' ? l.nameAr : l.nameEn}
                  </option>
                ))}
              </select>
            </div>

            {canBindStaff && selectedEmpIds.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const first = activeEmployees.find((e) => e.id === selectedEmpIds[0]);
                  openAssignPathModal({
                    empIds: selectedEmpIds,
                    showPicker: false,
                    branchId: first?.branchId,
                    departmentId: first?.departmentId,
                    unitId: first?.unitId,
                    workLocationId: first?.workLocationId,
                  });
                }}
                className="min-h-[36px] px-4 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Link2 className="w-3.5 h-3.5" />
                {t(
                  `تعيين المسار الهرمي للمحددين (${selectedEmpIds.length})`,
                  `Assign Hierarchy (${selectedEmpIds.length})`
                )}
              </button>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                <tr>
                  {canBindStaff && (
                    <th className="py-2.5 px-3 text-start w-10">
                      <input
                        type="checkbox"
                        checked={
                          filteredBindingEmployees.length > 0 &&
                          filteredBindingEmployees.every((e) => selectedEmpIds.includes(e.id))
                        }
                        onChange={() => {
                          const allSelected = filteredBindingEmployees.every((e) =>
                            selectedEmpIds.includes(e.id)
                          );
                          if (allSelected) {
                            const visible = new Set(filteredBindingEmployees.map((e) => e.id));
                            setSelectedEmpIds((prev) => prev.filter((id) => !visible.has(id)));
                          } else {
                            setSelectedEmpIds((prev) =>
                              Array.from(
                                new Set([...prev, ...filteredBindingEmployees.map((e) => e.id)])
                              )
                            );
                          }
                        }}
                      />
                    </th>
                  )}
                  <th className="py-2.5 px-3 text-start">{t('الرقم الوظيفي', 'Code')}</th>
                  <th className="py-2.5 px-3 text-start">{t('الفرد / الموظف', 'Personnel')}</th>
                  <th className="py-2.5 px-3 text-start">{t('القطاع / المعسكر', 'Sector')}</th>
                  <th className="py-2.5 px-3 text-start">{t('الإدارة والقسم', 'Department & Section')}</th>
                  <th className="py-2.5 px-3 text-start">{t('الوحدة الإدارية', 'Unit')}</th>
                  <th className="py-2.5 px-3 text-start">{t('الموقع الإداري', 'Admin Site')}</th>
                  <th className="py-2.5 px-3 text-start">{t('حالة الربط', 'Path Health')}</th>
                  {canBindStaff && <th className="py-2.5 px-3 text-end">{t('إجراء', 'Action')}</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredBindingEmployees.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-slate-500">
                      {t('لا توجد سجلات مطابقة.', 'No matching personnel records.')}
                    </td>
                  </tr>
                ) : (
                  filteredBindingEmployees.map((emp) => {
                    const diag = employeeDiagnosticsMap.get(emp.id)!;
                    const checked = selectedEmpIds.includes(emp.id);
                    return (
                      <tr
                        key={emp.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        {canBindStaff && (
                          <td className="py-2.5 px-3">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setSelectedEmpIds((prev) =>
                                  checked ? prev.filter((id) => id !== emp.id) : [...prev, emp.id]
                                )
                              }
                            />
                          </td>
                        )}
                        <td className="py-2.5 px-3 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {emp.employeeNumber}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {lang === 'ar' ? emp.fullNameAr : emp.fullNameEn}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {lang === 'ar' ? emp.rankAr : emp.rankEn}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300">
                          {diag.branch
                            ? lang === 'ar'
                              ? diag.branch.nameAr
                              : diag.branch.nameEn
                            : '—'}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="text-slate-900 dark:text-slate-100 font-medium">
                            {diag.department
                              ? lang === 'ar'
                                ? diag.department.nameAr
                                : diag.department.nameEn
                              : '—'}
                          </div>
                          {diag.parentDepartment && (
                            <div className="text-[11px] text-slate-400">
                              {t('تتبع:', 'Under:')}{' '}
                              {lang === 'ar'
                                ? diag.parentDepartment.nameAr
                                : diag.parentDepartment.nameEn}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                          {diag.unit
                            ? lang === 'ar'
                              ? diag.unit.nameAr
                              : diag.unit.nameEn
                            : '—'}
                        </td>
                        <td className="py-2.5 px-3 font-medium text-slate-800 dark:text-slate-200">
                          {diag.site
                            ? lang === 'ar'
                              ? diag.site.nameAr
                              : diag.site.nameEn
                            : '—'}
                        </td>
                        <td className="py-2.5 px-3">
                          {diag.valid ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium whitespace-nowrap">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              {t('مسار صحيح', 'Aligned')}
                            </span>
                          ) : (
                            <span
                              title={(lang === 'ar' ? diag.issuesAr : diag.issuesEn).join(' · ')}
                              className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-medium"
                            >
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate max-w-[180px]">
                                {(lang === 'ar' ? diag.issuesAr : diag.issuesEn)[0]}
                              </span>
                            </span>
                          )}
                        </td>
                        {canBindStaff && (
                          <td className="py-2.5 px-3 text-end">
                            <button
                              type="button"
                              onClick={() =>
                                openAssignPathModal({
                                  empIds: [emp.id],
                                  showPicker: false,
                                  branchId: emp.branchId,
                                  departmentId: emp.departmentId,
                                  unitId: emp.unitId,
                                  workLocationId: emp.workLocationId,
                                })
                              }
                              className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium whitespace-nowrap"
                            >
                              {t('تعديل الربط', 'Reassign')}
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 3C. Tab 3: Structure Catalog Tables */}
      {activeTab === 'catalog' && (
        <div className="space-y-4">
          <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-950">
              {(
                [
                  { key: 'departments', label: t('الإدارات والأقسام', 'Departments & Sections') },
                  { key: 'units', label: t('الوحدات الإدارية', 'Administrative Units') },
                  { key: 'sites', label: t('المواقع الإدارية', 'Administrative Sites') },
                  { key: 'branches', label: t('القطاعات والمعسكرات', 'Camps & Sectors') },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setCatalogSubTab(tab.key)}
                  className={`px-3 py-1.5 rounded text-xs font-semibold whitespace-nowrap ${
                    catalogSubTab === tab.key
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative min-w-[220px] flex-1 max-w-xs">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
              <input
                type="text"
                value={catalogSearch}
                onChange={(e) => setCatalogSearch(e.target.value)}
                placeholder={t('بحث في الدليل...', 'Search catalog...')}
                className="w-full ps-8 pe-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            {catalogSubTab === 'departments' && (
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                  <tr>
                    <th className="py-2.5 px-3 text-start">{t('الرمز', 'Code')}</th>
                    <th className="py-2.5 px-3 text-start">{t('الإدارة / القسم', 'Name')}</th>
                    <th className="py-2.5 px-3 text-start">{t('المستوى', 'Level')}</th>
                    <th className="py-2.5 px-3 text-start">{t('المسار الأعلى', 'Parent Path')}</th>
                    <th className="py-2.5 px-3 text-start">{t('الموقع الافتراضي', 'Default Site')}</th>
                    <th className="py-2.5 px-3 text-end">{t('الأفراد', 'Staff')}</th>
                    <th className="py-2.5 px-3 text-end">{t('إجراءات', 'Actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {activeDepartments
                    .filter(
                      (d) =>
                        !qCat ||
                        d.nameAr.toLowerCase().includes(qCat) ||
                        d.nameEn.toLowerCase().includes(qCat) ||
                        d.code.toLowerCase().includes(qCat)
                    )
                    .map((d) => {
                      const br = activeBranches.find((b) => b.id === d.branchId);
                      const parent = d.parentDepartmentId
                        ? activeDepartments.find((p) => p.id === d.parentDepartmentId)
                        : undefined;
                      const defSite = d.defaultSiteId
                        ? activeWorkLocations.find((l) => l.id === d.defaultSiteId)
                        : undefined;
                      const count = activeEmployees.filter((e) => e.departmentId === d.id).length;

                      return (
                        <tr key={d.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="py-2.5 px-3 font-mono font-semibold text-teal-700 dark:text-teal-400">
                            {d.code}
                          </td>
                          <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-white">
                            {lang === 'ar' ? d.nameAr : d.nameEn}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                            {d.parentDepartmentId || d.level === 'section'
                              ? t('قسم فرعي', 'Sub-Section')
                              : t('إدارة رئيسية', 'Directorate')}
                          </td>
                          <td className="py-2.5 px-3 text-slate-500">
                            {br ? (lang === 'ar' ? br.nameAr : br.nameEn) : '—'}
                            {parent ? ` / ${lang === 'ar' ? parent.nameAr : parent.nameEn}` : ''}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                            {defSite ? (lang === 'ar' ? defSite.nameAr : defSite.nameEn) : '—'}
                          </td>
                          <td className="py-2.5 px-3 text-end font-mono tabular-nums">{count}</td>
                          <td className="py-2.5 px-3 text-end space-x-1 space-x-reverse whitespace-nowrap">
                            {canEditDept && (
                              <button
                                type="button"
                                onClick={() => openEditDepartment(d)}
                                className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                              >
                                {t('تعديل', 'Edit')}
                              </button>
                            )}
                            {canDeleteDept && activeDepartments.length > 1 && (
                              <button
                                type="button"
                                onClick={() => {
                                  const alt = activeDepartments.find((x) => x.id !== d.id)?.id || '';
                                  setReassignDeptId(alt);
                                  setDeletingDeptId(d.id);
                                }}
                                className="px-2 py-1 rounded border border-red-200 dark:border-red-900 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
                              >
                                {t('أرشفة', 'Archive')}
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            )}

            {catalogSubTab === 'units' && (
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                  <tr>
                    <th className="py-2.5 px-3 text-start">{t('الرمز', 'Code')}</th>
                    <th className="py-2.5 px-3 text-start">{t('الوحدة الإدارية', 'Unit Name')}</th>
                    <th className="py-2.5 px-3 text-start">{t('الإدارة التابعة لها', 'Department')}</th>
                    <th className="py-2.5 px-3 text-start">{t('الموقع المرتبط', 'Linked Site')}</th>
                    <th className="py-2.5 px-3 text-end">{t('الأفراد', 'Staff')}</th>
                    <th className="py-2.5 px-3 text-end">{t('إجراءات', 'Actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {units
                    .filter(
                      (u) =>
                        !qCat ||
                        u.nameAr.toLowerCase().includes(qCat) ||
                        u.nameEn.toLowerCase().includes(qCat) ||
                        u.code.toLowerCase().includes(qCat)
                    )
                    .map((u) => {
                      const dept = activeDepartments.find((d) => d.id === u.departmentId);
                      const site = u.siteId
                        ? activeWorkLocations.find((l) => l.id === u.siteId)
                        : undefined;
                      const count = activeEmployees.filter((e) => e.unitId === u.id).length;

                      return (
                        <tr key={u.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="py-2.5 px-3 font-mono font-semibold text-teal-700 dark:text-teal-400">
                            {u.code}
                          </td>
                          <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-white">
                            {lang === 'ar' ? u.nameAr : u.nameEn}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                            {dept ? (lang === 'ar' ? dept.nameAr : dept.nameEn) : '—'}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                            {site ? (lang === 'ar' ? site.nameAr : site.nameEn) : '—'}
                          </td>
                          <td className="py-2.5 px-3 text-end font-mono tabular-nums">{count}</td>
                          <td className="py-2.5 px-3 text-end space-x-1 space-x-reverse whitespace-nowrap">
                            {canEditDept && (
                              <button
                                type="button"
                                onClick={() => openEditUnit(u)}
                                className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                              >
                                {t('تعديل', 'Edit')}
                              </button>
                            )}
                            {canDeleteDept && (
                              <button
                                type="button"
                                onClick={() => {
                                  const res = deleteAdministrativeUnit(u.id);
                                  setFeedback({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
                                }}
                                className="px-2 py-1 rounded border border-red-200 dark:border-red-900 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
                              >
                                {t('أرشفة', 'Archive')}
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            )}

            {catalogSubTab === 'sites' && (
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                  <tr>
                    <th className="py-2.5 px-3 text-start">{t('الرمز', 'Code')}</th>
                    <th className="py-2.5 px-3 text-start">{t('الموقع الإداري', 'Site Name')}</th>
                    <th className="py-2.5 px-3 text-start">{t('القطاع / الإدارة', 'Sector & Dept')}</th>
                    <th className="py-2.5 px-3 text-start">{t('الإحداثيات والنطاق', 'Coords & Radius')}</th>
                    <th className="py-2.5 px-3 text-start">{t('الحالة', 'Status')}</th>
                    <th className="py-2.5 px-3 text-end">{t('الأفراد', 'Staff')}</th>
                    <th className="py-2.5 px-3 text-end">{t('إجراءات', 'Actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {activeWorkLocations
                    .filter(
                      (l) =>
                        !qCat ||
                        l.nameAr.toLowerCase().includes(qCat) ||
                        l.nameEn.toLowerCase().includes(qCat) ||
                        (l.code || '').toLowerCase().includes(qCat)
                    )
                    .map((l) => {
                      const br = activeBranches.find((b) => b.id === l.branchId);
                      const dept = l.departmentId
                        ? activeDepartments.find((d) => d.id === l.departmentId)
                        : undefined;
                      const count = activeEmployees.filter((e) => e.workLocationId === l.id).length;

                      return (
                        <tr key={l.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="py-2.5 px-3 font-mono font-semibold text-teal-700 dark:text-teal-400">
                            {l.code || '—'}
                          </td>
                          <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-white">
                            {lang === 'ar' ? l.nameAr : l.nameEn}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                            {br ? (lang === 'ar' ? br.nameAr : br.nameEn) : '—'}
                            {dept ? ` / ${lang === 'ar' ? dept.nameAr : dept.nameEn}` : ''}
                          </td>
                          <td className="py-2.5 px-3 font-mono tabular-nums text-slate-500">
                            {l.latitude.toFixed(4)}, {l.longitude.toFixed(4)} · {l.radiusMeters}m
                          </td>
                          <td className="py-2.5 px-3">
                            <span
                              className={
                                l.isActive
                                  ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                                  : 'text-red-600 font-medium'
                              }
                            >
                              {l.isActive ? t('نشط', 'Active') : t('معطل', 'Inactive')}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-end font-mono tabular-nums">{count}</td>
                          <td className="py-2.5 px-3 text-end space-x-1 space-x-reverse whitespace-nowrap">
                            {canEditSite && (
                              <button
                                type="button"
                                onClick={() => openEditSite(l)}
                                className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                              >
                                {t('تعديل', 'Edit')}
                              </button>
                            )}
                            {canDeleteSite && activeWorkLocations.length > 1 && (
                              <button
                                type="button"
                                onClick={() => {
                                  const alt =
                                    activeWorkLocations.find((x) => x.id !== l.id)?.id || '';
                                  setReassignSiteId(alt);
                                  setDeletingSiteId(l.id);
                                }}
                                className="px-2 py-1 rounded border border-red-200 dark:border-red-900 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
                              >
                                {t('أرشفة', 'Archive')}
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            )}

            {catalogSubTab === 'branches' && (
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                  <tr>
                    <th className="py-2.5 px-3 text-start">{t('الرمز', 'Code')}</th>
                    <th className="py-2.5 px-3 text-start">{t('القطاع / المعسكر', 'Name')}</th>
                    <th className="py-2.5 px-3 text-start">{t('المدينة', 'City')}</th>
                    <th className="py-2.5 px-3 text-end">{t('الإدارات', 'Depts')}</th>
                    <th className="py-2.5 px-3 text-end">{t('المواقع', 'Sites')}</th>
                    <th className="py-2.5 px-3 text-end">{t('الأفراد', 'Staff')}</th>
                    <th className="py-2.5 px-3 text-end">{t('إجراءات', 'Actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {activeBranches
                    .filter(
                      (b) =>
                        !qCat ||
                        b.nameAr.toLowerCase().includes(qCat) ||
                        b.nameEn.toLowerCase().includes(qCat) ||
                        b.code.toLowerCase().includes(qCat)
                    )
                    .map((b) => (
                      <tr key={b.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-3 font-mono font-semibold text-teal-700 dark:text-teal-400">
                          {b.code}
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-white">
                          {lang === 'ar' ? b.nameAr : b.nameEn}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                          {lang === 'ar' ? b.cityAr : b.cityEn}
                        </td>
                        <td className="py-2.5 px-3 text-end font-mono tabular-nums">
                          {activeDepartments.filter((d) => d.branchId === b.id).length}
                        </td>
                        <td className="py-2.5 px-3 text-end font-mono tabular-nums">
                          {activeWorkLocations.filter((l) => l.branchId === b.id).length}
                        </td>
                        <td className="py-2.5 px-3 text-end font-mono tabular-nums">
                          {activeEmployees.filter((e) => e.branchId === b.id).length}
                        </td>
                        <td className="py-2.5 px-3 text-end space-x-1 space-x-reverse whitespace-nowrap">
                          {canEditDept && (
                            <button
                              type="button"
                              onClick={() => openEditBranch(b)}
                              className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              {t('تعديل', 'Edit')}
                            </button>
                          )}
                          {canDeleteDept && activeBranches.length > 1 && (
                            <button
                              type="button"
                              onClick={() => {
                                const alt = activeBranches.find((x) => x.id !== b.id)?.id || '';
                                setReassignBranchId(alt);
                                setDeletingBranchId(b.id);
                              }}
                              className="px-2 py-1 rounded border border-red-200 dark:border-red-900 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
                            >
                              {t('أرشفة', 'Archive')}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* 3D. Tab 4: Soft-Deleted Structure Archive & Restore */}
      {activeTab === 'archive' && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-amber-50/50 dark:bg-amber-950/20">
            <div className="flex items-center gap-2 text-xs font-bold text-amber-900 dark:text-amber-200">
              <Archive className="w-4 h-4" />
              <span>
                {t(
                  'أرشيف الهيكل التنظيمي والمواقع المؤرشفة (استعادة فورية إلى السحابة)',
                  'Soft-Deleted Structure & Sites Archive (Instant Cloud Restore)'
                )}
              </span>
            </div>
            <span className="text-[11px] font-mono tabular-nums text-slate-500">
              {t(`إجمالي المؤرشف: ${archivedEntities.length}`, `Archived total: ${archivedEntities.length}`)}
            </span>
          </div>

          {archivedEntities.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              {t('لا توجد قطاعات أو إدارات أو وحدات أو مواقع مؤرشفة حالياً.', 'No soft-deleted sectors, departments, units, or sites.')}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                  <tr>
                    <th className="py-2.5 px-3 text-start">{t('النوع', 'Type')}</th>
                    <th className="py-2.5 px-3 text-start">{t('الرمز', 'Code')}</th>
                    <th className="py-2.5 px-3 text-start">{t('الاسم', 'Name')}</th>
                    <th className="py-2.5 px-3 text-start">{t('تاريخ الأرشفة', 'Archived At')}</th>
                    <th className="py-2.5 px-3 text-start">{t('بواسطة', 'Archived By')}</th>
                    <th className="py-2.5 px-3 text-end">{t('استعادة', 'Restore')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {archivedEntities.map((item) => {
                    const typeLabel =
                      item.entityType === 'branch'
                        ? t('قطاع / معسكر', 'Sector')
                        : item.entityType === 'department'
                        ? t('إدارة / قسم', 'Department')
                        : item.entityType === 'unit'
                        ? t('وحدة إدارية', 'Unit')
                        : t('موقع إداري', 'Site');
                    const canRestoreItem =
                      item.entityType === 'location'
                        ? canDeleteSite || canEditSite
                        : canDeleteDept || canEditDept;

                    return (
                      <tr key={`${item.entityType}_${item.id}`} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-3 font-medium text-slate-700 dark:text-slate-300">
                          {typeLabel}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-teal-700 dark:text-teal-400">
                          {item.code}
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-white">
                          {lang === 'ar' ? item.nameAr : item.nameEn}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-500">
                          {item.deletedAt ? new Date(item.deletedAt).toLocaleString() : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                          {item.deletedByName || '—'}
                        </td>
                        <td className="py-2.5 px-3 text-end">
                          {canRestoreItem ? (
                            <button
                              type="button"
                              onClick={() => {
                                const res = restoreSoftDeletedRecord(item.entityType, item.id);
                                setFeedback({ ok: res.ok, text: t(res.messageAr, res.messageEn) });
                              }}
                              className="px-2.5 py-1 rounded-md bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                            >
                              <RotateCcw className="w-3 h-3" />
                              {t('استعادة', 'Restore')}
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ==================== MODALS ==================== */}

      {/* Branch Add/Edit Modal */}
      <AnimatePresence>
        {branchModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4"
            onClick={() => setBranchModalOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
            >
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h3 className="text-sm font-bold">
                  {editingBranchId
                    ? t('تعديل القطاع / المعسكر', 'Edit Sector / Camp')
                    : t('إضافة قطاع / معسكر جديد', 'Add New Sector / Camp')}
                </h3>
                <button type="button" onClick={() => setBranchModalOpen(false)} className="p-1">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleSaveBranch} className="p-5 space-y-3 text-xs">
                {branchError && (
                  <div className="p-2.5 rounded-lg border border-red-200 bg-red-50 text-red-700">
                    {branchError}
                  </div>
                )}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium mb-1">
                      {t('الرمز *', 'Code *')}
                    </label>
                    <input
                      required
                      dir="ltr"
                      value={branchForm.code}
                      onChange={(e) =>
                        setBranchForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))
                      }
                      placeholder="SEC-S1"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium mb-1">
                      {t('المدينة', 'City')}
                    </label>
                    <input
                      value={branchForm.cityAr}
                      onChange={(e) => setBranchForm((f) => ({ ...f, cityAr: e.target.value }))}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-medium mb-1">
                    {t('الاسم بالعربية *', 'Name (AR) *')}
                  </label>
                  <input
                    required
                    value={branchForm.nameAr}
                    onChange={(e) => setBranchForm((f) => ({ ...f, nameAr: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium mb-1">
                    {t('الاسم بالإنجليزية', 'Name (EN)')}
                  </label>
                  <input
                    dir="ltr"
                    value={branchForm.nameEn}
                    onChange={(e) => setBranchForm((f) => ({ ...f, nameEn: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div className="pt-2 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setBranchModalOpen(false)}
                    className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700"
                  >
                    {t('إلغاء', 'Cancel')}
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-semibold"
                  >
                    {t('حفظ', 'Save')}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Department / Sub-Section Add/Edit Modal */}
      <AnimatePresence>
        {deptModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4"
            onClick={() => setDeptModalOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
            >
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h3 className="text-sm font-bold">
                  {editingDeptId
                    ? t('تعديل الإدارة / القسم والمسار الهرمي', 'Edit Department / Section Path')
                    : t('إضافة إدارة أو قسم فرعي جديد', 'Add Directorate / Sub-Section')}
                </h3>
                <button type="button" onClick={() => setDeptModalOpen(false)} className="p-1">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleSaveDepartment} className="p-5 space-y-3 text-xs">
                {deptError && (
                  <div className="p-2.5 rounded-lg border border-red-200 bg-red-50 text-red-700">
                    {deptError}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium mb-1">
                      {t('القطاع / المعسكر *', 'Sector / Camp *')}
                    </label>
                    <select
                      value={deptForm.branchId}
                      disabled={Boolean(deptForm.parentDepartmentId)}
                      onChange={(e) =>
                        setDeptForm((f) => ({ ...f, branchId: e.target.value }))
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:opacity-60"
                    >
                      {activeBranches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {lang === 'ar' ? b.nameAr : b.nameEn}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium mb-1">
                      {t('يتبع إدارة أعلى (اختياري لإنشاء قسم فرعي)', 'Parent Department (Optional)')}
                    </label>
                    <select
                      value={deptForm.parentDepartmentId}
                      onChange={(e) => {
                        const parentId = e.target.value;
                        const parent = activeDepartments.find((d) => d.id === parentId);
                        setDeptForm((f) => ({
                          ...f,
                          parentDepartmentId: parentId,
                          branchId: parent ? parent.branchId : f.branchId,
                          level: parentId ? 'section' : 'directorate',
                        }));
                      }}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    >
                      <option value="">{t('— إدارة رئيسية مستقلة —', '— Top-Level Directorate —')}</option>
                      {activeDepartments
                        .filter((d) => d.id !== editingDeptId)
                        .map((d) => (
                          <option key={d.id} value={d.id}>
                            {getDepartmentPathText(d)}
                          </option>
                        ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium mb-1">
                      {t('الرمز التعريفي *', 'Code *')}
                    </label>
                    <input
                      required
                      dir="ltr"
                      value={deptForm.code}
                      onChange={(e) =>
                        setDeptForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))
                      }
                      placeholder="OPS-02"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium mb-1">
                      {t('الموقع الإداري الافتراضي', 'Default Administrative Site')}
                    </label>
                    <select
                      value={deptForm.defaultSiteId}
                      onChange={(e) =>
                        setDeptForm((f) => ({ ...f, defaultSiteId: e.target.value }))
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    >
                      <option value="">{t('— بدون موقع افتراضي —', '— None —')}</option>
                      {activeWorkLocations.map((l) => (
                        <option key={l.id} value={l.id}>
                          {lang === 'ar' ? l.nameAr : l.nameEn}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-medium mb-1">
                    {t('الاسم بالعربية *', 'Name (AR) *')}
                  </label>
                  <input
                    required
                    value={deptForm.nameAr}
                    onChange={(e) => setDeptForm((f) => ({ ...f, nameAr: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium mb-1">
                      {t('الاسم بالإنجليزية', 'Name (EN)')}
                    </label>
                    <input
                      dir="ltr"
                      value={deptForm.nameEn}
                      onChange={(e) => setDeptForm((f) => ({ ...f, nameEn: e.target.value }))}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium mb-1">
                      {t('مدير / رئيس القسم', 'Head / Manager')}
                    </label>
                    <select
                      value={deptForm.managerEmployeeId}
                      onChange={(e) =>
                        setDeptForm((f) => ({ ...f, managerEmployeeId: e.target.value }))
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    >
                      <option value="">{t('— غير معين —', '— Unassigned —')}</option>
                      {activeEmployees.map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          {emp.employeeNumber} · {lang === 'ar' ? emp.fullNameAr : emp.fullNameEn}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="pt-2 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setDeptModalOpen(false)}
                    className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700"
                  >
                    {t('إلغاء', 'Cancel')}
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-semibold"
                  >
                    {t('حفظ المسار', 'Save Node')}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Administrative Unit Add/Edit Modal */}
      <AnimatePresence>
        {unitModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4"
            onClick={() => setUnitModalOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
            >
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h3 className="text-sm font-bold">
                  {editingUnitId
                    ? t('تعديل الوحدة الإدارية', 'Edit Administrative Unit')
                    : t('إضافة وحدة إدارية جديدة', 'Add Administrative Unit')}
                </h3>
                <button type="button" onClick={() => setUnitModalOpen(false)} className="p-1">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleSaveUnit} className="p-5 space-y-3 text-xs">
                {unitError && (
                  <div className="p-2.5 rounded-lg border border-red-200 bg-red-50 text-red-700">
                    {unitError}
                  </div>
                )}
                <div>
                  <label className="block text-[11px] font-medium mb-1">
                    {t('الإدارة / القسم التابع له *', 'Department / Section *')}
                  </label>
                  <select
                    required
                    value={unitForm.departmentId}
                    onChange={(e) =>
                      setUnitForm((f) => ({ ...f, departmentId: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    {activeDepartments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {getDepartmentPathText(d)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium mb-1">
                    {t('الموقع الإداري المرتبط', 'Linked Site')}
                  </label>
                  <select
                    value={unitForm.siteId}
                    onChange={(e) => setUnitForm((f) => ({ ...f, siteId: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="">{t('— غير محدد —', '— None —')}</option>
                    {activeWorkLocations.map((l) => (
                      <option key={l.id} value={l.id}>
                        {lang === 'ar' ? l.nameAr : l.nameEn}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium mb-1">
                      {t('الرمز *', 'Code *')}
                    </label>
                    <input
                      required
                      dir="ltr"
                      value={unitForm.code}
                      onChange={(e) =>
                        setUnitForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium mb-1">
                      {t('مسؤول الوحدة', 'Commander')}
                    </label>
                    <select
                      value={unitForm.commanderEmployeeId}
                      onChange={(e) =>
                        setUnitForm((f) => ({ ...f, commanderEmployeeId: e.target.value }))
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    >
                      <option value="">{t('— غير معين —', '— None —')}</option>
                      {activeEmployees.map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          {emp.employeeNumber} · {lang === 'ar' ? emp.fullNameAr : emp.fullNameEn}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-medium mb-1">
                    {t('اسم الوحدة بالعربية *', 'Unit Name (AR) *')}
                  </label>
                  <input
                    required
                    value={unitForm.nameAr}
                    onChange={(e) => setUnitForm((f) => ({ ...f, nameAr: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium mb-1">
                    {t('اسم الوحدة بالإنجليزية', 'Unit Name (EN)')}
                  </label>
                  <input
                    dir="ltr"
                    value={unitForm.nameEn}
                    onChange={(e) => setUnitForm((f) => ({ ...f, nameEn: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div className="pt-2 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setUnitModalOpen(false)}
                    className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700"
                  >
                    {t('إلغاء', 'Cancel')}
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-semibold"
                  >
                    {t('حفظ', 'Save')}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Administrative Site / Work Location Add/Edit Modal */}
      <AnimatePresence>
        {siteModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4"
            onClick={() => setSiteModalOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
            >
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h3 className="text-sm font-bold">
                  {editingSiteId
                    ? t('تعديل الموقع الإداري وارتباطه الهرمي', 'Edit Administrative Site & Link')
                    : t('إضافة موقع إداري جديد', 'Add Administrative Site')}
                </h3>
                <button type="button" onClick={() => setSiteModalOpen(false)} className="p-1">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleSaveSite} className="p-5 space-y-3 text-xs">
                {siteError && (
                  <div className="p-2.5 rounded-lg border border-red-200 bg-red-50 text-red-700">
                    {siteError}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium mb-1">
                      {t('القطاع / المعسكر *', 'Sector / Camp *')}
                    </label>
                    <select
                      required
                      value={siteForm.branchId}
                      onChange={(e) =>
                        setSiteForm((f) => ({ ...f, branchId: e.target.value, departmentId: '' }))
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    >
                      {activeBranches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {lang === 'ar' ? b.nameAr : b.nameEn}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium mb-1">
                      {t('الإدارة / القسم المرتبط', 'Linked Department / Section')}
                    </label>
                    <select
                      value={siteForm.departmentId}
                      onChange={(e) => {
                        const dId = e.target.value;
                        const dept = activeDepartments.find((d) => d.id === dId);
                        setSiteForm((f) => ({
                          ...f,
                          departmentId: dId,
                          branchId: dept ? dept.branchId : f.branchId,
                        }));
                      }}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    >
                      <option value="">{t('— موقع مشترك للقطاع —', '— Shared Sector Site —')}</option>
                      {activeDepartments
                        .filter((d) => !siteForm.branchId || d.branchId === siteForm.branchId)
                        .map((d) => (
                          <option key={d.id} value={d.id}>
                            {getDepartmentPathText(d)}
                          </option>
                        ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium mb-1">
                      {t('رمز الموقع', 'Site Code')}
                    </label>
                    <input
                      dir="ltr"
                      value={siteForm.code}
                      onChange={(e) =>
                        setSiteForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))
                      }
                      placeholder="SITE-04"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-medium mb-1">
                      {t('اسم الموقع بالعربية *', 'Site Name (AR) *')}
                    </label>
                    <input
                      required
                      value={siteForm.nameAr}
                      onChange={(e) => setSiteForm((f) => ({ ...f, nameAr: e.target.value }))}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-medium mb-1">
                    {t('اسم الموقع بالإنجليزية', 'Site Name (EN)')}
                  </label>
                  <input
                    dir="ltr"
                    value={siteForm.nameEn}
                    onChange={(e) => setSiteForm((f) => ({ ...f, nameEn: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[11px] font-medium mb-1">Lat</label>
                    <input
                      type="number"
                      step="0.000001"
                      value={siteForm.latitude}
                      onChange={(e) =>
                        setSiteForm((f) => ({ ...f, latitude: Number(e.target.value) }))
                      }
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium mb-1">Lng</label>
                    <input
                      type="number"
                      step="0.000001"
                      value={siteForm.longitude}
                      onChange={(e) =>
                        setSiteForm((f) => ({ ...f, longitude: Number(e.target.value) }))
                      }
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium mb-1">
                      {t('النطاق (م)', 'Radius (m)')}
                    </label>
                    <input
                      type="number"
                      min={10}
                      max={10000}
                      value={siteForm.radiusMeters}
                      onChange={(e) =>
                        setSiteForm((f) => ({ ...f, radiusMeters: Number(e.target.value) }))
                      }
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                    />
                  </div>
                </div>

                <label className="inline-flex items-center gap-2 pt-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={siteForm.isActive}
                    onChange={(e) => setSiteForm((f) => ({ ...f, isActive: e.target.checked }))}
                  />
                  <span>{t('الموقع نشط ومتاح لربط الأفراد والتحضير', 'Site active for roll-call & assignment')}</span>
                </label>

                <div className="pt-2 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setSiteModalOpen(false)}
                    className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700"
                  >
                    {t('إلغاء', 'Cancel')}
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-semibold"
                  >
                    {t('حفظ الموقع', 'Save Site')}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Unified Hierarchy Path Assignment Modal (Personnel-to-Site & Org Binding) */}
      <AnimatePresence>
        {assignModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4"
            onClick={() => setAssignModalOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl"
            >
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between sticky top-0 bg-white dark:bg-slate-900 z-10">
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <Link2 className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                  {t('ربط الأفراد بالمسار الهرمي والموقع الإداري', 'Assign Personnel Hierarchy Path & Site')}
                </h3>
                <button type="button" onClick={() => setAssignModalOpen(false)} className="p-1">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleAssignSubmit} className="p-5 space-y-4 text-xs">
                {assignError && (
                  <div className="p-2.5 rounded-lg border border-red-200 bg-red-50 text-red-700">
                    {assignError}
                  </div>
                )}

                {assignShowPickerList ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                        {t(
                          `اختر الأفراد المراد ربطهم (${assignEmpIds.length} محدد):`,
                          `Select Personnel (${assignEmpIds.length} selected):`
                        )}
                      </label>
                      <input
                        type="text"
                        value={assignPickerSearch}
                        onChange={(e) => setAssignPickerSearch(e.target.value)}
                        placeholder={t('بحث...', 'Filter...')}
                        className="px-2.5 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                    </div>
                    <div className="max-h-44 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800">
                      {activeEmployees
                        .filter((emp) => {
                          const q = assignPickerSearch.trim().toLowerCase();
                          if (!q) return true;
                          return (
                            emp.fullNameAr.toLowerCase().includes(q) ||
                            emp.fullNameEn.toLowerCase().includes(q) ||
                            emp.employeeNumber.toLowerCase().includes(q)
                          );
                        })
                        .map((emp) => {
                          const checked = assignEmpIds.includes(emp.id);
                          return (
                            <label
                              key={emp.id}
                              className="px-3 py-2 flex items-center justify-between gap-2 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50"
                            >
                              <span className="flex items-center gap-2 min-w-0">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() =>
                                    setAssignEmpIds((prev) =>
                                      checked ? prev.filter((id) => id !== emp.id) : [...prev, emp.id]
                                    )
                                  }
                                />
                                <span className="font-mono text-slate-500">{emp.employeeNumber}</span>
                                <span className="font-medium truncate">
                                  {lang === 'ar' ? emp.fullNameAr : emp.fullNameEn}
                                </span>
                              </span>
                              {checked && <Check className="w-3.5 h-3.5 text-teal-700 shrink-0" />}
                            </label>
                          );
                        })}
                    </div>
                  </div>
                ) : (
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                    <span className="font-semibold">
                      {t(
                        `عدد الأفراد المشمولين بالتحديث: ${assignEmpIds.length}`,
                        `Personnel to update: ${assignEmpIds.length}`
                      )}
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium mb-1">
                      {t('1. القطاع / المعسكر *', '1. Sector / Camp *')}
                    </label>
                    <select
                      required
                      value={assignBranchId}
                      onChange={(e) => {
                        const brId = e.target.value;
                        setAssignBranchId(brId);
                        const firstDept = activeDepartments.find((d) => d.branchId === brId);
                        setAssignDeptId(firstDept?.id || '');
                        setAssignUnitId('');
                        const recSite =
                          (firstDept?.defaultSiteId &&
                            activeWorkLocations.find((l) => l.id === firstDept.defaultSiteId)) ||
                          activeWorkLocations.find((l) => l.branchId === brId);
                        if (recSite) setAssignSiteId(recSite.id);
                      }}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    >
                      {activeBranches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {lang === 'ar' ? b.nameAr : b.nameEn}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium mb-1">
                      {t('2. الإدارة / القسم *', '2. Department / Section *')}
                    </label>
                    <select
                      required
                      value={assignDeptId}
                      onChange={(e) => {
                        const dId = e.target.value;
                        setAssignDeptId(dId);
                        setAssignUnitId('');
                        const dept = activeDepartments.find((d) => d.id === dId);
                        if (dept) {
                          setAssignBranchId(dept.branchId);
                          const recSite =
                            (dept.defaultSiteId &&
                              activeWorkLocations.find((l) => l.id === dept.defaultSiteId)) ||
                            activeWorkLocations.find((l) => l.departmentId === dept.id);
                          if (recSite) setAssignSiteId(recSite.id);
                        }
                      }}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    >
                      {activeDepartments
                        .filter((d) => !assignBranchId || d.branchId === assignBranchId)
                        .map((d) => (
                          <option key={d.id} value={d.id}>
                            {getDepartmentPathText(d)}
                          </option>
                        ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium mb-1">
                      {t('3. الوحدة الإدارية (اختياري)', '3. Administrative Unit (Optional)')}
                    </label>
                    <select
                      value={assignUnitId}
                      onChange={(e) => {
                        const uId = e.target.value;
                        setAssignUnitId(uId);
                        const unit = units.find((u) => u.id === uId);
                        if (unit?.siteId) setAssignSiteId(unit.siteId);
                      }}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    >
                      <option value="">{t('— بدون وحدة فرعية —', '— No Specific Unit —')}</option>
                      {units
                        .filter((u) => u.departmentId === assignDeptId)
                        .map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.code} · {lang === 'ar' ? u.nameAr : u.nameEn}
                          </option>
                        ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium mb-1">
                      {t('4. الموقع الإداري *', '4. Administrative Site *')}
                    </label>
                    <select
                      required
                      value={assignSiteId}
                      onChange={(e) => setAssignSiteId(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    >
                      {activeWorkLocations.map((l) => (
                        <option key={l.id} value={l.id}>
                          {lang === 'ar' ? l.nameAr : l.nameEn}
                          {l.branchId === assignBranchId ? '' : ` (${t('قطاع آخر', 'Other Sector')})`}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={assignSyncOpenRollCall}
                    onChange={(e) => setAssignSyncOpenRollCall(e.target.checked)}
                  />
                  <span>
                    {t(
                      'تحديث الإدارة والوحدة في كشوف التحضير اليومي المفتوحة (المسودات) تلقائياً',
                      'Propagate department/unit update to open (DRAFT) roll-call sheets'
                    )}
                  </span>
                </label>

                <div className="pt-2 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setAssignModalOpen(false)}
                    className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700"
                  >
                    {t('إلغاء', 'Cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={assignEmpIds.length === 0}
                    className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-semibold disabled:opacity-40"
                  >
                    {t('اعتماد وربط المسار', 'Save Path Assignment')}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Safe Soft-Delete Branch Modal */}
      <AnimatePresence>
        {deletingBranchId && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
            onClick={() => setDeletingBranchId(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 text-xs"
            >
              <h3 className="text-sm font-bold text-red-700 dark:text-red-400">
                {t('أرشفة القطاع (حذف منطقي) ونقل التبعيات', 'Archive Sector (Soft Delete) & Reassign')}
              </h3>
              <p className="text-slate-600 dark:text-slate-300">
                {t(
                  'سيُحفظ القطاع في الأرشيف مع إمكانية استعادته لاحقاً. اختر القطاع البديل لنقل كافة الإدارات والمواقع والأفراد المرتبطين:',
                  'The sector will be archived and can be restored anytime. Select a replacement sector for linked departments, sites, and personnel:'
                )}
              </p>
              <select
                value={reassignBranchId}
                onChange={(e) => setReassignBranchId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {activeBranches
                  .filter((b) => b.id !== deletingBranchId)
                  .map((b) => (
                    <option key={b.id} value={b.id}>
                      {lang === 'ar' ? b.nameAr : b.nameEn}
                    </option>
                  ))}
              </select>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDeletingBranchId(null)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700"
                >
                  {t('إلغاء', 'Cancel')}
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDeleteBranch}
                  className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold"
                >
                  {t('تأكيد الأرشفة والنقل', 'Confirm Archive & Transfer')}
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Safe Soft-Delete Department Modal */}
      <AnimatePresence>
        {deletingDeptId && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
            onClick={() => setDeletingDeptId(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 text-xs"
            >
              <h3 className="text-sm font-bold text-red-700 dark:text-red-400">
                {t('أرشفة الإدارة / القسم (حذف منطقي) ونقل التبعيات', 'Archive Department (Soft Delete) & Reassign')}
              </h3>
              <p className="text-slate-600 dark:text-slate-300">
                {t(
                  'ستُحفظ الإدارة في الأرشيف مع الحفاظ على السجلات التاريخية وإمكانية الاستعادة. اختر الإدارة البديلة لنقل الأفراد والأقسام الفرعية والوحدات:',
                  'The department will be archived with full history preserved and restorable. Select a target department for linked staff, sub-sections, and units:'
                )}
              </p>
              <select
                value={reassignDeptId}
                onChange={(e) => setReassignDeptId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {activeDepartments
                  .filter((d) => d.id !== deletingDeptId)
                  .map((d) => (
                    <option key={d.id} value={d.id}>
                      {getDepartmentPathText(d)}
                    </option>
                  ))}
              </select>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDeletingDeptId(null)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700"
                >
                  {t('إلغاء', 'Cancel')}
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDeleteDept}
                  className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold"
                >
                  {t('تأكيد الأرشفة والنقل', 'Confirm Archive & Transfer')}
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Safe Soft-Delete Site Modal */}
      <AnimatePresence>
        {deletingSiteId && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
            onClick={() => setDeletingSiteId(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 text-xs"
            >
              <h3 className="text-sm font-bold text-red-700 dark:text-red-400">
                {t('أرشفة الموقع الإداري (حذف منطقي) ونقل المرتبطين', 'Archive Site (Soft Delete) & Reassign Personnel')}
              </h3>
              <p className="text-slate-600 dark:text-slate-300">
                {t(
                  'سيُحفظ الموقع في الأرشيف مع الحفاظ على سجل الحضور التاريخي وإمكانية استعادته. اختر الموقع البديل لنقل الأفراد والوحدات المرتبطة:',
                  'The site will be archived while keeping historical attendance records and restore support. Select a replacement site for assigned staff and units:'
                )}
              </p>
              <select
                value={reassignSiteId}
                onChange={(e) => setReassignSiteId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {activeWorkLocations
                  .filter((l) => l.id !== deletingSiteId)
                  .map((l) => (
                    <option key={l.id} value={l.id}>
                      {lang === 'ar' ? l.nameAr : l.nameEn}
                    </option>
                  ))}
              </select>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDeletingSiteId(null)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700"
                >
                  {t('إلغاء', 'Cancel')}
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDeleteSite}
                  className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold"
                >
                  {t('تأكيد الأرشفة والنقل', 'Confirm Archive & Transfer')}
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
