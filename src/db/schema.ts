import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  roleCode: text('role_code').notNull().default('employee'),
  employeeId: text('employee_id'),
  employeeNumber: text('employee_number'),
  assignedDepartmentId: text('assigned_department_id'),
  assignedSiteId: text('assigned_site_id'),
  assignedUnitId: text('assigned_unit_id'),
  isActive: boolean('is_active').notNull().default(true),
  isLocked: boolean('is_locked').notNull().default(false),
  emailVerified: boolean('email_verified').notNull().default(false),
  approvalStatus: text('approval_status').notNull().default('approved'),
  registrationStatus: text('registration_status').notNull().default('approved'),
  profileCompleted: boolean('profile_completed').notNull().default(true),
  profileCompletedAt: timestamp('profile_completed_at'),
  phone: text('phone'),
  emergencyContactName: text('emergency_contact_name'),
  emergencyContactPhone: text('emergency_contact_phone'),
  addressAr: text('address_ar'),
  permissionsJson: text('permissions_json'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const registrationOtpChallenges = pgTable('registration_otp_challenges', {
  id: text('id').primaryKey(),
  email: text('email').notNull(),
  otpHash: text('otp_hash').notNull(),
  employeeId: text('employee_id'),
  expiresAt: timestamp('expires_at').notNull(),
  attempts: integer('attempts').notNull().default(0),
  maxAttempts: integer('max_attempts').notNull().default(5),
  resendAvailableAt: timestamp('resend_available_at').notNull(),
  verified: boolean('verified').notNull().default(false),
  verifiedAt: timestamp('verified_at'),
  consumedAt: timestamp('consumed_at'),
  verificationTokenHash: text('verification_token_hash'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const departments = pgTable('departments', {
  id: text('id').primaryKey(),
  branchId: text('branch_id').notNull(),
  parentDepartmentId: text('parent_department_id'),
  level: text('level').notNull().default('directorate'),
  code: text('code').notNull().unique(),
  nameAr: text('name_ar').notNull(),
  nameEn: text('name_en').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const sites = pgTable('sites', {
  id: text('id').primaryKey(),
  branchId: text('branch_id').notNull(),
  departmentId: text('department_id').references(() => departments.id),
  code: text('code'),
  nameAr: text('name_ar').notNull(),
  nameEn: text('name_en').notNull(),
  latitude: doublePrecision('latitude').notNull(),
  longitude: doublePrecision('longitude').notNull(),
  radiusMeters: integer('radius_meters').notNull().default(150),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const employees = pgTable('employees', {
  id: text('id').primaryKey(),
  employeeNumber: text('employee_number').notNull().unique(),
  nationalId: text('national_id'),
  fullNameAr: text('full_name_ar').notNull(),
  fullNameEn: text('full_name_en').notNull(),
  rankAr: text('rank_ar'),
  rankEn: text('rank_en'),
  phone: text('phone'),
  email: text('email'),
  branchId: text('branch_id').notNull(),
  departmentId: text('department_id')
    .references(() => departments.id)
    .notNull(),
  unitId: text('unit_id'),
  workLocationId: text('work_location_id')
    .references(() => sites.id)
    .notNull(),
  status: text('status').notNull().default('active'),
  joinDate: text('join_date').notNull(),
  administrativeNotes: text('administrative_notes'),
  createdByUid: text('created_by_uid').references(() => users.uid),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const attendanceSessions = pgTable('attendance_sessions', {
  id: text('id').primaryKey(),
  attendanceDate: text('attendance_date').notNull(),
  period: text('period').notNull(),
  siteId: text('site_id')
    .references(() => sites.id)
    .notNull(),
  departmentId: text('department_id').references(() => departments.id),
  workflowStatus: text('workflow_status').notNull().default('DRAFT'),
  officerUserId: text('officer_user_id').notNull(),
  officerName: text('officer_name').notNull(),
  approvedByUserId: text('approved_by_user_id'),
  rejectionReason: text('rejection_reason'),
  lockVersion: integer('lock_version').notNull().default(1),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const attendanceRecords = pgTable('attendance_records', {
  id: text('id').primaryKey(),
  sessionId: text('session_id').references(() => attendanceSessions.id),
  employeeId: text('employee_id')
    .references(() => employees.id)
    .notNull(),
  siteId: text('site_id')
    .references(() => sites.id)
    .notNull(),
  attendanceDate: text('attendance_date').notNull(),
  period: text('period').notNull(),
  status: text('status').notNull(),
  notes: text('notes'),
  recordedByUid: text('recorded_by_uid').references(() => users.uid),
  recordedAt: timestamp('recorded_at').defaultNow().notNull(),
  approvalStatus: text('approval_status').notNull().default('pending'),
});

export const leaveRequests = pgTable('leave_requests', {
  id: text('id').primaryKey(),
  employeeId: text('employee_id')
    .references(() => employees.id)
    .notNull(),
  leaveTypeId: text('leave_type_id').notNull(),
  startDate: text('start_date').notNull(),
  endDate: text('end_date').notNull(),
  totalDays: integer('total_days').notNull(),
  reason: text('reason').notNull(),
  status: text('status').notNull().default('pending'),
  reviewedByUid: text('reviewed_by_uid'),
  reviewedAt: timestamp('reviewed_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: text('id').primaryKey(),
  actorUid: text('actor_uid').references(() => users.uid),
  actorName: text('actor_name').notNull(),
  action: text('action').notNull(),
  entity: text('entity').notNull(),
  entityId: text('entity_id').notNull(),
  outcome: text('outcome').notNull().default('allowed'),
  changesJson: text('changes_json'),
  detailsAr: text('details_ar').notNull(),
  detailsEn: text('details_en').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  createdEmployees: many(employees),
  recordedAttendance: many(attendanceRecords),
  auditEntries: many(auditLogs),
}));

export const departmentsRelations = relations(departments, ({ many }) => ({
  sites: many(sites),
  employees: many(employees),
  sessions: many(attendanceSessions),
}));

export const sitesRelations = relations(sites, ({ one, many }) => ({
  department: one(departments, {
    fields: [sites.departmentId],
    references: [departments.id],
  }),
  employees: many(employees),
  sessions: many(attendanceSessions),
  attendanceRecords: many(attendanceRecords),
}));

export const employeesRelations = relations(employees, ({ one, many }) => ({
  department: one(departments, {
    fields: [employees.departmentId],
    references: [departments.id],
  }),
  site: one(sites, {
    fields: [employees.workLocationId],
    references: [sites.id],
  }),
  createdBy: one(users, {
    fields: [employees.createdByUid],
    references: [users.uid],
  }),
  attendanceRecords: many(attendanceRecords),
  leaveRequests: many(leaveRequests),
}));

export const attendanceSessionsRelations = relations(
  attendanceSessions,
  ({ one, many }) => ({
    site: one(sites, {
      fields: [attendanceSessions.siteId],
      references: [sites.id],
    }),
    department: one(departments, {
      fields: [attendanceSessions.departmentId],
      references: [departments.id],
    }),
    records: many(attendanceRecords),
  })
);

export const attendanceRecordsRelations = relations(
  attendanceRecords,
  ({ one }) => ({
    session: one(attendanceSessions, {
      fields: [attendanceRecords.sessionId],
      references: [attendanceSessions.id],
    }),
    employee: one(employees, {
      fields: [attendanceRecords.employeeId],
      references: [employees.id],
    }),
    site: one(sites, {
      fields: [attendanceRecords.siteId],
      references: [sites.id],
    }),
    recordedBy: one(users, {
      fields: [attendanceRecords.recordedByUid],
      references: [users.uid],
    }),
  })
);

export const leaveRequestsRelations = relations(leaveRequests, ({ one }) => ({
  employee: one(employees, {
    fields: [leaveRequests.employeeId],
    references: [employees.id],
  }),
}));

export const auditLogsRelations = relations(auditLogs, ({ one }) => ({
  actor: one(users, {
    fields: [auditLogs.actorUid],
    references: [users.uid],
  }),
}));
