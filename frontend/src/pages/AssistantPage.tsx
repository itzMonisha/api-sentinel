import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BookOpen,
  Bot,
  CheckCircle2,
  ChevronDown,
  Database,
  FileText,
  Loader2,
  Plus,
  Send,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { ApiClient } from '../services/apiClient';
import {
  ApiEndpoint,
  AssistantChatMessage,
  AssistantRunbook,
  AssistantSource,
  AssistantToolResult,
  Incident,
  Project,
} from '../types';
import { ErrorBanner } from '../components/common/ErrorBanner';

interface AssistantUiMessage extends AssistantChatMessage {
  sources?: AssistantSource[];
  toolResults?: AssistantToolResult[];
}

const renderMessage = (content: string) => content.split(/(```[\s\S]*?```)/g).map((part, index) => {
  if (part.startsWith('```') && part.endsWith('```')) {
    const body = part.slice(3, -3).replace(/^\w*\n/, '');
    return (
      <pre key={index} className="my-3 overflow-x-auto rounded-lg bg-slate-950 p-3 text-xs text-slate-100">
        <code>{body}</code>
      </pre>
    );
  }
  return part ? <p key={index} className="whitespace-pre-wrap leading-6">{part}</p> : null;
});

export const AssistantPage: React.FC = () => {
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectId, setProjectId] = useState('');
  const [endpoints, setEndpoints] = useState<ApiEndpoint[]>([]);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [endpointId, setEndpointId] = useState('');
  const [incidentId, setIncidentId] = useState('');
  const [sessionId, setSessionId] = useState('');
  const [messages, setMessages] = useState<AssistantUiMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [runbooks, setRunbooks] = useState<AssistantRunbook[]>([]);
  const [showRunbookForm, setShowRunbookForm] = useState(false);
  const [runbookTitle, setRunbookTitle] = useState('');
  const [runbookContent, setRunbookContent] = useState('');
  const [runbookSaving, setRunbookSaving] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const selectedEndpoint = useMemo(
    () => endpoints.find((endpoint) => endpoint.id === endpointId),
    [endpoints, endpointId]
  );
  const filteredIncidents = useMemo(
    () => incidents.filter((incident) => !endpointId || incident.endpointId === endpointId),
    [incidents, endpointId]
  );

  useEffect(() => {
    ApiClient.listProjects('', 0, 100)
      .then((response) => {
        const available = response.content || [];
        setProjects(available);
        if (available.length) setProjectId(available[0].id);
      })
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : 'Could not load projects.'));
  }, []);

  useEffect(() => {
    if (!projectId) return;
    let active = true;
    setError(null);
    setMessages([]);
    setEndpoints([]);
    setIncidents([]);
    setEndpointId('');
    setIncidentId('');
    setRunbooks([]);
    const storedSession = sessionStorage.getItem(`assistant-session:${projectId}`) || '';
    setSessionId(storedSession);

    Promise.all([
      ApiClient.listEndpoints(projectId, undefined, undefined, 0, 100),
      ApiClient.getProjectIncidents(projectId),
      ApiClient.listAssistantRunbooks(projectId),
    ]).then(async ([endpointResponse, incidentResponse, runbookResponse]) => {
      if (!active) return;
      setEndpoints(endpointResponse.content || []);
      setIncidents(incidentResponse || []);
      setRunbooks(runbookResponse || []);
      if (storedSession) {
        const session = await ApiClient.getAssistantSession(projectId, storedSession);
        if (!active) return;
        setMessages(session.messages || []);
        setEndpointId(session.endpoint_id || '');
        setIncidentId(session.incident_id || '');
      }
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : 'Could not load assistant context.');
    });

    return () => { active = false; };
  }, [projectId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, status]);

  const sendMessage = async (text = draft) => {
    const trimmed = text.trim();
    if (!trimmed || !projectId || loading) return;
    setError(null);
    setDraft('');
    setLoading(true);
    setStatus('Searching project context and recent incident memory…');
    const userMessage: AssistantUiMessage = { role: 'user', content: trimmed };
    setMessages((current) => [...current, userMessage]);
    const statusTimer = window.setTimeout(
      () => setStatus('Waiting for the local assistant and read-only tools…'),
      1200
    );
    try {
      const response = await ApiClient.chatWithAssistant(projectId, {
        sessionId: sessionId || undefined,
        message: trimmed,
        endpointId: endpointId || undefined,
        incidentId: incidentId || undefined,
      });
      setSessionId(response.session_id);
      sessionStorage.setItem(`assistant-session:${projectId}`, response.session_id);
      setMessages((current) => [
        ...current,
        {
          role: 'assistant',
          content: response.message,
          sources: response.sources,
          toolResults: response.tool_results,
        },
      ]);
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'Assistant request failed.');
      setMessages((current) => current.filter((message) => message !== userMessage));
      setDraft(trimmed);
    } finally {
      window.clearTimeout(statusTimer);
      setStatus('');
      setLoading(false);
    }
  };

  const handleCreateRunbook = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!projectId || !runbookTitle.trim() || !runbookContent.trim() || runbookSaving) return;
    const confirmed = window.confirm('Save this runbook to the project MySQL memory store? It will be indexed for assistant retrieval.');
    if (!confirmed) return;
    try {
      setRunbookSaving(true);
      setError(null);
      await ApiClient.createAssistantRunbook(projectId, {
        endpointId: endpointId || undefined,
        title: runbookTitle.trim(),
        content: runbookContent.trim(),
      });
      setRunbooks(await ApiClient.listAssistantRunbooks(projectId));
      setRunbookTitle('');
      setRunbookContent('');
      setShowRunbookForm(false);
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'Could not save the runbook.');
    } finally {
      setRunbookSaving(false);
    }
  };

  const startNewChat = () => {
    if (!projectId) return;
    sessionStorage.removeItem(`assistant-session:${projectId}`);
    setSessionId('');
    setMessages([]);
  };

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-5">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Bot className="h-5 w-5 text-blue-600" />
            Developer Assistant
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Project-scoped chat with Redis session memory, Qdrant retrieval, and read-only MCP tools.
          </p>
        </div>
        <button type="button" onClick={startNewChat} disabled={!projectId} className="btn-secondary self-start text-xs">
          New conversation
        </button>
      </div>

      {error && <ErrorBanner message={error} />}

      <section className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm md:grid-cols-3">
        <label className="text-xs font-medium text-slate-600">
          Project
          <select
            value={projectId}
            onChange={(event) => setProjectId(event.target.value)}
            className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
          >
            <option value="">Select a project</option>
            {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
          </select>
        </label>
        <label className="text-xs font-medium text-slate-600">
          Active endpoint
          <select
            value={endpointId}
            onChange={(event) => {
              setEndpointId(event.target.value);
              setIncidentId('');
            }}
            disabled={!projectId}
            className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
          >
            <option value="">No endpoint context</option>
            {endpoints.map((endpoint) => (
              <option key={endpoint.id} value={endpoint.id}>
                {endpoint.httpMethod} {endpoint.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-medium text-slate-600">
          Active incident
          <select
            value={incidentId}
            onChange={(event) => setIncidentId(event.target.value)}
            disabled={!projectId}
            className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
          >
            <option value="">No incident context</option>
            {filteredIncidents.map((incident) => (
              <option key={incident.id} value={incident.id}>{incident.severity} — {incident.title}</option>
            ))}
          </select>
        </label>
      </section>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
        <section className="flex min-h-[560px] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-indigo-600" />
              <span className="text-sm font-semibold text-slate-800">Conversation</span>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-1 text-[10px] font-semibold text-emerald-700">
              <ShieldCheck className="h-3 w-3" />
              Read-only tools
            </span>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto p-4">
            {messages.length === 0 && (
              <div className="mx-auto mt-12 max-w-lg text-center">
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                  <Bot className="h-6 w-6" />
                </div>
                <h2 className="text-sm font-semibold text-slate-900">What are you investigating?</h2>
                <p className="mt-1 text-xs leading-5 text-slate-500">
                  Ask about endpoint health, recent errors, traces, root-cause reports, or a read-only test preview.
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  {[
                    'Summarize recent errors for this endpoint',
                    'Generate a read-only test preview',
                    'Find the latest root-cause report',
                  ].map((prompt) => (
                    <button
                      type="button"
                      key={prompt}
                      disabled={!projectId || loading}
                      onClick={() => void sendMessage(prompt)}
                      className="rounded-full border border-slate-200 px-3 py-1.5 text-[11px] text-slate-600 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 disabled:opacity-50"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((message, index) => (
              <article key={`${index}-${message.role}`} className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[92%] rounded-xl px-4 py-3 text-sm ${
                  message.role === 'user'
                    ? 'bg-blue-600 text-white'
                    : 'border border-slate-200 bg-slate-50 text-slate-800'
                }`}>
                  <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide opacity-70">
                    {message.role === 'user' ? 'You' : 'Assistant'}
                  </div>
                  {renderMessage(message.content)}
                  {!!message.sources?.length && (
                    <div className="mt-3 border-t border-slate-200 pt-2">
                      <div className="mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase text-slate-500">
                        <FileText className="h-3 w-3" /> Retrieved references
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {message.sources.map((source) => (
                          <span key={`${source.source_type}-${source.id}`} className="rounded bg-white px-2 py-1 text-[10px] text-slate-600 ring-1 ring-slate-200">
                            {source.source_type}: {source.title}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  {!!message.toolResults?.length && (
                    <div className="mt-2 space-y-1">
                      {message.toolResults.map((tool, toolIndex) => (
                        <details key={`${tool.name}-${toolIndex}`} className="rounded-md border border-slate-200 bg-white px-2 py-1.5">
                          <summary className="cursor-pointer text-[10px] font-semibold text-slate-600">
                            MCP: {tool.name}
                          </summary>
                          <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap text-[10px] text-slate-600">
                            {JSON.stringify(tool.result, null, 2).slice(0, 5000)}
                          </pre>
                        </details>
                      ))}
                    </div>
                  )}
                </div>
              </article>
            ))}
            {status && (
              <div role="status" className="flex items-center gap-2 text-xs text-slate-500">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600" />
                {status}
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          <form
            onSubmit={(event) => { event.preventDefault(); void sendMessage(); }}
            className="border-t border-slate-200 p-3"
          >
            <div className="flex items-end gap-2">
              <textarea
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault();
                    void sendMessage();
                  }
                }}
                maxLength={8000}
                rows={2}
                placeholder={projectId ? 'Ask about health, logs, traces, or tests…' : 'Select a project to start'}
                disabled={!projectId || loading}
                className="min-h-12 flex-1 resize-y rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-50"
              />
              <button
                type="submit"
                disabled={!projectId || !draft.trim() || loading}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" /> Send
              </button>
            </div>
            <p className="mt-2 text-[10px] text-slate-400">
              External logs and retrieved text are sanitized before model context. No write-capable tools are enabled.
            </p>
          </form>
        </section>

        <aside className="space-y-4">
          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="flex items-center gap-2 text-xs font-semibold text-slate-800">
              <Activity className="h-4 w-4 text-blue-600" /> Active context
            </h2>
            <p className="mt-2 text-xs text-slate-600">
              {selectedEndpoint
                ? `${selectedEndpoint.httpMethod} ${selectedEndpoint.name}`
                : 'No endpoint selected'}
            </p>
            <p className="mt-1 text-[11px] text-slate-400">
              {filteredIncidents.find((incident) => incident.id === incidentId)?.title || 'No incident selected'}
            </p>
            <p className="mt-3 flex items-center gap-1 text-[10px] text-slate-500">
              <Database className="h-3 w-3" /> Conversation expires after one hour of inactivity.
            </p>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                <BookOpen className="h-4 w-4 text-indigo-600" /> Project runbooks
              </h2>
              <button
                type="button"
                onClick={() => setShowRunbookForm((shown) => !shown)}
                disabled={!projectId}
                className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-50"
                aria-label="Add project runbook"
              >
                {showRunbookForm ? <ChevronDown className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              </button>
            </div>
            <p className="mt-1 text-[11px] text-slate-500">
              MySQL is the source of truth; entries are indexed into Qdrant during assistant retrieval.
            </p>
            {showRunbookForm && (
              <form onSubmit={(event) => void handleCreateRunbook(event)} className="mt-3 space-y-2">
                <input
                  value={runbookTitle}
                  onChange={(event) => setRunbookTitle(event.target.value)}
                  maxLength={255}
                  placeholder="Runbook title"
                  className="w-full rounded-md border border-slate-300 px-2.5 py-2 text-xs"
                  required
                />
                <textarea
                  value={runbookContent}
                  onChange={(event) => setRunbookContent(event.target.value)}
                  maxLength={12000}
                  rows={5}
                  placeholder="Operational steps and known signals…"
                  className="w-full rounded-md border border-slate-300 px-2.5 py-2 text-xs"
                  required
                />
                <button type="submit" disabled={runbookSaving} className="btn-primary w-full text-xs">
                  {runbookSaving ? 'Saving…' : 'Save runbook (confirmation required)'}
                </button>
              </form>
            )}
            <div className="mt-3 space-y-2">
              {runbooks.length === 0 && <p className="text-[11px] text-slate-400">No project runbooks saved yet.</p>}
              {runbooks.slice(0, 5).map((runbook) => (
                <details key={runbook.id} className="rounded-md border border-slate-200 p-2">
                  <summary className="cursor-pointer text-[11px] font-medium text-slate-700">{runbook.title}</summary>
                  <p className="mt-2 whitespace-pre-wrap text-[10px] leading-4 text-slate-500">{runbook.content}</p>
                </details>
              ))}
            </div>
            {runbooks.length > 0 && (
              <p className="mt-2 flex items-center gap-1 text-[10px] text-emerald-700">
                <CheckCircle2 className="h-3 w-3" /> {runbooks.length} MySQL runbook{runbooks.length === 1 ? '' : 's'}
              </p>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
};

export default AssistantPage;
