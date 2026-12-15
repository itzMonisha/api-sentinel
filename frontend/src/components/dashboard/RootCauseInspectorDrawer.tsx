import React from 'react';
import { Activity, X } from 'lucide-react';
import { RootCauseAnalysisResult } from '../../types';
import { LoadingSpinner } from '../common/LoadingSpinner';

interface RootCauseInspectorDrawerProps {
  open: boolean;
  loading: boolean;
  error: string | null;
  result: RootCauseAnalysisResult | null;
  onClose: () => void;
}

export const RootCauseInspectorDrawer: React.FC<RootCauseInspectorDrawerProps> = ({
  open,
  loading,
  error,
  result,
  onClose,
}) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/50 backdrop-blur-sm animate-fadeIn">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="root-cause-title"
        className="w-full max-w-2xl h-full bg-white border-l border-slate-200 p-6 flex flex-col shadow-2xl"
      >
        <header className="flex items-start justify-between border-b border-slate-200 pb-4">
          <div>
            <h3 id="root-cause-title" className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Activity className="w-4 h-4 text-blue-600" />
              Root Cause Inspector
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              Correlated incident evidence and prioritized remediation.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close root cause inspector"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 p-1 rounded-md hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto py-5 space-y-5">
          {loading ? (
            <LoadingSpinner message="Correlating logs, traces, and incident learnings..." />
          ) : error ? (
            <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
              {error}
            </div>
          ) : result ? (
            <>
              {result.data_completeness.partial_context && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                  Evidence is partial. The ranking is based only on the logs, spans, and request observations available for this incident.
                </div>
              )}

              <section className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Most likely cause
                  </span>
                  <span className="rounded-full bg-blue-100 px-2.5 py-1 text-xs font-bold text-blue-800">
                    {Math.round(result.report.confidenceScore * 100)}% confidence
                  </span>
                </div>
                <h4 className="mt-2 text-sm font-semibold text-slate-900">
                  {result.report.probableRootCause}
                </h4>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">{result.report.summary}</p>
              </section>

              <section>
                <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                  Ranked candidates
                </h4>
                <div className="space-y-2">
                  {result.candidates.map((candidate, index) => (
                    <article key={candidate.category} className="rounded-lg border border-slate-200 p-3">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <span className="mr-2 text-[10px] font-bold text-slate-400">#{index + 1}</span>
                          <span className="text-xs font-semibold text-slate-900">{candidate.title}</span>
                          <p className="mt-1 text-[11px] text-slate-500">{candidate.category}</p>
                        </div>
                        <span className="shrink-0 rounded-full bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-700">
                          {Math.round(candidate.confidence * 100)}%
                        </span>
                      </div>
                      {candidate.matched_signals.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1">
                          {candidate.matched_signals.map(signal => (
                            <span key={signal} className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] text-blue-700">
                              {signal}
                            </span>
                          ))}
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              </section>

              <section>
                <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                  Evidence spans ({result.evidence_citations.length})
                </h4>
                {result.evidence_citations.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-slate-300 p-4 text-xs text-slate-500">
                    No correlated request evidence was available.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {result.evidence_citations.map(evidence => (
                      <div key={`${evidence.source_type}-${evidence.record_id}`} className="rounded-lg border border-slate-200 p-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                            {evidence.source_type}
                          </span>
                          <span className="text-[10px] text-slate-400">
                            {evidence.timestamp ? new Date(evidence.timestamp).toLocaleString() : evidence.record_id}
                          </span>
                        </div>
                        <p className="mt-1.5 text-xs leading-relaxed text-slate-700">{evidence.summary}</p>
                        {evidence.status !== undefined && (
                          <p className="mt-1 text-[10px] text-slate-500">
                            Status {evidence.status}
                            {evidence.duration_ms !== undefined ? ` · ${evidence.duration_ms}ms` : ''}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section>
                <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">Suggested fix</h4>
                <ol className="list-decimal space-y-1 pl-5 text-xs leading-relaxed text-slate-700">
                  {(result.candidates[0]?.fix_steps ?? []).map(step => <li key={step}>{step}</li>)}
                </ol>
                {result.candidates[0]?.fix_diff && (
                  <pre className="mt-3 overflow-x-auto rounded-lg bg-slate-950 p-3 text-[11px] leading-relaxed text-emerald-200">
                    {result.candidates[0].fix_diff}
                  </pre>
                )}
              </section>
            </>
          ) : null}
        </div>
      </section>
    </div>
  );
};
