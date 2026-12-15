import React from 'react';

interface MethodBadgeProps {
  method: string;
  size?: 'sm' | 'md';
  className?: string;
}

export const MethodBadge: React.FC<MethodBadgeProps> = ({
  method,
  size = 'md',
  className = '',
}) => {
  const norm = (method || 'GET').toUpperCase();

  let colorClasses = 'bg-slate-100 text-slate-700 border-slate-200';

  switch (norm) {
    case 'GET':
      colorClasses = 'bg-emerald-50 text-emerald-700 border-emerald-200';
      break;
    case 'POST':
      colorClasses = 'bg-blue-50 text-blue-700 border-blue-200';
      break;
    case 'PUT':
      colorClasses = 'bg-amber-50 text-amber-700 border-amber-200';
      break;
    case 'DELETE':
      colorClasses = 'bg-rose-50 text-rose-700 border-rose-200';
      break;
    case 'PATCH':
      colorClasses = 'bg-purple-50 text-purple-700 border-purple-200';
      break;
    case 'HEAD':
    case 'OPTIONS':
      colorClasses = 'bg-slate-50 text-slate-600 border-slate-200';
      break;
  }

  const sizeClasses = size === 'sm'
    ? 'px-1.5 py-0.5 text-[10px]'
    : 'px-2 py-0.5 text-xs';

  return (
    <span
      className={`inline-flex items-center justify-center font-mono font-bold tracking-wider rounded border uppercase select-none ${colorClasses} ${sizeClasses} ${className}`}
    >
      {norm}
    </span>
  );
};

export default MethodBadge;
