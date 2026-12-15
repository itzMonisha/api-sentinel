import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface PaginationProps {
  currentPage: number;
  totalPages: number;
  totalElements?: number;
  pageSize?: number;
  onPageChange: (newPage: number) => void;
  className?: string;
}

export const Pagination: React.FC<PaginationProps> = ({
  currentPage,
  totalPages,
  totalElements,
  pageSize = 10,
  onPageChange,
  className = '',
}) => {
  if (totalPages <= 1 && (totalElements === undefined || totalElements <= pageSize)) {
    return null;
  }

  const startItem = currentPage * pageSize + 1;
  const endItem = totalElements !== undefined ? Math.min((currentPage + 1) * pageSize, totalElements) : (currentPage + 1) * pageSize;

  return (
    <div className={`flex flex-col sm:flex-row items-center justify-between gap-3 text-xs font-mono text-slate-500 py-3 ${className}`}>
      <div>
        {totalElements !== undefined ? (
          <span>
            Showing <strong className="font-semibold text-slate-900">{startItem}</strong> -{' '}
            <strong className="font-semibold text-slate-900">{endItem}</strong> of{' '}
            <strong className="font-semibold text-slate-900">{totalElements}</strong> items
          </span>
        ) : (
          <span>
            Page <strong className="font-semibold text-slate-900">{currentPage + 1}</strong> of{' '}
            <strong className="font-semibold text-slate-900">{totalPages}</strong>
          </span>
        )}
      </div>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => onPageChange(currentPage - 1)}
          disabled={currentPage <= 0}
          aria-label="Previous page"
          className="p-1.5 rounded-md bg-white border border-slate-200 text-slate-700 hover:text-slate-900 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors shadow-sm"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        <span className="px-2.5 py-1 text-slate-700 font-medium bg-slate-100 rounded-md">
          {currentPage + 1} / {Math.max(1, totalPages)}
        </span>

        <button
          type="button"
          onClick={() => onPageChange(currentPage + 1)}
          disabled={currentPage >= totalPages - 1}
          aria-label="Next page"
          className="p-1.5 rounded-md bg-white border border-slate-200 text-slate-700 hover:text-slate-900 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors shadow-sm"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
