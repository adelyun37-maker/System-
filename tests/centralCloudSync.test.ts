import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { terminate } from 'firebase/firestore';
import { firestoreDb } from '../src/firebase/client';
import { createSeedSnapshot } from '../src/data/seedData';
import {
  removePendingCloudOpByDedupeKey,
  replayPendingCloudOps,
  restoreSoftDeletedEntityInSnapshot,
  sanitizeSnapshotForLogout,
  softDeleteEmployeesInSnapshot,
  upsertPendingCloudOp,
} from '../src/utils/cloudSyncEngine';
import {
  buildCompactBackupPayload,
  computeBackupChecksum,
  mergeBackupIntoSnapshot,
  previewSystemBackupRestore,
} from '../src/firebase/hrmsSync';
import { filterEmployeesForActor } from '../src/utils/rbac';
import { filterScopedDepartments, filterScopedSites } from '../src/utils/rollCallEngine';
import type { PendingCloudOp, SystemBackupRecord } from '../src/types/hrms';

after(async () => {
  await terminate(firestoreDb);
});

test('1. Shared-device logout cache isolation strips operational PII while keeping catalogs', async () => {
  const snap = await createSeedSnapshot();
  assert.ok(snap.employees.length > 0);
  assert.ok(snap.users.length > 0);
  assert.ok(snap.branches.length > 0);
  assert.ok(snap.departments.length > 0);

  const sanitized = sanitizeSnapshotForLogout(snap);
  assert.equal(sanitized.employees.length, 0);
  assert.equal(sanitized.users.length, 0);
  assert.equal(sanitized.sessions.length, 0);
  assert.equal(sanitized.attendanceRecords.length, 0);
  assert.equal(sanitized.leaveRequests.length, 0);
  assert.equal(sanitized.payrollRuns.length, 0);
  assert.equal(sanitized.approvals.length, 0);
  assert.equal(sanitized.auditLogs.length, 0);
  assert.equal(sanitized.offlineSyncQueue?.length ?? 0, 0);

  // Structural catalogs remain available for login screen branding & metadata
  assert.equal(sanitized.branches.length, snap.branches.length);
  assert.equal(sanitized.departments.length, snap.departments.length);
  assert.equal(sanitized.roles.length, snap.roles.length);
  assert.equal(sanitized.settings.orgNameAr, snap.settings.orgNameAr);
});

test('2. Cloud sync queue deduplicates writes and recovers failed ops on retry', async () => {
  let queue: PendingCloudOp[] = [];

  queue = upsertPendingCloudOp(queue, {
    dedupeKey: 'employee:emp_1',
    opType: 'employee',
    collection: 'employees',
    entityId: 'emp_1',
    payload: { id: 'emp_1', rankAr: 'عريف' },
    status: 'failed',
    lastError: 'network-timeout',
  });
  assert.equal(queue.length, 1);
  assert.equal(queue[0].attempts, 1);

  // Same dedupeKey updates in-place instead of creating duplicates
  queue = upsertPendingCloudOp(queue, {
    dedupeKey: 'employee:emp_1',
    opType: 'employee',
    collection: 'employees',
    entityId: 'emp_1',
    payload: { id: 'emp_1', rankAr: 'رقيب' },
    status: 'failed',
    lastError: 'unavailable',
  });
  assert.equal(queue.length, 1);
  assert.equal(queue[0].attempts, 2);
  assert.equal((queue[0].payload as Record<string, unknown>).rankAr, 'رقيب');

  queue = upsertPendingCloudOp(queue, {
    dedupeKey: 'leave:lv_99',
    opType: 'leave',
    collection: 'leave_requests',
    entityId: 'lv_99',
    payload: { id: 'lv_99', status: 'approved' },
    status: 'pending',
    bumpAttempt: false,
  });
  assert.equal(queue.length, 2);

  // First replay pass fails on leave:lv_99 and succeeds on employee:emp_1
  let shouldFailLeave = true;
  const pass1 = await replayPendingCloudOps(queue, async (op) => {
    if (op.dedupeKey === 'leave:lv_99' && shouldFailLeave) {
      throw new Error('offline-transient');
    }
  });
  assert.equal(pass1.succeededCount, 1);
  assert.equal(pass1.failedCount, 1);
  assert.equal(pass1.remaining.length, 1);
  assert.equal(pass1.remaining[0].dedupeKey, 'leave:lv_99');
  assert.equal(pass1.remaining[0].status, 'failed');
  assert.equal(pass1.lastError, 'offline-transient');

  // Second replay pass succeeds completely
  shouldFailLeave = false;
  const pass2 = await replayPendingCloudOps(pass1.remaining, async () => {});
  assert.equal(pass2.succeededCount, 1);
  assert.equal(pass2.failedCount, 0);
  assert.equal(pass2.remaining.length, 0);
  assert.equal(pass2.lastError, null);

  // Removing by dedupe key works cleanly
  const afterRemove = removePendingCloudOpByDedupeKey(queue, 'employee:emp_1');
  assert.equal(afterRemove.length, 1);
  assert.equal(afterRemove[0].dedupeKey, 'leave:lv_99');
});

test('3. Soft delete archives employees while preserving history, filters active views, and supports restore', async () => {
  const snap = await createSeedSnapshot();
  const adminActor = snap.users.find((u) => u.roleCode === 'super_admin')!;
  const targetEmp = snap.employees.find((e) => e.id === 'emp_5')!;
  const origAttendanceCount = snap.attendanceRecords.length;
  const origLeaveCount = snap.leaveRequests.length;
  const origPayrollCount = snap.payrollRuns.length;

  const softRes = softDeleteEmployeesInSnapshot({
    snapshot: snap,
    deletableEmployees: [targetEmp],
    actor: adminActor,
    actorDisplayName: adminActor.username,
    deletedAt: '2026-12-08T10:00:00.000Z',
  });

  // Historical records stay intact; employee becomes archived (isDeleted: true)
  assert.equal(softRes.nextSnapshot.attendanceRecords.length, origAttendanceCount);
  assert.equal(softRes.nextSnapshot.leaveRequests.length, origLeaveCount);
  assert.equal(softRes.nextSnapshot.payrollRuns.length, origPayrollCount);
  assert.equal(softRes.softDeletedEmployees.length, 1);
  assert.equal(softRes.softDeletedEmployees[0].isDeleted, true);
  assert.equal(softRes.softDeletedEmployees[0].deletedByName, adminActor.username);
  assert.equal(softRes.nextSnapshot.auditLogs[0].action, 'SOFT_DELETE_EMPLOYEE');

  // Linked user deactivated
  const affectedUser = softRes.nextSnapshot.users.find((u) => u.employeeId === targetEmp.id);
  if (affectedUser) {
    assert.equal(affectedUser.isActive, false);
  }

  // Active employee directory & roll-call scope selectors exclude soft-deleted personnel
  const visibleActive = filterEmployeesForActor({
    employees: softRes.nextSnapshot.employees,
    actor: adminActor,
    actorEmployee: snap.employees[0],
    roles: snap.roles,
    overrides: [],
  });
  assert.equal(
    visibleActive.some((e) => e.id === targetEmp.id),
    false
  );

  // Scoped sites and departments also exclude soft-deleted items
  const archivedSiteId = softRes.nextSnapshot.workLocations[1].id;
  const archivedDeptId = softRes.nextSnapshot.departments[1].id;
  const withSoftDeletedCatalog = {
    ...softRes.nextSnapshot,
    workLocations: softRes.nextSnapshot.workLocations.map((l) =>
      l.id === archivedSiteId ? { ...l, isDeleted: true } : l
    ),
    departments: softRes.nextSnapshot.departments.map((d) =>
      d.id === archivedDeptId ? { ...d, isDeleted: true } : d
    ),
  };
  assert.equal(
    filterScopedSites(withSoftDeletedCatalog.workLocations, adminActor, snap.employees[0]).some(
      (l) => l.id === archivedSiteId
    ),
    false
  );
  assert.equal(
    filterScopedDepartments(
      withSoftDeletedCatalog.departments,
      adminActor,
      snap.employees[0]
    ).some((d) => d.id === archivedDeptId),
    false
  );

  // Duplicate active employeeNumber blocks restore
  const duplicateActiveSnap = {
    ...softRes.nextSnapshot,
    employees: [
      ...softRes.nextSnapshot.employees,
      {
        ...targetEmp,
        id: 'emp_dup_active',
        isDeleted: false,
      },
    ],
  };
  const blockedRestore = restoreSoftDeletedEntityInSnapshot({
    snapshot: duplicateActiveSnap,
    entityType: 'employee',
    entityId: targetEmp.id,
    actor: adminActor,
    actorDisplayName: adminActor.username,
  });
  assert.equal(blockedRestore.ok, false);

  // Clean restore clears soft-delete flags and appends audit entry
  const cleanRestore = restoreSoftDeletedEntityInSnapshot({
    snapshot: softRes.nextSnapshot,
    entityType: 'employee',
    entityId: targetEmp.id,
    actor: adminActor,
    actorDisplayName: adminActor.username,
  });
  assert.equal(cleanRestore.ok, true);
  assert.ok(cleanRestore.nextSnapshot);
  const restoredEmp = cleanRestore.nextSnapshot!.employees.find((e) => e.id === targetEmp.id)!;
  assert.equal(restoredEmp.isDeleted, false);
  assert.equal(restoredEmp.deletedAt, undefined);
  assert.equal(cleanRestore.nextSnapshot!.auditLogs[0].action, 'RESTORE_EMPLOYEE');

  // Structural location restore reactivates site cleanly
  const locRestore = restoreSoftDeletedEntityInSnapshot({
    snapshot: withSoftDeletedCatalog,
    entityType: 'location',
    entityId: archivedSiteId,
    actor: adminActor,
    actorDisplayName: adminActor.username,
  });
  assert.equal(locRestore.ok, true);
  assert.equal(
    locRestore.nextSnapshot!.workLocations.find((l) => l.id === archivedSiteId)?.isDeleted,
    false
  );
});

test('4. Central Cloud Backup payload, checksum verification, dry-run preview & non-destructive merge restore', async () => {
  const snap = await createSeedSnapshot();
  // Inject large inline image to verify stripping keeps backup under Firestore 1MB limit
  const snapWithPhoto = {
    ...snap,
    employees: snap.employees.map((e, i) =>
      i === 0 ? { ...e, photoUrl: `data:image/jpeg;base64,${'A'.repeat(20000)}` } : e
    ),
  };

  const built = buildCompactBackupPayload(snapWithPhoto);
  assert.ok(built.sizeBytes > 0 && built.sizeBytes <= 850000);
  assert.equal(built.checksum, computeBackupChecksum(built.payloadJson));
  assert.ok(built.recordCounts.employees === snap.employees.length);

  const backupParsed = JSON.parse(built.payloadJson) as typeof snap;
  assert.equal(backupParsed.employees[0].photoUrl, '');

  const backupRecord: SystemBackupRecord = {
    id: 'bkp_test_001',
    label: 'Daily Cloud Snapshot',
    triggerType: 'auto',
    createdByUid: 'admin_1',
    createdByName: 'adelyun37',
    recordCounts: built.recordCounts,
    checksum: built.checksum,
    sizeBytes: built.sizeBytes,
    appVersion: 'v2',
    createdAt: '2026-12-08T08:00:00.000Z',
    payloadJson: built.payloadJson,
  };

  // Current DB has 1 employee missing (to test netNew addition) and 1 local newer employee preserved
  const extraLocalEmp = {
    ...snap.employees[0],
    id: 'emp_local_newer',
    employeeNumber: 'EF3-9999',
    fullNameAr: 'فرد جديد بعد النسخة الاحتياطية',
  };
  const reducedCurrent = {
    ...snap,
    employees: [
      ...snap.employees.filter((e) => e.id !== 'emp_5'),
      extraLocalEmp,
    ],
  };

  const preview = previewSystemBackupRestore(backupRecord, reducedCurrent);
  assert.equal(preview.checksumValid, true);
  assert.equal(preview.countsByCollection.employees.netNew, 1);
  assert.equal(preview.countsByCollection.employees.updated, snap.employees.length - 1);

  // Merge restore brings back emp_5 without wiping extraLocalEmp
  const merged = mergeBackupIntoSnapshot(reducedCurrent, backupParsed);
  assert.ok(merged.employees.some((e) => e.id === 'emp_5'));
  assert.ok(merged.employees.some((e) => e.id === 'emp_local_newer'));
  assert.equal(merged.employees.length, snap.employees.length + 1);
});

test('5. Firestore Security Rules, Hosting Config & UI cloud-only invariants hold', () => {
  const rulesText = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  const firebaseJsonText = fs.readFileSync(path.resolve(process.cwd(), 'firebase.json'), 'utf8');
  const hostingPanelSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/GoogleHostingDbPanel.tsx'),
    'utf8'
  );

  // Soft delete vs Admin-only hard delete & immutable system_backups
  assert.match(rulesText, /match \/system_backups\/\{backupId\}[\s\S]*allow get, list: if isSystemAuthority\(\) \|\| isAdmin\(\);/);
  assert.match(rulesText, /match \/system_backups\/\{backupId\}[\s\S]*allow create: if \(isSystemAuthority\(\) \|\| isAdmin\(\)\)[\s\S]*isValidId\(backupId\)/);
  assert.match(rulesText, /match \/system_backups\/\{backupId\}[\s\S]*allow update: if false;[\s\S]*allow delete: if false;/);
  assert.match(rulesText, /match \/employees\/\{empId\}[\s\S]*isHrPersonnelDeleter\(\)[\s\S]*allow delete: if \(isSystemAuthority\(\) \|\| isAdmin\(\)\) && isValidId\(empId\);/);
  assert.match(rulesText, /match \/departments\/\{deptId\}[\s\S]*allow delete: if \(isSystemAuthority\(\) \|\| isAdmin\(\)\) && isValidId\(deptId\);/);
  assert.match(rulesText, /match \/work_locations\/\{locationId\}[\s\S]*allow delete: if \(isSystemAuthority\(\) \|\| isAdmin\(\)\) && isValidId\(locationId\);/);

  // Permanent Firebase Hosting config + PWA cache safety
  const fbCfg = JSON.parse(firebaseJsonText) as {
    hosting: { public: string; rewrites: Array<{ source: string; destination: string }> };
    firestore: { rules: string };
  };
  assert.equal(fbCfg.hosting.public, 'dist');
  assert.equal(fbCfg.firestore.rules, 'firestore.rules');
  assert.ok(
    fbCfg.hosting.rewrites.some((r) => r.source === '**' && r.destination === '/index.html')
  );

  // Cloud Firestore only (no standalone localstorage engine switch in Hosting panel)
  assert.match(hostingPanelSource, /eminent-carver-x2bjt\.web\.app/);
  assert.doesNotMatch(hostingPanelSource, /engine:\s*'localstorage'/);
});
