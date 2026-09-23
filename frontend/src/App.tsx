import { useCallback, useEffect, useMemo, useState } from "react";
import type { AgentRun, AuditItem, DashboardData, EvidenceAttachment, EvidenceItem, ModelCallItem, ModelGatewayStatus, Opportunity, OpportunityModelStatus, SourceInfo, User } from "./types";
import { ApiClient } from "./lib/api";
import { LoginPage } from "./pages/LoginPage";
import { AppShell, type PageKey } from "./components/AppShell";
import { DashboardPage } from "./pages/DashboardPage";
import { OpportunitiesPage } from "./pages/OpportunitiesPage";
import { EvidencePage } from "./pages/EvidencePage";
import { OperationsPage } from "./pages/OperationsPage";
import { AuditPage } from "./pages/AuditPage";
import { OpportunityDetail } from "./pages/OpportunityDetail";
import { ActionDialog } from "./components/ActionDialog";
import { ManualImportDialog } from "./components/ManualImportDialog";
import { SourceCollectionDialog } from "./components/SourceCollectionDialog";
import { EvidenceDialog, type ProjectPackageSubmission, type QualificationSubmission } from "./components/EvidenceDialog";
import { EnterpriseRecordDialog, type EnterpriseRecordSubmission } from "./components/EnterpriseRecordDialog";
import { ScreeningReviewDialog } from "./components/ScreeningReviewDialog";
import { AlertCircle, CheckCircle2, LoaderCircle, X } from "lucide-react";
import { evidenceCategoryLabel, type StructuredEnterpriseEvidenceCategory } from "./lib/evidenceCategories";
import { normalizeProjectArchiveCategory, type ProjectArchiveCategory } from "./lib/projectArchiveCategories";

const TOKEN_KEY = "zhonghui-bid-token";
const USER_KEY = "zhonghui-bid-user";

export default function App() {
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY) ?? "");
  const [user, setUser] = useState<User | null>(() => parseStoredUser());
  const [page, setPage] = useState<PageKey>("dashboard");
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [evidence, setEvidence] = useState<EvidenceItem[]>([]);
  const [sources, setSources] = useState<SourceInfo[]>([]);
  const [runs, setRuns] = useState<AgentRun[]>([]);
  const [audit, setAudit] = useState<AuditItem[]>([]);
  const [modelCalls, setModelCalls] = useState<ModelCallItem[]>([]);
  const [gatewayStatus, setGatewayStatus] = useState<ModelGatewayStatus | null>(null);
  const [opportunityModelStatus, setOpportunityModelStatus] = useState<OpportunityModelStatus | null>(null);
  const [testingGateway, setTestingGateway] = useState(false);
  const [selected, setSelected] = useState<Opportunity | null>(null);
  const [dialogAction, setDialogAction] = useState<string | null>(null);
  const [screeningAction, setScreeningAction] = useState<"follow_up" | "ignore" | null>(null);
  const [showImport, setShowImport] = useState(false);
  const [showSourceCollection, setShowSourceCollection] = useState(false);
  const [evidenceDialog, setEvidenceDialog] = useState<EvidenceItem | "new" | null>(null);
  const [qualificationDialog, setQualificationDialog] = useState<EvidenceItem | "new" | null>(null);
  const [enterpriseRecordDialog, setEnterpriseRecordDialog] = useState<{ category: StructuredEnterpriseEvidenceCategory; item: EvidenceItem | null } | null>(null);
  const [projectDialog, setProjectDialog] = useState<{ item: EvidenceItem | null; archiveCategory: ProjectArchiveCategory } | null>(null);
  const [loading, setLoading] = useState(Boolean(token));
  const [busy, setBusy] = useState(false);
  const [loginError, setLoginError] = useState("");
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const client = useMemo(() => new ApiClient(token), [token]);

  const loadWorkspace = useCallback(async () => {
    if (!token || !user) return;
    setLoading(true);
    try {
      const [nextDashboard, nextOpportunities, nextEvidence, nextSources, nextRuns, nextModelStatus] = await Promise.all([
        client.getDashboard(), client.getOpportunities(), client.getEvidence(), client.getSources(), client.getAgentRuns(),
        typeof client.getOpportunityModelStatus === "function" ? client.getOpportunityModelStatus() : Promise.resolve(null),
      ]);
      setDashboard(nextDashboard); setOpportunities(nextOpportunities); setEvidence(nextEvidence); setSources(nextSources); setRuns(nextRuns);
      setOpportunityModelStatus(nextModelStatus);
      if (["manager", "admin"].includes(user.role)) {
        const [nextAudit, nextModelCalls, nextGatewayStatus] = await Promise.all([
          client.getAudit(),
          client.getModelCalls(),
          user.role === "admin" && typeof client.getModelGatewayStatus === "function"
            ? client.getModelGatewayStatus()
            : Promise.resolve(null),
        ]);
        setAudit(nextAudit);
        setModelCalls(nextModelCalls);
        setGatewayStatus(nextGatewayStatus);
      }
    } catch (error) {
      showError(error);
    } finally {
      setLoading(false);
    }
  }, [client, token, user]);

  useEffect(() => { void loadWorkspace(); }, [loadWorkspace]);

  useEffect(() => {
    if (!token || typeof client.getOpportunityModelStatus !== "function") return undefined;
    const interval = window.setInterval(() => {
      void client.getOpportunityModelStatus()
        .then(setOpportunityModelStatus)
        .catch(() => setOpportunityModelStatus((current) => current ? { ...current, status: "unavailable" } : null));
    }, 10_000);
    return () => window.clearInterval(interval);
  }, [client, token]);

  async function handleLogin(username: string, password: string) {
    setBusy(true); setLoginError("");
    try {
      const response = await ApiClient.login(username, password);
      localStorage.setItem(TOKEN_KEY, response.access_token);
      localStorage.setItem(USER_KEY, JSON.stringify(response.user));
      setNotice(null); setPage("dashboard"); setToken(response.access_token); setUser(response.user);
    } catch (error) {
      setLoginError(error instanceof Error ? error.message : "登录失败");
    } finally { setBusy(false); }
  }

  function logout() {
    localStorage.removeItem(TOKEN_KEY); localStorage.removeItem(USER_KEY);
    setToken(""); setUser(null); setPage("dashboard"); setDashboard(null); setSelected(null); setNotice(null); setAudit([]); setModelCalls([]); setOpportunityModelStatus(null);
  }

  async function selectOpportunity(item: Opportunity) {
    setLoading(true);
    try { setSelected(await client.getOpportunity(item.id)); }
    catch (error) { showError(error); }
    finally { setLoading(false); }
  }

  async function runAgent(targetDate?: string, minAmount?: number, maxAmount?: number) {
    setBusy(true);
    try {
      const run = await client.runSourceAgent(targetDate, minAmount, maxAmount);
      if (run.status === "failed") {
        showError(new Error(`巡检失败，已转入人工待办${run.error ? `：${run.error}` : ""}`));
      } else if (["queued", "running"].includes(run.status)) {
        showSuccess("公开信源采集已进入任务队列");
      } else {
        showSuccess("公告和招标文件已入库，等待 09:10 自动尽调");
      }
      await loadWorkspace();
    }
    catch (error) { showError(error); }
    finally { setBusy(false); }
  }

  async function testGateway() {
    setTestingGateway(true);
    try {
      const result = await client.testModelGateway();
      showSuccess(`模型连接正常，耗时 ${result.latency_ms} ms`);
      await loadWorkspace();
    } catch (error) { showError(error); }
    finally { setTestingGateway(false); }
  }

  async function resumeAgent(taskId: string) {
    setBusy(true);
    try {
      const run = await client.resumeAgentRun(taskId);
      if (run.status === "failed") {
        showError(new Error(`恢复失败，已保留人工接管${run.error ? `：${run.error}` : ""}`));
      } else if (["queued", "running"].includes(run.status)) {
        showSuccess("Agent 恢复请求已进入队列，将从检查点继续");
      } else {
        showSuccess("Agent 已从检查点恢复，等待人工确认结果");
      }
      await loadWorkspace();
    }
    catch (error) { showError(error); }
    finally { setBusy(false); }
  }

  async function submitImport(payload: Record<string, unknown>, files: File[]) {
    setBusy(true);
    try { const item = await client.uploadManuallyInvestigatedOpportunity(payload, files); setShowImport(false); showSuccess("公告资料已上传，项目已进入材料确定"); await loadWorkspace(); setSelected(item); }
    catch (error) { showError(error); }
    finally { setBusy(false); }
  }

  async function handleDetailAction(key: string) {
    if (!selected) return;
    if (key === "export") {
      setBusy(true);
      try {
        const blob = await client.downloadBidDocument(selected.id);
        const url = URL.createObjectURL(blob); const anchor = document.createElement("a");
        anchor.href = url; anchor.download = `中徽投标文件-${selected.id}.docx`; anchor.click(); URL.revokeObjectURL(url);
        showSuccess("投标文件已导出");
      } catch (error) { showError(error); }
      finally { setBusy(false); }
      return;
    }
    if (key === "screening_follow_up" || key === "screening_ignore") {
      setScreeningAction(key === "screening_follow_up" ? "follow_up" : "ignore");
      return;
    }
    setDialogAction(key);
  }

  async function submitScreeningReview(payload: { action: "follow_up" | "ignore"; reason: string }) {
    if (!selected) return;
    setBusy(true);
    try {
      const next = await client.screeningReview(selected.id, payload);
      setSelected(next);
      setScreeningAction(null);
      showSuccess(payload.action === "follow_up" ? "已提交继续跟进" : "已忽略并归档");
      await loadWorkspace();
    } catch (error) { showError(error); }
    finally { setBusy(false); }
  }

  async function submitAction(payload: Record<string, unknown>) {
    if (!selected || !dialogAction) return;
    const paths: Record<string, string> = { confirm: "confirm", decision: "decision", materials: "materials/confirm", draft: "draft", review: "review", revise: "revise", final: "final-decision", upload: "mark-uploaded", result: "result" };
    setBusy(true);
    try {
      const next = dialogAction === "qualification"
        ? await client.updateQualificationAssessment(selected.id, payload)
        : await client.postOpportunityAction(selected.id, paths[dialogAction], payload);
      setSelected(next); setDialogAction(null); showSuccess("流程状态已更新"); await loadWorkspace();
    } catch (error) { showError(error); }
    finally { setBusy(false); }
  }

  async function submitEvidence(payload: Record<string, unknown>, files: File[]) {
    if (!evidenceDialog) return;
    setBusy(true);
    try {
      const saved = evidenceDialog === "new"
        ? await client.createEvidence(payload)
        : await client.updateEvidence(evidenceDialog.id, payload);
      if (files.length) await client.uploadEvidenceFiles(saved.id, files);
      setEvidenceDialog(null); showSuccess(files.length ? `企业资料已上传，${files.length} 份附件已自动通过并可引用` : "企业资料已保存，上传证明文件后将自动通过"); await loadWorkspace();
    } catch (error) { showError(error); }
    finally { setBusy(false); }
  }

  async function submitSourceCollection(payload: { source_url: string; target_date?: string; min_amount?: number; max_amount?: number }) {
    setBusy(true);
    try {
      const run = await client.collectOpportunitySource(payload);
      setShowSourceCollection(false);
      if (run.status === "failed") showError(new Error(run.error || "信源抓取失败，已转入人工待办"));
      else showSuccess("信源公告和招标文件已加入机会中心，等待 09:10 自动尽调");
      await loadWorkspace();
    } catch (error) { showError(error); }
    finally { setBusy(false); }
  }

  async function updateSourceSettings(code: string, enabled: boolean, interval: 30 | 60 | 120 | 1440) {
    await client.updateSourceSettings(code, enabled, interval);
    await loadWorkspace();
  }

  async function collectConfiguredUrl(url: string) {
    const run = await client.collectOpportunitySource({ source_url: url });
    await loadWorkspace();
    return run;
  }

  async function submitQualificationEntries(entries: QualificationSubmission[]) {
    if (!qualificationDialog || !entries.length) return;
    setBusy(true);
    try {
      for (const entry of entries) {
        const saved = entry.itemId !== undefined
          ? await client.updateEvidence(entry.itemId, entry.payload)
          : await client.createEvidence(entry.payload);
        if (entry.files.length) await client.uploadEvidenceFiles(saved.id, entry.files);
      }
      setQualificationDialog(null);
      const fileCount = entries.reduce((total, entry) => total + entry.files.length, 0);
      showSuccess(fileCount
        ? `企业资质已上传 ${fileCount} 份附件，已自动通过并可引用`
        : entries.length > 1 ? `已保存 ${entries.length} 条企业资质` : "企业资质已保存");
      await loadWorkspace();
    } catch (error) { showError(error); }
    finally { setBusy(false); }
  }

  async function submitEnterpriseRecords(entries: EnterpriseRecordSubmission[]) {
    if (!enterpriseRecordDialog || !entries.length) return;
    setBusy(true);
    try {
      for (const entry of entries) {
        const saved = entry.itemId !== undefined
          ? await client.updateEvidence(entry.itemId, entry.payload)
          : await client.createEvidence(entry.payload);
        if (entry.files.length) await client.uploadEvidenceFiles(saved.id, entry.files);
      }
      const categoryLabel = evidenceCategoryLabel(enterpriseRecordDialog.category);
      const fileCount = entries.reduce((total, entry) => total + entry.files.length, 0);
      setEnterpriseRecordDialog(null);
      showSuccess(fileCount
        ? `${categoryLabel}已上传 ${fileCount} 份附件，已自动通过并可引用`
        : entries.length > 1 ? `已保存 ${entries.length} 条${categoryLabel}` : `${categoryLabel}已保存`);
      await loadWorkspace();
    } catch (error) { showError(error); }
    finally { setBusy(false); }
  }

  async function submitProjectPackage(payload: Record<string, unknown>, files: File[]) {
    if (!projectDialog) return;
    setBusy(true);
    try {
      if (files.length) {
        await client.createProjectPackageFromFolder(
          payload,
          files,
          projectDialog.item?.id,
        );
      } else if (projectDialog.item) {
        await client.updateEvidence(projectDialog.item.id, payload);
      }
      setProjectDialog(null);
      showSuccess(files.length ? `项目资料包已上传，${files.length} 份文件已自动通过并可引用` : "项目资料包信息已更新");
      await loadWorkspace();
    } catch (error) { showError(error); }
    finally { setBusy(false); }
  }

  async function submitProjectPackages(projects: ProjectPackageSubmission[]) {
    if (!projectDialog || projectDialog.item || !projects.length) return;
    setBusy(true);
    try {
      const saved = await client.createProjectPackagesFromFolders(projects);
      const fileCount = projects.reduce((total, project) => total + project.files.length, 0);
      setProjectDialog(null);
      showSuccess(`已录入 ${saved.length} 个项目资料包，${fileCount} 份文件已自动通过并可引用`);
      await loadWorkspace();
    } catch (error) {
      setProjectDialog(null);
      await loadWorkspace();
      const message = error instanceof Error ? error.message : "操作失败";
      showError(new Error(`批量录入未全部完成，项目清单已刷新，请核对后补录。${message}`));
    } finally {
      setBusy(false);
    }
  }

  async function downloadEvidence(item: EvidenceItem, attachment: EvidenceAttachment) {
    setBusy(true);
    try {
      const blob = await client.downloadEvidenceFile(item.id, attachment.id);
      const url = URL.createObjectURL(blob); const anchor = document.createElement("a");
      anchor.href = url; anchor.download = attachment.original_filename || `企业资料-${item.id}`; anchor.click(); URL.revokeObjectURL(url);
      showSuccess("企业资料文件已下载");
    } catch (error) { showError(error); }
    finally { setBusy(false); }
  }

  async function deleteEvidence(item: EvidenceItem) {
    setBusy(true);
    try {
      await client.deleteEvidence(item.id);
      showSuccess(item.metadata?.record_kind === "project_package" ? "项目资料包已删除" : "企业资料已删除");
      await loadWorkspace();
    } catch (error) { showError(error); }
    finally { setBusy(false); }
  }

  async function deleteEvidenceAttachment(item: EvidenceItem, attachment: EvidenceAttachment) {
    setBusy(true);
    try {
      const updated = await client.deleteEvidenceAttachment(item.id, attachment.id);
      setEvidence((current) => current.map((candidate) => candidate.id === updated.id ? updated : candidate));
      showSuccess(`文件“${attachment.original_filename}”已删除`);
    } catch (error) { showError(error); }
    finally { setBusy(false); }
  }

  async function downloadOpportunityFile(item: Opportunity, attachmentId: string, filename: string) {
    setBusy(true);
    try {
      const blob = await client.downloadOpportunityFile(item.id, attachmentId);
      const url = URL.createObjectURL(blob); const anchor = document.createElement("a");
      anchor.href = url; anchor.download = filename; anchor.click(); URL.revokeObjectURL(url);
      showSuccess("公告文件已下载");
    } catch (error) { showError(error); }
    finally { setBusy(false); }
  }

  async function downloadBidDocumentFromWorkbench(item: Opportunity) {
    setBusy(true);
    try {
      const blob = await client.downloadBidDocument(item.id);
      const url = URL.createObjectURL(blob); const anchor = document.createElement("a");
      anchor.href = url; anchor.download = `中徽投标文件-${item.id}.docx`; anchor.click(); URL.revokeObjectURL(url);
      showSuccess("投标文件已导出");
    } catch (error) {
      showError(error);
      throw error;
    } finally { setBusy(false); }
  }

  async function uploadBackgroundFilesFromWorkbench(
    item: Opportunity,
    category: "tender_document" | "drawings" | "bill_of_quantities" | "site_survey_photos" | "construction_organization_requirements" | "other",
    files: File[],
  ) {
    setBusy(true);
    try {
      const updated = await client.uploadOpportunityBackgroundFiles(item.id, category, files);
      showSuccess(`已归档 ${files.length} 份项目背景资料`);
      await loadWorkspace();
      return updated;
    } catch (error) {
      showError(error);
      throw error;
    } finally { setBusy(false); }
  }

  async function startConstructionDraftFromWorkbench(item: Opportunity, guidance: string) {
    setBusy(true);
    try {
      const updated = await client.postOpportunityAction(item.id, "draft", {
        notes: guidance.trim() || "请依据已归档施工组织设计编制要求生成项目施工组织设计。",
      });
      showSuccess("AI 已完成施工组织设计初稿编制，项目已进入 AI 审查");
      await loadWorkspace();
      return updated;
    } catch (error) {
      showError(error);
      throw error;
    } finally { setBusy(false); }
  }

  async function confirmMaterialsFromWorkbench(item: Opportunity) {
    setBusy(true);
    try {
      const updated = await client.postOpportunityAction(item.id, "materials/confirm");
      showSuccess("项目背景资料已确认，项目已进入施工组织设计编制");
      await loadWorkspace();
      return updated;
    } catch (error) {
      showError(error);
      throw error;
    } finally { setBusy(false); }
  }

  async function reopenMaterialsFromWorkbench(item: Opportunity) {
    setBusy(true);
    try {
      const updated = await client.postOpportunityAction(item.id, "materials/reopen");
      showSuccess("项目已退回项目背景资料，可补充或调整资料后再次编制");
      await loadWorkspace();
      return updated;
    } catch (error) {
      showError(error);
      throw error;
    } finally { setBusy(false); }
  }

  async function startReviewFromWorkbench(item: Opportunity, rules: string) {
    setBusy(true);
    try {
      const updated = await client.postOpportunityAction(item.id, "review", {
        roles: ["site_technical_lead", "evaluation_expert"],
        rules: rules.trim(),
      });
      showSuccess("AI审查已完成，结果已进入人工复核");
      await loadWorkspace();
      return updated;
    } catch (error) {
      showError(error);
      throw error;
    } finally { setBusy(false); }
  }

  async function submitHumanReviewFromWorkbench(
    item: Opportunity,
    action: "approve" | "revise" | "reject",
    remarks: string,
    files: File[],
  ) {
    setBusy(true);
    try {
      const updated = await client.submitHumanReview(item.id, action, remarks, files);
      showSuccess(action === "approve" ? "人工审核已通过，项目进入人工上传" : "人工审核意见与文件已归档，项目已退回施工组织设计编制");
      await loadWorkspace();
      return updated;
    } catch (error) {
      showError(error);
      throw error;
    } finally { setBusy(false); }
  }

  async function archiveSubmittedFromWorkbench(item: Opportunity) {
    setBusy(true);
    try {
      const delivered = await client.postOpportunityAction(item.id, "mark-uploaded", {
        delivery_channel: "email",
        email_delivered: true,
        bid_submitted: true,
      });
      showSuccess("邮箱投递已登记，项目已归档到已投项目");
      await loadWorkspace();
      return delivered;
    } catch (error) {
      showError(error);
      throw error;
    } finally { setBusy(false); }
  }

  async function archiveFollowableFromWorkbench(item: Opportunity) {
    setBusy(true);
    try {
      const updated = await client.postOpportunityAction(item.id, "archive");
      showSuccess("项目已归档，可在“存档”中查看");
      await loadWorkspace();
      return updated;
    } catch (error) {
      showError(error);
      throw error;
    } finally { setBusy(false); }
  }

  async function updateDiscoveryFromWorkbench(
    item: Opportunity,
    payload: { title: string; region: string; amount: number | null; deadline: string | null },
  ) {
    setBusy(true);
    try {
      const updated = await client.updateScreeningDetails(item.id, payload);
      showSuccess("发现机会已按人工信息更新");
      await loadWorkspace();
      return updated;
    } catch (error) {
      showError(error);
      throw error;
    } finally { setBusy(false); }
  }

  async function reviewDiscoveryFromWorkbench(
    item: Opportunity,
    action: "follow_up" | "ignore",
    reason: string,
  ) {
    setBusy(true);
    try {
      const updated = await client.screeningReview(item.id, { action, reason });
      showSuccess(action === "follow_up" ? "项目已进入可跟进项目" : "项目已归档");
      await loadWorkspace();
      return updated;
    } catch (error) {
      showError(error);
      throw error;
    } finally { setBusy(false); }
  }

  async function recordResultFromWorkbench(item: Opportunity, payload: { result: string; actual_cost: number | null; actual_revenue: number | null; payment_days: number | null }) {
    setBusy(true);
    try {
      const updated = await client.postOpportunityAction(item.id, "result", payload);
      showSuccess("投标结果已保存，项目状态与审计台账已更新");
      await loadWorkspace();
      return updated;
    } catch (error) {
      showError(error);
      throw error;
    } finally { setBusy(false); }
  }

  function showError(error: unknown) { setNotice({ type: "error", text: error instanceof Error ? error.message : "操作失败" }); }
  function showSuccess(text: string) { setNotice({ type: "success", text }); }

  if (!token || !user) return <LoginPage onLogin={handleLogin} error={loginError} loading={busy} />;
  if (loading && !dashboard) return <LoadingScreen />;

  const pageContent = selected ? (
    <OpportunityDetail opportunity={selected} role={user.role} onBack={() => setSelected(null)} onAction={handleDetailAction} onDownloadNotice={(attachmentId, filename) => downloadOpportunityFile(selected, attachmentId, filename)} busy={busy} />
  ) : page === "dashboard" && dashboard ? (
    <DashboardPage data={dashboard} onSelect={selectOpportunity} onDownloadBidDocument={downloadBidDocumentFromWorkbench} onDownloadOpportunityFile={downloadOpportunityFile} onUploadBackgroundFiles={uploadBackgroundFilesFromWorkbench} onConfirmMaterials={confirmMaterialsFromWorkbench} onReopenMaterials={reopenMaterialsFromWorkbench} onStartConstructionDraft={startConstructionDraftFromWorkbench} onStartReview={startReviewFromWorkbench} onSubmitHumanReview={submitHumanReviewFromWorkbench} onArchiveSubmitted={archiveSubmittedFromWorkbench} onArchiveFollowable={archiveFollowableFromWorkbench} onUpdateDiscovery={updateDiscoveryFromWorkbench} onReviewDiscovery={reviewDiscoveryFromWorkbench} onRecordResult={recordResultFromWorkbench} />
  ) : page === "opportunities" ? (
    <OpportunitiesPage opportunities={opportunities} role={user.role} agentRuns={runs} modelStatus={opportunityModelStatus} onSelect={selectOpportunity} onImport={() => setShowImport(true)} onCollectSource={() => setShowSourceCollection(true)} onRunAgent={(minAmount, maxAmount) => runAgent(undefined, minAmount, maxAmount)} runningAgent={busy} />
  ) : page === "evidence" ? (
    <EvidencePage evidence={evidence} role={user.role} onCreate={() => setEvidenceDialog("new")} onEdit={setEvidenceDialog} onCreateStructured={(category) => setEnterpriseRecordDialog({ category, item: null })} onEditStructured={(category, item) => setEnterpriseRecordDialog({ category, item })} onCreateQualification={() => setQualificationDialog("new")} onEditQualification={setQualificationDialog} onCreateProject={(archiveCategory) => setProjectDialog({ archiveCategory, item: null })} onEditProject={(item) => setProjectDialog({ archiveCategory: normalizeProjectArchiveCategory(item.metadata?.project?.archive_category), item })} onDownload={downloadEvidence} onDelete={deleteEvidence} onDeleteAttachment={deleteEvidenceAttachment} />
  ) : page === "operations" ? (
    <OperationsPage sources={sources} opportunities={opportunities} runs={runs} role={user.role} onRun={runAgent} onResume={resumeAgent} onUpdateSource={user.role === "admin" ? updateSourceSettings : undefined} onCollectSource={user.role === "admin" ? collectConfiguredUrl : undefined} running={busy} gateway={gatewayStatus} onTestGateway={user.role === "admin" ? testGateway : undefined} testingGateway={testingGateway} />
  ) : (
    <AuditPage items={audit} modelCalls={modelCalls} gateway={gatewayStatus} />
  );

  return (
    <AppShell user={user} currentPage={page} onNavigate={(next) => { setPage(next); setSelected(null); }} onLogout={logout}>
      {loading ? <div className="loading-bar" aria-label="正在更新数据"><span /></div> : null}
      {pageContent}
      {dialogAction ? <ActionDialog actionKey={dialogAction} versionId={selected?.current_version?.id ?? null} initialContent={selected?.current_version?.content ?? ""} initialRequirements={selected?.qualification.items.map((item) => item.name ?? "").filter(Boolean) ?? []} onClose={() => setDialogAction(null)} onSubmit={submitAction} busy={busy} /> : null}
      {screeningAction && selected ? <ScreeningReviewDialog action={screeningAction} onClose={() => setScreeningAction(null)} onSubmit={submitScreeningReview} busy={busy} /> : null}
      {showImport ? <ManualImportDialog onClose={() => setShowImport(false)} onSubmit={submitImport} busy={busy} /> : null}
      {showSourceCollection ? <SourceCollectionDialog onClose={() => setShowSourceCollection(false)} onSubmit={submitSourceCollection} busy={busy} /> : null}
      {evidenceDialog ? <EvidenceDialog item={evidenceDialog === "new" ? null : evidenceDialog} onClose={() => setEvidenceDialog(null)} onSubmit={submitEvidence} busy={busy} /> : null}
      {qualificationDialog ? <EvidenceDialog mode="qualification" item={qualificationDialog === "new" ? null : qualificationDialog} onClose={() => setQualificationDialog(null)} onSubmit={submitEvidence} onSubmitQualificationBatch={submitQualificationEntries} busy={busy} /> : null}
      {enterpriseRecordDialog ? <EnterpriseRecordDialog category={enterpriseRecordDialog.category} item={enterpriseRecordDialog.item} onClose={() => setEnterpriseRecordDialog(null)} onSubmit={submitEnterpriseRecords} busy={busy} /> : null}
      {projectDialog ? <EvidenceDialog mode="project" item={projectDialog.item} initialProjectArchiveCategory={projectDialog.archiveCategory} onClose={() => setProjectDialog(null)} onSubmit={submitProjectPackage} onSubmitBatch={submitProjectPackages} busy={busy} /> : null}
      {notice ? <div className={`toast toast--${notice.type}`} role="status">{notice.type === "success" ? <CheckCircle2 aria-hidden="true" /> : <AlertCircle aria-hidden="true" />}<span>{notice.text}</span><button className="icon-button" type="button" aria-label="关闭通知" onClick={() => setNotice(null)}><X aria-hidden="true" /></button></div> : null}
    </AppShell>
  );
}

function parseStoredUser(): User | null { try { const value = localStorage.getItem(USER_KEY); return value ? JSON.parse(value) as User : null; } catch { return null; } }
function LoadingScreen() { return <main className="loading-screen"><LoaderCircle aria-hidden="true" /><strong>正在载入作业数据</strong></main>; }
