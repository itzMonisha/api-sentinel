import React, { useEffect, useState, useMemo } from 'react';
import {
  Activity,
  AlertOctagon,
  Network,
  Server,
  PlayCircle,
  ShieldAlert,
  RefreshCw,
  CheckCircle2,
  XCircle
} from 'lucide-react';
import { ApiClient } from '../services/apiClient';
import {
  SystemHealthData,
  ProjectReliabilityDashboard,
  Project,
  HealthCheckRecord,
  Incident,
  SecurityScan,
  TestRun
} from '../types';
import { CardSkeleton } from '../components/common/LoadingSkeleton';
import { ErrorBanner } from '../components/common/ErrorBanner';
import { TrendChart, TrendDataPoint } from '../components/common/TrendChart';
import { AnomalyDetectionPanel } from '../components/dashboard/AnomalyDetectionPanel';

export const DashboardPage: React.FC = () => {
  const [health, setHealth] = useState<SystemHealthData | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>('ALL');
  const [dateRange, setDateRange] = useState<'24h' | '7d' | '30d'>('24h');

  // Aggregated data across projects or selected project
  const [reliability, setReliability] = useState<ProjectReliabilityDashboard | null>(null);
  const [totalEndpoints, setTotalEndpoints] = useState<number>(0);
  const [activeIncidents, setActiveIncidents] = useState<Incident[]>([]);
  const [recentScans, setRecentScans] = useState<SecurityScan[]>([]);
  const [recentTestRuns, setRecentTestRuns] = useState<TestRun[]>([]);
  const [healthRecords, setHealthRecords] = useState<HealthCheckRecord[]>([]);

  // Telemetry findings counts
  const [severityCounts, setSeverityCounts] = useState({
    critical: 0,
    high: 0,
    medium: 0,
    low: 0,
    info: 0,
  });

  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = async (isManualRefresh = false) => {
    try {
      if (isManualRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);

      // 1. Fetch system health
      const healthRes = await ApiClient.getHealth().catch(() => null);
      if (healthRes) setHealth(healthRes.data);

      // 2. Fetch projects
      const projsRes = await ApiClient.listProjects('', 0, 100).catch(() => ({ content: [] }));
      const projs = projsRes.content || [];
      setProjects(projs);

      const targetProjects = selectedProjectId === 'ALL'
        ? projs
        : projs.filter(p => p.id === selectedProjectId);

      let epCount = 0;
      const allIncidents: Incident[] = [];
      const allScans: SecurityScan[] = [];
      const allTestRuns: TestRun[] = [];
      const allRecords: HealthCheckRecord[] = [];

      let sevCritical = 0;
      let sevHigh = 0;
      let sevMedium = 0;
      let sevLow = 0;
      let sevInfo = 0;

      // Single project reliability summary if 1 selected
      if (selectedProjectId !== 'ALL' && selectedProjectId) {
        const relRes = await ApiClient.getProjectReliabilityDashboard(selectedProjectId).catch(() => null);
        setReliability(relRes);
      } else {
        setReliability(null);
      }

      // Aggregate telemetry across relevant projects
      await Promise.all(
        targetProjects.map(async (project) => {
          // Count endpoints
          const epRes = await ApiClient.listEndpoints(project.id, undefined, undefined, 0, 1).catch(() => ({ totalElements: 0 }));
          epCount += epRes.totalElements || 0;

          // Fetch incidents
          const incRes = await ApiClient.getProjectIncidents(project.id).catch(() => []);
          allIncidents.push(...incRes);

          // Fetch scans
          const scanRes = await ApiClient.getProjectScans(project.id).catch(() => []);
          allScans.push(...scanRes);
          scanRes.forEach(s => {
            sevCritical += s.criticalCount || 0;
            sevHigh += s.highCount || 0;
            sevMedium += s.mediumCount || 0;
            sevLow += s.lowCount || 0;
            sevInfo += s.infoCount || 0;
          });

          // Fetch test suites & test runs
          const suites = await ApiClient.listTestSuites(project.id).catch(() => []);
          for (const suite of suites) {
            const runs = await ApiClient.getTestRunsBySuite(suite.id).catch(() => []);
            allTestRuns.push(...runs);
          }

          // Fetch health checks and their historical records
          const checks = await ApiClient.getProjectHealthChecks(project.id).catch(() => []);
          for (const check of checks) {
            const records = await ApiClient.getHealthCheckRecords(check.id, 30).catch(() => []);
            allRecords.push(...records);
          }
        })
      );

      setTotalEndpoints(epCount);
      setActiveIncidents(allIncidents.filter(i => i.status !== 'RESOLVED'));
      setRecentScans(allScans.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()));
      setRecentTestRuns(allTestRuns.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()));
      setHealthRecords(allRecords.sort((a, b) => new Date(a.executedAt).getTime() - new Date(b.executedAt).getTime()));

      setSeverityCounts({
        critical: sevCritical,
        high: sevHigh,
        medium: sevMedium,
        low: sevLow,
        info: sevInfo,
      });

    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to reach API Sentinel telemetry engine.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [selectedProjectId]);

  const formatUptime = (seconds: number) => {
    if (!seconds && seconds !== 0) return '0s';
    const d = Math.floor(seconds / 86400);
    const h = Math.floor((seconds % 86400) / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    if (d > 0) return `${d}d ${h}h ${m}m`;
    if (h > 0) return `${h}h ${m}m ${s}s`;
    return `${m}m ${s}s`;
  };

  // Convert real persisted HealthCheckRecords into Latency Trend data points
  const latencyTrendData: TrendDataPoint[] = useMemo(() => {
    if (!healthRecords || healthRecords.length === 0) return [];
    
    // Filter by date range
    const now = Date.now();
    const cutoffMs = {
      '24h': 24 * 60 * 60 * 1000,
      '7d': 7 * 24 * 60 * 60 * 1000,
      '30d': 30 * 24 * 60 * 60 * 1000,
    }[dateRange];

    const filtered = healthRecords.filter(r => {
      const time = new Date(r.executedAt).getTime();
      return now - time <= cutoffMs;
    });

    return filtered.map(r => ({
      timestamp: r.executedAt,
      value: r.responseTimeMs,
      label: `${new Date(r.executedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} (${r.statusCode})`,
    }));
  }, [healthRecords, dateRange]);

  // Convert real HealthCheckRecords into Failure-Rate / Success Trend data points
  const failureRateTrendData: TrendDataPoint[] = useMemo(() => {
    if (!healthRecords || healthRecords.length === 0) return [];
    
    // Group records in chronological windows to show moving failure rate
    const windowSize = Math.max(1, Math.floor(healthRecords.length / 10));
    const points: TrendDataPoint[] = [];

    for (let i = 0; i < healthRecords.length; i += windowSize) {
      const slice = healthRecords.slice(i, i + windowSize);
      const fails = slice.filter(r => !r.success).length;
      const rate = Math.round((fails / slice.length) * 100);
      const sample = slice[slice.length - 1];

      points.push({
        timestamp: sample.executedAt,
        value: rate,
        label: `${rate}% Failure Rate @ ${new Date(sample.executedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
      });
    }

    return points;
  }, [healthRecords]);

  // Overall test metrics - Never display 100% pass rate when zero test runs exist!
  const testMetrics = useMemo(() => {
    if (recentTestRuns.length === 0) {
      return { passRate: null, totalTests: 0, passed: 0, failed: 0, hasRuns: false };
    }
    const total = recentTestRuns.reduce((acc, r) => acc + r.totalTests, 0);
    const passed = recentTestRuns.reduce((acc, r) => acc + r.passedTests, 0);
    const failed = recentTestRuns.reduce((acc, r) => acc + r.failedTests, 0);
    const rate = total > 0 ? Math.round((passed / total) * 100) : null;
    return { passRate: rate, totalTests: total, passed, failed, hasRuns: true };
  }, [recentTestRuns]);

  const anomalyProjectIds = useMemo(
    () => selectedProjectId === 'ALL'
      ? projects.map(project => project.id)
      : selectedProjectId ? [selectedProjectId] : [],
    [projects, selectedProjectId]
  );

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Top Header & Filter Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold text-slate-900 tracking-tight">
              Executive Telemetry & Health
            </h2>
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Live Telemetry
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Real-time API reliability, contract assertions, and vulnerability metrics computed from PostgreSQL records.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Project Selector */}
          <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-md px-2.5 py-1.5 shadow-xs text-xs">
            <Server className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-slate-500 font-medium">Project:</span>
            <select
              value={selectedProjectId}
              onChange={(e) => setSelectedProjectId(e.target.value)}
              aria-label="Filter dashboard by project"
              className="bg-transparent text-xs font-medium text-slate-800 outline-none cursor-pointer"
            >
              <option value="ALL">All Projects ({projects.length})</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          {/* Refresh Action */}
          <button
            type="button"
            onClick={() => loadData(true)}
            disabled={refreshing}
            className="btn-secondary text-xs"
            aria-label="Refresh dashboard telemetry"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-blue-600' : 'text-slate-500'}`} />
            <span>{refreshing ? 'Refreshing...' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => loadData()} />}

      {/* KPI Stats Grid - Consistent Height & Spacing */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <CardSkeleton />
          <CardSkeleton />
          <CardSkeleton />
          <CardSkeleton />
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Card 1: Core Engine & Uptime */}
          <div className="bg-white border border-slate-200 rounded-lg p-5 shadow-xs flex flex-col justify-between h-36">
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Core Engine</span>
                <div className="w-7 h-7 rounded-md bg-blue-50 text-blue-600 flex items-center justify-center">
                  <Activity className="w-3.5 h-3.5" />
                </div>
              </div>
              <div className="flex items-baseline gap-2 mb-1">
                <span className="text-2xl font-bold text-slate-900 font-mono">
                  {health?.status || 'UNKNOWN'}
                </span>
                <span className="text-xs font-medium text-emerald-600 font-mono">
                  {health?.environment ? health.environment.toUpperCase() : 'ACTIVE'}
                </span>
              </div>
            </div>
            <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500 font-mono">
              <span>Uptime: {health ? formatUptime(health.uptimeSeconds) : '0s'}</span>
              <span className="text-slate-400 font-mono">{health?.application || 'api-sentinel'}</span>
            </div>
          </div>

          {/* Card 2: Endpoints & Inventory Status */}
          <div className="bg-white border border-slate-200 rounded-lg p-5 shadow-xs flex flex-col justify-between h-36">
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Inventory Status</span>
                <div className="w-7 h-7 rounded-md bg-blue-50 text-blue-600 flex items-center justify-center">
                  <Network className="w-3.5 h-3.5" />
                </div>
              </div>
              <div className="flex items-baseline gap-2 mb-1">
                <span className="text-2xl font-bold text-slate-900 font-mono">
                  {totalEndpoints}
                </span>
                <span className="text-xs text-slate-500">registered APIs</span>
              </div>
            </div>
            <div className="pt-2.5 border-t border-slate-100 flex items-center gap-3 text-xs font-mono">
              <span className="text-emerald-700 flex items-center gap-1 font-medium">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                {reliability?.healthyEndpoints ?? Math.max(0, totalEndpoints - (reliability?.downEndpoints || 0))} UP
              </span>
              <span className="text-rose-700 flex items-center gap-1 font-medium">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                {reliability?.downEndpoints ?? activeIncidents.length} DOWN
              </span>
            </div>
          </div>

          {/* Card 3: Integration Test Pass Rate - Do not show 100% when zero runs exist */}
          <div className="bg-white border border-slate-200 rounded-lg p-5 shadow-xs flex flex-col justify-between h-36">
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Test Pass Rate</span>
                <div className="w-7 h-7 rounded-md bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <PlayCircle className="w-3.5 h-3.5" />
                </div>
              </div>
              <div className="flex items-baseline gap-2 mb-1">
                {testMetrics.hasRuns && testMetrics.passRate !== null ? (
                  <>
                    <span className="text-2xl font-bold text-slate-900 font-mono">
                      {testMetrics.passRate}%
                    </span>
                    <span className="text-xs text-slate-500 font-mono">
                      ({testMetrics.passed}/{testMetrics.totalTests} passed)
                    </span>
                  </>
                ) : (
                  <>
                    <span className="text-2xl font-bold text-slate-400 font-mono">—</span>
                    <span className="text-xs text-slate-500">No test runs</span>
                  </>
                )}
              </div>
            </div>
            <div className="pt-2.5 border-t border-slate-100 text-xs text-slate-500 font-mono">
              {recentTestRuns.length > 0 ? `${recentTestRuns.length} total test runs executed` : 'Awaiting first test run'}
            </div>
          </div>

          {/* Card 4: Active Incidents & SLA */}
          <div className="bg-white border border-slate-200 rounded-lg p-5 shadow-xs flex flex-col justify-between h-36">
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Active Outages</span>
                <div className={`w-7 h-7 rounded-md flex items-center justify-center ${activeIncidents.length > 0 ? 'bg-rose-50 text-rose-600' : 'bg-slate-100 text-slate-500'}`}>
                  <AlertOctagon className="w-3.5 h-3.5" />
                </div>
              </div>
              <div className="flex items-baseline gap-2 mb-1">
                <span className={`text-2xl font-bold font-mono ${activeIncidents.length > 0 ? 'text-rose-600' : 'text-slate-900'}`}>
                  {activeIncidents.length}
                </span>
                <span className="text-xs text-slate-500">unresolved incidents</span>
              </div>
            </div>
            <div className="pt-2.5 border-t border-slate-100 text-xs text-slate-500 font-mono">
              Uptime SLA: {reliability?.overallUptimePercentage != null ? `${reliability.overallUptimePercentage}%` : 'Tracking Live'}
            </div>
          </div>
        </div>
      )}

      {/* Latency & Failure-Rate Interactive Trend Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <TrendChart
          title="Endpoint Latency Telemetry (Live Probes)"
          subtitle="Real roundtrip HTTP response duration in milliseconds across probes"
          unit="ms"
          data={latencyTrendData}
          color="cyan"
          height={170}
          showDateFilter={true}
          selectedRange={dateRange}
          onRangeChange={setDateRange}
          emptyMessage="No latency probe records found. Trigger health checks or test suites to populate real data."
        />

        <TrendChart
          title="Failure-Rate Moving Distribution"
          subtitle="Percentage of consecutive non-2xx failures over active probe samples"
          unit="%"
          data={failureRateTrendData}
          color={activeIncidents.length > 0 ? 'rose' : 'emerald'}
          height={170}
          showDateFilter={false}
          emptyMessage="Zero probe failures recorded. System reliability running at 100%."
        />
      </div>

      <AnomalyDetectionPanel projectIds={anomalyProjectIds} />

      {/* Security Findings & Recent Test Runs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Security Findings Breakdown */}
        <div className="bg-white border border-slate-200 rounded-lg p-5 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-md bg-amber-50 text-amber-600 flex items-center justify-center">
                  <ShieldAlert className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Security Scan Findings</h3>
                  <p className="text-xs text-slate-500">OWASP API Security Top 10 automated audit findings</p>
                </div>
              </div>
              <span className="text-xs font-mono text-slate-500 bg-slate-50 px-2 py-0.5 rounded border border-slate-200">
                {recentScans.length} scans run
              </span>
            </div>

            {/* Severity Breakdown Badges */}
            <div className="grid grid-cols-5 gap-2 mb-4 text-center">
              <div className="p-2.5 rounded-md bg-rose-50 border border-rose-200">
                <span className="text-[10px] font-mono uppercase font-semibold text-rose-700 block">Critical</span>
                <span className="text-lg font-bold font-mono text-rose-900">{severityCounts.critical}</span>
              </div>
              <div className="p-2.5 rounded-md bg-orange-50 border border-orange-200">
                <span className="text-[10px] font-mono uppercase font-semibold text-orange-700 block">High</span>
                <span className="text-lg font-bold font-mono text-orange-900">{severityCounts.high}</span>
              </div>
              <div className="p-2.5 rounded-md bg-amber-50 border border-amber-200">
                <span className="text-[10px] font-mono uppercase font-semibold text-amber-700 block">Medium</span>
                <span className="text-lg font-bold font-mono text-amber-900">{severityCounts.medium}</span>
              </div>
              <div className="p-2.5 rounded-md bg-blue-50 border border-blue-200">
                <span className="text-[10px] font-mono uppercase font-semibold text-blue-700 block">Low</span>
                <span className="text-lg font-bold font-mono text-blue-900">{severityCounts.low}</span>
              </div>
              <div className="p-2.5 rounded-md bg-slate-50 border border-slate-200">
                <span className="text-[10px] font-mono uppercase font-semibold text-slate-600 block">Info</span>
                <span className="text-lg font-bold font-mono text-slate-800">{severityCounts.info}</span>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 text-xs text-slate-500 font-mono flex items-center justify-between">
            <span>Scanner engine status:</span>
            <span className="text-emerald-700 font-semibold flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              Active & SSRF Constrained
            </span>
          </div>
        </div>

        {/* Recent Integration Test Runs */}
        <div className="bg-white border border-slate-200 rounded-lg p-5 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-md bg-blue-50 text-blue-600 flex items-center justify-center">
                  <PlayCircle className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Recent Test Suite Runs</h3>
                  <p className="text-xs text-slate-500">Chained API assertions & response validations</p>
                </div>
              </div>
              <span className="text-xs font-mono text-blue-700 font-semibold bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                Pass: {testMetrics.hasRuns && testMetrics.passRate !== null ? `${testMetrics.passRate}%` : '—'}
              </span>
            </div>

            {recentTestRuns.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 font-mono border border-dashed border-slate-200 rounded-lg bg-slate-50/60">
                No test runs recorded. Visit Test Suites to execute tests.
              </div>
            ) : (
              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {recentTestRuns.slice(0, 5).map(run => (
                  <div
                    key={run.id}
                    className="p-2.5 rounded-md bg-slate-50/70 border border-slate-200 flex items-center justify-between text-xs font-mono"
                  >
                    <div className="flex items-center gap-2 truncate">
                      {run.status === 'PASSED' ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      ) : (
                        <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
                      )}
                      <span className="text-slate-800 font-medium truncate">{run.testSuiteName || 'Integration Suite'}</span>
                    </div>
                    <div className="flex items-center gap-3 shrink-0 text-slate-500 text-[11px]">
                      <span>{run.passedTests}/{run.totalTests} passed</span>
                      {run.durationMs != null && <span className="text-blue-600 font-semibold">{run.durationMs}ms</span>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-slate-100 mt-4 text-xs text-slate-500 font-mono flex items-center justify-between">
            <span>Total assertions evaluated:</span>
            <span className="text-slate-900 font-semibold">{testMetrics.totalTests} steps</span>
          </div>
        </div>
      </div>

      {/* Active Incidents Banner if any */}
      {activeIncidents.length > 0 && (
        <div className="p-5 rounded-lg border border-rose-200 bg-rose-50 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2 text-rose-800">
              <AlertOctagon className="w-5 h-5 text-rose-600" />
              <h3 className="text-sm font-bold">Active Incidents Requiring Attention</h3>
            </div>
            <span className="text-xs font-mono text-rose-700 font-semibold bg-rose-100 px-2 py-0.5 rounded border border-rose-300">
              {activeIncidents.length} active
            </span>
          </div>
          <div className="space-y-2">
            {activeIncidents.map(inc => (
              <div
                key={inc.id}
                className="p-3 rounded-md bg-white border border-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs font-mono"
              >
                <div>
                  <span className="font-semibold text-rose-800 mr-2">[{inc.severity}] {inc.title}</span>
                  <span className="text-slate-600">Endpoint: {inc.endpointName} ({inc.httpMethod} {inc.endpointUrl})</span>
                </div>
                <div className="text-slate-500 shrink-0 text-[11px]">
                  Started {new Date(inc.startedAt).toLocaleTimeString()}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default DashboardPage;
