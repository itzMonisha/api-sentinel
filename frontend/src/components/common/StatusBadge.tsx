import React from 'react';

interface StatusBadgeProps {
  status: string;
  size?: 'sm' | 'md';
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status, size = 'md' }) => {
  const normalized = (status || 'UNKNOWN').toUpperCase();

  let badgeClass = 'bg-slate-100 text-slate-700 border-slate-200';
  let dotClass = 'bg-slate-400';

  if (['UP', 'PASSED', 'RESOLVED', 'HEALTHY', 'COMPLETED'].includes(normalized)) {
    badgeClass = 'bg-emerald-50 text-emerald-800 border-emerald-200';
    dotClass = 'bg-emerald-500';
  } else if (['DOWN', 'FAILED', 'CRITICAL', 'TRIGGERED', 'ERROR'].includes(normalized)) {
    badgeClass = 'bg-rose-50 text-rose-800 border-rose-200';
    dotClass = 'bg-rose-500';
  } else if (['DEGRADED', 'WARNING', 'ACKNOWLEDGED', 'HIGH', 'RUNNING'].includes(normalized)) {
    badgeClass = 'bg-amber-50 text-amber-800 border-amber-200';
    dotClass = 'bg-amber-500';
  } else if (['INFO', 'LOW', 'QUEUED', 'PENDING'].includes(normalized)) {
    badgeClass = 'bg-blue-50 text-blue-800 border-blue-200';
    dotClass = 'bg-blue-500';
  }

  const paddingClass = size === 'sm' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs';

  return (
    <span
      className={`inline-flex items-center gap-1.5 font-mono font-semibold rounded-full border ${badgeClass} ${paddingClass} tracking-wide select-none`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${dotClass} shrink-0`} />
      {normalized}
    </span>
  );
};
