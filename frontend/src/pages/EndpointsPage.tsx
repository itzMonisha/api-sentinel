import React, { useEffect, useState } from 'react';
import { 
  Network, 
  Plus, 
  UploadCloud, 
  Search, 
  Trash2, 
  Edit3, 
  Eye, 
  FileCode, 
  CheckCircle, 
  X, 
  FolderKanban,
  Code2,
  Activity,
  Play,
  ShieldAlert,
  CheckCircle2,
  XCircle,
  Copy,
  Check,
  Clock
} from 'lucide-react';
import { ApiClient } from '../services/apiClient';
import { 
  Project, 
  ApiEndpoint, 
  CreateEndpointInput, 
  OpenApiPreviewResponse, 
  AuthType,
  HealthCheck,
  HealthCheckRecord,
  SecurityFinding,
  TestRun
} from '../types';
import { EmptyState } from '../components/common/EmptyState';
import { Pagination } from '../components/common/Pagination';
import { ErrorBanner } from '../components/common/ErrorBanner';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { MethodBadge } from '../components/common/MethodBadge';
import { StatusBadge } from '../components/common/StatusBadge';

const HTTP_METHODS = ['ALL', 'GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'HEAD', 'OPTIONS'];

interface EndpointsPageProps {
  initialProjectId?: string;
}

export const EndpointsPage: React.FC<EndpointsPageProps> = ({ initialProjectId }) => {
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>(initialProjectId || '');
  const [endpoints, setEndpoints] = useState<ApiEndpoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedMethod, setSelectedMethod] = useState('ALL');
  const [error, setError] = useState<string | null>(null);

  // Pagination state
  const [currentPage, setCurrentPage] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [totalElements, setTotalElements] = useState(0);
  const pageSize = 15;

  // Endpoint Details Drawer & Telemetry
  const [inspectEndpoint, setInspectEndpoint] = useState<ApiEndpoint | null>(null);
  const [endpointHealthCheck, setEndpointHealthCheck] = useState<HealthCheck | null>(null);
  const [endpointHistoryRecords, setEndpointHistoryRecords] = useState<HealthCheckRecord[]>([]);
  const [endpointTestRuns, setEndpointTestRuns] = useState<TestRun[]>([]);
  const [endpointFindings, setEndpointFindings] = useState<SecurityFinding[]>([]);
  const [loadingDrawerTelemetry, setLoadingDrawerTelemetry] = useState(false);
  const [probeTriggering, setProbeTriggering] = useState(false);
  const [probeFeedback, setProbeFeedback] = useState<string | null>(null);
  const [copiedSchema, setCopiedSchema] = useState<'req' | 'res' | null>(null);

  // Register / Edit Modal
  const [isRegisterOpen, setIsRegisterOpen] = useState(false);
  const [editingEndpoint, setEditingEndpoint] = useState<ApiEndpoint | null>(null);
  const [endpointForm, setEndpointForm] = useState<CreateEndpointInput>({
    name: '',
    url: '',
    httpMethod: 'GET',
    description: '',
    operationId: '',
    authConfig: { type: 'NONE' },
    requestSchema: '',
    responseSchema: '',
  });
  const [endpointLoading, setEndpointLoading] = useState(false);
  const [endpointError, setEndpointError] = useState<string | null>(null);

  // Delete modal state
  const [deletingEndpointId, setDeletingEndpointId] = useState<string | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  // OpenAPI Import Workflow
  const [isOpenApiModalOpen, setIsOpenApiModalOpen] = useState(false);
  const [importMode, setImportMode] = useState<'upload' | 'paste'>('upload');
  const [specFile, setSpecFile] = useState<File | null>(null);
  const [rawSpec, setRawSpec] = useState('');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewData, setPreviewData] = useState<OpenApiPreviewResponse | null>(null);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [overwriteExisting, setOverwriteExisting] = useState(false);
  const [importLoading, setImportLoading] = useState(false);
  const [importSuccessMessage, setImportSuccessMessage] = useState<string | null>(null);

  // Load user projects
  useEffect(() => {
    const fetchProjects = async () => {
      try {
        const res = await ApiClient.listProjects('', 0, 100);
        setProjects(res.content || []);
        if (!selectedProjectId && res.content && res.content.length > 0) {
          setSelectedProjectId(res.content[0].id);
        }
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Failed to fetch projects');
      }
    };
    fetchProjects();
  }, []);

  // Load endpoints when selected project, method, search, or page changes
  const loadEndpoints = async () => {
    if (!selectedProjectId) {
      setEndpoints([]);
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      setError(null);
      const res = await ApiClient.listEndpoints(
        selectedProjectId,
        selectedMethod !== 'ALL' ? selectedMethod : undefined,
        search.trim() || undefined,
        currentPage,
        pageSize
      );
      setEndpoints(res.content || []);
      setTotalPages(res.totalPages || 1);
      setTotalElements(res.totalElements || 0);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load endpoints');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadEndpoints();
  }, [selectedProjectId, selectedMethod, search, currentPage]);

  const handleInspectEndpoint = async (endpoint: ApiEndpoint) => {
    setInspectEndpoint(endpoint);
    setEndpointHealthCheck(null);
    setEndpointHistoryRecords([]);
    setEndpointTestRuns([]);
    setEndpointFindings([]);
    setLoadingDrawerTelemetry(true);
    setProbeFeedback(null);

    try {
      const [checks, runs, findings] = await Promise.all([
        ApiClient.getProjectHealthChecks(selectedProjectId).catch(() => []),
        ApiClient.getEndpointTestRuns(endpoint.id).catch(() => []),
        ApiClient.getEndpointSecurityFindings(endpoint.id).catch(() => []),
      ]);

      const matchingCheck = checks.find(
        c => c.endpointId === endpoint.id || c.endpointUrl === endpoint.url
      );
      setEndpointHealthCheck(matchingCheck || null);
      setEndpointTestRuns(runs || []);
      setEndpointFindings(findings || []);

      if (matchingCheck) {
        const records = await ApiClient.getHealthCheckRecords(matchingCheck.id, 25).catch(() => []);
        setEndpointHistoryRecords(records || []);
      }
    } finally {
      setLoadingDrawerTelemetry(false);
    }
  };

  const handleTriggerEndpointProbe = async () => {
    if (!endpointHealthCheck) return;
    try {
      setProbeTriggering(true);
      setProbeFeedback(null);
      const record = await ApiClient.triggerHealthCheck(endpointHealthCheck.id);
      setEndpointHistoryRecords(prev => [record, ...prev]);
      setProbeFeedback(`Live Probe: HTTP ${record.statusCode} in ${record.responseTimeMs}ms (${record.success ? 'Success' : 'Failure'})`);
    } catch (err: unknown) {
      setProbeFeedback(`Probe failed: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setProbeTriggering(false);
    }
  };

  const handleEndpointSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProjectId) return;
    try {
      setEndpointLoading(true);
      setEndpointError(null);

      if (editingEndpoint) {
        await ApiClient.updateEndpoint(selectedProjectId, editingEndpoint.id, {
          ...endpointForm,
          name: endpointForm.name.trim(),
          url: endpointForm.url.trim(),
        });
      } else {
        await ApiClient.createEndpoint(selectedProjectId, {
          ...endpointForm,
          name: endpointForm.name.trim(),
          url: endpointForm.url.trim(),
        });
      }

      setIsRegisterOpen(false);
      setEditingEndpoint(null);
      await loadEndpoints();
    } catch (err: unknown) {
      setEndpointError(err instanceof Error ? err.message : 'Operation failed');
    } finally {
      setEndpointLoading(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!selectedProjectId || !deletingEndpointId) return;
    try {
      setDeleteLoading(true);
      await ApiClient.deleteEndpoint(selectedProjectId, deletingEndpointId);
      setDeletingEndpointId(null);
      if (inspectEndpoint?.id === deletingEndpointId) {
        setInspectEndpoint(null);
      }
      await loadEndpoints();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to delete endpoint');
    } finally {
      setDeleteLoading(false);
    }
  };

  const handleOpenApiPreview = async () => {
    if (!selectedProjectId) return;
    try {
      setPreviewLoading(true);
      setError(null);
      setImportSuccessMessage(null);

      let preview: OpenApiPreviewResponse;
      if (importMode === 'upload') {
        if (!specFile) {
          setError('Please select an OpenAPI JSON or YAML file to upload.');
          setPreviewLoading(false);
          return;
        }
        preview = await ApiClient.previewOpenApiFile(selectedProjectId, specFile);
      } else {
        if (!rawSpec.trim()) {
          setError('Please paste a valid OpenAPI specification document.');
          setPreviewLoading(false);
          return;
        }
        preview = await ApiClient.previewOpenApi(selectedProjectId, rawSpec.trim());
      }

      setPreviewData(preview);
      setSelectedKeys(new Set(preview.endpoints.map((e) => e.key)));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to preview specification');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleOpenApiImport = async () => {
    if (!selectedProjectId || !previewData) return;
    try {
      setImportLoading(true);
      setError(null);
      const keys = Array.from(selectedKeys);

      let res;
      if (importMode === 'upload' && specFile) {
        res = await ApiClient.importOpenApiFile(selectedProjectId, specFile, overwriteExisting, keys);
      } else {
        res = await ApiClient.importOpenApi(selectedProjectId, {
          rawSpec: rawSpec.trim(),
          selectedKeys: keys,
          overwriteExisting,
        });
      }

      setImportSuccessMessage(
        `Import completed: ${res.importedCount} new endpoints imported, ${res.overwrittenCount} overwritten, ${res.skippedCount} skipped.`
      );
      setPreviewData(null);
      setSpecFile(null);
      setRawSpec('');
      await loadEndpoints();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Import failed');
    } finally {
      setImportLoading(false);
    }
  };

  const copyToClipboard = (text: string, type: 'req' | 'res') => {
    navigator.clipboard.writeText(text);
    setCopiedSchema(type);
    setTimeout(() => setCopiedSchema(null), 2000);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header and Project Switcher */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h2 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            Endpoints & Health History
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            API operation catalog, OpenAPI specifications ingestion, and real-time probe diagnostics.
          </p>
        </div>

        {/* Project Selector & Actions */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-md px-2.5 py-1.5 shadow-xs text-xs">
            <FolderKanban className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-slate-500 font-medium">Workspace:</span>
            <select
              value={selectedProjectId}
              onChange={(e) => {
                setSelectedProjectId(e.target.value);
                setCurrentPage(0);
              }}
              aria-label="Select workspace"
              className="bg-transparent text-xs font-medium text-slate-800 outline-none cursor-pointer"
            >
              {projects.length === 0 ? (
                <option value="">No Projects Available</option>
              ) : (
                projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))
              )}
            </select>
          </div>

          <button
            type="button"
            onClick={() => {
              setPreviewData(null);
              setImportSuccessMessage(null);
              setError(null);
              setIsOpenApiModalOpen(true);
            }}
            disabled={!selectedProjectId}
            className="btn-secondary text-xs disabled:opacity-50"
          >
            <UploadCloud className="w-3.5 h-3.5 text-blue-600" />
            <span>Import OpenAPI</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingEndpoint(null);
              setEndpointForm({
                name: '',
                url: '',
                httpMethod: 'GET',
                description: '',
                operationId: '',
                authConfig: { type: 'NONE' },
                requestSchema: '',
                responseSchema: '',
              });
              setEndpointError(null);
              setIsRegisterOpen(true);
            }}
            disabled={!selectedProjectId}
            className="btn-primary text-xs disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Register Endpoint</span>
          </button>
        </div>
      </div>

      {/* Global Alerts */}
      {error && <ErrorBanner message={error} onRetry={loadEndpoints} />}

      {importSuccessMessage && (
        <div className="p-4 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-3 shadow-xs">
          <CheckCircle className="w-4 h-4 shrink-0 text-emerald-600" />
          <span>{importSuccessMessage}</span>
        </div>
      )}

      {/* Method Filters and Search */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        {/* Method Badges */}
        <div className="flex flex-wrap items-center gap-1">
          {HTTP_METHODS.map((method) => {
            const active = selectedMethod === method;
            return (
              <button
                key={method}
                type="button"
                onClick={() => {
                  setSelectedMethod(method);
                  setCurrentPage(0);
                }}
                className={`px-2.5 py-1 rounded-md text-xs font-mono font-medium transition-colors ${
                  active
                    ? 'bg-blue-50 text-blue-700 font-semibold border border-blue-200 shadow-xs'
                    : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                {method}
              </button>
            );
          })}
        </div>

        {/* Text Search */}
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search path or name..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setCurrentPage(0);
            }}
            className="input-field pl-8 pr-3 py-1.5 text-xs w-full sm:w-60"
          />
        </div>
      </div>

      {/* Endpoints List */}
      {loading ? (
        <div className="space-y-2.5">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="bg-white border border-slate-200 rounded-lg p-4 animate-pulse flex items-center justify-between shadow-xs">
              <div className="flex items-center gap-3 w-2/3">
                <div className="h-6 w-14 bg-slate-200 rounded" />
                <div className="h-4 w-1/2 bg-slate-100 rounded" />
              </div>
              <div className="h-6 w-20 bg-slate-100 rounded" />
            </div>
          ))}
        </div>
      ) : !selectedProjectId ? (
        <EmptyState
          icon={FolderKanban}
          title="No Workspace Selected"
          description="Create or select a project workspace from the header dropdown to view and manage its API endpoints."
        />
      ) : endpoints.length === 0 ? (
        <EmptyState
          icon={Network}
          title={search || selectedMethod !== 'ALL' ? 'No Matching Endpoints Found' : 'No Endpoints Registered'}
          description={
            search || selectedMethod !== 'ALL'
              ? 'No endpoints matched your filter criteria. Try adjusting the HTTP method filter or search query.'
              : 'This workspace currently has no registered endpoints. Register one manually or import an OpenAPI specification.'
          }
          actionText="Import OpenAPI Spec"
          onAction={() => setIsOpenApiModalOpen(true)}
        />
      ) : (
        <div className="space-y-2.5">
          {endpoints.map((endpoint) => (
            <div
              key={endpoint.id}
              className="bg-white border border-slate-200 rounded-lg px-4 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-xs hover:border-slate-300 transition-all group"
            >
              <div className="flex items-start md:items-center gap-3 min-w-0">
                <MethodBadge method={endpoint.httpMethod} size="md" className="shrink-0" />

                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-semibold text-slate-900 group-hover:text-blue-600 transition-colors truncate">
                      {endpoint.url}
                    </span>
                    {endpoint.operationId && (
                      <span className="text-[10px] font-mono text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200 shrink-0">
                        {endpoint.operationId}
                      </span>
                    )}
                    {endpoint.deprecated && (
                      <span className="text-[10px] font-mono font-semibold uppercase text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200 shrink-0">
                        Deprecated
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 truncate mt-0.5">
                    <strong className="font-medium text-slate-700">{endpoint.name}</strong>
                    {endpoint.description ? ` — ${endpoint.description}` : ''}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between md:justify-end gap-3 shrink-0 pt-2 md:pt-0 border-t md:border-t-0 border-slate-100">
                <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-50 border border-slate-200 text-slate-600">
                  Auth: {endpoint.authConfig?.type || 'NONE'}
                </span>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleInspectEndpoint(endpoint)}
                    className="p-1.5 rounded-md hover:bg-blue-50 text-slate-500 hover:text-blue-600 border border-slate-200 transition-colors"
                    title="Inspect Endpoint Diagnostics & History"
                    aria-label="Inspect endpoint"
                  >
                    <Eye className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingEndpoint(endpoint);
                      setEndpointForm({
                        name: endpoint.name,
                        url: endpoint.url,
                        httpMethod: endpoint.httpMethod,
                        description: endpoint.description || '',
                        operationId: endpoint.operationId || '',
                        authConfig: endpoint.authConfig || { type: 'NONE' },
                        requestSchema: endpoint.requestSchema || '',
                        responseSchema: endpoint.responseSchema || '',
                      });
                      setEndpointError(null);
                      setIsRegisterOpen(true);
                    }}
                    className="p-1.5 rounded-md hover:bg-slate-100 text-slate-500 hover:text-slate-800 border border-slate-200 transition-colors"
                    title="Edit Endpoint"
                    aria-label="Edit endpoint"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeletingEndpointId(endpoint.id)}
                    className="p-1.5 rounded-md hover:bg-rose-50 text-slate-500 hover:text-rose-600 border border-slate-200 transition-colors"
                    title="Delete Endpoint"
                    aria-label="Delete endpoint"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}

          {/* Table Pagination */}
          <Pagination
            currentPage={currentPage}
            totalPages={totalPages}
            totalElements={totalElements}
            pageSize={pageSize}
            onPageChange={(p) => setCurrentPage(p)}
          />
        </div>
      )}

      {/* Endpoint Inspection Drawer */}
      {inspectEndpoint && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-xs animate-fadeIn">
          <div className="bg-white border-l border-slate-200 w-full max-w-2xl h-full flex flex-col shadow-2xl relative animate-slideInRight overflow-hidden">
            {/* Drawer Header */}
            <div className="p-5 border-b border-slate-200 flex items-start justify-between bg-slate-50/70">
              <div className="min-w-0 pr-4">
                <div className="flex items-center gap-2 mb-1.5">
                  <MethodBadge method={inspectEndpoint.httpMethod} size="md" />
                  <span className="font-mono text-sm font-bold text-slate-900 truncate">
                    {inspectEndpoint.url}
                  </span>
                </div>
                <p className="text-xs text-slate-500 truncate">
                  {inspectEndpoint.name} {inspectEndpoint.operationId ? `(${inspectEndpoint.operationId})` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectEndpoint(null)}
                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-md hover:bg-slate-200/50 transition-colors"
                aria-label="Close drawer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Drawer Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-6">
              {/* Probe Diagnostics Trigger */}
              <div className="bg-white border border-slate-200 rounded-lg p-4 shadow-xs">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <Activity className="w-4 h-4 text-blue-600" />
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                      Live Probe Telemetry
                    </h4>
                  </div>
                  {endpointHealthCheck ? (
                    <button
                      type="button"
                      onClick={handleTriggerEndpointProbe}
                      disabled={probeTriggering}
                      className="btn-primary text-xs py-1"
                    >
                      <Play className={`w-3.5 h-3.5 ${probeTriggering ? 'animate-spin' : ''}`} />
                      <span>{probeTriggering ? 'Probing...' : 'Trigger Probe'}</span>
                    </button>
                  ) : (
                    <span className="text-[11px] font-mono text-slate-400">
                      No standalone health probe configured
                    </span>
                  )}
                </div>

                {probeFeedback && (
                  <div className="p-2.5 rounded-md bg-blue-50 border border-blue-200 text-blue-800 text-xs font-mono mb-3 animate-fadeIn">
                    {probeFeedback}
                  </div>
                )}

                {/* Health Check Stats if configured */}
                {endpointHealthCheck && endpointHealthCheck.metrics ? (
                  <div className="grid grid-cols-3 gap-2.5 text-center text-xs font-mono pt-2 border-t border-slate-100">
                    <div className="p-2 rounded bg-slate-50 border border-slate-200">
                      <span className="text-slate-400 block text-[10px]">Uptime SLA</span>
                      <span className="font-bold text-slate-900">
                        {endpointHealthCheck.metrics.uptimePercentage != null
                          ? `${endpointHealthCheck.metrics.uptimePercentage}%`
                          : '—'}
                      </span>
                    </div>
                    <div className="p-2 rounded bg-slate-50 border border-slate-200">
                      <span className="text-slate-400 block text-[10px]">P95 Latency</span>
                      <span className="font-bold text-slate-900">
                        {endpointHealthCheck.metrics.p95LatencyMs != null
                          ? `${endpointHealthCheck.metrics.p95LatencyMs}ms`
                          : '—'}
                      </span>
                    </div>
                    <div className="p-2 rounded bg-slate-50 border border-slate-200">
                      <span className="text-slate-400 block text-[10px]">Failure Rate</span>
                      <span className="font-bold text-slate-900">
                        {endpointHealthCheck.metrics.failureRatePercentage}%
                      </span>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">
                    {endpointHealthCheck
                      ? 'Probe running on automated scheduler. Click Trigger Probe to execute manual check.'
                      : 'Endpoint health is evaluated automatically when executing test suites or security audits.'}
                  </p>
                )}
              </div>

              {/* Health Check Records History */}
              <div className="bg-white border border-slate-200 rounded-lg p-4 shadow-xs">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-blue-600" />
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                      Recent Probe History
                    </h4>
                  </div>
                  <span className="text-xs font-mono text-slate-400">
                    {endpointHistoryRecords.length} records
                  </span>
                </div>

                {loadingDrawerTelemetry ? (
                  <div className="py-6 text-center text-xs text-slate-400 font-mono">Loading history...</div>
                ) : endpointHistoryRecords.length === 0 ? (
                  <div className="p-4 text-center text-xs text-slate-500 font-mono border border-dashed border-slate-200 rounded bg-slate-50/60">
                    No probe records recorded yet.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs font-mono">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-400 text-[11px]">
                          <th className="py-1.5 font-medium">Status</th>
                          <th className="py-1.5 font-medium">Latency</th>
                          <th className="py-1.5 font-medium">Outcome</th>
                          <th className="py-1.5 font-medium">Timestamp</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {endpointHistoryRecords.slice(0, 8).map((rec) => (
                          <tr key={rec.id} className="text-slate-700">
                            <td className="py-1.5 font-semibold">HTTP {rec.statusCode}</td>
                            <td className="py-1.5 text-blue-600">{rec.responseTimeMs}ms</td>
                            <td className="py-1.5">
                              {rec.success ? (
                                <span className="text-emerald-700 font-medium flex items-center gap-1">
                                  <CheckCircle2 className="w-3 h-3 text-emerald-500" /> Success
                                </span>
                              ) : (
                                <span className="text-rose-700 font-medium flex items-center gap-1">
                                  <XCircle className="w-3 h-3 text-rose-500" /> Fail
                                </span>
                              )}
                            </td>
                            <td className="py-1.5 text-slate-400 text-[11px]">
                              {new Date(rec.executedAt).toLocaleTimeString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Endpoint Security Audit Findings */}
              <div className="bg-white border border-slate-200 rounded-lg p-4 shadow-xs">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 text-amber-600" />
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                      Security Audit Findings
                    </h4>
                  </div>
                  <span className="text-xs font-mono text-slate-400">
                    {endpointFindings.length} findings
                  </span>
                </div>

                {endpointFindings.length === 0 ? (
                  <div className="p-3 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-mono flex items-center gap-2">
                    <CheckCircle className="w-4 h-4 text-emerald-600" />
                    <span>No security vulnerabilities reported on this endpoint.</span>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {endpointFindings.map((f) => (
                      <div key={f.id} className="p-2.5 rounded bg-slate-50 border border-slate-200 text-xs">
                        <div className="flex items-center justify-between mb-1">
                          <span className="font-semibold text-slate-900">{f.title}</span>
                          <StatusBadge status={f.severity} size="sm" />
                        </div>
                        <p className="text-slate-500 text-[11px] font-mono leading-relaxed">{f.description}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Endpoint Contract Test Runs */}
              <div className="bg-white border border-slate-200 rounded-lg p-4 shadow-xs">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <Play className="w-4 h-4 text-emerald-600" />
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                      Contract Test Executions
                    </h4>
                  </div>
                  <span className="text-xs font-mono text-slate-400">
                    {endpointTestRuns.length} runs
                  </span>
                </div>

                {endpointTestRuns.length === 0 ? (
                  <div className="p-3 rounded bg-slate-50 border border-slate-200 text-slate-500 text-xs font-mono">
                    No automated contract tests have targeted this endpoint yet.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {endpointTestRuns.map((r) => (
                      <div key={r.id} className="p-2.5 rounded bg-slate-50 border border-slate-200 flex items-center justify-between text-xs font-mono">
                        <div className="flex items-center gap-2 truncate">
                          <StatusBadge status={r.status} size="sm" />
                          <span className="text-slate-800 font-medium truncate">{r.testSuiteName || 'Integration Suite'}</span>
                        </div>
                        <div className="text-slate-500 text-[11px] shrink-0">
                          {r.passedTests}/{r.totalTests} passed {r.durationMs != null ? `(${r.durationMs}ms)` : ''}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Schemas */}
              <div className="space-y-4">
                {/* Request Schema */}
                <div className="bg-white border border-slate-200 rounded-lg p-4 shadow-xs">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-800 uppercase tracking-wider">
                      <Code2 className="w-4 h-4 text-blue-600" />
                      <span>Request Payload Schema</span>
                    </div>
                    {inspectEndpoint.requestSchema && (
                      <button
                        type="button"
                        onClick={() => copyToClipboard(inspectEndpoint.requestSchema!, 'req')}
                        className="text-xs text-slate-500 hover:text-slate-800 flex items-center gap-1 font-mono"
                      >
                        {copiedSchema === 'req' ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                            <span className="text-emerald-600">Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                  <pre className="p-3 rounded bg-slate-50 border border-slate-200 text-slate-800 font-mono text-xs overflow-x-auto max-h-40 leading-relaxed">
                    {inspectEndpoint.requestSchema || '// No request schema required for this operation'}
                  </pre>
                </div>

                {/* Response Schema */}
                <div className="bg-white border border-slate-200 rounded-lg p-4 shadow-xs">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-800 uppercase tracking-wider">
                      <Code2 className="w-4 h-4 text-emerald-600" />
                      <span>Response Schema Contract</span>
                    </div>
                    {inspectEndpoint.responseSchema && (
                      <button
                        type="button"
                        onClick={() => copyToClipboard(inspectEndpoint.responseSchema!, 'res')}
                        className="text-xs text-slate-500 hover:text-slate-800 flex items-center gap-1 font-mono"
                      >
                        {copiedSchema === 'res' ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                            <span className="text-emerald-600">Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                  <pre className="p-3 rounded bg-slate-50 border border-slate-200 text-slate-800 font-mono text-xs overflow-x-auto max-h-40 leading-relaxed">
                    {inspectEndpoint.responseSchema || '// No response schema registered'}
                  </pre>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Register / Edit Endpoint Modal */}
      {isRegisterOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white border border-slate-200 rounded-xl shadow-2xl w-full max-w-xl p-6 relative max-h-[90vh] overflow-y-auto">
            <button
              type="button"
              onClick={() => setIsRegisterOpen(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 p-1 rounded-md hover:bg-slate-100 transition-colors"
              aria-label="Close modal"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-5">
              <div className="w-9 h-9 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-600">
                <Network className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {editingEndpoint ? 'Edit API Endpoint' : 'Register API Endpoint'}
                </h3>
                <p className="text-xs text-slate-500">
                  Configure method, URL path pattern, authentication rules and schemas
                </p>
              </div>
            </div>

            {endpointError && (
              <div className="mb-4 p-3 rounded-md bg-rose-50 border border-rose-200 text-rose-800 text-xs font-mono">
                {endpointError}
              </div>
            )}

            <form onSubmit={handleEndpointSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    HTTP Method <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={endpointForm.httpMethod}
                    onChange={(e) => setEndpointForm({ ...endpointForm, httpMethod: e.target.value })}
                    className="input-field text-xs font-mono cursor-pointer"
                  >
                    {['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'HEAD', 'OPTIONS'].map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Endpoint URL Path <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    placeholder="/api/v1/resource/{id}"
                    value={endpointForm.url}
                    onChange={(e) => setEndpointForm({ ...endpointForm, url: e.target.value })}
                    required
                    className="input-field text-xs font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Operation Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  placeholder="e.g. Get User Profile by ID"
                  value={endpointForm.name}
                  onChange={(e) => setEndpointForm({ ...endpointForm, name: e.target.value })}
                  required
                  className="input-field text-xs"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Operation ID (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. getUserProfile"
                    value={endpointForm.operationId || ''}
                    onChange={(e) => setEndpointForm({ ...endpointForm, operationId: e.target.value })}
                    className="input-field text-xs font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Authentication Scheme
                  </label>
                  <select
                    value={endpointForm.authConfig?.type || 'NONE'}
                    onChange={(e) => setEndpointForm({
                      ...endpointForm,
                      authConfig: { ...endpointForm.authConfig, type: e.target.value as AuthType }
                    })}
                    className="input-field text-xs font-mono cursor-pointer"
                  >
                    <option value="NONE">None (Public)</option>
                    <option value="BEARER">Bearer Token (JWT)</option>
                    <option value="API_KEY">API Key Header</option>
                    <option value="BASIC">Basic Auth</option>
                    <option value="CUSTOM_HEADER">Custom Header</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Description (Optional)
                </label>
                <textarea
                  placeholder="Describe inputs, expected response behavior, or authentication requirements..."
                  value={endpointForm.description || ''}
                  onChange={(e) => setEndpointForm({ ...endpointForm, description: e.target.value })}
                  rows={2}
                  className="input-field text-xs resize-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Request Payload Schema (JSON Schema / Example)
                </label>
                <textarea
                  placeholder="{\n  &quot;type&quot;: &quot;object&quot;,\n  &quot;properties&quot;: {}\n}"
                  value={endpointForm.requestSchema || ''}
                  onChange={(e) => setEndpointForm({ ...endpointForm, requestSchema: e.target.value })}
                  rows={3}
                  className="input-field text-xs font-mono resize-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Response Body Schema (JSON Schema / Example)
                </label>
                <textarea
                  placeholder="{\n  &quot;type&quot;: &quot;object&quot;,\n  &quot;properties&quot;: {}\n}"
                  value={endpointForm.responseSchema || ''}
                  onChange={(e) => setEndpointForm({ ...endpointForm, responseSchema: e.target.value })}
                  rows={3}
                  className="input-field text-xs font-mono resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsRegisterOpen(false)}
                  disabled={endpointLoading}
                  className="btn-secondary text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={endpointLoading}
                  className="btn-primary text-xs"
                >
                  {endpointLoading ? 'Saving...' : editingEndpoint ? 'Save Changes' : 'Register Endpoint'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* OpenAPI Ingestion Workflow Modal */}
      {isOpenApiModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white border border-slate-200 rounded-xl shadow-2xl w-full max-w-2xl p-6 relative max-h-[90vh] flex flex-col overflow-hidden">
            <button
              type="button"
              onClick={() => {
                setIsOpenApiModalOpen(false);
                setPreviewData(null);
              }}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 p-1 rounded-md hover:bg-slate-100 transition-colors"
              aria-label="Close modal"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-4 shrink-0">
              <div className="w-9 h-9 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-600">
                <UploadCloud className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Import OpenAPI Specification</h3>
                <p className="text-xs text-slate-500">Automated endpoint extraction and schema ingestion</p>
              </div>
            </div>

            {!previewData ? (
              <div className="flex-1 overflow-y-auto space-y-4">
                {/* Upload or Paste Mode Switcher */}
                <div className="flex items-center gap-2 p-1 bg-slate-100 rounded-lg border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setImportMode('upload')}
                    className={`flex-1 py-1.5 rounded-md text-xs font-medium transition-all ${
                      importMode === 'upload'
                        ? 'bg-white text-slate-900 font-semibold shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Upload JSON / YAML File
                  </button>
                  <button
                    type="button"
                    onClick={() => setImportMode('paste')}
                    className={`flex-1 py-1.5 rounded-md text-xs font-medium transition-all ${
                      importMode === 'paste'
                        ? 'bg-white text-slate-900 font-semibold shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Paste Raw Spec Document
                  </button>
                </div>

                {importMode === 'upload' ? (
                  <div className="border-2 border-dashed border-slate-200 rounded-lg p-8 text-center bg-slate-50/50 hover:bg-slate-50 transition-colors">
                    <input
                      type="file"
                      id="openapi-file"
                      accept=".json,.yaml,.yml"
                      onChange={(e) => setSpecFile(e.target.files ? e.target.files[0] : null)}
                      className="hidden"
                    />
                    <label htmlFor="openapi-file" className="cursor-pointer block">
                      <FileCode className="w-8 h-8 text-blue-600 mx-auto mb-2" />
                      <p className="text-xs font-semibold text-slate-800">
                        {specFile ? specFile.name : 'Click to select OpenAPI JSON or YAML file'}
                      </p>
                      <p className="text-[11px] text-slate-400 mt-1">Supports OpenAPI 3.0.x and 3.1.x definitions</p>
                    </label>
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Raw OpenAPI Document (JSON or YAML)
                    </label>
                    <textarea
                      placeholder="openapi: 3.0.0&#10;info:&#10;  title: Service API&#10;  version: 1.0.0&#10;paths: ..."
                      value={rawSpec}
                      onChange={(e) => setRawSpec(e.target.value)}
                      rows={8}
                      className="input-field text-xs font-mono resize-none"
                    />
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setIsOpenApiModalOpen(false)}
                    className="btn-secondary text-xs"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleOpenApiPreview}
                    disabled={previewLoading || (importMode === 'upload' && !specFile) || (importMode === 'paste' && !rawSpec.trim())}
                    className="btn-primary text-xs"
                  >
                    {previewLoading ? 'Analyzing Spec...' : 'Preview Specification'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex-1 flex flex-col min-h-0 space-y-4">
                {/* Preview Summary Bar */}
                <div className="p-3.5 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-semibold text-blue-900 block">{previewData.title} v{previewData.version}</span>
                    <span className="text-blue-700 font-mono text-[11px]">
                      {previewData.newEndpointsCount} new endpoints, {previewData.existingEndpointsCount} already exist
                    </span>
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer font-medium text-blue-900 text-xs">
                    <input
                      type="checkbox"
                      checked={overwriteExisting}
                      onChange={(e) => setOverwriteExisting(e.target.checked)}
                      className="rounded border-blue-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span>Overwrite existing</span>
                  </label>
                </div>

                {/* Endpoints Selection List */}
                <div className="flex-1 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100 bg-white">
                  {previewData.endpoints.map((ep) => {
                    const isChecked = selectedKeys.has(ep.key);
                    return (
                      <div
                        key={ep.key}
                        onClick={() => {
                          const next = new Set(selectedKeys);
                          if (isChecked) next.delete(ep.key);
                          else next.add(ep.key);
                          setSelectedKeys(next);
                        }}
                        className={`p-3 flex items-center justify-between gap-3 text-xs cursor-pointer hover:bg-slate-50 transition-colors ${
                          isChecked ? 'bg-blue-50/30' : ''
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => {}} // handled by div
                            className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                          />
                          <MethodBadge method={ep.httpMethod} size="sm" />
                          <div className="truncate">
                            <span className="font-mono text-slate-900 font-semibold">{ep.path}</span>
                            <span className="text-slate-500 text-[11px] block truncate">{ep.name}</span>
                          </div>
                        </div>

                        {ep.alreadyExists && (
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 shrink-0">
                            Exists
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-slate-100 shrink-0">
                  <button
                    type="button"
                    onClick={() => setPreviewData(null)}
                    className="btn-secondary text-xs"
                  >
                    Back to Spec
                  </button>
                  <button
                    type="button"
                    onClick={handleOpenApiImport}
                    disabled={importLoading || selectedKeys.size === 0}
                    className="btn-primary text-xs"
                  >
                    {importLoading ? 'Importing Endpoints...' : `Import ${selectedKeys.size} Endpoints`}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        isOpen={!!deletingEndpointId}
        title="Delete Endpoint"
        description="Are you sure you want to delete this endpoint? Associated health probes and test assertion history will be unlinked."
        confirmText="Delete Endpoint"
        isDestructive={true}
        loading={deleteLoading}
        onConfirm={handleDeleteConfirm}
        onClose={() => setDeletingEndpointId(null)}
      />
    </div>
  );
};

export default EndpointsPage;
