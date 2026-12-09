import React, { useState } from 'react';
import { AlertTriangle, RefreshCw, WifiOff } from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';
import { useHrms } from '../store/hrmsStore';

export const OfflineIndicator: React.FC = () => {
  const { t } = useI18n();
  const {
    isOnline,
    pendingSyncCount,
    conflictSyncCount,
    pendingCloudMutationsCount,
    failedCloudMutationsCount,
    lastSyncError,
    firebaseSyncStats,
    syncOfflineQueueNow,
    retryFailedCloudWrites,
  } = useHrms();
  const [syncing, setSyncing] = useState(false);

  const hasCloudPending = Boolean(firebaseSyncStats.hasPendingWrites);
  const totalPending = pendingSyncCount + pendingCloudMutationsCount;
  const hasFailures = failedCloudMutationsCount > 0 || conflictSyncCount > 0 || Boolean(lastSyncError);

  if (isOnline && totalPending === 0 && !hasFailures && !hasCloudPending) {
    return null;
  }

  const handleSync = async () => {
    setSyncing(true);
    try {
      await syncOfflineQueueNow();
      await retryFailedCloudWrites();
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div
      className={`no-print fixed bottom-20 lg:bottom-4 start-4 z-50 flex flex-wrap items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium text-white shadow-lg max-w-md ${
        hasFailures ? 'bg-red-700' : !isOnline ? 'bg-amber-600' : 'bg-teal-700'
      }`}
    >
      {hasFailures ? (
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
      ) : (
        <WifiOff className="w-3.5 h-3.5 shrink-0" />
      )}
      <span className="min-w-0">
        {!isOnline
          ? t(
              `وضع عدم الاتصال (البيانات في الذاكرة المؤقتة)${
                totalPending > 0 ? ` — ${totalPending} تغييرات بانتظار المزامنة` : ''
              }`,
              `Offline Mode (Local Cache Active)${
                totalPending > 0 ? ` — ${totalPending} change(s) queued` : ''
              }`
            )
          : failedCloudMutationsCount > 0
          ? t(
              `فشلت مزامنة ${failedCloudMutationsCount} عملية سحابية${
                lastSyncError ? ` (${lastSyncError.slice(0, 60)})` : ''
              }`,
              `${failedCloudMutationsCount} cloud write(s) failed${
                lastSyncError ? ` (${lastSyncError.slice(0, 60)})` : ''
              }`
            )
          : conflictSyncCount > 0
          ? t(
              `يوجد ${conflictSyncCount} تعارض مزامنة مع كشوف معتمدة/مغلقة`,
              `${conflictSyncCount} sync conflict(s) against locked sheets`
            )
          : lastSyncError
          ? t(`تنبيه مزامنة سحابية: ${lastSyncError.slice(0, 80)}`, `Cloud sync notice: ${lastSyncError.slice(0, 80)}`)
          : hasCloudPending && totalPending === 0
          ? t(
              'جارٍ تأكيد مزامنة التغييرات في Cloud Firestore...',
              'Confirming local changes with Cloud Firestore...'
            )
          : t(
              `متصل — ${totalPending} تغييرات بانتظار التأكيد السحابي`,
              `Online — ${totalPending} change(s) pending cloud confirmation`
            )}
      </span>
      {isOnline && (totalPending > 0 || hasFailures) && (
        <button
          type="button"
          onClick={handleSync}
          disabled={syncing}
          className="ms-1 px-2 py-0.5 rounded bg-white/20 hover:bg-white/30 text-[11px] font-semibold inline-flex items-center gap-1 shrink-0"
        >
          <RefreshCw className={`w-3 h-3 ${syncing ? 'animate-spin' : ''}`} />
          {hasFailures ? t('إعادة المحاولة', 'Retry') : t('مزامنة الآن', 'Sync Now')}
        </button>
      )}
    </div>
  );
};
