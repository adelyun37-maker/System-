import React, { useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  Bell,
  Building2,
  Calendar,
  Camera,
  CheckSquare,
  ClipboardList,
  Clock,
  DollarSign,
  FileSpreadsheet,
  Fingerprint,
  Globe,
  History,
  Inbox,
  KeyRound,
  LayoutDashboard,
  Lock,
  LogOut,
  MapPin,
  Menu,
  Moon,
  Plane,
  Server,
  Settings,
  Shield,
  Smartphone,
  Sun,
  Sunrise,
  Sunset,
  UserCheck,
  UserCog,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { BiometricStepUpModal } from './BiometricStepUpModal';
import { EmployeeAvatar } from './EmployeeAvatar';
import { PhpBridgeView } from './PhpBridgeView';
import { PWAInstallButton } from './PWAInstallButton';
import { useI18n } from '../contexts/I18nContext';
import { AXIS_LABELS, MODULES_META } from '../data/seedData';
import { isNotificationVisibleToUser, useHrms } from '../store/hrmsStore';
import { ModuleKey, RollCallPeriod } from '../types/hrms';
import {
  EMPLOYEE_RESTRICTED_MODULES,
  canNavigateToModule,
  filterApprovalsForActor,
  getAllowedEmployeeIdSet,
  getHrCapabilities,
  isRegularEmployeeRole,
} from '../utils/rbac';
import {
  AttendanceBatchView,
  AttendanceLogView,
  AttendancePhotosView,
  AttendanceSelfView,
  DashboardView,
} from '../views/Axis1OperationsViews';
import {
  RollCallHistoryView,
  RollCallPeriodView,
  RollCallReviewView,
  RollCallSessionsView,
} from '../views/RollCallViews';
import {
  DepartmentsView,
  DevicesView,
  EmployeesView,
  LocationsView,
  ShiftsView,
} from '../views/Axis2OrgViews';
import {
  AdvancesView,
  ApprovalsView,
  HolidaysView,
  LeavesView,
  OvertimeView,
  PayrollView,
} from '../views/Axis3LeavesPayrollViews';
import {
  AccountsView,
  AuditView,
  AuthPortalView,
  NotificationsView,
  ProfileView,
  ReportsView,
  RolesView,
  SettingsView,
} from '../views/Axis4GovernanceViews';

const MODULE_ICONS: Record<ModuleKey, React.FC<{ className?: string }>> = {
  dashboard: LayoutDashboard,
  rollcall_sessions: ClipboardList,
  rollcall_morning: Sunrise,
  rollcall_evening: Sunset,
  rollcall_night: Moon,
  rollcall_review: CheckSquare,
  rollcall_history: History,
  attendance_self: Camera,
  attendance_batch: Users,
  attendance_log: Activity,
  attendance_photos: Camera,
  employees: Users,
  hr_suspend_account: UserCog,
  hr_manage_emp_number: KeyRound,
  hr_manage_ranks: Shield,
  hr_view_salary: DollarSign,
  departments: Building2,
  locations: MapPin,
  shifts: Clock,
  devices: Smartphone,
  leaves: Plane,
  holidays: Calendar,
  overtime: Clock,
  payroll: DollarSign,
  advances: Wallet,
  approvals: Inbox,
  auth_portal: KeyRound,
  profile: UserCog,
  accounts: UserCheck,
  roles: Shield,
  reports: FileSpreadsheet,
  notifications: Bell,
  audit: Lock,
  settings: Settings,
  php_bridge: Server,
};

const EASE_SETTLE: [number, number, number, number] = [0.16, 1, 0.3, 1];

export const WorkspaceShell: React.FC<{
  darkMode: boolean;
  onToggleDark: () => void;
}> = ({ darkMode, onToggleDark }) => {
  const { t, lang, toggleLang } = useI18n();
  const {
    db,
    currentUser,
    currentEmployee,
    firebaseSyncStats,
    livePushToast,
    dismissLivePushToast,
    resendFirebaseVerification,
    refreshFirebaseEmailVerification,
    hasPermission,
    recordSecurityAudit,
    isOnline,
    pendingSyncCount,
    pendingCloudMutationsCount,
    failedCloudMutationsCount,
    lastSyncError,
    retryFailedCloudWrites,
    dismissSyncError,
    biometricStepUpGrant,
    isBiometricStepUpUnlocked,
    biometricStepUpSecondsLeft,
    lockBiometricStepUp,
    logout,
  } = useHrms();
  const [activeModule, setActiveModuleState] = useState<ModuleKey>('dashboard');
  const [openSessionId, setOpenSessionId] = useState<string | undefined>(undefined);
  const [navDirection, setNavDirection] = useState<1 | -1>(1);
  const prevModuleIndexRef = useRef(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [verifMsg, setVerifMsg] = useState<string | null>(null);
  const [retryingCloudSync, setRetryingCloudSync] = useState(false);

  const navigateToModule = (nextModule: ModuleKey) => {
    if (!canNavigateToModule(currentUser, db.roles, db.userPermissionOverrides, nextModule)) {
      recordSecurityAudit({
        action: 'ACCESS_DENIED_MODULE_NAVIGATION',
        entity: 'modules',
        entityId: nextModule,
        outcome: 'denied',
        detailsAr: `رفض محاولة فتح وحدة غير مصرح بها (${nextModule})`,
        detailsEn: `Denied navigation to unauthorized module (${nextModule})`,
      });
      return;
    }
    const prevIdx = prevModuleIndexRef.current;
    const nextIdx = MODULES_META.findIndex((m) => m.key === nextModule);
    if (nextIdx !== -1 && nextIdx !== prevIdx) {
      setNavDirection(nextIdx > prevIdx ? 1 : -1);
      prevModuleIndexRef.current = nextIdx;
    }
    setOpenSessionId(undefined);
    setActiveModuleState(nextModule);
    if (typeof window !== 'undefined' && window.scrollY > 120) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleOpenRollCallSession = (sessionId: string, period: RollCallPeriod) => {
    const modKey: ModuleKey =
      period === 'morning'
        ? 'rollcall_morning'
        : period === 'evening'
        ? 'rollcall_evening'
        : 'rollcall_night';
    if (!canNavigateToModule(currentUser, db.roles, db.userPermissionOverrides, modKey)) {
      recordSecurityAudit({
        action: 'ACCESS_DENIED_ROLLCALL_NAVIGATION',
        entity: 'rollcall_sessions',
        entityId: sessionId,
        outcome: 'denied',
        detailsAr: `رفض فتح كشف التحضير (${modKey}) دون صلاحية`,
        detailsEn: `Denied opening roll-call module (${modKey})`,
      });
      return;
    }
    setOpenSessionId(sessionId);
    setActiveModuleState(modKey);
  };

  const isEmployeeRole = isRegularEmployeeRole(currentUser?.roleCode);
  const hrCapabilities = useMemo(
    () => getHrCapabilities(currentUser, db.roles, db.userPermissionOverrides),
    [currentUser, db.roles, db.userPermissionOverrides]
  );

  const visibleModules = useMemo(() => {
    const granularSubKeys = new Set<ModuleKey>([
      'hr_suspend_account',
      'hr_manage_emp_number',
      'hr_manage_ranks',
      'hr_view_salary',
    ]);
    return MODULES_META.filter((m) => {
      if (granularSubKeys.has(m.key)) return false;
      if (isEmployeeRole && EMPLOYEE_RESTRICTED_MODULES.includes(m.key)) return false;
      if (m.key === 'payroll' && !hrCapabilities.canViewSalary && !hasPermission('payroll', 'view')) {
        return false;
      }
      return canNavigateToModule(currentUser, db.roles, db.userPermissionOverrides, m.key);
    });
  }, [currentUser, db.roles, db.userPermissionOverrides, isEmployeeRole, hrCapabilities.canViewSalary, hasPermission]);

  const effectiveModule: ModuleKey = visibleModules.some((m) => m.key === activeModule)
    ? activeModule
    : visibleModules[0]?.key || 'profile';

  const currentMeta = MODULES_META.find((m) => m.key === effectiveModule) || MODULES_META[0];
  const unreadNotifications = db.notifications.filter(
    (n) => !n.isRead && isNotificationVisibleToUser(n, currentUser, currentEmployee)
  ).length;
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
  const pendingApprovalsCount = useMemo(
    () =>
      filterApprovalsForActor(db.approvals, allowedEmpIds, currentUser).filter(
        (a) => a.status === 'pending'
      ).length,
    [db.approvals, allowedEmpIds, currentUser]
  );

  const canRenderEffectiveModule = useMemo(() => {
    if (isEmployeeRole && EMPLOYEE_RESTRICTED_MODULES.includes(effectiveModule)) {
      return false;
    }
    if (
      effectiveModule === 'payroll' &&
      !hrCapabilities.canViewSalary &&
      !hasPermission('payroll', 'view')
    ) {
      return false;
    }
    return canNavigateToModule(currentUser, db.roles, db.userPermissionOverrides, effectiveModule);
  }, [
    isEmployeeRole,
    effectiveModule,
    hrCapabilities.canViewSalary,
    hasPermission,
    currentUser,
    db.roles,
    db.userPermissionOverrides,
  ]);

  const renderModule = () => {
    if (!canRenderEffectiveModule) {
      return (
        <div className="p-8 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50/70 dark:bg-rose-950/30 text-center space-y-2">
          <Lock className="w-8 h-8 mx-auto text-rose-600 dark:text-rose-400" />
          <h2 className="text-sm font-bold text-rose-800 dark:text-rose-200">
            {t('غير مصرح بالوصول إلى هذه الصفحة', 'Access Denied: Restricted Module')}
          </h2>
          <p className="text-xs text-rose-700 dark:text-rose-300">
            {t(
              'لا يملك حسابك الصلاحيات المطلوبة لعرض هذه الوحدة الحساسة.',
              'Your account lacks the backend-enforced permissions required for this module.'
            )}
          </p>
        </div>
      );
    }

    switch (effectiveModule) {
      case 'dashboard':
        return <DashboardView onNavigate={navigateToModule} />;
      case 'rollcall_sessions':
        return <RollCallSessionsView onOpenSession={handleOpenRollCallSession} />;
      case 'rollcall_morning':
        return <RollCallPeriodView defaultPeriod="morning" initialSessionId={openSessionId} />;
      case 'rollcall_evening':
        return <RollCallPeriodView defaultPeriod="evening" initialSessionId={openSessionId} />;
      case 'rollcall_night':
        return <RollCallPeriodView defaultPeriod="night" initialSessionId={openSessionId} />;
      case 'rollcall_review':
        return <RollCallReviewView />;
      case 'rollcall_history':
        return <RollCallHistoryView />;
      case 'attendance_self':
        return <AttendanceSelfView />;
      case 'attendance_batch':
        return <AttendanceBatchView />;
      case 'attendance_log':
        return <AttendanceLogView />;
      case 'attendance_photos':
        return <AttendancePhotosView />;
      case 'employees':
        return <EmployeesView />;
      case 'departments':
        return <DepartmentsView />;
      case 'locations':
        return <LocationsView />;
      case 'shifts':
        return <ShiftsView />;
      case 'devices':
        return <DevicesView />;
      case 'leaves':
        return <LeavesView />;
      case 'holidays':
        return <HolidaysView />;
      case 'overtime':
        return <OvertimeView />;
      case 'payroll':
        return <PayrollView />;
      case 'advances':
        return <AdvancesView />;
      case 'approvals':
        return <ApprovalsView />;
      case 'auth_portal':
        return <AuthPortalView />;
      case 'profile':
        return <ProfileView />;
      case 'accounts':
        return <AccountsView />;
      case 'roles':
        return <RolesView />;
      case 'reports':
        return <ReportsView />;
      case 'notifications':
        return <NotificationsView />;
      case 'audit':
        return <AuditView />;
      case 'settings':
        return <SettingsView />;
      case 'php_bridge':
        return <PhpBridgeView />;
      default:
        return <DashboardView />;
    }
  };

  const renderSidebarContent = (layoutPrefix: 'desktop' | 'mobile') => (
    <div className="flex flex-col h-full bg-white dark:bg-slate-900 border-e border-slate-200 dark:border-slate-800">
      {/* Brand */}
      <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src="/assets/aistudio/1791137731649_c1dd221e.jpg"
            alt="EF3"
            referrerPolicy="no-referrer"
            className="w-10 h-10 rounded-lg object-contain bg-white p-0.5 border border-slate-200 dark:border-slate-700 shrink-0"
          />
          <div className="min-w-0">
            <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
              {lang === 'ar' ? db.settings.orgNameAr : db.settings.orgNameEn}
            </p>
            <p className="text-[11px] font-mono text-slate-500 truncate">
              {db.settings.divisionCode} · HRMS
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 text-slate-500"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation by 4 Axes */}
      <nav className="flex-1 overflow-y-auto p-3 space-y-5">
        {([1, 2, 3, 4] as const).map((axisNum) => {
          const axisMods = visibleModules.filter((m) => m.axis === axisNum);
          if (axisMods.length === 0) return null;
          return (
            <div key={axisNum} className="space-y-1">
              <p className="px-2.5 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                {lang === 'ar' ? AXIS_LABELS[axisNum].ar : AXIS_LABELS[axisNum].en}
              </p>
              {axisMods.map((mod) => {
                const Icon = MODULE_ICONS[mod.key] || CheckSquare;
                const active = effectiveModule === mod.key;
                const badgeCount =
                  mod.key === 'notifications'
                    ? unreadNotifications
                    : mod.key === 'approvals'
                    ? pendingApprovalsCount
                    : 0;

                return (
                  <motion.button
                    key={mod.key}
                    type="button"
                    whileTap={{ scale: 0.985 }}
                    onClick={() => {
                      navigateToModule(mod.key);
                      setMobileMenuOpen(false);
                    }}
                    className={`relative w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors ${
                      active
                        ? 'text-white'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId={`sidebar-active-${layoutPrefix}`}
                        transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                        className="absolute inset-0 rounded-lg bg-teal-700"
                      />
                    )}
                    <span className="relative z-10 flex items-center gap-2 min-w-0">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{lang === 'ar' ? mod.titleAr : mod.titleEn}</span>
                    </span>
                    {badgeCount > 0 && (
                      <span
                        className={`relative z-10 text-[11px] font-mono tabular-nums shrink-0 ${
                          active ? 'text-teal-100' : 'text-amber-700 dark:text-amber-400 font-bold'
                        }`}
                      >
                        {badgeCount}
                      </span>
                    )}
                  </motion.button>
                );
              })}
            </div>
          );
        })}
      </nav>

      {/* Current User Summary Footer */}
      <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
        <div className="px-1.5 flex items-center gap-2.5 min-w-0">
          <EmployeeAvatar
            employee={currentEmployee}
            fallbackName={currentUser?.username}
            size="sm"
            showStatusDot
          />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
              {currentEmployee
                ? lang === 'ar'
                  ? currentEmployee.fullNameAr
                  : currentEmployee.fullNameEn
                : currentUser?.username}
            </p>
            <p className="text-[11px] font-mono text-slate-500 truncate">
              {currentUser?.roleCode} · {currentEmployee?.employeeNumber}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={logout}
          className="w-full py-2 px-3 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-1.5"
        >
          <LogOut className="w-3.5 h-3.5" />
          {t('تسجيل الخروج', 'Sign Out')}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-68 shrink-0 sticky top-0 h-screen no-print">
        {renderSidebarContent('desktop')}
      </aside>

      {/* Mobile Sidebar Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex no-print">
            <motion.div
              key="mobile-drawer"
              initial={{ x: lang === 'ar' ? 288 : -288 }}
              animate={{ x: 0 }}
              exit={{ x: lang === 'ar' ? 288 : -288 }}
              transition={{ duration: 0.22, ease: EASE_SETTLE }}
              className="w-72 h-full relative z-10"
            >
              {renderSidebarContent('mobile')}
            </motion.div>
            <motion.div
              key="mobile-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="flex-1 bg-black/50"
              onClick={() => setMobileMenuOpen(false)}
            />
          </div>
        )}
      </AnimatePresence>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: 3 clean zones */}
        <header className="sticky top-0 z-30 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 md:px-6 py-3 flex items-center justify-between gap-8 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-700"
              aria-label={t('القائمة', 'Menu')}
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0 overflow-hidden">
              <AnimatePresence mode="wait">
                <motion.div
                  key={effectiveModule}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.14, ease: EASE_SETTLE }}
                >
                  <h1 className="text-sm md:text-base font-bold truncate">
                    {lang === 'ar' ? currentMeta.titleAr : currentMeta.titleEn}
                  </h1>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate hidden sm:block">
                    {lang === 'ar' ? currentMeta.descAr : currentMeta.descEn}
                  </p>
                </motion.div>
              </AnimatePresence>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {(!isOnline ||
              pendingSyncCount + pendingCloudMutationsCount > 0 ||
              failedCloudMutationsCount > 0 ||
              Boolean(lastSyncError)) ? (
              <button
                type="button"
                disabled={!isOnline || retryingCloudSync}
                onClick={async () => {
                  if (!isOnline) return;
                  setRetryingCloudSync(true);
                  try {
                    await retryFailedCloudWrites();
                  } finally {
                    setRetryingCloudSync(false);
                  }
                }}
                className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold ${
                  !isOnline
                    ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                    : failedCloudMutationsCount > 0 || lastSyncError
                    ? 'bg-red-100 dark:bg-red-950/60 text-red-800 dark:text-red-300 hover:bg-red-200 dark:hover:bg-red-900/50'
                    : 'bg-teal-100 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300'
                }`}
              >
                {!isOnline
                  ? t('غير متصل (محلي)', 'Offline Cache')
                  : failedCloudMutationsCount > 0 || lastSyncError
                  ? t(
                      `فشل المزامنة (${failedCloudMutationsCount || 1})`,
                      `Sync Failed (${failedCloudMutationsCount || 1})`
                    )
                  : t(
                      `قيد المزامنة (${pendingSyncCount + pendingCloudMutationsCount})`,
                      `Pending Cloud (${pendingSyncCount + pendingCloudMutationsCount})`
                    )}
              </button>
            ) : firebaseSyncStats.connected ? (
              <span className="hidden md:inline-flex px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-100 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300">
                {t('متصل بالسحابة', 'Cloud Synced')}
              </span>
            ) : null}
            {isBiometricStepUpUnlocked &&
              db.settings.biometricStepUpRequired !== false &&
              biometricStepUpGrant && (
                <button
                  type="button"
                  onClick={lockBiometricStepUp}
                  title={t('انقر لقفل الوصول البيومتري الحساس فوراً', 'Click to immediately lock sensitive HR access')}
                  className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 text-[11px] font-semibold hover:bg-emerald-100 dark:hover:bg-emerald-900/50 whitespace-nowrap shrink-0"
                >
                  <Fingerprint className="w-3.5 h-3.5" />
                  <span>
                    {t('مفتوح', 'Unlocked')} (
                    {Math.floor(biometricStepUpSecondsLeft / 60)}:
                    {String(biometricStepUpSecondsLeft % 60).padStart(2, '0')})
                  </span>
                  <Lock className="w-3 h-3 opacity-80" />
                </button>
              )}
            <div className="hidden sm:block">
              <PWAInstallButton compact />
            </div>
            <button
              type="button"
              onClick={toggleLang}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Globe className="w-3.5 h-3.5" />
              {lang === 'ar' ? 'EN' : 'AR'}
            </button>

            <button
              type="button"
              onClick={onToggleDark}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
              aria-label={t('تبديل السمة', 'Toggle Theme')}
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {hasPermission('attendance_self', 'create') && (
              <button
                type="button"
                onClick={() => navigateToModule('attendance_self')}
                className="hidden sm:inline-flex px-3.5 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
              >
                {t('تسجيل حضور GPS', 'GPS Punch')}
              </button>
            )}
          </div>
        </header>

        {/* Must Change Password Warning */}
        <AnimatePresence>
          {currentUser?.mustChangePassword && effectiveModule !== 'profile' && (
            <motion.div
              key="pwd-warning"
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.16, ease: EASE_SETTLE }}
              className="mx-4 md:mx-6 mt-4 p-3 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-xs flex items-center justify-between gap-3"
            >
              <span className="text-amber-900 dark:text-amber-200 font-medium">
                {t(
                  'سياسة الأمان: يتطلب حسابك تغيير كلمة المرور الافتراضية فوراً.',
                  'Security Policy: You must change your default password immediately.'
                )}
              </span>
              <button
                type="button"
                onClick={() => navigateToModule('profile')}
                className="px-3 py-1 rounded bg-amber-700 text-white font-semibold shrink-0"
              >
                {t('تغيير الآن', 'Change Now')}
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Firebase Email Verification Banner */}
        <AnimatePresence>
          {firebaseSyncStats.connected &&
            !firebaseSyncStats.emailVerified &&
            !firebaseSyncStats.phoneNumber && (
              <motion.div
                key="fb-verify-banner"
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16, ease: EASE_SETTLE }}
                className="mx-4 md:mx-6 mt-4 p-3 rounded-lg border border-teal-300 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/30 text-xs flex flex-wrap items-center justify-between gap-3"
              >
                <span className="text-teal-900 dark:text-teal-200 font-medium">
                  {verifMsg ||
                    t(
                      'يرجى تأكيد بريدك الإلكتروني عبر الرابط المرسل لتفعيل المزامنة السحابية.',
                      'Please verify your email address via the verification link to enable cloud sync.'
                    )}
                </span>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await refreshFirebaseEmailVerification();
                      setVerifMsg(t(res.messageAr, res.messageEn));
                    }}
                    className="px-3 py-1.5 rounded bg-emerald-700 hover:bg-emerald-800 text-white font-semibold shrink-0"
                  >
                    {t('تحقق من التفعيل الآن', 'Verify Status Now')}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await resendFirebaseVerification();
                      setVerifMsg(t(res.messageAr, res.messageEn));
                    }}
                    className="px-3 py-1.5 rounded bg-teal-700 hover:bg-teal-800 text-white font-semibold shrink-0"
                  >
                    {t('إعادة إرسال رابط التأكيد', 'Resend Verification')}
                  </button>
                </div>
              </motion.div>
            )}
        </AnimatePresence>

        {/* Cloud Sync Write Error Banner */}
        <AnimatePresence>
          {(failedCloudMutationsCount > 0 || Boolean(lastSyncError)) && (
            <motion.div
              key="cloud-sync-err-banner"
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.16, ease: EASE_SETTLE }}
              className="mx-4 md:mx-6 mt-4 p-3 rounded-lg border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs flex flex-wrap items-center justify-between gap-3"
            >
              <span className="text-red-900 dark:text-red-200 font-medium">
                {t(
                  `تعذر تأكيد حفظ (${failedCloudMutationsCount || 1}) تغيير في قاعدة البيانات السحابية: ${
                    lastSyncError || 'تحقق من الاتصال وصلاحيات الحساب'
                  }`,
                  `Failed to confirm (${failedCloudMutationsCount || 1}) change(s) in Cloud Firestore: ${
                    lastSyncError || 'Check connection or account permissions'
                  }`
                )}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={!isOnline || retryingCloudSync}
                  onClick={async () => {
                    setRetryingCloudSync(true);
                    try {
                      await retryFailedCloudWrites();
                    } finally {
                      setRetryingCloudSync(false);
                    }
                  }}
                  className="px-3 py-1 rounded bg-red-700 hover:bg-red-800 text-white font-semibold disabled:opacity-50"
                >
                  {retryingCloudSync
                    ? t('جارٍ إعادة المحاولة...', 'Retrying...')
                    : t('إعادة المحاولة الآن', 'Retry Now')}
                </button>
                <button
                  type="button"
                  onClick={dismissSyncError}
                  className="px-2.5 py-1 rounded border border-red-300 dark:border-red-800 text-red-800 dark:text-red-200 font-medium hover:bg-red-100 dark:hover:bg-red-900/40"
                >
                  {t('إغلاق', 'Dismiss')}
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Active Module Viewport */}
        <main className="flex-1 p-4 md:p-6 pb-24 lg:pb-6 max-w-7xl w-full mx-auto overflow-x-hidden">
          <AnimatePresence mode="wait" custom={navDirection}>
            <motion.div
              key={effectiveModule}
              custom={navDirection}
              initial={{
                opacity: 0,
                x: (lang === 'ar' ? -1 : 1) * navDirection * 14,
                y: 4,
              }}
              animate={{ opacity: 1, x: 0, y: 0 }}
              exit={{
                opacity: 0,
                x: (lang === 'ar' ? 1 : -1) * navDirection * 10,
                y: -2,
              }}
              transition={{ duration: 0.18, ease: EASE_SETTLE }}
            >
              {renderModule()}
            </motion.div>
          </AnimatePresence>
        </main>

        {/* Live FCM Push Notification Toast */}
        <AnimatePresence>
          {livePushToast && (
            <motion.div
              key={livePushToast.id}
              role="status"
              aria-live="polite"
              initial={{ opacity: 0, y: 16, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.98 }}
              transition={{ duration: 0.18, ease: EASE_SETTLE }}
              className="fixed bottom-20 lg:bottom-6 end-4 z-50 max-w-sm w-[calc(100%-2rem)] rounded-xl border border-teal-500/40 bg-white dark:bg-slate-900 shadow-xl p-4 space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-8 h-8 rounded-lg bg-teal-700 text-white flex items-center justify-center shrink-0">
                    <Bell className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[11px] font-mono uppercase text-teal-700 dark:text-teal-400 font-semibold">
                      {t('إشعار فوري', 'Push Alert')} · {livePushToast.category}
                    </p>
                    <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {lang === 'ar' ? livePushToast.titleAr : livePushToast.titleEn}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={dismissLivePushToast}
                  className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  aria-label={t('إغلاق الإشعار', 'Dismiss notification')}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {lang === 'ar' ? livePushToast.bodyAr : livePushToast.bodyEn}
              </p>
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    navigateToModule('notifications');
                    dismissLivePushToast();
                  }}
                  className="px-2.5 py-1 rounded-md bg-teal-700 hover:bg-teal-800 text-white text-[11px] font-semibold"
                >
                  {t('عرض التنبيهات', 'View Alerts')}
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Android / Mobile Thumb-Zone Bottom Navigation Bar */}
      <nav
        aria-label={t('شريط التنقل السريع للجوال', 'Mobile Quick Navigation')}
        className="no-print lg:hidden fixed bottom-0 inset-x-0 z-40 h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid grid-cols-5 px-1"
      >
        {(
          [
            { key: 'dashboard' as ModuleKey, icon: LayoutDashboard, ar: 'الرئيسية', en: 'Home' },
            { key: 'attendance_self' as ModuleKey, icon: Camera, ar: 'حضور GPS', en: 'Punch' },
            { key: 'leaves' as ModuleKey, icon: Plane, ar: 'الإجازات', en: 'Leaves' },
            ...(!isEmployeeRole &&
            canNavigateToModule(currentUser, db.roles, db.userPermissionOverrides, 'approvals')
              ? [
                  {
                    key: 'approvals' as ModuleKey,
                    icon: Inbox,
                    ar: 'الموافقات',
                    en: 'Approvals',
                    badge: pendingApprovalsCount,
                  },
                ]
              : [
                  {
                    key: 'profile' as ModuleKey,
                    icon: UserCog,
                    ar: 'ملفي',
                    en: 'Profile',
                  },
                ]),
          ] satisfies Array<{
            key: ModuleKey;
            icon: React.FC<{ className?: string }>;
            ar: string;
            en: string;
            badge?: number;
          }>
        ).map((item) => {
          const Icon = item.icon;
          const allowed = canNavigateToModule(
            currentUser,
            db.roles,
            db.userPermissionOverrides,
            item.key
          );
          const active = effectiveModule === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => navigateToModule(allowed ? item.key : 'profile')}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors relative ${
                active
                  ? 'text-teal-700 dark:text-teal-400 font-semibold'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="mobile-nav-active-bar"
                  transition={{ type: 'spring', stiffness: 480, damping: 36 }}
                  className="absolute top-0 inset-x-3 h-0.5 rounded-b bg-teal-700 dark:bg-teal-400"
                />
              )}
              <Icon className="w-5 h-5" />
              <span className="truncate max-w-full px-1">{t(item.ar, item.en)}</span>
              {typeof item.badge === 'number' && item.badge > 0 && (
                <span className="absolute top-1.5 end-3 min-w-[16px] h-4 px-1 rounded-full bg-amber-600 text-white text-[10px] font-bold flex items-center justify-center">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className="min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300"
        >
          <Menu className="w-5 h-5" />
          <span>{t('القائمة', 'Menu')}</span>
        </button>
      </nav>

      <BiometricStepUpModal />
    </div>
  );
};
