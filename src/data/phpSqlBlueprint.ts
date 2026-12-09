export const HRMS_SQL_SCHEMA = `-- ============================================================================
-- Emergency Forces — 3rd Division | HRMS Database Schema (MySQL 8 / InnoDB)
-- 37 Relational Tables organized in 5 Operational Domains
-- ============================================================================

CREATE DATABASE IF NOT EXISTS hrms_database CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE hrms_database;

-- ----------------------------------------------------------------------------
-- Group 1: Security, Accounts & RBAC (11 Tables)
-- ----------------------------------------------------------------------------
CREATE TABLE roles (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(64) NOT NULL UNIQUE,
  name_ar VARCHAR(120) NOT NULL,
  name_en VARCHAR(120) NOT NULL,
  is_system TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE permissions (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  module_key VARCHAR(64) NOT NULL,
  action_key ENUM('view','create','edit','delete','approve','reject','export','print') NOT NULL,
  UNIQUE KEY uq_perm_mod_action (module_key, action_key)
) ENGINE=InnoDB;

CREATE TABLE role_permissions (
  role_id BIGINT UNSIGNED NOT NULL,
  permission_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (role_id, permission_id),
  FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
  FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE users (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  employee_id BIGINT UNSIGNED NULL,
  username VARCHAR(80) NOT NULL UNIQUE,
  email VARCHAR(160) NOT NULL UNIQUE,
  phone VARCHAR(32) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role_id BIGINT UNSIGNED NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  is_locked TINYINT(1) NOT NULL DEFAULT 0,
  must_change_password TINYINT(1) NOT NULL DEFAULT 1,
  email_verified TINYINT(1) NOT NULL DEFAULT 0,
  phone_verified TINYINT(1) NOT NULL DEFAULT 0,
  last_login_at TIMESTAMP NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (role_id) REFERENCES roles(id)
) ENGINE=InnoDB;

CREATE TABLE user_permissions (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  permission_id BIGINT UNSIGNED NOT NULL,
  effect ENUM('grant','revoke','default') NOT NULL DEFAULT 'default',
  UNIQUE KEY uq_user_perm (user_id, permission_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE otp_verifications (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  target VARCHAR(160) NOT NULL,
  channel ENUM('whatsapp','email') NOT NULL,
  purpose ENUM('login','register','reset_password','verify_channel') NOT NULL,
  code_hmac CHAR(64) NOT NULL,
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  max_attempts TINYINT UNSIGNED NOT NULL DEFAULT 5,
  expires_at TIMESTAMP NOT NULL,
  resend_after TIMESTAMP NOT NULL,
  verified_at TIMESTAMP NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_otp_target (target, purpose, expires_at)
) ENGINE=InnoDB;

CREATE TABLE login_attempts (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  identifier VARCHAR(160) NOT NULL,
  auth_method ENUM('password','whatsapp_otp','email_otp') NOT NULL,
  ip_address VARCHAR(45) NOT NULL,
  user_agent VARCHAR(255) NULL,
  success TINYINT(1) NOT NULL,
  failure_reason VARCHAR(160) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_login_ident (identifier, created_at)
) ENGINE=InnoDB;

CREATE TABLE user_sessions (
  id CHAR(64) PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  csrf_token CHAR(64) NOT NULL,
  ip_address VARCHAR(45) NOT NULL,
  device_label VARCHAR(160) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  last_active_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE user_devices (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  device_name VARCHAR(120) NOT NULL,
  fingerprint CHAR(64) NOT NULL,
  trusted TINYINT(1) NOT NULL DEFAULT 0,
  last_used_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE password_resets (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  token_hash CHAR(64) NOT NULL,
  expires_at TIMESTAMP NOT NULL,
  used_at TIMESTAMP NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE account_approvals (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  reviewed_by BIGINT UNSIGNED NULL,
  reviewed_at TIMESTAMP NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ----------------------------------------------------------------------------
-- Group 2: Organizational Structure & Devices (8 Tables)
-- ----------------------------------------------------------------------------
CREATE TABLE branches (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(32) NOT NULL UNIQUE,
  name_ar VARCHAR(120) NOT NULL,
  name_en VARCHAR(120) NOT NULL,
  city_ar VARCHAR(80) NOT NULL,
  city_en VARCHAR(80) NOT NULL
) ENGINE=InnoDB;

CREATE TABLE departments (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  branch_id BIGINT UNSIGNED NOT NULL,
  code VARCHAR(32) NOT NULL UNIQUE,
  name_ar VARCHAR(120) NOT NULL,
  name_en VARCHAR(120) NOT NULL,
  FOREIGN KEY (branch_id) REFERENCES branches(id)
) ENGINE=InnoDB;

CREATE TABLE job_titles (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  title_ar VARCHAR(120) NOT NULL,
  title_en VARCHAR(120) NOT NULL,
  grade VARCHAR(32) NOT NULL
) ENGINE=InnoDB;

CREATE TABLE work_locations (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  branch_id BIGINT UNSIGNED NOT NULL,
  name_ar VARCHAR(140) NOT NULL,
  name_en VARCHAR(140) NOT NULL,
  latitude DECIMAL(10, 7) NOT NULL,
  longitude DECIMAL(10, 7) NOT NULL,
  radius_meters INT UNSIGNED NOT NULL DEFAULT 150,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  FOREIGN KEY (branch_id) REFERENCES branches(id)
) ENGINE=InnoDB;

CREATE TABLE shifts (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(32) NOT NULL UNIQUE,
  name_ar VARCHAR(100) NOT NULL,
  name_en VARCHAR(100) NOT NULL,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  grace_minutes SMALLINT UNSIGNED NOT NULL DEFAULT 15
) ENGINE=InnoDB;

CREATE TABLE employees (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  employee_number VARCHAR(32) NOT NULL UNIQUE,
  national_id VARCHAR(32) NOT NULL UNIQUE,
  full_name_ar VARCHAR(160) NOT NULL,
  full_name_en VARCHAR(160) NOT NULL,
  rank_ar VARCHAR(80) NOT NULL,
  rank_en VARCHAR(80) NOT NULL,
  phone VARCHAR(32) NOT NULL,
  email VARCHAR(160) NOT NULL,
  branch_id BIGINT UNSIGNED NOT NULL,
  department_id BIGINT UNSIGNED NOT NULL,
  job_title_id BIGINT UNSIGNED NOT NULL,
  work_location_id BIGINT UNSIGNED NOT NULL,
  base_salary DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  status ENUM('active','on_leave','suspended') NOT NULL DEFAULT 'active',
  join_date DATE NOT NULL,
  FOREIGN KEY (branch_id) REFERENCES branches(id),
  FOREIGN KEY (department_id) REFERENCES departments(id),
  FOREIGN KEY (job_title_id) REFERENCES job_titles(id),
  FOREIGN KEY (work_location_id) REFERENCES work_locations(id)
) ENGINE=InnoDB;

CREATE TABLE employee_shifts (
  employee_id BIGINT UNSIGNED NOT NULL,
  shift_id BIGINT UNSIGNED NOT NULL,
  effective_from DATE NOT NULL,
  PRIMARY KEY (employee_id, shift_id, effective_from),
  FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE,
  FOREIGN KEY (shift_id) REFERENCES shifts(id)
) ENGINE=InnoDB;

CREATE TABLE attendance_devices (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  employee_id BIGINT UNSIGNED NOT NULL,
  device_uid VARCHAR(128) NOT NULL UNIQUE,
  device_model VARCHAR(120) NOT NULL,
  os_version VARCHAR(64) NOT NULL,
  status ENUM('pending','approved','revoked') NOT NULL DEFAULT 'pending',
  registered_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ----------------------------------------------------------------------------
-- Group 3: Geo-Attendance & Selfies (4 Tables)
-- ----------------------------------------------------------------------------
CREATE TABLE attendance_groups (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  supervisor_employee_id BIGINT UNSIGNED NOT NULL,
  work_location_id BIGINT UNSIGNED NOT NULL,
  batch_date DATE NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (supervisor_employee_id) REFERENCES employees(id),
  FOREIGN KEY (work_location_id) REFERENCES work_locations(id)
) ENGINE=InnoDB;

CREATE TABLE attendance_group_details (
  group_id BIGINT UNSIGNED NOT NULL,
  employee_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (group_id, employee_id),
  FOREIGN KEY (group_id) REFERENCES attendance_groups(id) ON DELETE CASCADE,
  FOREIGN KEY (employee_id) REFERENCES employees(id)
) ENGINE=InnoDB;

CREATE TABLE attendance (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  employee_id BIGINT UNSIGNED NOT NULL,
  supervisor_id BIGINT UNSIGNED NULL,
  work_location_id BIGINT UNSIGNED NOT NULL,
  attendance_date DATE NOT NULL,
  punch_type ENUM('check_in','check_out') NOT NULL,
  punched_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  latitude DECIMAL(10, 7) NOT NULL,
  longitude DECIMAL(10, 7) NOT NULL,
  gps_accuracy_meters DECIMAL(8, 2) NOT NULL,
  distance_meters DECIMAL(10, 2) NOT NULL,
  status ENUM('accepted','rejected') NOT NULL,
  -- Core Uniqueness Constraint: allows unlimited rejected attempts while preventing duplicate accepted check-in per day
  accepted_lock TINYINT(1) GENERATED ALWAYS AS (CASE WHEN status = 'accepted' AND punch_type = 'check_in' THEN 1 ELSE NULL END) STORED,
  rejection_reason VARCHAR(255) NULL,
  UNIQUE KEY uq_daily_accepted_checkin (employee_id, attendance_date, accepted_lock),
  FOREIGN KEY (employee_id) REFERENCES employees(id),
  FOREIGN KEY (work_location_id) REFERENCES work_locations(id)
) ENGINE=InnoDB;

CREATE TABLE attendance_photos (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  attendance_id BIGINT UNSIGNED NOT NULL,
  employee_id BIGINT UNSIGNED NOT NULL,
  storage_driver ENUM('local','gcs','firebase_storage') NOT NULL DEFAULT 'gcs',
  object_path VARCHAR(255) NOT NULL,
  captured_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (attendance_id) REFERENCES attendance(id) ON DELETE CASCADE,
  FOREIGN KEY (employee_id) REFERENCES employees(id)
) ENGINE=InnoDB;

-- ----------------------------------------------------------------------------
-- Group 4: Leaves, Payroll, Advances & Approvals (11 Tables)
-- ----------------------------------------------------------------------------
CREATE TABLE leave_types (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(32) NOT NULL UNIQUE,
  name_ar VARCHAR(100) NOT NULL,
  name_en VARCHAR(100) NOT NULL,
  annual_quota SMALLINT UNSIGNED NOT NULL DEFAULT 30,
  is_paid TINYINT(1) NOT NULL DEFAULT 1
) ENGINE=InnoDB;

CREATE TABLE leave_balances (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  employee_id BIGINT UNSIGNED NOT NULL,
  leave_type_id BIGINT UNSIGNED NOT NULL,
  leave_year YEAR NOT NULL,
  entitled_days DECIMAL(5,1) NOT NULL DEFAULT 30.0,
  used_days DECIMAL(5,1) NOT NULL DEFAULT 0.0,
  pending_days DECIMAL(5,1) NOT NULL DEFAULT 0.0,
  remaining_days DECIMAL(5,1) GENERATED ALWAYS AS (entitled_days - used_days - pending_days) STORED,
  UNIQUE KEY uq_emp_leave_year (employee_id, leave_type_id, leave_year),
  FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE,
  FOREIGN KEY (leave_type_id) REFERENCES leave_types(id)
) ENGINE=InnoDB;

CREATE TABLE leave_requests (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  employee_id BIGINT UNSIGNED NOT NULL,
  leave_type_id BIGINT UNSIGNED NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  total_days SMALLINT UNSIGNED NOT NULL,
  reason TEXT NULL,
  status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (employee_id) REFERENCES employees(id),
  FOREIGN KEY (leave_type_id) REFERENCES leave_types(id)
) ENGINE=InnoDB;

CREATE TABLE holidays (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name_ar VARCHAR(140) NOT NULL,
  name_en VARCHAR(140) NOT NULL,
  holiday_date DATE NOT NULL,
  end_date DATE NOT NULL,
  is_official TINYINT(1) NOT NULL DEFAULT 1
) ENGINE=InnoDB;

CREATE TABLE overtime_requests (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  employee_id BIGINT UNSIGNED NOT NULL,
  work_date DATE NOT NULL,
  hours DECIMAL(5,2) NOT NULL,
  multiplier DECIMAL(4,2) NOT NULL DEFAULT 1.50,
  reason VARCHAR(255) NULL,
  status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (employee_id) REFERENCES employees(id)
) ENGINE=InnoDB;

CREATE TABLE salary_components (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(32) NOT NULL UNIQUE,
  name_ar VARCHAR(100) NOT NULL,
  name_en VARCHAR(100) NOT NULL,
  component_type ENUM('earning','deduction') NOT NULL
) ENGINE=InnoDB;

CREATE TABLE payroll (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  payroll_month CHAR(7) NOT NULL UNIQUE,
  status ENUM('draft','paid') NOT NULL DEFAULT 'draft',
  total_net DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  generated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  paid_at TIMESTAMP NULL
) ENGINE=InnoDB;

CREATE TABLE payroll_items (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  payroll_id BIGINT UNSIGNED NOT NULL,
  employee_id BIGINT UNSIGNED NOT NULL,
  base_salary DECIMAL(12,2) NOT NULL,
  allowances DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  overtime_pay DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  deductions DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  advance_deduction DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  net_salary DECIMAL(12,2) NOT NULL,
  FOREIGN KEY (payroll_id) REFERENCES payroll(id) ON DELETE CASCADE,
  FOREIGN KEY (employee_id) REFERENCES employees(id)
) ENGINE=InnoDB;

CREATE TABLE employee_advances (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  employee_id BIGINT UNSIGNED NOT NULL,
  amount DECIMAL(12,2) NOT NULL,
  installments_count SMALLINT UNSIGNED NOT NULL,
  paid_amount DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  remaining_amount DECIMAL(12,2) NOT NULL,
  status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (employee_id) REFERENCES employees(id)
) ENGINE=InnoDB;

CREATE TABLE advance_installments (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  advance_id BIGINT UNSIGNED NOT NULL,
  installment_number SMALLINT UNSIGNED NOT NULL,
  due_month CHAR(7) NOT NULL,
  amount DECIMAL(12,2) NOT NULL,
  is_paid TINYINT(1) NOT NULL DEFAULT 0,
  paid_at TIMESTAMP NULL,
  FOREIGN KEY (advance_id) REFERENCES employee_advances(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE approval_requests (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  entity_type ENUM('leave','overtime','advance','device') NOT NULL,
  entity_id BIGINT UNSIGNED NOT NULL,
  requester_employee_id BIGINT UNSIGNED NOT NULL,
  status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  decided_by BIGINT UNSIGNED NULL,
  decided_at TIMESTAMP NULL,
  FOREIGN KEY (requester_employee_id) REFERENCES employees(id)
) ENGINE=InnoDB;

-- ----------------------------------------------------------------------------
-- Group 5: Governance, Notifications & Audit (3 Tables)
-- ----------------------------------------------------------------------------
CREATE TABLE notifications (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NULL,
  category VARCHAR(40) NOT NULL,
  title_ar VARCHAR(160) NOT NULL,
  title_en VARCHAR(160) NOT NULL,
  body_ar TEXT NOT NULL,
  body_en TEXT NOT NULL,
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE audit_logs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  actor_user_id BIGINT UNSIGNED NULL,
  action VARCHAR(80) NOT NULL,
  entity VARCHAR(64) NOT NULL,
  entity_id VARCHAR(64) NOT NULL,
  details TEXT NULL,
  ip_address VARCHAR(45) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_audit_time (created_at)
) ENGINE=InnoDB;

CREATE TABLE system_settings (
  setting_key VARCHAR(80) PRIMARY KEY,
  setting_value TEXT NOT NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;
`;

export const AUTH_RBAC_MIGRATION_SQL = `-- 2026_11_auth_rbac.sql — Security Hardening & OTP Channel Upgrade
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS must_change_password TINYINT(1) NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS phone_verified TINYINT(1) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS email_verified TINYINT(1) NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_sessions_user_active ON user_sessions(user_id, is_active);
CREATE INDEX IF NOT EXISTS idx_login_attempts_window ON login_attempts(identifier, success, created_at);
`;

export const ENV_TEMPLATE = `# Application
APP_ENV=production
APP_NAME="Emergency Forces 3rd Division HRMS"
APP_URL=https://hrms.ef3.gov.sa
APP_TIMEZONE=Asia/Riyadh
FORCE_HTTPS=true
APP_INSTALL_TOKEN=CHANGE_ME_INSTALL_TOKEN

# Database (MySQL 8 / PostgreSQL)
DB_DRIVER=mysql
DB_HOST=127.0.0.1
DB_PORT=3306
DB_NAME=hrms_database
DB_USER=hrms_app
DB_PASS=CHANGE_ME_DB_PASSWORD
CLOUD_SQL_CONNECTION_NAME=project-id:region:ef3-hrms-sql

# Storage & Crypto
STORAGE_DRIVER=gcs
GCS_BUCKET_NAME=ef3-hrms-selfies
GCS_PROJECT_ID=project-id
CSRF_SECRET=CHANGE_ME_64_HEX
OTP_SECRET=CHANGE_ME_64_HEX

# WhatsApp Business Cloud API & SMTP
WHATSAPP_API_URL=https://graph.facebook.com/v20.0
WHATSAPP_PHONE_NUMBER_ID=
WHATSAPP_ACCESS_TOKEN=
SMTP_HOST=smtp.office365.com
SMTP_PORT=587
SMTP_ENCRYPTION=STARTTLS
SMTP_USER=noreply@ef3.gov.sa
SMTP_PASS=
`;

export const PHP_API_ENDPOINTS = [
  { method: 'GET', action: 'health', auth: 'Public', descAr: 'فحص جاهزية الخادم، نسخة PHP، حالة القاعدة، وعدد الجداول (37)', descEn: 'Server readiness, PHP version, DB status, table count (37), storage engine' },
  { method: 'POST', action: 'punch', auth: 'Session + CSRF + RBAC', descAr: 'تسجيل حضور أو انصراف فردي مع التحقق الجغرافي Haversine وحفظ السيلفي', descEn: 'Individual GPS Haversine check-in/out with selfie upload' },
  { method: 'POST', action: 'batch_punch', auth: 'Session + CSRF + RBAC', descAr: 'تسجيل الحضور الجماعي للمشرف بعد التحقق من وجوده في النطاق', descEn: 'Supervisor batch attendance after validating supervisor geofence' },
  { method: 'POST', action: 'register_device', auth: 'Session + CSRF', descAr: 'تسجيل بصمة جهاز ميداني وإحالته للاعتماد', descEn: 'Register field device fingerprint for approval' },
  { method: 'POST', action: 'decide_approval', auth: 'Session + CSRF + RBAC', descAr: 'اعتماد أو رفض تذاكر الإجازات/الإضافي/السلف/الأجهزة', descEn: 'Approve or reject leave, overtime, advance, or device tickets' },
  { method: 'POST', action: 'generate_payroll', auth: 'Session + CSRF + RBAC', descAr: 'توليد مسير الرواتب الشهري تلقائياً للموظفين النشطين', descEn: 'Auto-generate monthly payroll sheet for active personnel' },
  { method: 'POST', action: 'approve_payroll', auth: 'Session + CSRF + RBAC', descAr: 'اعتماد وصرف المسير وخصم أقساط السلف النشطة', descEn: 'Approve & disburse payroll and deduct active advance installments' },
  { method: 'POST', action: 'toggle_role_permission', auth: 'Session + CSRF + SuperAdmin', descAr: 'تفعيل أو سحب صلاحية محددة في مصفوفة الدور', descEn: 'Toggle a module action permission in the RBAC matrix' },
  { method: 'POST', action: 'revoke_all_sessions', auth: 'Session + CSRF', descAr: 'إنهاء جميع الجلسات النشطة للحساب فوراً', descEn: 'Terminate all active sessions immediately' },
  { method: 'POST', action: 'mark_notifications_read', auth: 'Session + CSRF', descAr: 'تعليم التنبيهات الأمنية والإدارية كمقروءة', descEn: 'Mark security and admin notifications as read' },
  { method: 'GET', action: 'db_config_get', auth: 'Session + SuperAdmin', descAr: 'قراءة إعدادات محرك قاعدة البيانات السحابية', descEn: 'Fetch cloud database driver configuration' },
  { method: 'POST', action: 'db_config_test', auth: 'Session + CSRF + SuperAdmin', descAr: 'اختبار الاتصال بمحرك SQL أو قاعدة البيانات السحابية', descEn: 'Test SQL (MySQL/PostgreSQL) or Cloud Database connection' },
  { method: 'POST', action: 'db_config_save', auth: 'Session + CSRF + SuperAdmin', descAr: 'حفظ وتبديل محرك قاعدة البيانات ديناميكياً', descEn: 'Save and dynamically switch active database engine' },
  { method: 'GET', action: 'export_csv', auth: 'Session + RBAC', descAr: 'تصدير سجل الحضور أو مسير الرواتب بترميز UTF-8 BOM', descEn: 'Export attendance log or payroll CSV with UTF-8 BOM' },
];
