import React, { useEffect, useState } from 'react';
import { Employee } from '../types/hrms';

interface EmployeeAvatarProps {
  employee?: Pick<Employee, 'fullNameAr' | 'fullNameEn' | 'photoUrl' | 'status'> | null;
  fallbackName?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  showStatusDot?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<EmployeeAvatarProps['size']>, string> = {
  xs: 'w-7 h-7 text-[10px]',
  sm: 'w-9 h-9 text-xs',
  md: 'w-11 h-11 text-sm',
  lg: 'w-14 h-14 text-base',
  xl: 'w-20 h-20 text-xl',
};

const DOT_SIZE_CLASSES: Record<NonNullable<EmployeeAvatarProps['size']>, string> = {
  xs: 'w-2 h-2',
  sm: 'w-2.5 h-2.5',
  md: 'w-3 h-3',
  lg: 'w-3.5 h-3.5',
  xl: 'w-4 h-4',
};

function getInitials(name: string): string {
  const parts = name
    .replace(/^(العقيد|الرائد|النقيب|الملازم|الرقيب|العريف|الجندي|Col\.|Maj\.|Capt\.|Lt\.|Sgt\.|Cpl\.|Pvt\.)\s+/i, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'EF';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export const EmployeeAvatar: React.FC<EmployeeAvatarProps> = ({
  employee,
  fallbackName,
  size = 'md',
  showStatusDot = false,
  className = '',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [employee?.photoUrl]);

  const displayName =
    employee?.fullNameEn || employee?.fullNameAr || fallbackName || 'EF3';
  const initials = getInitials(employee?.fullNameAr || employee?.fullNameEn || fallbackName || 'EF');
  const hasValidPhoto = Boolean(employee?.photoUrl && !imgFailed);

  const statusColor =
    employee?.status === 'active'
      ? 'bg-emerald-500'
      : employee?.status === 'on_leave'
      ? 'bg-amber-500'
      : 'bg-red-500';

  return (
    <div className={`relative inline-flex shrink-0 ${className}`}>
      <div
        className={`${SIZE_CLASSES[size]} rounded-full overflow-hidden border border-slate-200 dark:border-slate-700 bg-gradient-to-br from-slate-800 to-teal-900 text-white font-bold flex items-center justify-center select-none`}
      >
        {hasValidPhoto ? (
          <img
            src={employee!.photoUrl}
            alt={displayName}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <span>{initials}</span>
        )}
      </div>
      {showStatusDot && employee && (
        <span
          className={`absolute bottom-0 end-0 ${DOT_SIZE_CLASSES[size]} rounded-full ${statusColor} ring-2 ring-white dark:ring-slate-900`}
        />
      )}
    </div>
  );
};
