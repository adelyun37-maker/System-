import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createSeedSnapshot } from '../src/data/seedData';
import { hashPassword } from '../src/utils/crypto';
import {
  applyOnboardingCompletion,
  resolveProfileCompletedFlag,
  shouldShowFirstTimeOnboarding,
  validateOnboardingSubmission,
} from '../src/utils/onboardingHelpers';
import type { UserAccount } from '../src/types/hrms';

test('1. Existing seeded accounts have profileCompleted=true and skip first-time onboarding', async () => {
  const snap = await createSeedSnapshot();
  assert.ok(snap.users.length > 0);
  for (const user of snap.users) {
    assert.equal(user.profileCompleted, true);
    assert.equal(shouldShowFirstTimeOnboarding(user), false);
  }
});

test('2. Newly registered Email and Unified Portal SSO accounts trigger onboarding exactly once when active', async () => {
  const pendingEmailUser: UserAccount = {
    id: 'usr_email_new',
    employeeId: 'emp_9',
    username: 'yunis.adel',
    email: 'yunis.adel@example.com',
    phone: '+966501110677',
    passwordHash: 'hash1',
    roleCode: 'employee',
    approvalStatus: 'pending_approval',
    isActive: false,
    isLocked: false,
    mustChangePassword: false,
    emailVerified: true,
    phoneVerified: false,
    profileCompleted: false,
    createdAt: new Date().toISOString(),
  };

  // Pending accounts do not open onboarding until approved & active
  assert.equal(shouldShowFirstTimeOnboarding(pendingEmailUser), false);

  // Once approved & active, opening the account for the first time shows onboarding
  const activatedEmailUser: UserAccount = {
    ...pendingEmailUser,
    approvalStatus: 'approved',
    isActive: true,
  };
  assert.equal(shouldShowFirstTimeOnboarding(activatedEmailUser), true);

  // Unified Portal (Google SSO) new user gets profileCompleted=false -> shows onboarding immediately
  const ssoNewCompletedFlag = resolveProfileCompletedFlag({
    remoteProfileCompleted: false,
    isAdmin: false,
    isExistingLegacyUser: false,
    mustChangePassword: false,
  });
  assert.equal(ssoNewCompletedFlag, false);

  const ssoNewUser: UserAccount = {
    ...activatedEmailUser,
    id: 'usr_sso_new',
    profileCompleted: ssoNewCompletedFlag,
  };
  assert.equal(shouldShowFirstTimeOnboarding(ssoNewUser), true);
});

test('3. Validation blocks weak/mismatched passwords and invalid or duplicate usernames', () => {
  const existingUsers = [
    { id: 'usr_1', username: 'commander' },
    { id: 'usr_2', username: 'hr.director' },
  ];

  const badPass = validateOnboardingSubmission({
    input: {
      fullNameAr: 'يونس عادل',
      username: 'yunis.677',
      phone: '+966501110677',
      newPassword: 'short',
      confirmPassword: 'short',
    },
    existingUsers,
    currentUserId: 'usr_9',
  });
  assert.equal(badPass.ok, false);

  const mismatch = validateOnboardingSubmission({
    input: {
      fullNameAr: 'يونس عادل',
      username: 'yunis.677',
      phone: '+966501110677',
      newPassword: 'StrongPass123!',
      confirmPassword: 'DifferentPass123!',
    },
    existingUsers,
    currentUserId: 'usr_9',
  });
  assert.equal(mismatch.ok, false);

  const dupUsername = validateOnboardingSubmission({
    input: {
      fullNameAr: 'يونس عادل',
      username: 'commander',
      phone: '+966501110677',
      newPassword: 'StrongPass123!',
      confirmPassword: 'StrongPass123!',
    },
    existingUsers,
    currentUserId: 'usr_9',
  });
  assert.equal(dupUsername.ok, false);

  const valid = validateOnboardingSubmission({
    input: {
      fullNameAr: 'يونس عادل محمد',
      fullNameEn: 'Yunis Adel Mohammed',
      username: 'yunis.677',
      phone: '+966501110677',
      newPassword: 'StrongPass123!',
      confirmPassword: 'StrongPass123!',
    },
    existingUsers,
    currentUserId: 'usr_9',
  });
  assert.equal(valid.ok, true);
});

test('4. Completing onboarding saves personal info & password, sets profileCompleted=true forever, and protects RBAC/HR fields', async () => {
  const snap = await createSeedSnapshot();
  const targetEmp = snap.employees.find((e) => e.id === 'emp_9')!;
  const newUser: UserAccount = {
    id: 'usr_yunis_9',
    firebaseUid: 'fb_uid_yunis_9',
    employeeId: targetEmp.id,
    employeeNumber: targetEmp.employeeNumber,
    username: 'yunis.adel',
    email: targetEmp.email,
    phone: '',
    passwordHash: await hashPassword('TempPass123!'),
    roleCode: 'employee',
    assignedDepartmentId: targetEmp.departmentId,
    assignedSiteId: targetEmp.workLocationId,
    approvalStatus: 'approved',
    isActive: true,
    isLocked: false,
    mustChangePassword: true,
    profileCompleted: false,
    emailVerified: true,
    phoneVerified: false,
    createdAt: new Date().toISOString(),
  };
  snap.users.push(newUser);
  assert.equal(shouldShowFirstTimeOnboarding(newUser), true);

  const personalHash = await hashPassword('MyPersonalSec#2026');
  const completedAt = '2026-12-08T10:00:00.000Z';
  const { nextSnapshot, updatedUser, updatedEmployee } = applyOnboardingCompletion({
    snapshot: snap,
    userId: newUser.id,
    input: {
      fullNameAr: 'يونس عادل محمد المحدث',
      fullNameEn: 'Yunis Adel Updated',
      username: 'yunis.official',
      phone: '+966555889900',
      nationalId: '1099887766',
      emergencyContactName: 'عادل محمد',
      emergencyContactPhone: '+966501234567',
      addressAr: 'الرياض — حي الياسمين',
      newPassword: 'MyPersonalSec#2026',
      confirmPassword: 'MyPersonalSec#2026',
    },
    nextPasswordHash: personalHash,
    completedAtIso: completedAt,
  });

  assert.ok(updatedUser);
  assert.ok(updatedEmployee);
  assert.equal(updatedUser!.profileCompleted, true);
  assert.equal(updatedUser!.profileCompletedAt, completedAt);
  assert.equal(updatedUser!.mustChangePassword, false);
  assert.equal(updatedUser!.passwordHash, personalHash);
  assert.equal(updatedUser!.username, 'yunis.official');
  assert.equal(updatedUser!.phone, '+966555889900');
  assert.equal(updatedUser!.addressAr, 'الرياض — حي الياسمين');

  // RBAC & official HR fields must remain immutable
  assert.equal(updatedUser!.roleCode, 'employee');
  assert.equal(updatedEmployee!.employeeNumber, targetEmp.employeeNumber);
  assert.equal(updatedEmployee!.departmentId, targetEmp.departmentId);
  assert.equal(updatedEmployee!.workLocationId, targetEmp.workLocationId);
  assert.equal(updatedEmployee!.baseSalary, targetEmp.baseSalary);
  assert.equal(updatedEmployee!.rankAr, targetEmp.rankAr);

  // Subsequent login on same device or synced device NEVER triggers onboarding again
  const hydratedUser = nextSnapshot.users.find((u) => u.id === newUser.id)!;
  assert.equal(shouldShowFirstTimeOnboarding(hydratedUser), false);

  const crossDeviceFlag = resolveProfileCompletedFlag({
    localProfileCompleted: undefined,
    remoteProfileCompleted: true,
    isAdmin: false,
    isExistingLegacyUser: false,
  });
  assert.equal(crossDeviceFlag, true);
});

test('5. Firestore rules and backend onboarding endpoint enforce strict RBAC boundaries', () => {
  const rulesText = fs.readFileSync(path.resolve('firestore.rules'), 'utf8');
  assert.match(rulesText, /profileCompleted/);
  assert.match(rulesText, /profileCompletedAt/);
  assert.match(rulesText, /incoming\(\)\.roleCode == existing\(\)\.roleCode/);

  const serverText = fs.readFileSync(path.resolve('server.ts'), 'utf8');
  assert.match(serverText, /\/api\/me\/complete-onboarding/);
  assert.match(serverText, /ONBOARDING_PRIVILEGE_ESCALATION_DENIED/);
});

test('6. Runtime audit log sync creates directly without unauthorized getDoc pre-reads', () => {
  const syncText = fs.readFileSync(path.resolve('src/firebase/hrmsSync.ts'), 'utf8');
  const fnStart = syncText.indexOf('export async function syncAuditLogToFirestore');
  const fnEnd = syncText.indexOf('export async function syncSystemSettingsToFirestore');
  assert.ok(fnStart > -1 && fnEnd > fnStart);
  const fnBody = syncText.slice(fnStart, fnEnd);

  assert.match(fnBody, /options\?: \{ checkExisting\?: boolean \}/);
  assert.match(fnBody, /if \(options\?\.checkExisting\)/);
  assert.doesNotMatch(fnBody, /\bawait\s+getDoc\(/);

  const rulesText = fs.readFileSync(path.resolve('firestore.rules'), 'utf8');
  const auditRuleStart = rulesText.indexOf('match /audit_logs/{logId}');
  const auditRuleEnd = rulesText.indexOf('match /system_settings/{settingId}');
  const auditRule = rulesText.slice(auditRuleStart, auditRuleEnd);
  assert.match(auditRule, /allow get:\s*if isValidId\(logId\) && isRollCallReviewer\(\);/);
  assert.match(auditRule, /allow create:\s*if isVerifiedUser\(\)/);
});
