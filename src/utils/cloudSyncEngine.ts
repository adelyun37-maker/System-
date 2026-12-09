import {
  AdministrativeUnit,
  AuditLogEntry,
  Branch,
  Department,
  Employee,
  HrmsDatabaseSnapshot,
  PendingCloudOp,
  RollCallRecord,
  UserAccount,
  WorkLocation,
} from '../types/hrms';

export type SoftDeletableEntityType =
  | 'employee'
  | 'branch'
  | 'department'
  | 'unit'
  | 'location';

/**
 * Strips cross-user operational PII from a snapshot before storing or leaving
 * cached state behind on logout / shared terminals, while keeping structural
 * catalogs (roles, branches, departments, units, locations, settings, dbConfig).
 */
export function sanitizeSnapshotForLogout(
  snapshot: HrmsDatabaseSnapshot
): HrmsDatabaseSnapshot {
  return {
    ...snapshot,
    updatedAt: new Date().toISOString(),
    employees: [],
    users: [],
    userPermissionOverrides: [],
    sessions: [],
    userDevices: [],
    biometricCredentials: [],
    otpVerifications: [],
    loginAttempts: [],
    attendanceDevices: [],
    attendanceRecords: [],
    attendancePhotos: [],
    leaveBalances: [],
    leaveRequests: [],
    overtimeRequests: [],
    advances: [],
    payrollRuns: [],
    approvals: [],
    notifications: [],
    auditLogs: [],
    rollCallSessions: [],
    rollCallRecords: [],
    offlineSyncQueue: [],
  };
}

/**
 * Deterministically adds or updates a queued cloud mutation by `dedupeKey`.
 */
export function upsertPendingCloudOp(
  ops: PendingCloudOp[],
  op: {
    dedupeKey: string;
    opType: PendingCloudOp['opType'];
    collection: string;
    entityId: string;
    payload: Record<string, unknown>;
    status: 'pending' | 'failed';
    lastError?: string;
    bumpAttempt?: boolean;
  }
): PendingCloudOp[] {
  const existingIdx = ops.findIndex((item) => item.dedupeKey === op.dedupeKey);
  if (existingIdx >= 0) {
    const prev = ops[existingIdx];
    const nextItem: PendingCloudOp = {
      ...prev,
      opType: op.opType,
      collection: op.collection,
      entityId: op.entityId,
      payload: op.payload,
      status: op.status,
      lastError: op.lastError,
      attempts: op.bumpAttempt === false ? prev.attempts : prev.attempts + 1,
    };
    return ops.map((item, idx) => (idx === existingIdx ? nextItem : item));
  }

  const created: PendingCloudOp = {
    id: `pco_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    dedupeKey: op.dedupeKey,
    opType: op.opType,
    collection: op.collection,
    entityId: op.entityId,
    payload: op.payload,
    attempts: op.bumpAttempt === false ? 0 : 1,
    lastError: op.lastError,
    createdAt: new Date().toISOString(),
    status: op.status,
  };
  return [...ops, created];
}

export function removePendingCloudOpByDedupeKey(
  ops: PendingCloudOp[],
  dedupeKey: string
): PendingCloudOp[] {
  return ops.filter((item) => item.dedupeKey !== dedupeKey);
}

export async function replayPendingCloudOps(
  ops: PendingCloudOp[],
  executor: (op: PendingCloudOp) => Promise<void>
): Promise<{
  remaining: PendingCloudOp[];
  succeededCount: number;
  failedCount: number;
  lastError: string | null;
}> {
  const remaining: PendingCloudOp[] = [];
  let succeededCount = 0;
  let failedCount = 0;
  let lastError: string | null = null;

  for (const op of ops) {
    try {
      await executor(op);
      succeededCount += 1;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      failedCount += 1;
      lastError = msg;
      remaining.push({
        ...op,
        status: 'failed',
        attempts: op.attempts + 1,
        lastError: msg,
      });
    }
  }

  return { remaining, succeededCount, failedCount, lastError };
}

function buildAuditEntry(params: {
  actor: UserAccount | null;
  action: string;
  entity: string;
  entityId: string;
  detailsAr: string;
  detailsEn: string;
  changesSummary?: string;
}): AuditLogEntry {
  return {
    id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    actorUserId: params.actor?.id || 'system',
    actorName: params.actor?.username || 'system',
    actorRole: params.actor?.roleCode,
    action: params.action,
    entity: params.entity,
    entityId: params.entityId,
    detailsAr: params.detailsAr,
    detailsEn: params.detailsEn,
    changesSummary: params.changesSummary,
    outcome: 'allowed',
    ipAddress: 'cloud-sync',
    createdAt: new Date().toISOString(),
  };
}

/**
 * Applies soft delete to employees instead of removing them or destroying
 * historical attendance, leave, payroll, and audit records. Open draft/rejected
 * roll-call rows are removed and linked user accounts are deactivated.
 */
export function softDeleteEmployeesInSnapshot(params: {
  snapshot: HrmsDatabaseSnapshot;
  deletableEmployees: Employee[];
  actor: UserAccount | null;
  actorDisplayName: string;
  deletedAt?: string;
}): {
  nextSnapshot: HrmsDatabaseSnapshot;
  affectedUserIds: string[];
  updatedUsers: UserAccount[];
  removedOpenRollCallRecordIds: string[];
  softDeletedEmployees: Employee[];
} {
  const deletedAt = params.deletedAt || new Date().toISOString();
  const actorUid = params.actor?.firebaseUid || params.actor?.id || 'system';
  const deletedSet = new Set(params.deletableEmployees.map((e) => e.id));

  const draftSessionIds = new Set(
    (params.snapshot.rollCallSessions || [])
      .filter((s) => s.workflowStatus === 'DRAFT' || s.workflowStatus === 'REJECTED')
      .map((s) => s.id)
  );

  const removedOpenRollCallRecordIds = (params.snapshot.rollCallRecords || [])
    .filter((r) => deletedSet.has(r.employeeId) && draftSessionIds.has(r.sessionId))
    .map((r) => r.id);
  const removedOpenRecSet = new Set(removedOpenRollCallRecordIds);

  const affectedUsers = params.snapshot.users.filter((u) => deletedSet.has(u.employeeId));
  const affectedUserIds = affectedUsers.map((u) => u.id);
  const affectedUserSet = new Set(affectedUserIds);

  const softDeletedEmployees: Employee[] = [];
  const nextEmployees = params.snapshot.employees.map((e) => {
    if (!deletedSet.has(e.id)) return e;
    const stamped: Employee = {
      ...e,
      status: 'suspended',
      isDeleted: true,
      deletedAt,
      deletedByUid: actorUid,
      deletedByName: params.actorDisplayName,
    };
    softDeletedEmployees.push(stamped);
    return stamped;
  });

  const updatedUsers: UserAccount[] = [];
  const nextUsers = params.snapshot.users.map((u) => {
    if (!deletedSet.has(u.employeeId)) return u;
    const nextUser: UserAccount = {
      ...u,
      isActive: false,
    };
    updatedUsers.push(nextUser);
    return nextUser;
  });

  const summaryNamesAr = params.deletableEmployees
    .slice(0, 4)
    .map((e) => `${e.fullNameAr} (${e.employeeNumber})`)
    .join('، ');
  const summaryNamesEn = params.deletableEmployees
    .slice(0, 4)
    .map((e) => `${e.fullNameEn} (${e.employeeNumber})`)
    .join(', ');
  const suffixAr =
    params.deletableEmployees.length > 4
      ? ` و${params.deletableEmployees.length - 4} آخرين`
      : '';
  const suffixEn =
    params.deletableEmployees.length > 4
      ? ` and ${params.deletableEmployees.length - 4} more`
      : '';

  const auditEntry = buildAuditEntry({
    actor: params.actor,
    action:
      params.deletableEmployees.length === 1
        ? 'SOFT_DELETE_EMPLOYEE'
        : 'BULK_SOFT_DELETE_EMPLOYEES',
    entity: 'employees',
    entityId: params.deletableEmployees.map((e) => e.id).join(','),
    detailsAr:
      params.deletableEmployees.length === 1
        ? `أرشفة (حذف منطقي) للموظف ${params.deletableEmployees[0].fullNameAr} (${params.deletableEmployees[0].employeeNumber}) مع حفظ السجلات التاريخية`
        : `أرشفة جماعية (${params.deletableEmployees.length}) موظفين: ${summaryNamesAr}${suffixAr}`,
    detailsEn:
      params.deletableEmployees.length === 1
        ? `Soft-deleted employee ${params.deletableEmployees[0].fullNameEn} (${params.deletableEmployees[0].employeeNumber}) with historical records preserved`
        : `Bulk soft-deleted (${params.deletableEmployees.length}) employees: ${summaryNamesEn}${suffixEn}`,
    changesSummary: `isDeleted=true; deletedBy=${params.actorDisplayName}; openRollCallRemoved=${removedOpenRollCallRecordIds.length}`,
  });

  return {
    nextSnapshot: {
      ...params.snapshot,
      updatedAt: deletedAt,
      employees: nextEmployees,
      rollCallRecords: (params.snapshot.rollCallRecords || []).filter(
        (r) => !removedOpenRecSet.has(r.id)
      ),
      users: nextUsers,
      sessions: params.snapshot.sessions.map((s) =>
        affectedUserSet.has(s.userId) ? { ...s, isActive: false } : s
      ),
      departments: params.snapshot.departments.map((d) =>
        d.managerEmployeeId && deletedSet.has(d.managerEmployeeId)
          ? { ...d, managerEmployeeId: undefined }
          : d
      ),
      auditLogs: [auditEntry, ...params.snapshot.auditLogs].slice(0, 200),
    },
    affectedUserIds,
    updatedUsers,
    removedOpenRollCallRecordIds,
    softDeletedEmployees,
  };
}

export function restoreSoftDeletedEntityInSnapshot(params: {
  snapshot: HrmsDatabaseSnapshot;
  entityType: SoftDeletableEntityType;
  entityId: string;
  actor: UserAccount | null;
  actorDisplayName: string;
}): {
  ok: boolean;
  messageAr: string;
  messageEn: string;
  nextSnapshot?: HrmsDatabaseSnapshot;
  restoredRecord?: Employee | Branch | Department | AdministrativeUnit | WorkLocation;
} {
  const nowIso = new Date().toISOString();

  if (params.entityType === 'employee') {
    const target = params.snapshot.employees.find((e) => e.id === params.entityId);
    if (!target || !target.isDeleted) {
      return {
        ok: false,
        messageAr: 'سجل الموظف غير موجود في الأرشيف.',
        messageEn: 'Archived employee record not found.',
      };
    }
    const conflictNo = params.snapshot.employees.some(
      (e) =>
        e.id !== target.id &&
        !e.isDeleted &&
        e.employeeNumber.trim().toUpperCase() === target.employeeNumber.trim().toUpperCase()
    );
    if (conflictNo) {
      return {
        ok: false,
        messageAr: `لا يمكن الاستعادة لأن الرقم الوظيفي (${target.employeeNumber}) مستخدم حالياً لسجل نشط آخر.`,
        messageEn: `Cannot restore: employee number ${target.employeeNumber} is active on another record.`,
      };
    }
    const restored: Employee = {
      ...target,
      status: target.status === 'suspended' ? 'active' : target.status,
      isDeleted: false,
      deletedAt: undefined,
      deletedByUid: undefined,
      deletedByName: undefined,
    };
    const audit = buildAuditEntry({
      actor: params.actor,
      action: 'RESTORE_EMPLOYEE',
      entity: 'employees',
      entityId: target.id,
      detailsAr: `استعادة ملف الموظف ${target.fullNameAr} (${target.employeeNumber}) من الأرشيف`,
      detailsEn: `Restored archived employee ${target.fullNameEn} (${target.employeeNumber})`,
      changesSummary: `isDeleted:true->false; restoredBy=${params.actorDisplayName}`,
    });
    return {
      ok: true,
      messageAr: `تمت استعادة الموظف "${target.fullNameAr}" إلى الخدمة النشطة بنجاح.`,
      messageEn: `Restored employee "${target.fullNameEn}" to active directory.`,
      restoredRecord: restored,
      nextSnapshot: {
        ...params.snapshot,
        updatedAt: nowIso,
        employees: params.snapshot.employees.map((e) => (e.id === target.id ? restored : e)),
        auditLogs: [audit, ...params.snapshot.auditLogs].slice(0, 200),
      },
    };
  }

  if (params.entityType === 'branch') {
    const target = params.snapshot.branches.find((b) => b.id === params.entityId);
    if (!target || !target.isDeleted) {
      return {
        ok: false,
        messageAr: 'القطاع غير موجود في الأرشيف.',
        messageEn: 'Archived branch not found.',
      };
    }
    const restored: Branch = {
      ...target,
      isDeleted: false,
      deletedAt: undefined,
      deletedByUid: undefined,
      deletedByName: undefined,
    };
    const audit = buildAuditEntry({
      actor: params.actor,
      action: 'RESTORE_BRANCH',
      entity: 'branches',
      entityId: target.id,
      detailsAr: `استعادة القطاع ${target.nameAr} (${target.code}) من الأرشيف`,
      detailsEn: `Restored archived branch ${target.nameEn} (${target.code})`,
      changesSummary: `isDeleted:true->false; restoredBy=${params.actorDisplayName}`,
    });
    return {
      ok: true,
      messageAr: `تمت استعادة القطاع "${target.nameAr}" بنجاح.`,
      messageEn: `Restored branch "${target.nameEn}".`,
      restoredRecord: restored,
      nextSnapshot: {
        ...params.snapshot,
        updatedAt: nowIso,
        branches: params.snapshot.branches.map((b) => (b.id === target.id ? restored : b)),
        auditLogs: [audit, ...params.snapshot.auditLogs].slice(0, 200),
      },
    };
  }

  if (params.entityType === 'department') {
    const target = params.snapshot.departments.find((d) => d.id === params.entityId);
    if (!target || !target.isDeleted) {
      return {
        ok: false,
        messageAr: 'الإدارة / القسم غير موجود في الأرشيف.',
        messageEn: 'Archived department not found.',
      };
    }
    const restored: Department = {
      ...target,
      isDeleted: false,
      deletedAt: undefined,
      deletedByUid: undefined,
      deletedByName: undefined,
    };
    const audit = buildAuditEntry({
      actor: params.actor,
      action: 'RESTORE_DEPARTMENT',
      entity: 'departments',
      entityId: target.id,
      detailsAr: `استعادة الإدارة / القسم ${target.nameAr} (${target.code}) من الأرشيف`,
      detailsEn: `Restored archived department ${target.nameEn} (${target.code})`,
      changesSummary: `isDeleted:true->false; restoredBy=${params.actorDisplayName}`,
    });
    return {
      ok: true,
      messageAr: `تمت استعادة "${target.nameAr}" بنجاح.`,
      messageEn: `Restored department "${target.nameEn}".`,
      restoredRecord: restored,
      nextSnapshot: {
        ...params.snapshot,
        updatedAt: nowIso,
        departments: params.snapshot.departments.map((d) =>
          d.id === target.id ? restored : d
        ),
        auditLogs: [audit, ...params.snapshot.auditLogs].slice(0, 200),
      },
    };
  }

  if (params.entityType === 'unit') {
    const target = (params.snapshot.administrativeUnits || []).find(
      (u) => u.id === params.entityId
    );
    if (!target || !target.isDeleted) {
      return {
        ok: false,
        messageAr: 'الوحدة الإدارية غير موجودة في الأرشيف.',
        messageEn: 'Archived unit not found.',
      };
    }
    const restored: AdministrativeUnit = {
      ...target,
      isDeleted: false,
      deletedAt: undefined,
      deletedByUid: undefined,
      deletedByName: undefined,
    };
    const audit = buildAuditEntry({
      actor: params.actor,
      action: 'RESTORE_ADMIN_UNIT',
      entity: 'administrative_units',
      entityId: target.id,
      detailsAr: `استعادة الوحدة الإدارية ${target.nameAr} (${target.code}) من الأرشيف`,
      detailsEn: `Restored archived unit ${target.nameEn} (${target.code})`,
      changesSummary: `isDeleted:true->false; restoredBy=${params.actorDisplayName}`,
    });
    return {
      ok: true,
      messageAr: `تمت استعادة الوحدة "${target.nameAr}" بنجاح.`,
      messageEn: `Restored unit "${target.nameEn}".`,
      restoredRecord: restored,
      nextSnapshot: {
        ...params.snapshot,
        updatedAt: nowIso,
        administrativeUnits: (params.snapshot.administrativeUnits || []).map((u) =>
          u.id === target.id ? restored : u
        ),
        auditLogs: [audit, ...params.snapshot.auditLogs].slice(0, 200),
      },
    };
  }

  const target = params.snapshot.workLocations.find((l) => l.id === params.entityId);
  if (!target || !target.isDeleted) {
    return {
      ok: false,
      messageAr: 'الموقع الإداري غير موجود في الأرشيف.',
      messageEn: 'Archived location not found.',
    };
  }
  const restored: WorkLocation = {
    ...target,
    isActive: true,
    isDeleted: false,
    deletedAt: undefined,
    deletedByUid: undefined,
    deletedByName: undefined,
  };
  const audit = buildAuditEntry({
    actor: params.actor,
    action: 'RESTORE_WORK_LOCATION',
    entity: 'work_locations',
    entityId: target.id,
    detailsAr: `استعادة الموقع الإداري ${target.nameAr} من الأرشيف`,
    detailsEn: `Restored archived work location ${target.nameEn}`,
    changesSummary: `isDeleted:true->false; isActive=true; restoredBy=${params.actorDisplayName}`,
  });
  return {
    ok: true,
    messageAr: `تمت استعادة الموقع الإداري "${target.nameAr}" وتنشيطه بنجاح.`,
    messageEn: `Restored and activated work location "${target.nameEn}".`,
    restoredRecord: restored,
    nextSnapshot: {
      ...params.snapshot,
      updatedAt: nowIso,
      workLocations: params.snapshot.workLocations.map((l) =>
        l.id === target.id ? restored : l
      ),
      auditLogs: [audit, ...params.snapshot.auditLogs].slice(0, 200),
    },
  };
}
