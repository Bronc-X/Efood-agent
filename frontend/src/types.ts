export type Role = "collector" | "manager" | "writer" | "admin";

export interface User {
  id: number;
  username: string;
  full_name: string;
  role: Role;
}

export interface QualificationItem {
  name?: string;
  verdict?: string;
  reason?: string;
  evidence?: string | null;
  ai_advice?: { requirement: string; evidence_name: string; reason: string } | null;
}

export interface NoticeAiAnalysis {
  status?: string;
  summary?: string;
  qualification_requirements?: string[];
  risk_factors?: string[];
  citations?: string[];
}

export interface ModelGatewayStatus {
  configured: boolean;
  endpoint: string | null;
  model: string | null;
}

export interface OpportunityModelStatus extends ModelGatewayStatus {
  status: "not_configured" | "configured_unverified" | "running" | "connected" | "connection_failed" | "unavailable";
  running_tasks: number;
  pending_opportunities: number;
  last_call_at: string | null;
  last_call_success: boolean | null;
  last_route: string | null;
  last_purpose: string | null;
}

export interface FinancialScenario {
  probability: number;
  expected_net_value: number;
  bid_roi: number;
}

export interface FinancialAssessment {
  status?: string;
  recommendation?: string;
  contribution_profit?: number;
  project_margin?: number;
  minimum_margin?: number;
  missing_fields?: string[];
  scenarios?: Record<string, FinancialScenario>;
  inputs?: Record<string, number>;
  ai_risk_analysis?: {
    risk_factors: string[];
    parameter_suggestions: string[];
  };
}

export interface DocumentVersion {
  id: string;
  number: number;
  content_hash: string;
  content: string;
  notes: string;
  created_by: string;
  created_at: string;
}

export interface FinalApproval {
  version_id: string;
  reason: string;
  created_at: string;
}

export interface Opportunity {
  id: number;
  external_id: string;
  source_code: string;
  title: string;
  region: string;
  category: string;
  amount: number | null;
  deadline: string | null;
  source_url: string;
  published_at?: string | null;
  crawl_date?: string | null;
  collection_status?: string;
  collection_detail?: {
    project_number?: string | null;
    tenderer?: string | null;
    location?: string | null;
    scope?: string | null;
    qualification_text?: string;
    evaluation_criteria_text?: string;
    failures?: CollectionFailure[];
    attachment_manifest?: Array<Record<string, unknown>>;
  };
  due_diligence_status?: string;
  due_diligence_result?: DueDiligenceResult;
  relevance_verdict?: string;
  screening_review_status?: string;
  screening_review_reason?: string;
  status: string;
  intake_mode?: "agent_discovery" | "manual_due_diligence";
  notice_version: number;
  notice_files?: OpportunityAttachment[];
  qualification: { overall: string; items: QualificationItem[] };
  financial: FinancialAssessment;
  ai_analysis?: NoticeAiAnalysis;
  review_issues: Array<Record<string, unknown>>;
  current_version: DocumentVersion | null;
  final_approval: FinalApproval | null;
  created_at: string;
  updated_at: string;
}

export interface OpportunityAttachment {
  id: string;
  original_filename: string;
  content_type: string;
  size: number;
  sha256: string;
  source_url?: string;
  attachment_identifier?: string;
  notice_version?: number;
  file_category?: string;
  parse_status?: string;
  parsed_pages?: Array<{ page: number; text: string }>;
  created_at: string;
}

export interface CollectionFailure {
  stage: string;
  attachment?: string;
  reason: string;
}

export interface DueDiligenceCitation {
  filename?: string;
  page?: number;
  quote: string;
}

export interface DueDiligenceResult {
  summary?: string;
  project?: Record<string, unknown>;
  relevance?: {
    verdict?: string;
    reasons?: Array<{ rule?: string; matched?: boolean | null; evidence?: unknown }>;
  };
  mandatory_qualifications?: string[];
  detailed_review_criteria?: string[];
  evidence_matches?: QualificationItem[];
  risks?: string[];
  missing_information?: string[];
  recommendation?: string;
  citations?: DueDiligenceCitation[];
}

export interface AgentRun {
  id: string;
  agent_type: string;
  status: string;
  completed_steps: string[];
  next_step: string | null;
  attempt: number;
  error: string | null;
  payload?: {
    mode?: string;
    target_date?: string;
    opportunity_id?: number;
    parent_task_id?: string;
    [key: string]: unknown;
  };
  result: {
    new?: number;
    updated?: number;
    message?: string;
    candidates?: AgentCandidate[];
    [key: string]: unknown;
  };
  created_at: string;
  updated_at: string;
}

export interface AgentCandidate {
  source_code: string;
  external_id: string;
  title: string;
  amount: number | null;
  url: string;
  state: "new" | "updated";
}

export interface DashboardData {
  current_user: User;
  counts: {
    discovered: number;
    followable: number;
    pending: number;
    processing: number;
    submitted: number;
    archived: number;
    due_pending: number;
    maintenance: number;
  };
  work_buckets: Record<DashboardBucketKey, Opportunity[]>;
  recent_opportunities: Opportunity[];
}

export type DashboardBucketKey =
  | "discovered"
  | "followable"
  | "pending"
  | "processing"
  | "submitted"
  | "archived"
  | "due_pending"
  | "maintenance";

export interface SourceInfo {
  code: string;
  name: string;
  base_url: string;
  enabled: boolean;
  health: string;
  last_run_at: string | null;
  notice_count: number;
  crawl_interval_minutes: number;
}

export interface EvidenceAttachment {
  id: string;
  original_filename: string;
  relative_path?: string;
  content_type?: string;
  size: number;
  sha256: string;
  storage_key?: string;
  parse_status?: "queued" | "indexed" | "needs_ocr" | "needs_conversion" | "needs_review" | "failed";
  parse_error?: string | null;
  document_type?: string;
  text_length?: number;
  reference_status?: "uploaded" | "indexed";
}

export interface ProjectPackageIngestion {
  folder_name?: string;
  file_count?: number;
  indexed_file_count?: number;
  manual_review_file_count?: number;
  failed_file_count?: number;
  manifest_hash?: string;
  status?: string;
  task_id?: string;
  error?: string;
  unreadable_file_count?: number;
  processed_at?: string;
}

export interface EvidenceAutoApproval {
  status?: "approved";
  approved_at?: string;
  reason?: string;
}

export interface ProjectPackageDetails {
  archive_category?: "won" | "participated" | "other";
  category?: string;
  region?: string;
  owner?: string;
  contract_amount?: number | null;
  completion_date?: string | null;
  description?: string;
}

export interface EvidenceItem {
  id: number;
  type: string;
  name: string;
  reference_no: string;
  valid_until: string | null;
  status: string;
  source_file: string;
  metadata?: Record<string, unknown> & {
    attachments?: EvidenceAttachment[];
    record_kind?: string;
    project?: ProjectPackageDetails;
    ingestion?: ProjectPackageIngestion;
    auto_approval?: EvidenceAutoApproval;
    ai_analysis?: {
      status?: string;
      summary?: string;
      project_facts?: string[];
      missing_items?: string[];
      citations?: string[];
    };
    storage_key?: string;
    original_filename?: string;
    relative_path?: string;
    content_type?: string;
    size?: number;
    sha256?: string;
    qualification_serial_number?: number;
    subject_code?: string;
    registered_capital?: string;
    registered_address?: string;
    business_scope?: string;
    performance_serial_number?: number;
    contract_amount_wan?: number;
    contract_signed_date?: string | null;
    completion_date?: string | null;
    project_manager?: string;
    honor_serial_number?: number;
    award_issuer?: string;
    award_type?: string;
    award_date?: string | null;
    personnel_serial_number?: number;
    qualification_certificate?: string;
    title_certificate?: string;
  };
}

export interface AuditItem {
  id: number;
  actor: string;
  action: string;
  entity_type: string;
  entity_id: string;
  detail: Record<string, unknown>;
  created_at: string;
}

export interface ModelCallItem {
  id: number;
  purpose: string;
  opportunity_id: number | null;
  document_version_id: string | null;
  provider: string;
  model: string;
  route: string;
  data_classification: string;
  sent_fields: string[];
  input_hash: string;
  output_hash: string;
  success: boolean;
  latency_ms: number;
  error: string | null;
  created_at: string;
}
