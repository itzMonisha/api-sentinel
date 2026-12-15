import React, { useEffect, useState, useMemo } from 'react';
import { 
  ShieldAlert, 
  ShieldCheck, 
  Shield, 
  AlertTriangle, 
  CheckCircle, 
  Play, 
  RefreshCw, 
  Search, 
  Lock, 
  Eye, 
  Copy, 
  Check, 
  X,
  Layers,
  Terminal,
  FolderKanban
} from 'lucide-react';
import { ApiClient } from '../services/apiClient';
import { 
  Project, 
  SecurityScan, 
  SecurityFinding, 
  FindingSeverity 
} from '../types';
import { EmptyState } from '../components/common/EmptyState';
import { ErrorBanner } from '../components/common/ErrorBanner';
import { MethodBadge } from '../components/common/MethodBadge';

export const SecurityScansPage: React.FC = () => {
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [scans, setScans] = useState<SecurityScan[]>([]);
  const [selectedScanId, setSelectedScanId] = useState<string | null>(null);
  const [findings, setFindings] = useState<SecurityFinding[]>([]);
  
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [loadingScans, setLoadingScans] = useState(false);
  const [loadingFindings, setLoadingFindings] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSeverity, setSelectedSeverity] = useState<string>('ALL');
  const [selectedConfidence, setSelectedConfidence] = useState<string>('ALL');

  // Launch modal state
  const [isLaunchModalOpen, setIsLaunchModalOpen] = useState(false);
  const [fixtureHeaderName, setFixtureHeaderName] = useState('Authorization');
  const [fixtureHeaderValue, setFixtureHeaderValue] = useState('');
  const [useFixture, setUseFixture] = useState(false);

  // Copied evidence state
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Load projects on mount
  useEffect(() => {
    loadProjects();
  }, []);

  const loadProjects = async () => {
    setLoadingProjects(true);
    setError(null);
    try {
      const res = await ApiClient.listProjects('', 0, 100);
      const projs = res.content || [];
      setProjects(projs);
      if (projs.length > 0 && !selectedProjectId) {
        setSelectedProjectId(projs[0].id);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load projects');
    } finally {
      setLoadingProjects(false);
    }
  };

  // Load scans whenever selected project changes
  useEffect(() => {
    if (selectedProjectId) {
      loadProjectScans(selectedProjectId);
    } else {
      setScans([]);
      setSelectedScanId(null);
      setFindings([]);
    }
  }, [selectedProjectId]);

  const loadProjectScans = async (projectId: string) => {
    setLoadingScans(true);
    setError(null);
    try {
      const scanList = await ApiClient.getProjectScans(projectId);
      const sorted = (scanList || []).sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
      setScans(sorted);
      if (sorted.length > 0) {
        setSelectedScanId(sorted[0].id);
      } else {
        setSelectedScanId(null);
        setFindings([]);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load security scans');
    } finally {
      setLoadingScans(false);
    }
  };

  // Load findings whenever selected scan changes
  useEffect(() => {
    if (selectedScanId) {
      loadScanFindings(selectedScanId);
    } else {
      setFindings([]);
    }
  }, [selectedScanId]);

  const loadScanFindings = async (scanId: string) => {
    setLoadingFindings(true);
    try {
      const findingList = await ApiClient.getScanFindings(scanId);
      setFindings(findingList || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load scan findings');
    } finally {
      setLoadingFindings(false);
    }
  };

  const handleLaunchScan = async () => {
    if (!selectedProjectId) return;
    setScanning(true);
    setError(null);

    const testFixtureAuth = useFixture && fixtureHeaderName && fixtureHeaderValue
      ? { [fixtureHeaderName]: fixtureHeaderValue }
      : undefined;

    try {
      const newScan = await ApiClient.launchProjectScan(selectedProjectId, {
        projectId: selectedProjectId,
        testFixtureAuth
      });
      setIsLaunchModalOpen(false);
      setSuccessMessage(`Security scan completed: ${newScan.criticalCount} critical, ${newScan.highCount} high findings.`);
      setTimeout(() => setSuccessMessage(null), 5000);
      await loadProjectScans(selectedProjectId);
      setSelectedScanId(newScan.id);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Security scan execution failed');
    } finally {
      setScanning(false);
    }
  };

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  // Filtered findings
  const filteredFindings = useMemo(() => {
    return findings.filter(f => {
      if (selectedSeverity !== 'ALL' && f.severity !== selectedSeverity) {
        return false;
      }
      if (selectedConfidence !== 'ALL' && f.confidence !== selectedConfidence) {
        return false;
      }
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase();
        const matchesTitle = f.title.toLowerCase().includes(query);
        const matchesRule = f.ruleId.toLowerCase().includes(query);
        const matchesUrl = f.endpointUrl?.toLowerCase().includes(query);
        const matchesDesc = f.description.toLowerCase().includes(query);
        const matchesCategory = f.owaspCategory?.toLowerCase().includes(query);
        return matchesTitle || matchesRule || matchesUrl || matchesDesc || matchesCategory;
      }
      return true;
    });
  }, [findings, selectedSeverity, selectedConfidence, searchQuery]);

  const activeScan = useMemo(() => {
    return scans.find(s => s.id === selectedScanId);
  }, [scans, selectedScanId]);

  const stats = useMemo(() => {
    if (!activeScan) {
      return { totalChecks: 0, critical: 0, high: 0, medium: 0, low: 0, info: 0 };
    }
    return {
      totalChecks: activeScan.totalChecks,
      critical: activeScan.criticalCount,
      high: activeScan.highCount,
      medium: activeScan.mediumCount,
      low: activeScan.lowCount,
      info: activeScan.infoCount
    };
  }, [activeScan]);

  const getSeverityBadgeClass = (severity: FindingSeverity) => {
    switch (severity) {
      case 'CRITICAL':
        return 'bg-rose-50 text-rose-800 border-rose-200';
      case 'HIGH':
        return 'bg-orange-50 text-orange-800 border-orange-200';
      case 'MEDIUM':
        return 'bg-amber-50 text-amber-800 border-amber-200';
      case 'LOW':
        return 'bg-blue-50 text-blue-800 border-blue-200';
      case 'INFO':
      default:
        return 'bg-slate-50 text-slate-700 border-slate-200';
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header & Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
              Security Scans & Audits
            </h2>
          </div>
          <p className="text-xs text-slate-500 mt-0.5 max-w-3xl">
            Autonomous, read-only vulnerability audits targeting the OWASP API Security Top 10 with strict SSRF defense.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Project Selector */}
          <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-md px-2.5 py-1.5 shadow-xs text-xs">
            <FolderKanban className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-slate-500 font-medium">Workspace:</span>
            <select
              value={selectedProjectId}
              onChange={(e) => setSelectedProjectId(e.target.value)}
              disabled={loadingProjects || scanning}
              className="bg-transparent text-xs font-medium text-slate-800 outline-none cursor-pointer"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.endpointCount} eps)
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => loadProjectScans(selectedProjectId)}
            disabled={loadingScans || scanning || !selectedProjectId}
            className="btn-secondary text-xs"
            title="Refresh Scan Results"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingScans ? 'animate-spin text-blue-600' : 'text-slate-500'}`} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={() => setIsLaunchModalOpen(true)}
            disabled={scanning || !selectedProjectId}
            className="btn-primary text-xs"
          >
            <Play className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} />
            <span>{scanning ? 'Running Audit...' : 'Launch Safe Scan'}</span>
          </button>
        </div>
      </div>

      {/* Safety Scope Policy Banner */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center gap-2 text-xs font-mono text-emerald-800">
          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>Zero-Trust SSRF Blocklist Enforced</span>
        </div>
        <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 flex items-center gap-2 text-xs font-mono text-blue-800">
          <Lock className="w-4 h-4 text-blue-600 shrink-0" />
          <span>Safe Read-Only Probes (GET/HEAD)</span>
        </div>
        <div className="p-3 rounded-lg bg-purple-50 border border-purple-200 flex items-center gap-2 text-xs font-mono text-purple-800">
          <Eye className="w-4 h-4 text-purple-600 shrink-0" />
          <span>Automated Secrets & PII Redaction</span>
        </div>
        <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center gap-2 text-xs font-mono text-slate-700">
          <Layers className="w-4 h-4 text-slate-500 shrink-0" />
          <span>7 Modular OWASP Rule Audits</span>
        </div>
      </div>

      {/* Success Notification */}
      {successMessage && (
        <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-mono flex items-center gap-2 shadow-xs">
          <Check className="w-4 h-4 text-emerald-600" />
          <span>{successMessage}</span>
        </div>
      )}

      {/* Error Banner */}
      {error && <ErrorBanner message={error} onRetry={() => loadProjectScans(selectedProjectId)} />}

      {/* KPI Stats Row - Aligned heights */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white border border-slate-200 rounded-lg p-3.5 shadow-xs">
          <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500 font-semibold block">Total Scans</span>
          <div className="text-xl font-bold text-slate-900 font-mono mt-0.5">{scans.length}</div>
        </div>
        <div className="bg-rose-50 border border-rose-200 rounded-lg p-3.5 shadow-xs">
          <span className="text-[10px] font-mono uppercase tracking-wider text-rose-700 font-semibold flex items-center gap-1">
            <ShieldAlert className="w-3 h-3" /> Critical
          </span>
          <div className="text-xl font-bold text-rose-900 font-mono mt-0.5">{stats.critical}</div>
        </div>
        <div className="bg-orange-50 border border-orange-200 rounded-lg p-3.5 shadow-xs">
          <span className="text-[10px] font-mono uppercase tracking-wider text-orange-700 font-semibold flex items-center gap-1">
            <AlertTriangle className="w-3 h-3" /> High
          </span>
          <div className="text-xl font-bold text-orange-900 font-mono mt-0.5">{stats.high}</div>
        </div>
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-3.5 shadow-xs">
          <span className="text-[10px] font-mono uppercase tracking-wider text-amber-700 font-semibold flex items-center gap-1">
            <AlertTriangle className="w-3 h-3" /> Medium
          </span>
          <div className="text-xl font-bold text-amber-900 font-mono mt-0.5">{stats.medium}</div>
        </div>
        <div className="bg-blue-50 border border-blue-200 rounded-lg p-3.5 shadow-xs">
          <span className="text-[10px] font-mono uppercase tracking-wider text-blue-700 font-semibold flex items-center gap-1">
            <Shield className="w-3 h-3" /> Low
          </span>
          <div className="text-xl font-bold text-blue-900 font-mono mt-0.5">{stats.low}</div>
        </div>
        <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 shadow-xs">
          <span className="text-[10px] font-mono uppercase tracking-wider text-slate-600 font-semibold flex items-center gap-1">
            <CheckCircle className="w-3 h-3" /> Info
          </span>
          <div className="text-xl font-bold text-slate-800 font-mono mt-0.5">{stats.info}</div>
        </div>
      </div>

      {/* Main Scan Selection & Findings Explorer */}
      {scans.length === 0 ? (
        <EmptyState
          icon={ShieldCheck}
          title="No Security Scans Executed"
          description="Launch your first safe automated security scan to identify OWASP API vulnerabilities, missing authentication, and configuration weaknesses."
          actionText="Launch Safe Scan"
          onAction={() => setIsLaunchModalOpen(true)}
        />
      ) : (
        <div className="space-y-4">
          {/* Scan Session Selector & Controls Bar */}
          <div className="bg-white border border-slate-200 rounded-lg p-4 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Select Scan:</span>
              <select
                value={selectedScanId || ''}
                onChange={(e) => setSelectedScanId(e.target.value)}
                className="input-field text-xs font-mono py-1 px-2.5 max-w-xs cursor-pointer"
              >
                {scans.map((s) => (
                  <option key={s.id} value={s.id}>
                    Scan #{s.id.slice(0, 8)} — {new Date(s.createdAt).toLocaleDateString()} {new Date(s.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} ({s.status})
                  </option>
                ))}
              </select>
            </div>

            {/* Finding Filters */}
            <div className="flex flex-wrap items-center gap-2">
              {/* Severity Pills */}
              <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-md border border-slate-200 text-xs font-mono">
                {['ALL', 'CRITICAL', 'HIGH', 'MEDIUM', 'LOW'].map((sev) => (
                  <button
                    key={sev}
                    type="button"
                    onClick={() => setSelectedSeverity(sev)}
                    className={`px-2 py-0.5 rounded text-[11px] transition-colors ${
                      selectedSeverity === sev
                        ? 'bg-white text-slate-900 font-bold shadow-xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {sev}
                  </button>
                ))}
              </div>

              {/* Confidence Select */}
              <select
                value={selectedConfidence}
                onChange={(e) => setSelectedConfidence(e.target.value)}
                aria-label="Filter findings by confidence"
                className="input-field text-xs font-mono py-1 px-2 w-32 cursor-pointer"
              >
                <option value="ALL">All Confidence</option>
                <option value="CONFIRMED">Confirmed</option>
                <option value="POTENTIAL_RISK">Potential Risk</option>
              </select>

              {/* Text Search */}
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Filter findings..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="input-field pl-8 pr-2.5 py-1 text-xs w-44"
                />
              </div>
            </div>
          </div>

          {/* Findings List */}
          {loadingFindings ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="bg-white border border-slate-200 rounded-lg p-5 animate-pulse space-y-3 shadow-xs">
                  <div className="h-5 bg-slate-200 rounded w-1/3" />
                  <div className="h-4 bg-slate-100 rounded w-full" />
                  <div className="h-4 bg-slate-100 rounded w-2/3" />
                </div>
              ))}
            </div>
          ) : filteredFindings.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-lg p-8 text-center shadow-xs">
              <CheckCircle className="w-10 h-10 text-emerald-500 mx-auto mb-2" />
              <h4 className="text-sm font-semibold text-slate-900">
                {searchQuery || selectedSeverity !== 'ALL'
                  ? 'No Matching Findings for Selected Filter'
                  : 'Zero Vulnerabilities Detected!'}
              </h4>
              <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                {searchQuery || selectedSeverity !== 'ALL'
                  ? 'Try clearing your search query or adjusting the severity filter.'
                  : 'All audited endpoints passed OWASP API Security checks without critical violations.'}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredFindings.map((finding) => (
                <div
                  key={finding.id}
                  className="bg-white border border-slate-200 rounded-lg p-5 shadow-xs hover:border-slate-300 transition-all space-y-3"
                >
                  {/* Top Bar: Severity, OWASP Category & Title */}
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold uppercase border ${getSeverityBadgeClass(
                            finding.severity
                          )}`}
                        >
                          {finding.severity}
                        </span>

                        {finding.owaspCategory && (
                          <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                            {finding.owaspCategory}
                          </span>
                        )}

                        <span className="text-[11px] font-mono text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
                          {finding.ruleId}
                        </span>
                      </div>

                      <h3 className="text-sm font-bold text-slate-900 mt-1">
                        {finding.title}
                      </h3>
                    </div>

                    {finding.confidence && (
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-50 border border-slate-200 text-slate-500 uppercase font-semibold shrink-0 self-start">
                        {finding.confidence}
                      </span>
                    )}
                  </div>

                  {/* Affected Endpoint */}
                  {finding.endpointUrl && (
                    <div className="flex items-center gap-2 text-xs font-mono bg-slate-50 p-2 rounded border border-slate-200">
                      <span className="text-slate-500 font-semibold shrink-0">Affected Endpoint:</span>
                      {finding.httpMethod && <MethodBadge method={finding.httpMethod} size="sm" />}
                      <span className="text-slate-900 font-semibold truncate">{finding.endpointUrl}</span>
                    </div>
                  )}

                  {/* Description */}
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {finding.description}
                  </p>

                  {/* Evidence Section */}
                  {finding.evidence && (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px] font-mono text-slate-500">
                        <span className="flex items-center gap-1 font-semibold uppercase">
                          <Terminal className="w-3 h-3 text-slate-400" /> Audit Evidence (Redacted)
                        </span>
                        <button
                          type="button"
                          onClick={() => copyToClipboard(finding.evidence!, finding.id)}
                          className="hover:text-slate-800 flex items-center gap-1 font-semibold"
                        >
                          {copiedId === finding.id ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-600" />
                              <span className="text-emerald-600">Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      </div>
                      <pre className="p-3 rounded bg-slate-50 border border-slate-200 text-slate-800 font-mono text-xs overflow-x-auto max-h-36 leading-relaxed">
                        {finding.evidence}
                      </pre>
                    </div>
                  )}

                  {/* Remediation Guide */}
                  {finding.remediation && (
                    <div className="p-3 rounded-md bg-blue-50/60 border border-blue-200 text-xs">
                      <span className="font-semibold text-blue-900 block mb-0.5">Remediation Recommendation:</span>
                      <p className="text-blue-800 leading-relaxed font-mono text-[11px]">{finding.remediation}</p>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Launch Safe Scan Modal */}
      {isLaunchModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white border border-slate-200 rounded-xl shadow-2xl w-full max-w-md p-6 relative">
            <button
              type="button"
              onClick={() => setIsLaunchModalOpen(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 p-1 rounded-md hover:bg-slate-100 transition-colors"
              aria-label="Close modal"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-5">
              <div className="w-9 h-9 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-600">
                <Shield className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Launch Security Audit</h3>
                <p className="text-xs text-slate-500">Autonomous OWASP API Security assessment</p>
              </div>
            </div>

            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-1.5 mb-4 font-mono">
              <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                <span>Zero-Trust Invariants Enforced</span>
              </div>
              <p className="text-[11px] leading-relaxed text-slate-500">
                All probes are non-destructive (GET/HEAD/OPTIONS). Private VPC subnets, metadata endpoints (169.254.169.254), and loopback interfaces are blocked at the socket layer.
              </p>
            </div>

            <div className="space-y-4">
              <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useFixture}
                  onChange={(e) => setUseFixture(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 mt-0.5"
                />
                <div>
                  <span className="font-semibold text-slate-900 block">Inject Test Fixture Header</span>
                  <span className="text-[11px] text-slate-500">Provide a test token to audit protected endpoints against BOLA and privilege escalation</span>
                </div>
              </label>

              {useFixture && (
                <div className="space-y-3 pt-2 pl-6 border-l-2 border-blue-200 animate-fadeIn">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Header Name</label>
                    <input
                      type="text"
                      value={fixtureHeaderName}
                      onChange={(e) => setFixtureHeaderName(e.target.value)}
                      placeholder="Authorization"
                      className="input-field text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Header Value / Token</label>
                    <input
                      type="text"
                      value={fixtureHeaderValue}
                      onChange={(e) => setFixtureHeaderValue(e.target.value)}
                      placeholder="Bearer eyJhbGciOi..."
                      className="input-field text-xs font-mono"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-5 border-t border-slate-100 mt-5">
              <button
                type="button"
                onClick={() => setIsLaunchModalOpen(false)}
                disabled={scanning}
                className="btn-secondary text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleLaunchScan}
                disabled={scanning}
                className="btn-primary text-xs"
              >
                {scanning ? 'Executing Audit...' : 'Execute Audit'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default SecurityScansPage;
