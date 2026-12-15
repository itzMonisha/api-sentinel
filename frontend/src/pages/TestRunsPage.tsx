import React, { useEffect, useState } from 'react';
import {
  PlayCircle,
  Play,
  Plus,
  Trash2,
  CheckCircle2,
  XCircle,
  Layers,
  Server,
  Check,
  X,
  Eye
} from 'lucide-react';
import { ApiClient } from '../services/apiClient';
import {
  Project,
  TestSuite,
  TestCase,
  TestRun,
  TestResult,
  AssertionDefinition,
  AssertionType
} from '../types';
import { EmptyState } from '../components/common/EmptyState';
import { ErrorBanner } from '../components/common/ErrorBanner';
import { CardSkeleton, TableSkeleton } from '../components/common/LoadingSkeleton';
import { MethodBadge } from '../components/common/MethodBadge';
import { StatusBadge } from '../components/common/StatusBadge';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { TestCaseGeneratorPanel } from '../components/testing/TestCaseGeneratorPanel';

export const TestRunsPage: React.FC = () => {
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [activeTab, setActiveTab] = useState<'suites' | 'runs' | 'generator'>('suites');

  // Test Suites state
  const [testSuites, setTestSuites] = useState<TestSuite[]>([]);
  const [selectedSuite, setSelectedSuite] = useState<TestSuite | null>(null);
  const [suiteTestCases, setSuiteTestCases] = useState<TestCase[]>([]);
  const [loadingSuites, setLoadingSuites] = useState(false);
  const [loadingCases, setLoadingCases] = useState(false);

  // Test Runs state
  const [testRuns, setTestRuns] = useState<TestRun[]>([]);
  const [loadingRuns, setLoadingRuns] = useState(false);
  const [executingSuiteId, setExecutingSuiteId] = useState<string | null>(null);

  // Detailed Test Run Inspection
  const [inspectedRun, setInspectedRun] = useState<TestRun | null>(null);
  const [inspectedRunResults, setInspectedRunResults] = useState<TestResult[]>([]);
  const [loadingResults, setLoadingResults] = useState(false);

  // Modals state
  const [isCreateSuiteOpen, setIsCreateSuiteOpen] = useState(false);
  const [suiteName, setSuiteName] = useState('');
  const [suiteDescription, setSuiteDescription] = useState('');
  const [createSuiteLoading, setCreateSuiteLoading] = useState(false);

  const [isCreateCaseOpen, setIsCreateCaseOpen] = useState(false);
  const [caseName, setCaseName] = useState('');
  const [caseMethod, setCaseMethod] = useState('GET');
  const [caseTargetPath, setCaseTargetPath] = useState('');
  const [caseRequestBody, setCaseRequestBody] = useState('');
  const [caseAssertions, setCaseAssertions] = useState<AssertionDefinition[]>([
    { type: 'STATUS_CODE_EQUALS', expected: '200' },
    { type: 'RESPONSE_TIME_BELOW', expected: '2000' }
  ]);
  const [createCaseLoading, setCreateCaseLoading] = useState(false);

  // Confirm delete states
  const [deletingSuiteId, setDeletingSuiteId] = useState<string | null>(null);
  const [deletingCaseId, setDeletingCaseId] = useState<string | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Load projects on mount
  useEffect(() => {
    loadProjects();
  }, []);

  const loadProjects = async () => {
    try {
      setError(null);
      const res = await ApiClient.listProjects('', 0, 100);
      const projs = res.content || [];
      setProjects(projs);
      if (projs.length > 0 && !selectedProjectId) {
        setSelectedProjectId(projs[0].id);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to fetch projects.');
    }
  };

  // When project changes, load suites and runs
  useEffect(() => {
    if (selectedProjectId) {
      loadSuites(selectedProjectId);
    }
  }, [selectedProjectId]);

  const loadSuites = async (projectId: string) => {
    try {
      setLoadingSuites(true);
      setError(null);
      const suites = await ApiClient.listTestSuites(projectId);
      setTestSuites(suites || []);

      if (suites && suites.length > 0) {
        if (!selectedSuite || !suites.some(s => s.id === selectedSuite.id)) {
          setSelectedSuite(suites[0]);
          loadCases(suites[0].id);
          loadRunsForSuite(suites[0].id);
        } else {
          loadCases(selectedSuite.id);
          loadRunsForSuite(selectedSuite.id);
        }
      } else {
        setSelectedSuite(null);
        setSuiteTestCases([]);
        setTestRuns([]);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to fetch test suites.');
    } finally {
      setLoadingSuites(false);
    }
  };

  const loadCases = async (suiteId: string) => {
    try {
      setLoadingCases(true);
      const cases = await ApiClient.getTestCases(suiteId);
      setSuiteTestCases(cases || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to fetch test cases.');
    } finally {
      setLoadingCases(false);
    }
  };

  const loadRunsForSuite = async (suiteId: string) => {
    try {
      setLoadingRuns(true);
      const runs = await ApiClient.getTestRunsBySuite(suiteId);
      setTestRuns((runs || []).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to fetch test runs.');
    } finally {
      setLoadingRuns(false);
    }
  };

  const handleSelectSuite = (suite: TestSuite) => {
    setSelectedSuite(suite);
    loadCases(suite.id);
    loadRunsForSuite(suite.id);
  };

  // Create Test Suite
  const handleCreateSuite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProjectId || !suiteName.trim()) return;

    try {
      setCreateSuiteLoading(true);
      setError(null);
      const newSuite = await ApiClient.createTestSuite(selectedProjectId, {
        name: suiteName.trim(),
        description: suiteDescription.trim() || undefined,
      });
      setIsCreateSuiteOpen(false);
      setSuiteName('');
      setSuiteDescription('');
      setSuccessMessage(`Test suite "${newSuite.name}" created successfully.`);
      setTimeout(() => setSuccessMessage(null), 4000);
      await loadSuites(selectedProjectId);
      setSelectedSuite(newSuite);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create test suite.');
    } finally {
      setCreateSuiteLoading(false);
    }
  };

  // Delete Test Suite
  const handleDeleteSuiteConfirm = async () => {
    if (!deletingSuiteId) return;
    try {
      setDeleteLoading(true);
      await ApiClient.deleteTestSuite(deletingSuiteId);
      setSuccessMessage('Test suite deleted successfully.');
      setTimeout(() => setSuccessMessage(null), 3000);
      setDeletingSuiteId(null);
      await loadSuites(selectedProjectId);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to delete test suite.');
    } finally {
      setDeleteLoading(false);
    }
  };

  // Add Test Case
  const handleCreateCase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSuite || !caseName.trim() || !caseTargetPath.trim()) return;

    try {
      setCreateCaseLoading(true);
      setError(null);
      await ApiClient.createTestCase(selectedSuite.id, {
        name: caseName.trim(),
        httpMethod: caseMethod,
        targetPath: caseTargetPath.trim(),
        requestBody: caseRequestBody.trim() || undefined,
        assertions: caseAssertions,
        executionOrder: suiteTestCases.length + 1,
      });

      setIsCreateCaseOpen(false);
      setCaseName('');
      setCaseTargetPath('');
      setCaseRequestBody('');
      setCaseAssertions([
        { type: 'STATUS_CODE_EQUALS', expected: '200' },
        { type: 'RESPONSE_TIME_BELOW', expected: '2000' }
      ]);
      setSuccessMessage('Test step added to suite.');
      setTimeout(() => setSuccessMessage(null), 3000);
      await loadCases(selectedSuite.id);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to add test step.');
    } finally {
      setCreateCaseLoading(false);
    }
  };

  // Delete Test Case
  const handleDeleteCaseConfirm = async () => {
    if (!deletingCaseId) return;
    try {
      setDeleteLoading(true);
      await ApiClient.deleteTestCase(deletingCaseId);
      setDeletingCaseId(null);
      if (selectedSuite) {
        await loadCases(selectedSuite.id);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to delete test case.');
    } finally {
      setDeleteLoading(false);
    }
  };

  // Trigger real Test Suite Execution
  const handleExecuteSuite = async (suiteId: string) => {
    try {
      setExecutingSuiteId(suiteId);
      setError(null);
      const run = await ApiClient.triggerTestRun(suiteId);
      setSuccessMessage(`Test Run #${run.id.slice(0, 8)} finished: ${run.passedTests}/${run.totalTests} passed (${run.status})!`);
      setTimeout(() => setSuccessMessage(null), 5000);
      await loadRunsForSuite(suiteId);
      setActiveTab('runs');
      handleInspectRun(run);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to execute test suite.');
    } finally {
      setExecutingSuiteId(null);
    }
  };

  // Inspect Run Results
  const handleInspectRun = async (run: TestRun) => {
    setInspectedRun(run);
    try {
      setLoadingResults(true);
      const results = await ApiClient.getTestRunResults(run.id);
      setInspectedRunResults(results || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to fetch test run step details.');
    } finally {
      setLoadingResults(false);
    }
  };

  // Add Assertion row
  const addAssertionRow = () => {
    setCaseAssertions([
      ...caseAssertions,
      { type: 'STATUS_CODE_EQUALS', expected: '200' }
    ]);
  };

  const removeAssertionRow = (idx: number) => {
    setCaseAssertions(caseAssertions.filter((_, i) => i !== idx));
  };

  const updateAssertionRow = (idx: number, field: keyof AssertionDefinition, val: string) => {
    const updated = [...caseAssertions];
    updated[idx] = { ...updated[idx], [field]: val };
    setCaseAssertions(updated);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header and Project Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h2 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            Test Suites & Execution Runs
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Automated contract assertion workflows, latency limits, and regression test history.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {/* Project selector */}
          <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-md px-2.5 py-1.5 shadow-xs text-xs">
            <Server className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-slate-500 font-medium">Workspace:</span>
            <select
              value={selectedProjectId}
              onChange={e => setSelectedProjectId(e.target.value)}
              aria-label="Select Project for Test Suites"
              className="bg-transparent text-xs font-medium text-slate-800 outline-none cursor-pointer"
            >
              {projects.length === 0 ? (
                <option value="">No Projects Available</option>
              ) : (
                projects.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))
              )}
            </select>
          </div>

          {/* Create Suite Button */}
          <button
            type="button"
            onClick={() => setIsCreateSuiteOpen(true)}
            disabled={!selectedProjectId}
            className="btn-primary text-xs disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create Suite</span>
          </button>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => selectedProjectId && loadSuites(selectedProjectId)} />}

      {successMessage && (
        <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-mono flex items-center gap-2 shadow-xs">
          <Check className="w-4 h-4 text-emerald-600" />
          <span>{successMessage}</span>
        </div>
      )}

      {/* Segmented Tabs */}
      <div className="flex border-b border-slate-200">
        <button
          type="button"
          onClick={() => setActiveTab('suites')}
          className={`px-4 py-2 text-xs font-medium transition-all border-b-2 ${
            activeTab === 'suites'
              ? 'border-blue-600 text-blue-700 font-semibold bg-blue-50/50'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          Test Suites Catalog ({testSuites.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('runs')}
          className={`px-4 py-2 text-xs font-medium transition-all border-b-2 ${
            activeTab === 'runs'
              ? 'border-blue-600 text-blue-700 font-semibold bg-blue-50/50'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          Historical Runs ({testRuns.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('generator')}
          className={`px-4 py-2 text-xs font-medium transition-all border-b-2 ${
            activeTab === 'generator'
              ? 'border-blue-600 text-blue-700 font-semibold bg-blue-50/50'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          AI Test Generator
        </button>
      </div>

      {/* TAB 1: TEST SUITES & TEST CASES */}
      {activeTab === 'suites' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Suites List (Left Column) */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Configured Suites
            </h3>

            {loadingSuites ? (
              <CardSkeleton />
            ) : testSuites.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-lg p-6 text-center text-xs text-slate-500 font-mono shadow-xs">
                No test suites configured in this workspace. Click "Create Suite" to begin.
              </div>
            ) : (
              <div className="space-y-2">
                {testSuites.map(suite => {
                  const isSelected = selectedSuite?.id === suite.id;
                  const isExecuting = executingSuiteId === suite.id;
                  return (
                    <div
                      key={suite.id}
                      onClick={() => handleSelectSuite(suite)}
                      className={`bg-white border rounded-lg p-4 cursor-pointer transition-all shadow-xs ${
                        isSelected
                          ? 'border-blue-500 ring-1 ring-blue-500/20 bg-blue-50/20'
                          : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2 mb-2">
                        <div className="truncate min-w-0">
                          <h4 className="text-sm font-semibold text-slate-900 truncate">{suite.name}</h4>
                          {suite.description && (
                            <p className="text-xs text-slate-500 line-clamp-1 mt-0.5">{suite.description}</p>
                          )}
                        </div>
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-700 font-semibold shrink-0">
                          {suite.caseCount || 0} cases
                        </span>
                      </div>

                      <div className="flex items-center justify-between pt-2.5 border-t border-slate-100 text-xs font-mono">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleExecuteSuite(suite.id);
                          }}
                          disabled={isExecuting}
                          className="btn-primary py-1 px-2.5 text-xs"
                        >
                          <Play className={`w-3 h-3 ${isExecuting ? 'animate-spin' : ''}`} />
                          <span>{isExecuting ? 'Running...' : 'Run Suite'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDeletingSuiteId(suite.id);
                          }}
                          className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                          title="Delete Suite"
                          aria-label="Delete suite"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Test Cases in Selected Suite (Right 2 Columns) */}
          <div className="lg:col-span-2 space-y-4">
            {selectedSuite ? (
              <div className="bg-white border border-slate-200 rounded-lg p-5 shadow-xs space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-bold text-slate-900">{selectedSuite.name}</h3>
                      <span className="text-xs px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 font-mono font-medium">
                        Active Suite
                      </span>
                    </div>
                    {selectedSuite.description && (
                      <p className="text-xs text-slate-500 mt-1">{selectedSuite.description}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setIsCreateCaseOpen(true)}
                      className="btn-secondary text-xs"
                    >
                      <Plus className="w-3.5 h-3.5 text-blue-600" />
                      <span>Add Step</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExecuteSuite(selectedSuite.id)}
                      disabled={executingSuiteId === selectedSuite.id || suiteTestCases.length === 0}
                      className="btn-primary text-xs"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>{executingSuiteId === selectedSuite.id ? 'Executing...' : 'Execute Suite'}</span>
                    </button>
                  </div>
                </div>

                {/* Test Cases List */}
                {loadingCases ? (
                  <TableSkeleton rows={3} cols={3} />
                ) : suiteTestCases.length === 0 ? (
                  <div className="p-8 text-center border border-dashed border-slate-200 rounded-lg bg-slate-50/60">
                    <Layers className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                    <p className="text-xs text-slate-800 font-semibold">No test steps configured in this suite</p>
                    <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                      Click "Add Step" to configure HTTP assertions, status codes, and latency budgets.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {suiteTestCases.map((tc, index) => (
                      <div
                        key={tc.id}
                        className="p-4 rounded-lg bg-slate-50/60 border border-slate-200 space-y-2.5 hover:border-slate-300 transition-all"
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2.5">
                            <span className="w-5 h-5 rounded-full bg-blue-100 text-blue-700 font-mono text-[11px] flex items-center justify-center font-bold">
                              {index + 1}
                            </span>
                            <MethodBadge method={tc.httpMethod} size="sm" />
                            <span className="text-xs font-bold text-slate-900">{tc.name}</span>
                          </div>

                          <button
                            type="button"
                            onClick={() => setDeletingCaseId(tc.id)}
                            className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                            title="Delete Step"
                            aria-label="Delete step"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="text-xs font-mono text-slate-800 bg-white p-2 rounded border border-slate-200 truncate">
                          {tc.targetPath}
                        </div>

                        {/* Assertions */}
                        {tc.assertions && tc.assertions.length > 0 && (
                          <div className="pt-2 border-t border-slate-200">
                            <span className="text-[10px] font-mono uppercase text-slate-500 block mb-1.5 font-semibold">
                              Assertions ({tc.assertions.length}):
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                              {tc.assertions.map((a, i) => (
                                <span
                                  key={i}
                                  className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 font-medium"
                                >
                                  {a.type} {a.property ? `[${a.property}]` : ''} = {a.expected}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="bg-white border border-slate-200 rounded-lg p-10 text-center text-xs text-slate-500 font-mono shadow-xs">
                Select a test suite from the left column or create a new suite to inspect its steps.
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: HISTORICAL TEST RUNS & RESULTS */}
      {activeTab === 'runs' && (
        <div className="space-y-4">
          {loadingRuns ? (
            <TableSkeleton rows={5} cols={5} />
          ) : testRuns.length === 0 ? (
            <EmptyState
              icon={PlayCircle}
              title="No Test Runs Executed"
              description="Execute a test suite to view step assertion breakdowns, response durations, and pass/fail metrics."
            />
          ) : (
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs font-mono">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider text-[11px]">
                    <tr>
                      <th className="p-3.5 font-semibold">Status</th>
                      <th className="p-3.5 font-semibold">Test Suite</th>
                      <th className="p-3.5 font-semibold">Pass / Fail Steps</th>
                      <th className="p-3.5 font-semibold">Duration</th>
                      <th className="p-3.5 font-semibold">Executed At</th>
                      <th className="p-3.5 text-right font-semibold">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {testRuns.map(run => (
                      <tr key={run.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="p-3.5">
                            <StatusBadge status={run.status} size="sm" />
                          </td>
                          <td className="p-3.5 text-slate-900 font-semibold">
                            {run.testSuiteName || 'Integration Test Suite'}
                          </td>
                          <td className="p-3.5 text-slate-700">
                            <span className="text-emerald-700 font-bold">{run.passedTests} passed</span> /{' '}
                            <span className={run.failedTests > 0 ? 'text-rose-700 font-bold' : 'text-slate-400'}>
                              {run.failedTests} failed
                            </span>{' '}
                            ({run.totalTests} total)
                          </td>
                          <td className="p-3.5 text-blue-600 font-semibold">
                            {run.durationMs != null ? `${run.durationMs}ms` : '—'}
                          </td>
                          <td className="p-3.5 text-slate-500 text-[11px]">
                            {new Date(run.createdAt).toLocaleString()}
                          </td>
                          <td className="p-3.5 text-right">
                            <button
                              type="button"
                              onClick={() => handleInspectRun(run)}
                              className="btn-secondary py-1 px-2.5 text-xs font-mono"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Inspect Run</span>
                            </button>
                          </td>
                        </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {activeTab === 'generator' && (
        <TestCaseGeneratorPanel project={projects.find(project => project.id === selectedProjectId)} />
      )}

      {/* DRAWER: DETAILED TEST RUN STEP RESULTS */}
      {inspectedRun && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-xs animate-fadeIn">
          <div className="bg-white border-l border-slate-200 w-full max-w-2xl h-full p-6 flex flex-col justify-between overflow-y-auto shadow-2xl relative animate-slideInRight">
            <div>
              <div className="flex items-center justify-between pb-4 border-b border-slate-200 mb-5">
                <div>
                  <h3 className="text-base font-bold text-slate-900 font-mono flex items-center gap-2">
                    Test Run Results #{inspectedRun.id.slice(0, 8)}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Suite: {inspectedRun.testSuiteName} · Executed: {new Date(inspectedRun.createdAt).toLocaleString()}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectedRun(null)}
                  className="text-slate-400 hover:text-slate-600 p-1 rounded-md hover:bg-slate-100 transition-colors"
                  aria-label="Close run inspection drawer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Status Banner */}
              <div
                className={`p-4 rounded-lg border mb-5 flex items-center justify-between ${
                  inspectedRun.status === 'PASSED'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}
              >
                <div className="flex items-center gap-3">
                  {inspectedRun.status === 'PASSED' ? (
                    <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
                  ) : (
                    <XCircle className="w-6 h-6 text-rose-600 shrink-0" />
                  )}
                  <div>
                    <span className="font-bold font-mono text-sm block">
                      Execution {inspectedRun.status}
                    </span>
                    <span className="text-xs text-slate-600">
                      {inspectedRun.passedTests} passed of {inspectedRun.totalTests} total test steps
                    </span>
                  </div>
                </div>
                {inspectedRun.durationMs != null && (
                  <span className="text-xs font-mono font-bold text-blue-700 bg-white px-2.5 py-1 rounded border border-slate-200">
                    {inspectedRun.durationMs}ms duration
                  </span>
                )}
              </div>

              {/* Step Results */}
              <div className="space-y-4">
                <h4 className="text-xs font-mono uppercase text-slate-500 font-semibold tracking-wider">
                  Individual Step Results ({inspectedRunResults.length})
                </h4>

                {loadingResults ? (
                  <TableSkeleton rows={3} cols={2} />
                ) : inspectedRunResults.length === 0 ? (
                  <div className="p-4 text-center text-xs text-slate-500 font-mono border border-dashed border-slate-200 rounded bg-slate-50/60">
                    No granular results recorded for this execution.
                  </div>
                ) : (
                  inspectedRunResults.map((result, idx) => (
                    <div
                      key={result.id}
                      className="p-4 rounded-lg bg-slate-50/60 border border-slate-200 space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="w-5 h-5 rounded-full bg-slate-200 text-slate-700 text-[11px] font-mono flex items-center justify-center font-bold">
                            {idx + 1}
                          </span>
                          <span className="text-xs font-bold text-slate-900 font-mono">
                            {result.testCaseName}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-xs font-mono">
                          {result.httpStatusCode && (
                            <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700 font-semibold">
                              HTTP {result.httpStatusCode}
                            </span>
                          )}
                          <span className="text-blue-600 font-semibold">{result.responseTimeMs}ms</span>
                          <StatusBadge status={result.status} size="sm" />
                        </div>
                      </div>

                      {result.errorMessage && (
                        <div className="p-2.5 rounded bg-rose-50 border border-rose-200 text-rose-800 text-xs font-mono">
                          {result.errorMessage}
                        </div>
                      )}

                      {/* Assertion Details Table */}
                      {result.assertionResults && result.assertionResults.length > 0 && (
                        <div className="pt-2 border-t border-slate-200">
                          <span className="text-[10px] font-mono uppercase text-slate-500 font-semibold block mb-1">
                            Assertion Evaluations:
                          </span>
                          <div className="space-y-1">
                            {result.assertionResults.map((ar, i) => (
                              <div
                                key={i}
                                className="flex items-center justify-between p-2 rounded bg-white border border-slate-200 text-xs font-mono"
                              >
                                <div className="flex items-center gap-2">
                                  {ar.passed ? (
                                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                                  ) : (
                                    <X className="w-3.5 h-3.5 text-rose-600" />
                                  )}
                                  <span className="text-slate-800 font-medium">{ar.type}</span>
                                  {ar.property && <span className="text-slate-500">[{ar.property}]</span>}
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  Expected: <span className="text-slate-900 font-semibold">{ar.expected}</span>
                                  {ar.actual !== undefined && (
                                    <span> | Actual: <span className="text-slate-900 font-semibold">{ar.actual}</span></span>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="pt-4 border-t border-slate-200 mt-6">
              <button
                type="button"
                onClick={() => setInspectedRun(null)}
                className="btn-secondary w-full text-xs"
              >
                Close Inspector
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CREATE SUITE MODAL */}
      {isCreateSuiteOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white border border-slate-200 rounded-xl shadow-2xl w-full max-w-md p-6 relative">
            <button
              type="button"
              onClick={() => setIsCreateSuiteOpen(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 p-1 rounded-md hover:bg-slate-100 transition-colors"
              aria-label="Close modal"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-5">
              <div className="w-9 h-9 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-600">
                <PlayCircle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Create Test Suite</h3>
                <p className="text-xs text-slate-500">Group integration scenarios and assertion flows</p>
              </div>
            </div>

            <form onSubmit={handleCreateSuite} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Suite Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  placeholder="e.g. User Auth & Token Refresh Flow"
                  value={suiteName}
                  onChange={e => setSuiteName(e.target.value)}
                  required
                  className="input-field text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Description (Optional)
                </label>
                <textarea
                  placeholder="Describe contract invariants, assertions, and dependencies..."
                  value={suiteDescription}
                  onChange={e => setSuiteDescription(e.target.value)}
                  rows={3}
                  className="input-field text-xs resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsCreateSuiteOpen(false)}
                  disabled={createSuiteLoading}
                  className="btn-secondary text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createSuiteLoading}
                  className="btn-primary text-xs"
                >
                  {createSuiteLoading ? 'Creating Suite...' : 'Create Suite'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CREATE STEP MODAL */}
      {isCreateCaseOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white border border-slate-200 rounded-xl shadow-2xl w-full max-w-lg p-6 relative max-h-[90vh] overflow-y-auto">
            <button
              type="button"
              onClick={() => setIsCreateCaseOpen(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 p-1 rounded-md hover:bg-slate-100 transition-colors"
              aria-label="Close modal"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-5">
              <div className="w-9 h-9 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-600">
                <Plus className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Add Test Step</h3>
                <p className="text-xs text-slate-500">Suite: {selectedSuite?.name}</p>
              </div>
            </div>

            <form onSubmit={handleCreateCase} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Step Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  placeholder="e.g. Verify Login Returns 200 OK & JWT Token"
                  value={caseName}
                  onChange={e => setCaseName(e.target.value)}
                  required
                  className="input-field text-xs"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    HTTP Method
                  </label>
                  <select
                    value={caseMethod}
                    onChange={e => setCaseMethod(e.target.value)}
                    className="input-field text-xs font-mono cursor-pointer"
                  >
                    {['GET', 'POST', 'PUT', 'DELETE', 'PATCH'].map(m => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Target Path <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    placeholder="/api/v1/auth/login"
                    value={caseTargetPath}
                    onChange={e => setCaseTargetPath(e.target.value)}
                    required
                    className="input-field text-xs font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Request Body JSON (Optional)
                </label>
                <textarea
                  placeholder="{\n  &quot;email&quot;: &quot;user@example.com&quot;,\n  &quot;password&quot;: &quot;secret&quot;\n}"
                  value={caseRequestBody}
                  onChange={e => setCaseRequestBody(e.target.value)}
                  rows={3}
                  className="input-field text-xs font-mono resize-none"
                />
              </div>

              {/* Dynamic Assertions Builder */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-xs font-medium text-slate-700">
                    Response Assertions
                  </label>
                  <button
                    type="button"
                    onClick={addAssertionRow}
                    className="text-xs text-blue-600 hover:text-blue-800 font-medium flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Add Assertion</span>
                  </button>
                </div>

                <div className="space-y-2">
                  {caseAssertions.map((a, i) => (
                    <div key={i} className="flex items-center gap-2 p-2 rounded bg-slate-50 border border-slate-200">
                      <select
                        value={a.type}
                        onChange={e => updateAssertionRow(i, 'type', e.target.value as AssertionType)}
                        className="input-field text-xs font-mono py-1 px-1.5 flex-1 cursor-pointer"
                      >
                        <option value="STATUS_CODE_EQUALS">STATUS_CODE_EQUALS</option>
                        <option value="RESPONSE_TIME_BELOW">RESPONSE_TIME_BELOW (ms)</option>
                        <option value="HEADER_EXISTS">HEADER_EXISTS</option>
                        <option value="CONTENT_TYPE_MATCHES">CONTENT_TYPE_MATCHES</option>
                        <option value="JSON_FIELD_EXISTS">JSON_FIELD_EXISTS</option>
                        <option value="JSON_FIELD_EQUALS">JSON_FIELD_EQUALS</option>
                        <option value="OPENAPI_SCHEMA_MATCH">OPENAPI_SCHEMA_MATCH</option>
                      </select>

                      {(a.type === 'HEADER_EXISTS' || a.type === 'JSON_FIELD_EXISTS' || a.type === 'JSON_FIELD_EQUALS') && (
                        <input
                          type="text"
                          placeholder="Property/Field"
                          value={a.property || ''}
                          onChange={e => updateAssertionRow(i, 'property', e.target.value)}
                          className="input-field text-xs font-mono py-1 px-2 w-28"
                        />
                      )}

                      <input
                        type="text"
                        placeholder="Expected Value"
                        value={a.expected || ''}
                        onChange={e => updateAssertionRow(i, 'expected', e.target.value)}
                        className="input-field text-xs font-mono py-1 px-2 w-32"
                      />

                      {caseAssertions.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeAssertionRow(i)}
                          className="p-1 rounded text-slate-400 hover:text-rose-600 transition-colors"
                          aria-label="Remove assertion"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsCreateCaseOpen(false)}
                  disabled={createCaseLoading}
                  className="btn-secondary text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createCaseLoading}
                  className="btn-primary text-xs"
                >
                  {createCaseLoading ? 'Adding Step...' : 'Add Step to Suite'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CONFIRM DELETE SUITE */}
      <ConfirmDialog
        isOpen={!!deletingSuiteId}
        title="Delete Test Suite"
        description="Are you sure you want to delete this test suite? All configured test steps and historical execution records for this suite will be permanently removed."
        confirmText="Delete Suite"
        isDestructive={true}
        loading={deleteLoading}
        onConfirm={handleDeleteSuiteConfirm}
        onClose={() => setDeletingSuiteId(null)}
      />

      {/* CONFIRM DELETE CASE */}
      <ConfirmDialog
        isOpen={!!deletingCaseId}
        title="Delete Test Step"
        description="Are you sure you want to delete this test step from the suite?"
        confirmText="Delete Step"
        isDestructive={true}
        loading={deleteLoading}
        onConfirm={handleDeleteCaseConfirm}
        onClose={() => setDeletingCaseId(null)}
      />
    </div>
  );
};

export default TestRunsPage;
