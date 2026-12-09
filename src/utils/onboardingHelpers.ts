import { Employee, HrmsDatabaseSnapshot, UserAccount } from '../types/hrms';

export interface OnboardingCompletionInput {
  fullNameAr: string;
  fullNameEn?: string;
  username: string;
  phone: string;
  nationalId?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  addressAr?: string;
  newPassword: string;
  confirmPassword: string;
}

export function resolveProfileCompletedFlag(params: {
  localProfileCompleted?: boolean;
  remoteProfileCompleted?: boolean;
  isAdmin?: boolean;
  isExistingLegacyUser?: boolean;
  mustChangePassword?: boolean;
}): boolean {
  if (params.localProfileCompleted === true || params.remoteProfileCompleted === true) {
    return true;
  }
  if (params.remoteProfileCompleted === false || params.localProfileCompleted === false) {
    return false;
  }
  if (params.mustChangePassword === true) {
    return false;
  }
  if (params.isAdmin || params.isExistingLegacyUser) {
    return true;
  }
  return false;
}

export function shouldShowFirstTimeOnboarding(
  user: UserAccount | null | undefined
): boolean {
  if (!user) return false;
  if (!user.isActive || user.isLocked) return false;
  if (user.approvalStatus === 'pending_approval' || user.approvalStatus === 'rejected') {
    return false;
  }
  return user.profileCompleted === false;
}

export function validateOnboardingSubmission(params: {
  input: OnboardingCompletionInput;
  existingUsers?: Array<{ id: string; username: string; phone?: string }>;
  currentUserId?: string;
}): { ok: true } | { ok: false; messageAr: string; messageEn: string } {
  const fullNameAr = params.input.fullNameAr.trim();
  const username = params.input.username.trim();
  const phone = params.input.phone.trim();
  const newPassword = params.input.newPassword;
  const confirmPassword = params.input.confirmPassword;

  if (fullNameAr.length < 2) {
    return {
      ok: false,
      messageAr: 'يرجى إدخال الاسم الكامل (حرفان على الأقل).',
      messageEn: 'Please enter your full name (at least 2 characters).',
    };
  }

  if (!/^[a-zA-Z0-9._-]{2,64}$/.test(username)) {
    return {
      ok: false,
      messageAr:
        'اسم المستخدم يجب أن يتكون من 2 إلى 64 حرفاً باللغة الإنجليزية أو الأرقام والرموز (._-).',
      messageEn:
        'Username must be 2–64 characters using English letters, digits, or (._-).',
    };
  }

  const normalizedPhoneDigits = phone.replace(/[\s\-()]/g, '');
  if (normalizedPhoneDigits.length < 7 || !/^\+?[0-9]{7,18}$/.test(normalizedPhoneDigits)) {
    return {
      ok: false,
      messageAr: 'يرجى إدخال رقم جوال صالح.',
      messageEn: 'Please enter a valid mobile phone number.',
    };
  }

  if (params.existingUsers && params.existingUsers.length > 0) {
    const conflict = params.existingUsers.find(
      (u) =>
        u.id !== params.currentUserId &&
        u.username.trim().toLowerCase() === username.toLowerCase()
    );
    if (conflict) {
      return {
        ok: false,
        messageAr: 'اسم المستخدم مستخدم لحساب آخر، يرجى اختيار اسم مختلف.',
        messageEn: 'This username is already taken. Please choose another.',
      };
    }
  }

  if (newPassword.length < 8) {
    return {
      ok: false,
      messageAr: 'يجب أن تتكون كلمة المرور من 8 أحرف على الأقل.',
      messageEn: 'Password must be at least 8 characters long.',
    };
  }

  if (newPassword !== confirmPassword) {
    return {
      ok: false,
      messageAr: 'كلمتا المرور غير متطابقتين.',
      messageEn: 'Passwords do not match.',
    };
  }

  return { ok: true };
}

export function applyOnboardingCompletion(params: {
  snapshot: HrmsDatabaseSnapshot;
  userId: string;
  input: OnboardingCompletionInput;
  nextPasswordHash: string;
  completedAtIso: string;
}): {
  nextSnapshot: HrmsDatabaseSnapshot;
  updatedUser: UserAccount | null;
  updatedEmployee: Employee | null;
} {
  const existingUser = params.snapshot.users.find((u) => u.id === params.userId);
  if (!existingUser) {
    return { nextSnapshot: params.snapshot, updatedUser: null, updatedEmployee: null };
  }

  const cleanFullNameAr = params.input.fullNameAr.trim().slice(0, 160);
  const cleanFullNameEn = params.input.fullNameEn?.trim().slice(0, 160);
  const cleanUsername = params.input.username.trim().slice(0, 64);
  const cleanPhone = params.input.phone.trim().slice(0, 32);
  const cleanNationalId = params.input.nationalId?.trim().slice(0, 32);
  const cleanEmergencyName = params.input.emergencyContactName?.trim().slice(0, 120);
  const cleanEmergencyPhone = params.input.emergencyContactPhone?.trim().slice(0, 32);
  const cleanAddressAr = params.input.addressAr?.trim().slice(0, 240);

  const updatedUser: UserAccount = {
    ...existingUser,
    username: cleanUsername || existingUser.username,
    phone: cleanPhone || existingUser.phone,
    passwordHash: params.nextPasswordHash,
    mustChangePassword: false,
    profileCompleted: true,
    profileCompletedAt: existingUser.profileCompletedAt || params.completedAtIso,
    emergencyContactName: cleanEmergencyName || existingUser.emergencyContactName,
    emergencyContactPhone: cleanEmergencyPhone || existingUser.emergencyContactPhone,
    addressAr: cleanAddressAr || existingUser.addressAr,
  };

  let updatedEmployee: Employee | null = null;
  const nextEmployees = params.snapshot.employees.map((emp) => {
    if (emp.id !== existingUser.employeeId) return emp;
    // Strictly preserve all official administrative, HR, rank, unit, site, and compensation fields
    updatedEmployee = {
      ...emp,
      fullNameAr: cleanFullNameAr || emp.fullNameAr,
      fullNameEn: cleanFullNameEn || emp.fullNameEn,
      phone: cleanPhone || emp.phone,
      nationalId: cleanNationalId || emp.nationalId,
      emergencyContactName: cleanEmergencyName || emp.emergencyContactName,
      emergencyContactPhone: cleanEmergencyPhone || emp.emergencyContactPhone,
      addressAr: cleanAddressAr || emp.addressAr,
    };
    return updatedEmployee;
  });

  const nextUsers = params.snapshot.users.map((u) =>
    u.id === updatedUser.id ? updatedUser : u
  );

  return {
    updatedUser,
    updatedEmployee,
    nextSnapshot: {
      ...params.snapshot,
      updatedAt: params.completedAtIso,
      users: nextUsers,
      employees: nextEmployees,
    },
  };
}
