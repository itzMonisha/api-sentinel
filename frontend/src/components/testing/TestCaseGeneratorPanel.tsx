import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Download, Play, ShieldCheck, Sparkles } from 'lucide-react';
import { ApiClient } from '../../services/apiClient';
import {
  ApiEndpoint,
  GeneratedTestCategory,
  GeneratedTestRun,
  GeneratedTestSuite,
  Project,
} from '../../types';

const CATEGORIES: GeneratedTestCategory[] = ['POSITIVE', 'NEGATIVE', 'AUTH', 'BOUNDARY', 'CONTRACT'];

const categoryStyles: Record<GeneratedTestCategory, string> = {
  POSITIVE: 'bg-emerald-50 border-emerald-200 text-emerald-800',
  NEGATIVE: 'bg-rose-50 border-rose-200 text-rose-800',
  AUTH: 'bg-violet-50 border-violet-200 text-violet-800',
  BOUNDARY: 'bg-amber-50 border-amber-200 text-amber-800',
  CONTRACT: 'bg-blue-50 border-blue-200 text-blue-800',
};

interface TestCaseGeneratorPanelProps {
  project: Project | undefined;
}

export const TestCaseGeneratorPanel: React.FC<TestCaseGeneratorPanelProps> = ({ project }) => {
  const [endpoints, setEndpoints] = useState<ApiEndpoint[]>([]);
  const [savedSuites, setSavedSuites] = useState<GeneratedTestSuite[]>([]);
  const [selectedEndpointId, setSelectedEndpointId] = useState('');
  const [selectedSuiteId, setSelectedSuiteId] = useState('');
  const [suite, setSuite] = useState<GeneratedTestSuite | null>(null);
  const [selectedCategories, setSelectedCategories] = useState<GeneratedTestCategory[]>(CATEGORIES);
  const [visibleCategory, setVisibleCategory] = useState<GeneratedTestCategory | 'ALL'>('ALL');
  const [openapiSnippet, setOpenapiSnippet] = useState('');
  const [run, setRun] = useState<GeneratedTestRun | null>(null);
  const [loading, setLoading] = useState(false);
  const [running, setRunning] = useState(false);
  const [copiedCase, setCopiedCase] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setEndpoints([]);
    setSavedSuites([]);
    setSelectedEndpointId('');
    setSelectedSuiteId('');
    setSuite(null);
    setRun(null);
    setError(null);
    if (!project?.id) return () => { active = false; };

    Promise.all([
      ApiClient.listEndpoints(project.id, undefined, undefined, 0, 100),
      ApiClient.listGeneratedTestSuites(project.id),
    ])
      .then(([endpointPage, generatedSuites]) => {
        if (!active) return;
        const items = endpointPage.content || [];
        setEndpoints(items);
        setSelectedEndpointId(items[0]?.id || '');
        setSavedSuites(generatedSuites || []);
      })
      .catch((requestError: unknown) => {
        if (active) setError(requestError instanceof Error ? requestError.message : 'Failed to load endpoints.');
      });

    return () => { active = false; };
  }, [project?.id]);

  const filteredCases = useMemo(
    () => (suite?.testCases || []).filter(testCase =>
      visibleCategory === 'ALL' || testCase.category === visibleCategory
    ),
    [suite, visibleCategory]
  );

  const generate = async () => {
    if (!project?.id || !selectedEndpointId || selectedCategories.length === 0) return;
    try {
      setLoading(true);
      setError(null);
      setRun(null);
      const generated = await ApiClient.generateTestSuite(project.id, selectedEndpointId, {
        categories: selectedCategories,
        maxCases: 10,
        openapiSnippet: openapiSnippet.trim() || undefined,
      });
      setSuite(generated);
      setSelectedSuiteId(generated.id);
      setSavedSuites(current => [generated, ...current.filter(item => item.id !== generated.id)]);
    } catch (requestError: unknown) {
      setError(requestError instanceof Error ? requestError.message : 'Failed to generate test cases.');
    } finally {
      setLoading(false);
    }
  };

  const selectSavedSuite = (suiteId: string) => {
    setSelectedSuiteId(suiteId);
    setSuite(savedSuites.find(item => item.id === suiteId) || null);
    setRun(null);
  };

  const runViaMcp = async () => {
    if (!project?.id || !suite) return;
    try {
      setRunning(true);
      setError(null);
      const result = await ApiClient.runGeneratedTestSuite(project.id, suite.id, {
        maxCases: 5,
        dryRun: false,
      });
      setRun(result);
    } catch (requestError: unknown) {
      setError(requestError instanceof Error ? requestError.message : 'MCP test execution failed.');
    } finally {
      setRunning(false);
    }
  };

  const copyToClipboard = async (value: string, key: string) => {
    try {
      if (!navigator.clipboard) throw new Error('Clipboard access is unavailable in this browser.');
      await navigator.clipboard.writeText(value);
      setCopiedCase(key);
      window.setTimeout(() => setCopiedCase(current => current === key ? null : current), 1800);
    } catch (copyError: unknown) {
      setError(copyError instanceof Error ? copyError.message : 'Could not copy to clipboard.');
    }
  };

  const exportSuite = () => {
    if (!suite) return;
    const blob = new Blob(
      [JSON.stringify({ ...suite, testCases: filteredCases }, null, 2)],
      { type: 'application/json' }
    );
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `api-test-suite-${suite.id}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  if (!project) {
    return <div className="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">Select a project to generate API tests.</div>;
  }

  return (
    <div className="space-y-5">
      {error && (
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs">
        <div className="mb-4 flex items-start gap-3">
          <div className="rounded-lg bg-blue-50 p-2 text-blue-700"><Sparkles className="h-5 w-5" /></div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">Generate API test cases</h3>
            <p className="mt-1 text-xs text-slate-500">Build schema-driven cases. Mutating requests and high-impact edge cases remain manual-only.</p>
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <label className="space-y-1.5 text-xs font-medium text-slate-600">
            Registered endpoint
            <select
              aria-label="Registered endpoint"
              value={selectedEndpointId}
              onChange={event => setSelectedEndpointId(event.target.value)}
              disabled={endpoints.length === 0}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800"
            >
              {endpoints.length === 0 ? <option value="">No endpoints in this project</option> : endpoints.map(endpoint => (
                <option key={endpoint.id} value={endpoint.id}>{endpoint.httpMethod} {endpoint.name} · {endpoint.url}</option>
              ))}
            </select>
          </label>

          <label className="space-y-1.5 text-xs font-medium text-slate-600">
            Saved generated suite
            <select
              aria-label="Saved generated suite"
              value={selectedSuiteId}
              onChange={event => selectSavedSuite(event.target.value)}
              disabled={savedSuites.length === 0}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800"
            >
              <option value="">Select a saved suite</option>
              {savedSuites.map(item => <option key={item.id} value={item.id}>{item.title} · {item.caseCount} cases</option>)}
            </select>
          </label>
        </div>

        <fieldset className="mt-4">
          <legend className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Categories to generate</legend>
          <div className="flex flex-wrap gap-2">
            {CATEGORIES.map(category => (
              <label key={category} className={`flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[11px] font-semibold ${categoryStyles[category]}`}>
                <input
                  type="checkbox"
                  checked={selectedCategories.includes(category)}
                  onChange={event => setSelectedCategories(current => event.target.checked
                    ? [...current, category]
                    : current.filter(item => item !== category))}
                />
                {category}
              </label>
            ))}
          </div>
        </fieldset>

        <label className="mt-4 block space-y-1.5 text-xs font-medium text-slate-600">
          Optional OpenAPI snippet (JSON or YAML)
          <textarea
            value={openapiSnippet}
            onChange={event => setOpenapiSnippet(event.target.value)}
            maxLength={65536}
            rows={4}
            placeholder="Paste an OpenAPI document or operation fragment"
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-800"
          />
        </label>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button type="button" onClick={generate} disabled={loading || !selectedEndpointId || selectedCategories.length === 0} className="btn-primary text-xs disabled:opacity-50">
            <Sparkles className="h-3.5 w-3.5" />
            {loading ? 'Generating…' : 'Generate suite'}
          </button>
          {suite && (
            <button type="button" onClick={runViaMcp} disabled={running} className="btn-secondary text-xs disabled:opacity-50">
              <Play className="h-3.5 w-3.5" />
              {running ? 'Running…' : 'Run via MCP (max 5)'}
            </button>
          )}
          {suite && (
            <button type="button" onClick={exportSuite} className="btn-secondary text-xs">
              <Download className="h-3.5 w-3.5" /> Export filtered JSON
            </button>
          )}
          {suite && (
            <button type="button" onClick={() => copyToClipboard(JSON.stringify({ ...suite, testCases: filteredCases }, null, 2), 'suite')} className="btn-secondary text-xs">
              {copiedCase === 'suite' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedCase === 'suite' ? 'Copied' : 'Copy filtered JSON'}
            </button>
          )}
        </div>
      </section>

      {suite && (
        <section className="space-y-4 rounded-lg border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">{suite.title}</h3>
              <p className="mt-1 text-xs text-slate-500">{suite.caseCount} saved cases · {suite.status} · {suite.generationStrategy}</p>
            </div>
            <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
              Filter category
              <select value={visibleCategory} onChange={event => setVisibleCategory(event.target.value as GeneratedTestCategory | 'ALL')} className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5">
                <option value="ALL">All categories</option>
                {CATEGORIES.map(category => <option key={category} value={category}>{category}</option>)}
              </select>
            </label>
          </div>

          {run && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4" aria-live="polite">
              <div className="mb-3 flex items-center gap-2 text-xs font-semibold text-slate-700">
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
                MCP run · {run.passed} passed · {run.failed} failed · {run.skipped} skipped
                {run.dry_run && <span>(dry run)</span>}
              </div>
              <div className="space-y-2">
                {run.results.map((result, index) => (
                  <div key={result.test_case_id || `${result.name}-${index}`} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs">
                    <span className="font-medium text-slate-800">{result.http_method} {result.name}</span>
                    <span className={`font-semibold ${result.status === 'PASSED' ? 'text-emerald-700' : result.status === 'SKIPPED' ? 'text-amber-700' : 'text-rose-700'}`}>
                      {result.status}{result.http_status_code ? ` · HTTP ${result.http_status_code}` : ''}
                    </span>
                    {result.failure_reason && <span className="basis-full text-slate-500">{result.failure_reason}</span>}
                  </div>
                ))}
              </div>
            </div>
          )}

          {filteredCases.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">No cases match this category filter.</p>
          ) : (
            <div className="space-y-3">
              {filteredCases.map(testCase => (
                <article key={testCase.case_id} className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/60 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`rounded border px-2 py-0.5 text-[10px] font-bold ${categoryStyles[testCase.category]}`}>{testCase.category}</span>
                      <span className="text-xs font-bold text-slate-900">{testCase.http_method} {testCase.name}</span>
                      <span className={`rounded px-2 py-0.5 text-[10px] font-semibold ${testCase.safe_to_execute ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                        {testCase.safe_to_execute ? 'MCP-safe' : 'Manual review'}
                      </span>
                    </div>
                    <button type="button" onClick={() => copyToClipboard(testCase.curl_command, testCase.case_id)} className="btn-secondary py-1 text-[10px]">
                      {copiedCase === testCase.case_id ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                      {copiedCase === testCase.case_id ? 'Copied' : 'Copy curl'}
                    </button>
                  </div>
                  <code className="block overflow-x-auto rounded border border-slate-200 bg-white px-3 py-2 text-[11px] text-slate-700">{testCase.target_path}</code>
                  <p className="text-xs text-slate-600">{testCase.rationale}</p>
                  {!testCase.safe_to_execute && testCase.manual_review_reason && (
                    <p className="text-[11px] font-medium text-amber-800">{testCase.manual_review_reason}</p>
                  )}
                  <details className="rounded border border-slate-200 bg-white">
                    <summary className="cursor-pointer px-3 py-2 text-[11px] font-semibold text-slate-600">View pytest assertion example</summary>
                    <div className="flex justify-end border-t border-slate-100 px-2 py-1">
                      <button type="button" onClick={() => copyToClipboard(testCase.pytest_assertions, `${testCase.case_id}-pytest`)} className="btn-secondary py-1 text-[10px]">
                        {copiedCase === `${testCase.case_id}-pytest` ? 'Copied' : 'Copy pytest'}
                      </button>
                    </div>
                    <pre className="overflow-x-auto border-t border-slate-100 p-3 text-[10px] text-slate-700">{testCase.pytest_assertions}</pre>
                  </details>
                </article>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
