import React from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';

interface ErrorBannerProps {
  title?: string;
  message: string;
  onRetry?: () => void;
}

export const ErrorBanner: React.FC<ErrorBannerProps> = ({
  title = 'Operation Error',
  message,
  onRetry,
}) => {
  return (
    <div className="p-4 rounded-lg border border-rose-200 bg-rose-50/80 my-4 flex items-start gap-3 shadow-sm">
      <div className="p-1.5 rounded-md bg-rose-100 text-rose-600 shrink-0 mt-0.5">
        <AlertCircle className="w-4 h-4" />
      </div>
      <div className="flex-1 min-w-0">
        <h4 className="text-xs font-semibold text-rose-900 mb-0.5">{title}</h4>
        <p className="text-xs text-rose-700 font-mono leading-relaxed break-words">{message}</p>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="btn-secondary text-xs px-2.5 py-1 shrink-0 border-rose-200 text-rose-800 hover:bg-rose-100"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Retry
        </button>
      )}
    </div>
  );
};
