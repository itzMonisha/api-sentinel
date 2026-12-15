import React from 'react';
import { Loader2 } from 'lucide-react';

interface LoadingSpinnerProps {
  message?: string;
}

export const LoadingSpinner: React.FC<LoadingSpinnerProps> = ({ message = 'Connecting to API Sentinel core...' }) => {
  return (
    <div className="flex flex-col items-center justify-center p-12 text-center">
      <div className="mb-3">
        <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
      </div>
      <p className="text-xs text-slate-500 font-medium tracking-wide">{message}</p>
    </div>
  );
};
