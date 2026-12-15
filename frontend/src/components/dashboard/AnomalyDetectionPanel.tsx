import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, AlertOctagon, RefreshCw, Search } from 'lucide-react';
import { ApiClient } from '../../services/apiClient';
import { Anomaly, AnomalySeverity, AnomalyTrendPoint, RootCauseAnalysisResult } from '../../types';
import { ErrorBanner } from '../common/ErrorBanner';
import { RootCauseInspectorDrawer } from './RootCauseInspectorDrawer';

interface AnomalyDetectionPanelProps {
  projectIds: string[];
}

const SEVERITY_STYLES: Record<AnomalySeverity, string> = {
  CRITICAL: 'bg-rose-100 text-rose-800 border-rose-200',
  HIGH: 'bg-orange-100 text-orange-800 border-orange-200',
  MEDIUM: 'bg-amber-100 text-amber-800 border-amber-200',
  LOW: 'bg-blue-100 text-blue-800 border-blue-200',
};

const trendFor = (anomaly: Anomaly): AnomalyTrendPoint[] => {
  try {
    const snapshot = JSON.parse(anomaly.metricsSnapshot) as { trend?: AnomalyTrendPoint[] };
    if (Array.isArray(snapshot.trend) && snapshot.trend.length > 0) {
      return snapshot.trend;
    }
  } catch {
    // Use the persisted baseline and observation when an older snapshot has no trend payload.
  }
  return [{
    timestamp_ms: new Date(anomaly.detectedAt).getTime(),
    p95_latency_ms: anomaly.baselineP95Ms ?? anomaly.observedLatencyMs ?? 0,
    error_rate_pct: (anomaly.baselineErrorRate ?? anomaly.observedErrorRate ?? 0) * 100,
    rpm: 0,
  }, {
    timestamp_ms: new Date(anomaly.lastSeenAt).getTime(),
    p95_latency_ms: anomaly.observedLatencyMs ?? anomaly.baselineP95Ms ?? 0,
    error_rate_pct: (anomaly.observedErrorRate ?? anomaly.baselineErrorRate ?? 0) * 100,
    rpm: 0,
  }];
};

const Sparkline: React.FC<{ values: number[]; severity: AnomalySeverity }> = ({ values, severity }) => {
  const width = 112;
  const height = 32;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const points = values.map((value, index) => {
    const x = values.length < 2 ? width / 2 : (index / (values.length - 1)) * width;
    const y = height - 3 - ((value - min) / range) * (height - 6);
    return `${x},${y}`;
  }).join(' ');
  const stroke = severity === 'CRITICAL' || severity === 'HIGH' ? '#e11d48' : '#d97706';

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-28 h-8" role="img" aria-label="Anomaly metric trend">
      <polyline points={points} fill="none" stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
};

export const AnomalyDetectionPanel: React.FC<AnomalyDetectionPanelProps> = ({ projectIds }) => {
  const [anomalies, setAnomalies] = useState<Anomaly[]>([]);
  const [severityFilter, setSeverityFilter] = useState<'ALL' | AnomalySeverity>('ALL');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [analysisOpen, setAnalysisOpen] = useState(false);
  const [analysisLoading, setAnalysisLoading] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [analysisResult, setAnalysisResult] = useState<RootCauseAnalysisResult | null>(null);
  const [traceId, setTraceId] = useState('');

  const analyzeAnomaly = async (anomaly: Anomaly) => {
    setAnalysisOpen(true);
    setAnalysisLoading(true);
    setAnalysisError(null);
    setAnalysisResult(null);
    try {
      setAnalysisResult(await ApiClient.analyzeRootCause(anomaly.projectId, { anomalyId: anomaly.id }));
    } catch (analysisFailure: unknown) {
      setAnalysisError(analysisFailure instanceof Error ? analysisFailure.message : 'Failed to analyze anomaly.');
    } finally {
      setAnalysisLoading(false);
    }
  };

  const analyzeTrace = async () => {
    const projectId = projectIds[0];
    if (!projectId || !traceId.trim()) return;
    setAnalysisOpen(true);
    setAnalysisLoading(true);
    setAnalysisError(null);
    setAnalysisResult(null);
    try {
      setAnalysisResult(await ApiClient.analyzeRootCause(projectId, { traceId: traceId.trim() }));
    } catch (analysisFailure: unknown) {
      setAnalysisError(analysisFailure instanceof Error ? analysisFailure.message : 'Failed to analyze trace.');
    } finally {
      setAnalysisLoading(false);
    }
  };

  const loadAnomalies = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const results = await Promise.all(projectIds.map(projectId => ApiClient.getProjectAnomalies(projectId)));
      setAnomalies(results.flat().sort(
        (left, right) => new Date(right.lastSeenAt).getTime() - new Date(left.lastSeenAt).getTime()
      ));
    } catch (loadError: unknown) {
      setError(loadError instanceof Error ? loadError.message : 'Failed to load active anomalies.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [projectIds]);

  useEffect(() => {
    if (projectIds.length === 0) {
      setAnomalies([]);
      setLoading(false);
      return;
    }
    loadAnomalies();
    const interval = window.setInterval(() => loadAnomalies(true), 30000);
    return () => window.clearInterval(interval);
  }, [loadAnomalies]);

  const anomalyTypes = useMemo(
    () => [...new Set(anomalies.map(anomaly => anomaly.anomalyType))].sort(),
    [anomalies]
  );
  const filteredAnomalies = anomalies.filter(anomaly =>
    (severityFilter === 'ALL' || anomaly.severity === severityFilter)
    && (typeFilter === 'ALL' || anomaly.anomalyType === typeFilter)
  );

  return (
    <section className="bg-white border border-slate-200 rounded-lg shadow-xs">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-5 border-b border-slate-100">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-md bg-rose-50 text-rose-600 flex items-center justify-center">
            <AlertOctagon className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-900">AI-detected active anomalies</h3>
            <p className="text-xs text-slate-500">Rolling latency, error-rate, and request-volume deviations</p>
          </div>
          <span className="text-xs font-mono px-2 py-0.5 rounded border border-slate-200 bg-slate-50 text-slate-600">
            {anomalies.length}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {projectIds.length === 1 && (
            <form
              className="flex items-center gap-1.5"
              onSubmit={event => {
                event.preventDefault();
                void analyzeTrace();
              }}
            >
              <input
                aria-label="Trace ID for root cause analysis"
                value={traceId}
                onChange={event => setTraceId(event.target.value)}
                placeholder="Trace ID"
                className="w-28 border border-slate-200 rounded px-2 py-1 text-xs text-slate-700"
              />
              <button
                type="submit"
                disabled={!traceId.trim() || analysisLoading}
                className="px-2 py-1 rounded border border-blue-200 bg-blue-50 text-blue-800 text-xs disabled:opacity-50"
              >
                Analyze trace
              </button>
            </form>
          )}
          <label className="text-xs text-slate-500">
            Severity
            <select
              aria-label="Filter anomalies by severity"
              value={severityFilter}
              onChange={event => setSeverityFilter(event.target.value as 'ALL' | AnomalySeverity)}
              className="ml-1.5 border border-slate-200 rounded px-2 py-1 text-xs text-slate-700 bg-white"
            >
              <option value="ALL">All</option>
              <option value="CRITICAL">Critical</option>
              <option value="HIGH">High</option>
              <option value="MEDIUM">Medium</option>
              <option value="LOW">Low</option>
            </select>
          </label>
          <label className="text-xs text-slate-500">
            Type
            <select
              aria-label="Filter anomalies by type"
              value={typeFilter}
              onChange={event => setTypeFilter(event.target.value)}
              className="ml-1.5 border border-slate-200 rounded px-2 py-1 text-xs text-slate-700 bg-white"
            >
              <option value="ALL">All</option>
              {anomalyTypes.map(type => <option key={type} value={type}>{type.replace(/_/g, ' ')}</option>)}
            </select>
          </label>
          <button
            type="button"
            onClick={() => loadAnomalies(true)}
            disabled={refreshing}
            className="p-1.5 rounded border border-slate-200 text-slate-500 hover:bg-slate-50 disabled:opacity-50"
            aria-label="Refresh active anomalies"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {error && <div className="px-5"><ErrorBanner title="Anomaly feed unavailable" message={error} onRetry={() => loadAnomalies()} /></div>}

      {loading ? (
        <div className="p-8 text-center text-xs text-slate-500">Loading anomaly records...</div>
      ) : filteredAnomalies.length === 0 ? (
        <div className="p-8 text-center">
          <Activity className="w-5 h-5 text-emerald-500 mx-auto mb-2" />
          <p className="text-sm font-medium text-slate-700">
            {anomalies.length === 0 ? 'No active anomalies' : 'No anomalies match these filters'}
          </p>
          <p className="text-xs text-slate-500 mt-1">New detections are refreshed automatically every 30 seconds.</p>
        </div>
      ) : (
        <div className="divide-y divide-slate-100">
          {filteredAnomalies.map(anomaly => {
            const trend = trendFor(anomaly);
            const metricValues = trend.map(point => {
              if (anomaly.anomalyType === 'ERROR_BURST') return point.error_rate_pct;
              if (anomaly.anomalyType === 'RPM_SPIKE') return point.rpm;
              return point.p95_latency_ms;
            });
            const metricLabel = anomaly.anomalyType === 'ERROR_BURST'
              ? 'error %'
              : anomaly.anomalyType === 'RPM_SPIKE' ? 'RPM' : 'p95 ms';

            return (
              <article key={anomaly.id} className="flex flex-col md:flex-row md:items-center gap-3 px-5 py-4">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    <span className={`px-2 py-0.5 text-[10px] font-semibold uppercase rounded border ${SEVERITY_STYLES[anomaly.severity]}`}>
                      {anomaly.severity}
                    </span>
                    <span className="text-xs font-semibold text-slate-800">{anomaly.anomalyType.replace(/_/g, ' ')}</span>
                    <span className="text-[11px] text-slate-400 font-mono">{anomaly.occurrenceCount} occurrence{anomaly.occurrenceCount === 1 ? '' : 's'}</span>
                  </div>
                  <p className="text-sm font-medium text-slate-900 truncate">{anomaly.endpointName}</p>
                  <p className="text-xs text-slate-500 mt-0.5">{anomaly.summary}</p>
                  <p className="text-[10px] text-slate-400 font-mono mt-1">Last seen {new Date(anomaly.lastSeenAt).toLocaleString()}</p>
                </div>
                <div className="flex items-center justify-between md:justify-end gap-3 md:w-56 shrink-0">
                  <div className="text-[10px] text-slate-400 font-mono text-right">{metricLabel}<br />trend</div>
                  <Sparkline values={metricValues} severity={anomaly.severity} />
                  <button
                    type="button"
                    onClick={() => analyzeAnomaly(anomaly)}
                    disabled={analysisLoading}
                    className="px-2.5 py-1.5 rounded-lg bg-blue-50 border border-blue-200 hover:bg-blue-100 text-blue-800 text-[11px] font-medium flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <Search className="w-3 h-3" />
                    Analyze RCA
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
      <RootCauseInspectorDrawer
        open={analysisOpen}
        loading={analysisLoading}
        error={analysisError}
        result={analysisResult}
        onClose={() => setAnalysisOpen(false)}
      />
    </section>
  );
};
