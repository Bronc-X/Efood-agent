import type {
  AgentRun,
  AuditItem,
  DashboardData,
  EvidenceItem,
  ModelCallItem,
  ModelGatewayStatus,
  Opportunity,
  OpportunityModelStatus,
  SourceInfo,
  User,
} from "../types";

const API_ROOT = import.meta.env.VITE_API_ROOT ?? "";

export interface LoginResponse {
  access_token: string;
  token_type: string;
  user: User;
}

export class ApiClient {
  constructor(private readonly token: string) {}

  static async login(username: string, password: string): Promise<LoginResponse> {
    const response = await fetch(`${API_ROOT}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
    return parseResponse<LoginResponse>(response);
  }

  getDashboard(): Promise<DashboardData> {
    return this.request("/api/dashboard");
  }

  getOpportunities(): Promise<Opportunity[]> {
    return this.request("/api/opportunities");
  }

  getOpportunity(id: number): Promise<Opportunity> {
    return this.request(`/api/opportunities/${id}`);
  }

  getOpportunityModelStatus(): Promise<OpportunityModelStatus> {
    return this.request("/api/opportunities/model-status");
  }

  collectOpportunitySource(payload: { source_url: string; target_date?: string; min_amount?: number; max_amount?: number }): Promise<AgentRun> {
    return this.request("/api/opportunities/source-collection", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  getEvidence(): Promise<EvidenceItem[]> {
    return this.request("/api/enterprise/evidence");
  }

  getSources(): Promise<SourceInfo[]> {
    return this.request("/api/sources");
  }

  updateSourceSettings(code: string, enabled: boolean, crawlIntervalMinutes: 30 | 60 | 120 | 1440): Promise<SourceInfo> {
    return this.request(`/api/sources/${encodeURIComponent(code)}`, {
      method: "PATCH",
      body: JSON.stringify({ enabled, crawl_interval_minutes: crawlIntervalMinutes }),
    });
  }

  getAgentRuns(): Promise<AgentRun[]> {
    return this.request("/api/agents/runs");
  }

  runSourceAgent(targetDate?: string, minAmount?: number, maxAmount?: number): Promise<AgentRun> {
    return this.request("/api/agents/run", {
      method: "POST",
      body: JSON.stringify({
        ...(targetDate ? { target_date: targetDate } : {}),
        ...(minAmount !== undefined ? { min_amount: minAmount } : {}),
        ...(maxAmount !== undefined ? { max_amount: maxAmount } : {}),
      }),
    });
  }

  resumeAgentRun(taskId: string): Promise<AgentRun> {
    return this.request(`/api/agents/runs/${taskId}/resume`, { method: "POST" });
  }

  getAudit(): Promise<AuditItem[]> {
    return this.request("/api/admin/audit");
  }

  getModelCalls(): Promise<ModelCallItem[]> {
    return this.request("/api/admin/model-calls");
  }

  getModelGatewayStatus(): Promise<ModelGatewayStatus> {
    return this.request("/api/admin/model-gateway");
  }

  testModelGateway(): Promise<{ status: string; model: string; latency_ms: number }> {
    return this.request("/api/admin/model-gateway/test", { method: "POST" });
  }

  importOpportunity(payload: Record<string, unknown>): Promise<Opportunity> {
    return this.request("/api/opportunities/import", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  async uploadManuallyInvestigatedOpportunity(
    payload: Record<string, unknown>,
    files: File[],
  ): Promise<Opportunity> {
    const body = new FormData();
    body.append("payload", JSON.stringify(payload));
    files.forEach((file) => body.append("file", file));
    const response = await fetch(`${API_ROOT}/api/opportunities/manual-upload`, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.token}` },
      body,
    });
    return parseResponse<Opportunity>(response);
  }

  async downloadOpportunityFile(id: number, attachmentId: string): Promise<Blob> {
    const response = await fetch(
      `${API_ROOT}/api/opportunities/${id}/files/${encodeURIComponent(attachmentId)}`,
      { headers: { Authorization: `Bearer ${this.token}` } },
    );
    if (!response.ok) throw new Error(await extractError(response));
    return response.blob();
  }

  async uploadOpportunityBackgroundFiles(
    id: number,
    fileCategory: "tender_document" | "drawings" | "bill_of_quantities" | "site_survey_photos" | "construction_organization_requirements" | "other",
    files: File[],
  ): Promise<Opportunity> {
    const body = new FormData();
    body.append("file_category", fileCategory);
    files.forEach((file) => body.append("file", file));
    const response = await fetch(`${API_ROOT}/api/opportunities/${id}/background-files`, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.token}` },
      body,
    });
    return parseResponse<Opportunity>(response);
  }

  async submitHumanReview(
    id: number,
    action: "approve" | "revise" | "reject",
    remarks: string,
    files: File[],
  ): Promise<Opportunity> {
    const body = new FormData();
    body.append("action", action);
    body.append("remarks", remarks);
    files.forEach((file) => body.append("file", file));
    const response = await fetch(`${API_ROOT}/api/opportunities/${id}/human-review`, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.token}` },
      body,
    });
    return parseResponse<Opportunity>(response);
  }

  updateQualificationAssessment(id: number, payload: Record<string, unknown>): Promise<Opportunity> {
    return this.request(`/api/opportunities/${id}/qualification-assessment`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  }

  screeningReview(
    id: number,
    payload: { action: "follow_up" | "ignore"; reason: string },
  ): Promise<Opportunity> {
    return this.request(`/api/opportunities/${id}/screening-review`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  updateScreeningDetails(
    id: number,
    payload: { title: string; region: string; amount: number | null; deadline: string | null },
  ): Promise<Opportunity> {
    return this.request(`/api/opportunities/${id}/screening-details`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  }

  createEvidence(payload: Record<string, unknown>): Promise<EvidenceItem> {
    return this.request("/api/enterprise/evidence", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  updateEvidence(id: number, payload: Record<string, unknown>): Promise<EvidenceItem> {
    return this.request(`/api/enterprise/evidence/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  }

  deleteEvidence(id: number): Promise<void> {
    return this.request(`/api/enterprise/evidence/${id}`, {
      method: "DELETE",
    });
  }

  deleteEvidenceAttachment(id: number, attachmentId: string): Promise<EvidenceItem> {
    return this.request(`/api/enterprise/evidence/${id}/files/${encodeURIComponent(attachmentId)}`, {
      method: "DELETE",
    });
  }

  async createProjectPackageFromFolder(
    payload: Record<string, unknown>,
    files: File[],
    evidenceId?: number,
  ): Promise<EvidenceItem> {
    const body = new FormData();
    files.forEach((file) => {
      body.append("file", file);
      body.append("relative_path", file.webkitRelativePath || file.name);
    });
    body.append("payload", JSON.stringify(payload));
    if (evidenceId !== undefined) body.append("evidence_id", String(evidenceId));
    const response = await fetch(`${API_ROOT}/api/enterprise/project-packages/folder`, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.token}` },
      body,
    });
    return parseResponse<EvidenceItem>(response);
  }

  async createProjectPackagesFromFolders(
    projects: Array<{ payload: Record<string, unknown>; files: File[] }>,
  ): Promise<EvidenceItem[]> {
    const created: EvidenceItem[] = [];
    for (const project of projects) {
      created.push(await this.createProjectPackageFromFolder(project.payload, project.files));
    }
    return created;
  }

  async uploadEvidenceFiles(id: number, files: File[]): Promise<EvidenceItem> {
    const body = new FormData();
    files.forEach((file) => {
      body.append("file", file);
      body.append("relative_path", file.webkitRelativePath || file.name);
    });
    const response = await fetch(`${API_ROOT}/api/enterprise/evidence/${id}/file`, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.token}` },
      body,
    });
    return parseResponse<EvidenceItem>(response);
  }

  uploadEvidenceFile(id: number, file: File): Promise<EvidenceItem> {
    return this.uploadEvidenceFiles(id, [file]);
  }

  async downloadEvidenceFile(id: number, attachmentId?: string): Promise<Blob> {
    const path = attachmentId
      ? `/api/enterprise/evidence/${id}/files/${encodeURIComponent(attachmentId)}`
      : `/api/enterprise/evidence/${id}/file`;
    const response = await fetch(`${API_ROOT}${path}`, {
      headers: { Authorization: `Bearer ${this.token}` },
    });
    if (!response.ok) throw new Error(await extractError(response));
    return response.blob();
  }

  postOpportunityAction<T = Opportunity>(
    id: number,
    path: string,
    body?: Record<string, unknown>,
  ): Promise<T> {
    return this.request(`/api/opportunities/${id}/${path}`, {
      method: "POST",
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  async downloadBidDocument(id: number): Promise<Blob> {
    const response = await fetch(`${API_ROOT}/api/opportunities/${id}/export`, {
      headers: { Authorization: `Bearer ${this.token}` },
    });
    if (!response.ok) {
      throw new Error(await extractError(response));
    }
    return response.blob();
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const response = await fetch(`${API_ROOT}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${this.token}`,
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...(init.headers ?? {}),
      },
    });
    return parseResponse<T>(response);
  }
}

async function parseResponse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    throw new Error(await extractError(response));
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

async function extractError(response: Response): Promise<string> {
  try {
    const payload = (await response.json()) as { detail?: string };
    return payload.detail ?? `请求失败（${response.status}）`;
  } catch {
    return `请求失败（${response.status}）`;
  }
}
