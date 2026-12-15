export type NavigationTab = 
  | 'dashboard'
  | 'projects'
  | 'endpoints'
  | 'test-runs'
  | 'security-scans'
  | 'incidents'
  | 'assistant'
  | 'settings';

export interface SystemHealthData {
  status: 'UP' | 'DOWN' | 'DEGRADED';
  application: string;
  version: string;
  environment: string;
  timestamp: string;
  uptimeSeconds: number;
  components: {
    database?: {
      status: string;
      databaseProductName?: string;
      databaseProductVersion?: string;
      error?: string;
    };
    [key: string]: unknown;
  };
}

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
  timestamp: string;
}

export interface ApiErrorDetail {
  type: string;
  title: string;
  status: number;
  detail: string;
  errorCode: string;
  instance: string;
  fieldErrors?: Array<{ field: string; message: string }>;
}

export interface PageResponse<T> {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  first: boolean;
  last: boolean;
}

export type ProjectRole = 'OWNER' | 'EDITOR' | 'VIEWER';

export interface Project {
  id: string;
  name: string;
  slug: string;
  description?: string;
  createdBy: string;
  userRole: ProjectRole;
  endpointCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateProjectInput {
  name: string;
  slug?: string;
  description?: string;
}

export interface UpdateProjectInput {
  name: string;
  description?: string;
}

export type AuthType = 'NONE' | 'BEARER' | 'BASIC' | 'API_KEY' | 'CUSTOM_HEADER';

export interface AuthConfig {
  type: AuthType;
  keyName?: string;
  headerName?: string;
  paramLocation?: string;
  tokenOrPassword?: string;
  maskedValue?: string;
}

export interface Parameter {
  name: string;
  in: 'query' | 'path' | 'header' | 'cookie';
  required: boolean;
  type: string;
  description?: string;
  example?: string;
}

export interface TestHistorySummary {
  testRunId: string;
  testCaseName: string;
  status: string;
  httpStatusCode: number;
  responseTimeMs: number;
  executedAt: string;
}

export interface ApiEndpoint {
  id: string;
  projectId: string;
  name: string;
  url: string;
  httpMethod: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH' | 'HEAD' | 'OPTIONS';
  description?: string;
  operationId?: string;
  authConfig?: AuthConfig;
  parameters?: Parameter[];
  headers?: Record<string, string>;
  requestSchema?: string;
  responseSchema?: string;
  deprecated: boolean;
  testHistory?: TestHistorySummary[];
  createdAt: string;
  updatedAt: string;
}

export type GeneratedTestCategory = 'POSITIVE' | 'NEGATIVE' | 'AUTH' | 'BOUNDARY' | 'CONTRACT';

export interface GeneratedTestAssertion {
  type: string;
  target?: string | null;
  expected: string;
}

export interface GeneratedTestCase {
  case_id: string;
  name: string;
  category: GeneratedTestCategory;
  http_method: ApiEndpoint['httpMethod'];
  target_path: string;
  headers: Record<string, string>;
  query_params: Record<string, string>;
  request_body?: string | null;
  assertions: GeneratedTestAssertion[];
  rationale?: string | null;
  safe_to_execute: boolean;
  manual_review_reason?: string | null;
  curl_command: string;
  pytest_assertions: string;
}

export interface GeneratedTestSuite {
  id: string;
  projectId: string;
  endpointId: string;
  title: string;
  status: string;
  generationStrategy: string;
  testCases: GeneratedTestCase[];
  rationale?: string;
  modelUsed?: string;
  caseCount: number;
  createdAt: string;
}

export interface GenerateTestSuiteInput {
  categories?: GeneratedTestCategory[];
  maxCases?: number;
  openapiSnippet?: string;
}

export interface GeneratedTestRunResult {
  test_case_id?: string | null;
  name: string;
  http_method: string;
  status: 'PASSED' | 'FAILED' | 'ERROR' | 'SKIPPED';
  http_status_code?: number | null;
  response_time_ms: number;
  failure_reason?: string | null;
}

export interface GeneratedTestRun {
  project_id: string;
  suite_id?: string | null;
  endpoint_id?: string | null;
  read_only_enforced: boolean;
  dry_run: boolean;
  total_executed: number;
  passed: number;
  failed: number;
  skipped: number;
  results: GeneratedTestRunResult[];
}

export interface CreateEndpointInput {
  name: string;
  url: string;
  httpMethod: string;
  description?: string;
  operationId?: string;
  authConfig?: AuthConfig;
  parameters?: Parameter[];
  headers?: Record<string, string>;
  requestSchema?: string;
  responseSchema?: string;
}

export interface UpdateEndpointInput extends CreateEndpointInput {
  deprecated?: boolean;
}

export interface OpenApiEndpointPreview {
  key: string;
  name: string;
  path: string;
  httpMethod: string;
  summary?: string;
  description?: string;
  operationId?: string;
  tags?: string[];
  alreadyExists: boolean;
  parameters?: Parameter[];
  requestSchema?: string;
  responseSchema?: string;
  deprecated?: boolean;
}

export interface OpenApiPreviewResponse {
  title: string;
  version: string;
  description?: string;
  serverUrls: string[];
  totalEndpoints: number;
  existingEndpointsCount: number;
  newEndpointsCount: number;
  endpoints: OpenApiEndpointPreview[];
  validationErrors?: string[];
  validationWarnings?: string[];
}

export interface OpenApiImportRequest {
  rawSpec?: string;
  selectedKeys?: string[];
  overwriteExisting?: boolean;
  baseUrlOverride?: string;
}

export interface OpenApiImportResponse {
  totalProcessed: number;
  importedCount: number;
  skippedCount: number;
  overwrittenCount: number;
  importedEndpoints: ApiEndpoint[];
}

export type ScanStatus = 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED';
export type FindingSeverity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'INFO';
export type FindingConfidence = 'CONFIRMED' | 'POTENTIAL_RISK';

export interface SecurityScan {
  id: string;
  projectId: string;
  projectName: string;
  status: ScanStatus;
  totalChecks: number;
  criticalCount: number;
  highCount: number;
  mediumCount: number;
  lowCount: number;
  infoCount: number;
  startedAt?: string;
  finishedAt?: string;
  createdAt: string;
}

export interface SecurityFinding {
  id: string;
  scanId: string;
  endpointId?: string;
  endpointName?: string;
  endpointUrl?: string;
  httpMethod?: string;
  ruleId: string;
  title: string;
  severity: FindingSeverity;
  confidence: FindingConfidence;
  owaspCategory?: string;
  description: string;
  evidence?: string;
  remediation: string;
  createdAt: string;
}

export interface CreateScanInput {
  projectId?: string;
  testFixtureAuth?: Record<string, string>;
}

// ==========================================
// Phase 06: Reliability Monitoring & Incidents
// ==========================================

export type HealthCheckStatus = 'HEALTHY' | 'DEGRADED' | 'DOWN' | 'UNKNOWN';
export type IncidentSeverity = 'CRITICAL' | 'MAJOR' | 'MINOR';
export type IncidentStatus = 'TRIGGERED' | 'ACKNOWLEDGED' | 'RESOLVED';
export type AlertChannel = 'IN_APP' | 'EMAIL' | 'WEBHOOK';

export interface HealthMetrics {
  status: HealthCheckStatus;
  totalChecks: number;
  successCount: number;
  failureCount: number;
  failureRatePercentage: number;
  uptimePercentage: number | null;
  p50LatencyMs: number | null;
  p95LatencyMs: number | null;
  p99LatencyMs: number | null;
  averageLatencyMs: number | null;
  hasSufficientData: boolean;
  metricsExplanation: string;
}

export interface HealthCheck {
  id: string;
  projectId: string;
  endpointId: string;
  endpointName: string;
  endpointUrl: string;
  httpMethod: string;
  name: string;
  intervalSeconds: number;
  timeoutMs: number;
  expectedStatus: number;
  failureThreshold: number;
  recoveryThreshold: number;
  active: boolean;
  lastStatus: HealthCheckStatus;
  consecutiveFailures: number;
  consecutiveSuccesses: number;
  lastCheckedAt?: string;
  nextCheckAt?: string;
  metrics?: HealthMetrics;
}

export interface HealthCheckRecord {
  id: string;
  healthCheckId: string;
  endpointId: string;
  statusCode: number;
  responseTimeMs: number;
  success: boolean;
  errorMessage?: string;
  executedAt: string;
}

export interface Incident {
  id: string;
  projectId: string;
  projectName: string;
  healthCheckId: string;
  healthCheckName: string;
  endpointId: string;
  endpointName: string;
  endpointUrl: string;
  httpMethod: string;
  severity: IncidentSeverity;
  status: IncidentStatus;
  title: string;
  description: string;
  consecutiveFailures: number;
  rootCause?: string;
  startedAt: string;
  acknowledgedAt?: string;
  resolvedAt?: string;
  acknowledgedByUsername?: string;
  resolvedByUsername?: string;
}

export interface AssistantChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AssistantSource {
  id: string;
  source_type: string;
  title: string;
  score?: number | null;
}

export interface AssistantToolResult {
  name: string;
  result: Record<string, unknown>;
}

export interface AssistantChatResponse {
  session_id: string;
  message: string;
  sources: AssistantSource[];
  tool_results: AssistantToolResult[];
  read_only_tools_only: boolean;
}

export interface AssistantSessionResponse {
  session_id: string;
  messages: AssistantChatMessage[];
  endpoint_id?: string | null;
  incident_id?: string | null;
}

export interface AssistantRunbook {
  id: string;
  projectId: string;
  endpointId?: string | null;
  title: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

export interface RootCauseEvidence {
  source_type: string;
  record_id: string;
  summary: string;
  timestamp?: string;
  trace_id?: string;
  status?: string | number;
  duration_ms?: number;
}

export interface RootCauseCandidate {
  category: string;
  title: string;
  confidence: number;
  matched_signals: string[];
  supporting_evidence: RootCauseEvidence[];
  related_documents: Array<{ id?: string; title?: string; similarity?: number }>;
  fix_steps: string[];
  fix_diff: string;
}

export interface RootCauseReport {
  id: string;
  sourceType: string;
  sourceId?: string;
  status: string;
  probableRootCause: string;
  summary: string;
  confidenceScore: number;
  modelUsed?: string;
  createdAt: string;
}

export interface RootCauseAnalysisInput {
  incidentId?: string;
  anomalyId?: string;
  endpointId?: string;
  traceId?: string;
  failureSummary?: string;
}

export interface RootCauseAnalysisResult {
  probable_root_cause: string;
  summary: string;
  candidates: RootCauseCandidate[];
  evidence_citations: RootCauseEvidence[];
  data_completeness: {
    logs: boolean;
    spans: boolean;
    request_observations: boolean;
    retrieved_documents: number;
    partial_context: boolean;
  };
  report: RootCauseReport;
}

export interface AlertNotification {
  id: string;
  projectId: string;
  projectName: string;
  incidentId?: string;
  channel: AlertChannel;
  severity: IncidentSeverity;
  title: string;
  message: string;
  sentAt: string;
  read: boolean;
}

export interface ProjectReliabilityDashboard {
  projectId: string;
  projectName: string;
  totalMonitoredEndpoints: number;
  healthyEndpoints: number;
  degradedEndpoints: number;
  downEndpoints: number;
  overallUptimePercentage: number | null;
  activeIncidentsCount: number;
  totalIncidents: number;
  unreadAlertsCount: number;
}

export type AnomalySeverity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';

export interface AnomalyTrendPoint {
  timestamp_ms: number;
  p95_latency_ms: number;
  error_rate_pct: number;
  rpm: number;
}

export interface Anomaly {
  id: string;
  projectId: string;
  endpointId: string;
  endpointName: string;
  endpointUrl: string;
  anomalyType: string;
  severity: AnomalySeverity;
  status: string;
  anomalyScore: number;
  baselineP95Ms?: number;
  observedLatencyMs?: number;
  baselineErrorRate?: number;
  observedErrorRate?: number;
  occurrenceCount: number;
  summary: string;
  metricsSnapshot: string;
  detectedAt: string;
  lastSeenAt: string;
}

export interface CreateHealthCheckInput {
  endpointId: string;
  name: string;
  intervalSeconds?: number;
  timeoutMs?: number;
  expectedStatus?: number;
  failureThreshold?: number;
  recoveryThreshold?: number;
}

export interface UpdateHealthCheckInput {
  name?: string;
  intervalSeconds?: number;
  timeoutMs?: number;
  expectedStatus?: number;
  failureThreshold?: number;
  recoveryThreshold?: number;
  active?: boolean;
}

export interface ResolveIncidentInput {
  rootCause?: string;
}

// ==========================================
// Test Suites, Test Cases & Execution Runs
// ==========================================

export type TestStatus = 'PENDING' | 'RUNNING' | 'PASSED' | 'FAILED' | 'SKIPPED' | 'ERROR';

export type AssertionType =
  | 'STATUS_CODE_EQUALS'
  | 'RESPONSE_TIME_BELOW'
  | 'HEADER_EXISTS'
  | 'CONTENT_TYPE_MATCHES'
  | 'JSON_FIELD_EXISTS'
  | 'JSON_FIELD_EQUALS'
  | 'OPENAPI_SCHEMA_MATCH';

export interface AssertionDefinition {
  type: AssertionType;
  property?: string;
  expected?: string;
  message?: string;
}

export interface AssertionResult {
  type: string;
  property?: string;
  expected?: string;
  actual?: string;
  passed: boolean;
  message: string;
}

export interface TestCase {
  id: string;
  testSuiteId: string;
  endpointId?: string;
  endpointName?: string;
  name: string;
  executionOrder: number;
  httpMethod: string;
  targetPath: string;
  headers?: Record<string, string>;
  queryParams?: Record<string, string>;
  requestBody?: string;
  assertions: AssertionDefinition[];
  createdAt: string;
  updatedAt: string;
}

export interface TestSuite {
  id: string;
  projectId: string;
  name: string;
  description?: string;
  caseCount: number;
  testCases?: TestCase[];
  createdAt: string;
  updatedAt: string;
}

export interface CreateTestSuiteInput {
  projectId?: string;
  name: string;
  description?: string;
}

export interface UpdateTestSuiteInput {
  name: string;
  description?: string;
}

export interface CreateTestCaseInput {
  endpointId?: string;
  name: string;
  executionOrder?: number;
  httpMethod: string;
  targetPath: string;
  headers?: Record<string, string>;
  queryParams?: Record<string, string>;
  requestBody?: string;
  assertions: AssertionDefinition[];
}

export interface UpdateTestCaseInput extends Partial<CreateTestCaseInput> {}

export interface TestRun {
  id: string;
  testSuiteId: string;
  testSuiteName: string;
  triggeredById?: string;
  triggeredByEmail?: string;
  status: TestStatus;
  totalTests: number;
  passedTests: number;
  failedTests: number;
  durationMs?: number;
  startedAt?: string;
  finishedAt?: string;
  createdAt: string;
}

export interface TestResult {
  id: string;
  testRunId: string;
  testCaseId?: string;
  testCaseName: string;
  status: TestStatus;
  httpStatusCode?: number;
  responseTimeMs: number;
  assertionResults: AssertionResult[];
  errorMessage?: string;
  createdAt: string;
}

// ==========================================
// Authentication & User Profile
// ==========================================

export interface User {
  id: string;
  email: string;
  fullName: string;
  role: 'OWNER' | 'ADMIN' | 'DEVELOPER' | 'VIEWER' | string;
  enabled: boolean;
  createdAt: string;
}

export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  tokenType: string;
  expiresIn: number;
  user: User;
}
