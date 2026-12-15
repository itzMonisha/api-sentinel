import React from 'react';
import { LucideIcon } from 'lucide-react';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  phaseNote?: string;
  actionText?: string;
  onAction?: () => void;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon: Icon,
  title,
  description,
  phaseNote,
  actionText,
  onAction,
}) => {
  return (
    <div className="bg-white border border-slate-200 rounded-lg p-10 flex flex-col items-center justify-center text-center max-w-xl mx-auto my-6 shadow-sm">
      <div className="w-12 h-12 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center mb-4 text-slate-600">
        <Icon className="w-6 h-6" />
      </div>
      <h3 className="text-base font-semibold text-slate-900 mb-1.5">{title}</h3>
      <p className="text-xs text-slate-500 mb-5 leading-relaxed max-w-md">{description}</p>

      {phaseNote && (
        <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-slate-50 border border-slate-200 text-xs text-slate-600 font-mono mb-5">
          <span className="w-1.5 h-1.5 rounded-full bg-blue-600" />
          {phaseNote}
        </div>
      )}

      {actionText && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="btn-primary text-xs"
        >
          {actionText}
        </button>
      )}
    </div>
  );
};
