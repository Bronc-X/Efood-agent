import { type FormEvent, useMemo, useState } from "react";
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  ArrowRight,
  BookOpenCheck,
  BriefcaseBusiness,
  CalendarClock,
  CheckCheck,
  ChevronRight,
  Clock3,
  Download,
  ExternalLink,
  FileCheck2,
  FilePenLine,
  FileText,
  FolderKanban,
  HardHat,
  ListChecks,
  PencilLine,
  Radar,
  Save,
  ShieldCheck,
  Upload,
  WandSparkles,
  X,
} from "lucide-react";
import type { DashboardBucketKey, DashboardData, Opportunity } from "../types";
import { collectionLabel, diligenceLabel, OpportunityTable, relevanceLabel } from "../components/OpportunityTable";

const METRICS: Array<{
  key: DashboardBucketKey;
  label: string;
  description: string;
  icon: typeof Radar;
  tone: string;
}> = [
  { key: "discovered", label: "发现机会", description: "检索 Agent 搜索到的全部招标公告", icon: Radar, tone: "ink" },
  { key: "followable", label: "可跟进项目", description: "已人工决定适合中徽投标", icon: BriefcaseBusiness, tone: "green" },
  { key: "pending", label: "待处理事项", description: "已决定投标，等待材料确定", icon: Clock3, tone: "amber" },
  { key: "processing", label: "处理中", description: "已递交，等待投标过程或结果", icon: FolderKanban, tone: "blue" },
  { key: "submitted", label: "已投项目", description: "已生成标书并完成投标的项目", icon: CheckCheck, tone: "green" },
  { key: "due_pending", label: "临近截止与待办机会", description: "按投标截止时间排列的当前重点项目", icon: CalendarClock, tone: "amber" },
  { key: "maintenance", label: "后期运维项目", description: "已中标并进入履约、养护或运维跟踪", icon: HardHat, tone: "blue" },
  { key: "archived", label: "存档", description: "不投、已中标或未中标的归档项目", icon: Archive, tone: "ink" },
];

const TODAY_GROUPS = [
  { label: "AI审查待确认", description: "按现场施工技术负责人和评标专家角色审查标书", statuses: ["ai_review", "revision_required"], icon: ShieldCheck, tone: "review" },
  { label: "项目施工组织设计编制", description: "施工组织设计要求已确认，等待 AI 编制", statuses: ["drafting"], icon: FilePenLine, tone: "draft" },
  { label: "材料待补", description: "Gate 2 材料与目录待确认", statuses: ["material_confirmation"], icon: ListChecks, tone: "material" },
  { label: "人工审核与上传", description: "人工审核或人工上传待处理", statuses: ["final_review", "ready_to_upload"], icon: Upload, tone: "final" },
] as const;

const FOLLOWABLE_STAGE_STRIP = [
  { step: 1, label: "项目背景资料", statuses: ["needs_data", "ready_for_decision", "material_confirmation"], icon: ListChecks, tone: "material" },
  { step: 2, label: "项目施工组织设计编制", statuses: ["drafting"], icon: FilePenLine, tone: "draft" },
  { step: 3, label: "AI审查", statuses: ["ai_review", "revision_required"], icon: ShieldCheck, tone: "review" },
  { step: 4, label: "人工审核", statuses: ["final_review"], icon: FileCheck2, tone: "final" },
  { step: 5, label: "人工操作", statuses: ["ready_to_upload", "submitted"], icon: Upload, tone: "manual" },
] as const;

interface WorkPanel {
  title: string;
  description: string;
  items: Opportunity[];
  kind?: "work-bucket" | "followable" | "discovered";
}

type WorkflowView = "overview" | "materials" | "writer" | "review" | "confirm" | "manual";
type BackgroundFileCategory = "tender_document" | "drawings" | "bill_of_quantities" | "site_survey_photos" | "construction_organization_requirements" | "other";

interface DiscoveryDetails {
  title: string;
  region: string;
  amount: number | null;
  deadline: string | null;
}

const BACKGROUND_FILE_CATEGORIES: Array<{ key: BackgroundFileCategory; label: string; description: string; legacyCategories?: string[] }> = [
  { key: "tender_document", label: "招标文件", description: "招标公告、招标文件及补充文件", legacyCategories: ["notice_file"] },
  { key: "drawings", label: "图纸", description: "施工图、总平面图、节点图及 CAD 文件" },
  { key: "bill_of_quantities", label: "工程量清单", description: "工程量、控制价、计价表及说明" },
  { key: "site_survey_photos", label: "现场踏勘照片", description: "现场照片、视频、记录和踏勘说明" },
  { key: "other", label: "其它文件", description: "往来函件、补遗、会议纪要及其它资料" },
];

export function DashboardPage({
  data,
  onSelect,
  onDownloadBidDocument,
  onDownloadOpportunityFile,
  onUploadBackgroundFiles,
  onConfirmMaterials,
  onReopenMaterials,
  onStartConstructionDraft,
  onStartReview,
  onSubmitHumanReview,
  onArchiveSubmitted,
  onArchiveFollowable,
  onUpdateDiscovery,
  onReviewDiscovery,
  onRecordResult,
}: {
  data: DashboardData;
  onSelect: (opportunity: Opportunity) => void;
  onDownloadBidDocument?: (opportunity: Opportunity) => Promise<void>;
  onDownloadOpportunityFile?: (opportunity: Opportunity, attachmentId: string, filename: string) => Promise<void>;
  onUploadBackgroundFiles?: (opportunity: Opportunity, category: BackgroundFileCategory, files: File[]) => Promise<Opportunity>;
  onConfirmMaterials?: (opportunity: Opportunity) => Promise<Opportunity>;
  onReopenMaterials?: (opportunity: Opportunity) => Promise<Opportunity>;
  onStartConstructionDraft?: (opportunity: Opportunity, guidance: string) => Promise<Opportunity>;
  onStartReview?: (opportunity: Opportunity, rules: string) => Promise<Opportunity>;
  onSubmitHumanReview?: (opportunity: Opportunity, action: "approve" | "revise" | "reject", remarks: string, files: File[]) => Promise<Opportunity>;
  onArchiveSubmitted?: (opportunity: Opportunity) => Promise<Opportunity>;
  onArchiveFollowable?: (opportunity: Opportunity) => Promise<Opportunity>;
  onUpdateDiscovery?: (opportunity: Opportunity, payload: DiscoveryDetails) => Promise<Opportunity>;
  onReviewDiscovery?: (opportunity: Opportunity, action: "follow_up" | "ignore", reason: string) => Promise<Opportunity>;
  onRecordResult?: (opportunity: Opportunity, payload: { result: string; actual_cost: number | null; actual_revenue: number | null; payment_days: number | null }) => Promise<Opportunity>;
}) {
  const [panel, setPanel] = useState<WorkPanel | null>(null);
  const [sortBy, setSortBy] = useState<"deadline" | "amount">("deadline");
  const [archivingOpportunityId, setArchivingOpportunityId] = useState<number | null>(null);
  const [panelFeedback, setPanelFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [discoveryItems, setDiscoveryItems] = useState<Opportunity[]>([]);
  const [discoveryEditor, setDiscoveryEditor] = useState<Opportunity | null>(null);
  const [workflowView, setWorkflowView] = useState<WorkflowView>("overview");
  const [activeOpportunity, setActiveOpportunity] = useState<Opportunity | null>(null);
  const [workflowUpdates, setWorkflowUpdates] = useState<Opportunity[]>([]);
  const [previewWorkflowIds, setPreviewWorkflowIds] = useState<number[]>([]);
  const [previewSubmittedItems, setPreviewSubmittedItems] = useState<Opportunity[]>([]);
  const workBuckets = useMemo(() => {
    const updatesById = new Map(workflowUpdates.map((item) => [item.id, item]));
    const baseBuckets = Object.fromEntries(
      Object.entries(data.work_buckets).map(([key, items]) => [key, items.map((item) => updatesById.get(item.id) ?? item)]),
    ) as DashboardData["work_buckets"];
    if (!previewSubmittedItems.length) return baseBuckets;
    const previewIds = new Set(previewSubmittedItems.map((item) => item.id));
    const nextBuckets = Object.fromEntries(
      Object.entries(baseBuckets).map(([key, items]) => [key, items.filter((item) => !previewIds.has(item.id))]),
    ) as DashboardData["work_buckets"];
    nextBuckets.submitted = uniqueByOpportunityId([...nextBuckets.submitted, ...previewSubmittedItems]);
    return nextBuckets;
  }, [data.work_buckets, previewSubmittedItems, workflowUpdates]);
  const counts = useMemo(() => {
    if (!previewSubmittedItems.length) return data.counts;
    const previewIds = new Set(previewSubmittedItems.map((item) => item.id));
    return (Object.keys(data.counts) as DashboardBucketKey[]).reduce<DashboardData["counts"]>((result, key) => {
      const removed = data.work_buckets[key].filter((item) => previewIds.has(item.id)).length;
      const added = workBuckets[key].filter((item) => previewIds.has(item.id)).length;
      result[key] = Math.max(0, data.counts[key] - removed + added);
      return result;
    }, { ...data.counts });
  }, [data.counts, data.work_buckets, previewSubmittedItems, workBuckets]);
  const opportunities = useMemo(() => uniqueOpportunities(workBuckets), [workBuckets]);
  const today = TODAY_GROUPS.map((group) => ({
    ...group,
    items: opportunities.filter((item) => group.statuses.includes(item.status as never)),
  }));
  const pendingTotal = today.reduce((sum, group) => sum + group.items.length, 0);

  function openPanel(title: string, description: string, items: Opportunity[]) {
    setPanelFeedback(null);
    setPanel({ title, description, items });
  }

  function openDataPanel(title: string, description: string, items: Opportunity[]) {
    if (items.length || !opportunities.length) {
      openPanel(title, description, items);
      return;
    }
    openPanel(`${title} · 流程预演`, `${description}；当前正式队列为空，以下真实公告仅用于交互预演`, opportunities);
  }

  function openDiscoveryProjects() {
    setPanelFeedback(null);
    setDiscoveryItems(workBuckets.discovered);
    setPanel({
      title: "发现机会",
      description: "检索 Agent 发现的公开招标线索；人工核对或修正信息后，可归档或转入可跟进项目。",
      items: workBuckets.discovered,
      kind: "discovered",
    });
  }

  function openWorkflow(view: Exclude<WorkflowView, "overview">, item: Opportunity) {
    setActiveOpportunity(item);
    setWorkflowView(view);
  }

  function openFollowableProjects(items = workBuckets.followable) {
    setPanelFeedback(null);
    setPanel({
      title: "可跟进的项目",
      description: "人工选择继续跟进或已通过投标决策的项目；可按截止时间或金额排序后进入项目资料填写。",
      items,
      kind: "followable",
    });
  }

  function openDiscoveryEditor(item: Opportunity) {
    setPanel(null);
    setDiscoveryEditor(item);
  }

  function returnToDiscoveryProjects() {
    setDiscoveryEditor(null);
    setPanelFeedback(null);
    setPanel({
      title: "发现机会",
      description: "检索 Agent 发现的公开招标线索；人工核对或修正信息后，可归档或转入可跟进项目。",
      items: discoveryItems,
      kind: "discovered",
    });
  }

  async function updateDiscoveryDetails(item: Opportunity, payload: DiscoveryDetails) {
    if (!onUpdateDiscovery) throw new Error("当前账号没有编辑发现机会的权限");
    const updated = await onUpdateDiscovery(item, payload);
    setDiscoveryItems((current) => current.map((candidate) => candidate.id === updated.id ? updated : candidate));
    return updated;
  }

  function completeDiscoveryReview(item: Opportunity, action: "follow_up" | "ignore") {
    const remaining = discoveryItems.filter((candidate) => candidate.id !== item.id);
    setDiscoveryItems(remaining);
    setDiscoveryEditor(null);
    if (action === "ignore") {
      setPanel({
        title: "发现机会",
        description: "检索 Agent 发现的公开招标线索；人工核对或修正信息后，可归档或转入可跟进项目。",
        items: remaining,
        kind: "discovered",
      });
      setPanelFeedback({ type: "success", text: `“${item.title}”已归档。` });
      return;
    }
    const followable = uniqueByOpportunityId([...workBuckets.followable, item]);
    setPanel({
      title: "可跟进的项目",
      description: "人工选择继续跟进或已通过投标决策的项目；可按截止时间或金额排序后进入项目资料填写。",
      items: followable,
      kind: "followable",
    });
    setPanelFeedback({ type: "success", text: `“${item.title}”已进入可跟进项目。` });
  }

  async function archiveFollowableProject(item: Opportunity) {
    if (!onArchiveFollowable) return;
    setArchivingOpportunityId(item.id);
    setPanelFeedback(null);
    try {
      await onArchiveFollowable(item);
      setPanel((current) => current ? { ...current, items: current.items.filter((candidate) => candidate.id !== item.id) } : current);
      setPanelFeedback({ type: "success", text: `“${item.title}”已归档。` });
    } catch (reason) {
      setPanelFeedback({ type: "error", text: reason instanceof Error ? reason.message : "归档未完成，请稍后重试或转人工处理。" });
    } finally {
      setArchivingOpportunityId(null);
    }
  }

  function closeWorkflow() {
    setWorkflowView("overview");
    setActiveOpportunity(null);
  }

  function applyWorkflowUpdate(updated: Opportunity) {
    setActiveOpportunity(updated);
    setWorkflowUpdates((current) => [...current.filter((item) => item.id !== updated.id), updated]);
  }

  function applyPreviewWorkflowUpdate(item: Opportunity, status: Opportunity["status"]) {
    setPreviewWorkflowIds((current) => current.includes(item.id) ? current : [...current, item.id]);
    applyWorkflowUpdate({ ...item, status });
  }

  async function confirmWorkflowMaterials(item: Opportunity) {
    if (!onConfirmMaterials) throw new Error("当前账号无法确认项目背景资料，请转人工接管。");
    const updated = await onConfirmMaterials(item);
    applyWorkflowUpdate(updated);
    return updated;
  }

  async function reopenWorkflowMaterials(item: Opportunity) {
    if (!onReopenMaterials) throw new Error("当前账号无法退回项目背景资料，请转人工接管。");
    const updated = await onReopenMaterials(item);
    applyWorkflowUpdate(updated);
    return updated;
  }

  function archivePreviewProject(item: Opportunity) {
    const submitted = { ...item, status: "submitted" };
    setPreviewSubmittedItems((current) => uniqueByOpportunityId([...current, submitted]));
    setActiveOpportunity(submitted);
  }

  function openActiveProject() {
    if (!activeOpportunity) return;
    const opportunity = activeOpportunity;
    closeWorkflow();
    onSelect(opportunity);
  }

  return (
    <main className="workspace-page workbench-page">
      <header className="page-heading page-heading--dashboard">
        <div>
          <p className="page-kicker">{formatToday()}</p>
          <h1>作业台</h1>
          <p className="workbench-heading-note">已通过 Gate 1 的项目在此推进材料、编制、审查和人工交付</p>
        </div>
        <div className="workbench-heading-actions">
          <button className="button button--ghost" type="button" onClick={() => openPanel("本周执行统计", "本周进入投标执行链路的真实项目", opportunities)}>
            <CalendarClock aria-hidden="true" />本周统计
          </button>
          <div className="operator-line">
            <span>{roleLabel(data.current_user.role)}</span>
            <strong>{data.current_user.full_name}</strong>
          </div>
        </div>
      </header>

      <section className="workbench-priority-band" aria-labelledby="today-heading">
        <div className="workbench-band-heading">
          <div><span>PRIORITY</span><h2 id="today-heading">今日待办</h2></div>
          <strong>{pendingTotal} 项待处理</strong>
        </div>
        <div className="workbench-todo-grid">
          {today.map(({ label, description, items, icon: Icon, tone }) => (
            <button
              className={`workbench-todo workbench-todo--${tone}`}
              key={label}
              type="button"
              onClick={() => openDataPanel(label, description, items)}
              aria-label={`${label} ${items.length} 项，查看详情`}
            >
              <span className="workbench-todo__icon"><Icon aria-hidden="true" /></span>
              <span className="workbench-todo__copy">
                <strong>{label}</strong>
                <small>{items[0] ? `${items[0].title} · ${workStatusHint(items[0])}` : "当前无待处理项目"}</small>
              </span>
              <b>{items.length}</b>
              <ChevronRight aria-hidden="true" />
            </button>
          ))}
        </div>
      </section>

      <section className="workspace-section workbench-board-section" aria-labelledby="board-heading">
        <div className="section-title-row section-title-row--action">
          <div><span>FOLLOW-UP PROJECTS</span><h2 id="board-heading">可跟进的项目</h2></div>
          <button className="button button--primary" type="button" onClick={() => openFollowableProjects()}><BriefcaseBusiness aria-hidden="true" />查看项目列表</button>
        </div>
        <p className="workbench-followable-summary">共 {workBuckets.followable.length} 个已选择继续跟进或通过投标决策的项目。打开列表后可按截止时间或金额排序，查看每项当前执行阶段并开始填写项目资料。</p>
        <div className="workbench-stage-strip" aria-label="可跟进项目执行阶段">
          {FOLLOWABLE_STAGE_STRIP.map(({ step, label, statuses, icon: Icon, tone }) => {
            const count = workBuckets.followable.filter((item) => statuses.includes(item.status as never)).length;
            return <article className={`workbench-stage-strip__item workbench-stage-strip__item--${tone}`} key={label} aria-label={`${step}. ${label} ${count} 个项目`}>
              <Icon aria-hidden="true" /><strong>{step}. {label}</strong><b>{count}</b>
            </article>;
          })}
        </div>
        <div className="workbench-stage-projects" aria-label="按执行阶段划分的项目">
          {FOLLOWABLE_STAGE_STRIP.map(({ step, label, statuses, tone }) => {
            const items = workBuckets.followable.filter((item) => statuses.includes(item.status as never));
            return <section className={`workbench-stage-projects__column workbench-stage-projects__column--${tone}`} key={label} aria-label={`${step}. ${label}项目`}>
              {items.length ? items.map((item) => <button key={item.id} type="button" title={item.title} onClick={() => openWorkflow(workflowViewForOpportunity(item), item)}>{item.title}</button>) : <span>暂无项目</span>}
            </section>;
          })}
        </div>
      </section>

      <section className="workspace-section workbench-buckets" aria-labelledby="buckets-heading">
        <div className="section-title-row"><div><span>ALL WORK</span><h2 id="buckets-heading">全部工作分类</h2></div><p>发现、执行、结果与运维完整入口</p></div>
        <div className="metric-ledger" aria-label="今日作业分类">
          {METRICS.map(({ key, label, description, icon: Icon, tone }, index) => (
            <button
              className={`metric-ledger__item metric-ledger__item--${tone}`}
              key={key}
              type="button"
              onClick={() => key === "discovered" ? openDiscoveryProjects() : key === "followable" ? openFollowableProjects() : openDataPanel(label, description, workBuckets[key])}
              aria-label={`${label} ${counts[key]} 项，查看详情`}
            >
              <span className="metric-ledger__index">{String(index + 1).padStart(2, "0")}</span>
              <Icon aria-hidden="true" />
              <span className="metric-ledger__copy"><span>{label}</span><small>{description}</small></span>
              <strong>{counts[key]}</strong>
            </button>
          ))}
        </div>
      </section>

      {panel ? (
        <div className="dialog-backdrop" role="presentation">
          <section className="action-dialog action-dialog--work-bucket" role="dialog" aria-modal="true" aria-labelledby="bucket-title">
            <header>
              <div><span>{panel.description}</span><h2 id="bucket-title">{panel.title}</h2></div>
              <button className="icon-button" type="button" onClick={() => setPanel(null)} aria-label="关闭"><X aria-hidden="true" /></button>
            </header>
            <div className="work-bucket-dialog__body">
              {panel.kind === "discovered" ? <>
                <DiscoveryOpportunityTable
                  opportunities={panel.items}
                  onEdit={openDiscoveryEditor}
                  canEdit={Boolean(onUpdateDiscovery && onReviewDiscovery)}
                />
                {panelFeedback ? <div className={`workbench-flow-notice${panelFeedback.type === "error" ? " workbench-flow-notice--error" : ""}`} role={panelFeedback.type === "error" ? "alert" : "status"}>{panelFeedback.type === "success" ? <CheckCheck aria-hidden="true" /> : <AlertTriangle aria-hidden="true" />}{panelFeedback.text}</div> : null}
              </> : panel.kind === "followable" ? <>
                <div className="workbench-followable-toolbar">
                  <div className="workbench-sort" aria-label="项目排序方式">
                    <button type="button" aria-pressed={sortBy === "deadline"} onClick={() => setSortBy("deadline")}>按截止排序</button>
                    <button type="button" aria-pressed={sortBy === "amount"} onClick={() => setSortBy("amount")}>按金额排序</button>
                  </div>
                  <span>{panel.items.length} 个项目</span>
                </div>
                <div className="workbench-followable-list" aria-label="可跟进项目列表">
                  {sortOpportunities(panel.items, sortBy).map((item) => <article key={item.id}>
                    <div><strong>{item.title}</strong><span>{item.region} · {formatWan(item.amount)} · {formatDeadline(item.deadline)}</span></div>
                    <button className={`workbench-status workbench-status--${statusTone(item.status)}`} type="button" onClick={() => { setPanel(null); openWorkflow(workflowViewForOpportunity(item), item); }} aria-label={`${item.title} 当前阶段：${workflowStageLabel(item.status)}`}>{workflowStageLabel(item.status)}</button>
                    <div className="workbench-followable-actions"><button className="button button--primary" type="button" onClick={() => { setPanel(null); openWorkflow("materials", item); }}><FileText aria-hidden="true" />开始填写</button><button className="button button--ghost" type="button" disabled={archivingOpportunityId !== null || !onArchiveFollowable} onClick={() => { void archiveFollowableProject(item); }}><Archive aria-hidden="true" />{archivingOpportunityId === item.id ? "归档中" : "归档"}</button></div>
                  </article>)}
                  {!panel.items.length ? <div className="workbench-panel-empty">当前没有可跟进的项目。</div> : null}
                </div>
                {panelFeedback ? <div className={`workbench-flow-notice${panelFeedback.type === "error" ? " workbench-flow-notice--error" : ""}`} role={panelFeedback.type === "error" ? "alert" : "status"}>{panelFeedback.type === "success" ? <CheckCheck aria-hidden="true" /> : <AlertTriangle aria-hidden="true" />}{panelFeedback.text}</div> : null}
              </> : <OpportunityTable opportunities={panel.items} onSelect={(item) => { setPanel(null); onSelect(item); }} />}
            </div>
          </section>
        </div>
      ) : null}
      {discoveryEditor ? <DiscoveryEditorDialog
        key={discoveryEditor.id}
        opportunity={discoveryEditor}
        onBack={returnToDiscoveryProjects}
        onSave={updateDiscoveryDetails}
        onReview={onReviewDiscovery}
        onComplete={completeDiscoveryReview}
      /> : null}
      {workflowView !== "overview" && activeOpportunity ? (
        <div className="dialog-backdrop" role="presentation">
          <section className="action-dialog action-dialog--workbench-flow" role="dialog" aria-modal="true" aria-label="项目工作流">
            <WorkbenchWorkflow
              view={workflowView}
              opportunity={activeOpportunity}
              onBack={closeWorkflow}
              onNavigate={setWorkflowView}
              onOpenProject={openActiveProject}
              onDownloadBidDocument={onDownloadBidDocument}
              onDownloadOpportunityFile={onDownloadOpportunityFile}
              onUploadBackgroundFiles={onUploadBackgroundFiles ? async (item, category, files) => {
                const updated = await onUploadBackgroundFiles(item, category, files);
                setActiveOpportunity(updated);
                return updated;
              } : undefined}
              onConfirmMaterials={onConfirmMaterials ? confirmWorkflowMaterials : undefined}
              onReopenMaterials={onReopenMaterials ? reopenWorkflowMaterials : undefined}
              onStartConstructionDraft={onStartConstructionDraft ? async (item, guidance) => {
                const updated = await onStartConstructionDraft(item, guidance);
                applyWorkflowUpdate(updated);
                return updated;
              } : undefined}
              onStartReview={onStartReview ? async (item, rules) => {
                const updated = await onStartReview(item, rules);
                setActiveOpportunity(updated);
                return updated;
              } : undefined}
              onSubmitHumanReview={onSubmitHumanReview ? async (item, action, remarks, files) => {
                const updated = await onSubmitHumanReview(item, action, remarks, files);
                setActiveOpportunity(updated);
                return updated;
              } : undefined}
              onArchiveSubmitted={onArchiveSubmitted ? async (item) => {
                const updated = await onArchiveSubmitted(item);
                setActiveOpportunity(updated);
                return updated;
              } : undefined}
              onPreviewTransition={applyPreviewWorkflowUpdate}
              onPreviewArchive={archivePreviewProject}
              isPreviewProject={previewWorkflowIds.includes(activeOpportunity.id) || previewSubmittedItems.some((item) => item.id === activeOpportunity.id)}
              onRecordResult={onRecordResult}
            />
          </section>
        </div>
      ) : null}
    </main>
  );
}

function DiscoveryOpportunityTable({
  opportunities,
  onEdit,
  canEdit,
}: {
  opportunities: Opportunity[];
  onEdit: (opportunity: Opportunity) => void;
  canEdit: boolean;
}) {
  if (!opportunities.length) return <div className="empty-state">当前没有待人工筛选的发现机会</div>;
  return (
    <div className="table-shell">
      <table className="opportunity-table workbench-discovery-table" aria-label="发现机会线索">
        <thead>
          <tr>
            <th scope="col">项目</th>
            <th scope="col">地区</th>
            <th scope="col">金额</th>
            <th scope="col">截止日期</th>
            <th scope="col">相关性</th>
            <th scope="col">采集</th>
            <th scope="col">尽调</th>
            <th scope="col">资质</th>
            <th scope="col">流程状态</th>
          </tr>
        </thead>
        <tbody>
          {opportunities.map((item) => (
            <tr key={item.id}>
              <td data-label="项目">
                <div className="workbench-discovery-project">
                  <button className="project-link" type="button" disabled={!canEdit} onClick={() => onEdit(item)}>
                    <span>{item.title}</span><small>{item.external_id} · V{item.notice_version}</small>
                  </button>
                  <div className="workbench-discovery-actions" aria-label={`${item.title} 人工操作`}>
                    <button className="button button--ghost" type="button" disabled={!canEdit} onClick={() => onEdit(item)}><PencilLine aria-hidden="true" />编辑</button>
                    <button className="button button--ghost" type="button" disabled={!canEdit} onClick={() => onEdit(item)}><Archive aria-hidden="true" />归档</button>
                    <button className="button button--primary" type="button" disabled={!canEdit} onClick={() => onEdit(item)}><ArrowRight aria-hidden="true" />跟进</button>
                  </div>
                </div>
              </td>
              <td data-label="地区">{item.region || "待核对"}</td>
              <td data-label="金额" className="tabular">{formatDiscoveryAmount(item.amount)}</td>
              <td data-label="截止日期" className="tabular">{formatDiscoveryDeadline(item.deadline)}</td>
              <td data-label="相关性"><span className={`status-text status-text--${item.relevance_verdict ?? "uncertain"}`}>{relevanceLabel(item.relevance_verdict)}</span></td>
              <td data-label="采集"><span className={`status-text status-text--${item.collection_status ?? "complete"}`}>{collectionLabel(item.collection_status)}</span></td>
              <td data-label="尽调"><span className={`status-text status-text--${item.due_diligence_status ?? "pending"}`}>{diligenceLabel(item.due_diligence_status)}</span></td>
              <td data-label="资质"><span className={`status-text status-text--${item.qualification.overall}`}>{discoveryQualificationLabel(item.qualification.overall)}</span></td>
              <td data-label="流程状态">{discoveryStatusLabel(item.status)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DiscoveryEditorDialog({
  opportunity,
  onBack,
  onSave,
  onReview,
  onComplete,
}: {
  opportunity: Opportunity;
  onBack: () => void;
  onSave: (opportunity: Opportunity, payload: DiscoveryDetails) => Promise<Opportunity>;
  onReview?: (opportunity: Opportunity, action: "follow_up" | "ignore", reason: string) => Promise<Opportunity>;
  onComplete: (opportunity: Opportunity, action: "follow_up" | "ignore") => void;
}) {
  const [currentOpportunity, setCurrentOpportunity] = useState(opportunity);
  const [title, setTitle] = useState(opportunity.title);
  const [region, setRegion] = useState(opportunity.region);
  const [amount, setAmount] = useState(opportunity.amount === null ? "" : String(opportunity.amount));
  const [deadline, setDeadline] = useState(formatDeadlineInput(opportunity.deadline));
  const [reason, setReason] = useState("");
  const [busyAction, setBusyAction] = useState<"save" | "follow_up" | "ignore" | null>(null);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const requiresReason = currentOpportunity.relevance_verdict === "uncertain"
    || currentOpportunity.relevance_verdict === "not_matched";

  function payload(): DiscoveryDetails | null {
    const cleanedTitle = title.trim();
    const cleanedRegion = region.trim();
    const parsedAmount = amount.trim() ? Number(amount) : null;
    if (!cleanedTitle || !cleanedRegion) {
      setFeedback({ type: "error", text: "请填写项目和地区。" });
      return null;
    }
    if (parsedAmount !== null && (!Number.isFinite(parsedAmount) || parsedAmount < 0)) {
      setFeedback({ type: "error", text: "金额必须是非负数字。" });
      return null;
    }
    return { title: cleanedTitle, region: cleanedRegion, amount: parsedAmount, deadline: serializeDeadlineInput(deadline) };
  }

  async function saveDetails(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    const nextPayload = payload();
    if (!nextPayload) return;
    setBusyAction("save");
    setFeedback(null);
    try {
      const updated = await onSave(currentOpportunity, nextPayload);
      setCurrentOpportunity(updated);
      setFeedback({ type: "success", text: "线索信息已保存。" });
    } catch (error) {
      setFeedback({ type: "error", text: error instanceof Error ? error.message : "保存失败，请稍后重试或转人工处理。" });
    } finally {
      setBusyAction(null);
    }
  }

  async function review(action: "follow_up" | "ignore") {
    if (!onReview) return;
    if (requiresReason && !reason.trim()) {
      setFeedback({ type: "error", text: "当前相关性结论需要填写人工审阅说明。" });
      return;
    }
    setBusyAction(action);
    setFeedback(null);
    try {
      const updated = await onReview(currentOpportunity, action, reason.trim());
      onComplete(updated, action);
    } catch (error) {
      setFeedback({ type: "error", text: error instanceof Error ? error.message : "提交失败，请稍后重试或转人工处理。" });
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div className="dialog-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onBack()}>
      <section className="action-dialog action-dialog--discovery-editor" role="dialog" aria-modal="true" aria-labelledby="discovery-editor-title">
        <header>
          <div><span>DISCOVERY REVIEW</span><h2 id="discovery-editor-title">人工编辑与处置</h2></div>
          <button className="icon-button" type="button" onClick={onBack} aria-label="关闭"><X aria-hidden="true" /></button>
        </header>
        <form onSubmit={saveDetails}>
          <div className="discovery-editor__fields">
            <label className="field-label">项目<input aria-label="项目" value={title} onChange={(event) => setTitle(event.target.value)} required /></label>
            <label className="field-label">地区<input aria-label="地区" value={region} onChange={(event) => setRegion(event.target.value)} required /></label>
            <label className="field-label">金额（元）<input aria-label="金额（元）" type="number" min="0" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} /></label>
            <label className="field-label">截止日期<input aria-label="截止日期" type="datetime-local" value={deadline} onChange={(event) => setDeadline(event.target.value)} /></label>
          </div>
          <label className="field-label">人工审阅说明{requiresReason ? "（必填）" : "（选填）"}<textarea aria-label="人工审阅说明" value={reason} onChange={(event) => setReason(event.target.value)} rows={3} /></label>
          {feedback ? <p className={feedback.type === "error" ? "form-error" : "form-success"} role={feedback.type === "error" ? "alert" : "status"}>{feedback.text}</p> : null}
          <footer className="discovery-editor__footer">
            <button className="button button--secondary" type="button" onClick={onBack}>返回</button>
            <button className="button button--ghost" type="submit" disabled={busyAction !== null}><Save aria-hidden="true" />{busyAction === "save" ? "保存中" : "保存修改"}</button>
            <span className="discovery-editor__decision-actions">
              <button className="button button--danger" type="button" disabled={busyAction !== null || !onReview} onClick={() => { void review("ignore"); }}><Archive aria-hidden="true" />{busyAction === "ignore" ? "归档中" : "归档"}</button>
              <button className="button button--primary" type="button" disabled={busyAction !== null || !onReview} onClick={() => { void review("follow_up"); }}><ArrowRight aria-hidden="true" />{busyAction === "follow_up" ? "跟进中" : "跟进"}</button>
            </span>
          </footer>
        </form>
      </section>
    </div>
  );
}

function WorkbenchWorkflow({
  view,
  opportunity,
  onBack,
  onNavigate,
  onOpenProject,
  onDownloadBidDocument,
  onDownloadOpportunityFile,
  onUploadBackgroundFiles,
  onConfirmMaterials,
  onReopenMaterials,
  onStartConstructionDraft,
  onStartReview,
  onSubmitHumanReview,
  onArchiveSubmitted,
  onPreviewTransition,
  onPreviewArchive,
  onRecordResult,
  isPreviewProject = false,
}: {
  view: Exclude<WorkflowView, "overview">;
  opportunity: Opportunity;
  onBack: () => void;
  onNavigate: (view: WorkflowView) => void;
  onOpenProject: () => void;
  onDownloadBidDocument?: (opportunity: Opportunity) => Promise<void>;
  onDownloadOpportunityFile?: (opportunity: Opportunity, attachmentId: string, filename: string) => Promise<void>;
  onUploadBackgroundFiles?: (opportunity: Opportunity, category: BackgroundFileCategory, files: File[]) => Promise<Opportunity>;
  onConfirmMaterials?: (opportunity: Opportunity) => Promise<Opportunity>;
  onReopenMaterials?: (opportunity: Opportunity) => Promise<Opportunity>;
  onStartConstructionDraft?: (opportunity: Opportunity, guidance: string) => Promise<Opportunity>;
  onStartReview?: (opportunity: Opportunity, rules: string) => Promise<Opportunity>;
  onSubmitHumanReview?: (opportunity: Opportunity, action: "approve" | "revise" | "reject", remarks: string, files: File[]) => Promise<Opportunity>;
  onArchiveSubmitted?: (opportunity: Opportunity) => Promise<Opportunity>;
  onPreviewTransition?: (opportunity: Opportunity, status: Opportunity["status"]) => void;
  onPreviewArchive?: (opportunity: Opportunity) => void;
  onRecordResult?: (opportunity: Opportunity, payload: { result: string; actual_cost: number | null; actual_revenue: number | null; payment_days: number | null }) => Promise<Opportunity>;
  isPreviewProject?: boolean;
}) {
  const step = { materials: 1, writer: 2, review: 3, confirm: 4, manual: 5 }[view];
  const [isPreview, setIsPreview] = useState(isPreviewProject);
  const [transitionNotice, setTransitionNotice] = useState<string | null>(null);
  const navigate = (nextView: WorkflowView) => {
    setTransitionNotice(null);
    onNavigate(nextView);
  };
  const passPreview = (nextView: Exclude<WorkflowView, "overview">, status: Opportunity["status"], message: string) => {
    setIsPreview(true);
    onPreviewTransition?.(opportunity, status);
    setTransitionNotice(message);
    onNavigate(nextView);
  };
  return (
    <div className="workbench-flow">
      <header className="workbench-flow-header">
        <button className="icon-button" type="button" onClick={onBack} aria-label="关闭工作流" title="关闭工作流"><X aria-hidden="true" /></button>
        <div>
          <p className="page-kicker">BID DELIVERY WORKFLOW</p>
          <h1>{view === "materials" ? "项目背景资料" : view === "writer" ? "项目施工组织设计编制" : view === "review" ? "AI审查" : view === "confirm" ? "人工审核" : "人工操作"}</h1>
          <p>{opportunity.title} · {formatWan(opportunity.amount)} · {formatDeadline(opportunity.deadline)}</p>
        </div>
        <span className={`workbench-status workbench-status--${statusTone(opportunity.status)}`}>{isPreview ? "流程预演" : statusLabel(opportunity.status)}</span>
      </header>
      <WorkflowStepBar step={step} onNavigate={navigate} />
      {transitionNotice ? <div className="workbench-flow-notice" role="status"><CheckCheck aria-hidden="true" />{transitionNotice}</div> : null}
      {view === "materials" ? <MaterialsView opportunity={opportunity} onNavigate={navigate} onDownloadOpportunityFile={onDownloadOpportunityFile} onUploadBackgroundFiles={onUploadBackgroundFiles} onConfirmMaterials={onConfirmMaterials} onPreviewPass={() => passPreview("writer", "drafting", "项目背景资料流程预演已通过，已进入项目施工组织设计编制；未修改真实项目状态或审计台账。")} /> : null}
      {view === "writer" ? <WriterView opportunity={opportunity} onNavigate={navigate} onDownloadOpportunityFile={onDownloadOpportunityFile} onUploadBackgroundFiles={onUploadBackgroundFiles} onReopenMaterials={onReopenMaterials} onStartConstructionDraft={onStartConstructionDraft} onStartPreview={() => { setIsPreview(true); setTransitionNotice(null); onNavigate("review"); }} onPreviewPass={() => passPreview("review", "ai_review", "项目施工组织设计编制流程预演已通过，已进入 AI审查；未发起模型调用或写入审计台账。")} onDraftComplete={(updated) => { setIsPreview(false); setTransitionNotice(`AI 已完成施工组织设计初稿编制，已生成 V${updated.current_version?.number ?? "-"}，现已进入 AI审查。`); onNavigate("review"); }} /> : null}
      {view === "review" ? <ReviewView opportunity={opportunity} onNavigate={navigate} onStartReview={onStartReview} isPreview={isPreview} onPreviewPass={() => passPreview("confirm", "final_review", "AI审查流程预演已通过，已进入人工审核；未发起模型调用或写入审计台账。")} onReviewComplete={(mode) => { setTransitionNotice(mode === "preview" ? "AI审查流程预演已完成，已进入人工审核；未发起模型调用，项目状态和审计台账均未修改。" : "AI审查已完成，结果已进入人工审核。"); onNavigate("confirm"); }} /> : null}
      {view === "confirm" ? <ConfirmView opportunity={opportunity} onNavigate={navigate} onDownloadBidDocument={onDownloadBidDocument} onSubmitHumanReview={onSubmitHumanReview} isPreview={isPreview} onPreviewPass={() => passPreview("manual", "ready_to_upload", "人工审核流程预演已通过，已进入人工操作；未写入审批记录或审计台账。")} onPreviewApproved={() => { setTransitionNotice("人工审核流程预演已通过，已进入人工操作；未写入审批记录，项目状态和审计台账均未修改。"); onNavigate("manual"); }} /> : null}
      {view === "manual" ? <ManualOperationsView opportunity={opportunity} onOpenProject={onOpenProject} onDownloadBidDocument={onDownloadBidDocument} onArchiveSubmitted={onArchiveSubmitted} onPreviewArchive={onPreviewArchive} onRecordResult={onRecordResult} isPreview={isPreview} /> : null}
    </div>
  );
}

function WorkflowStepBar({ step, onNavigate }: { step: number; onNavigate: (view: Exclude<WorkflowView, "overview">) => void }) {
  const steps: Array<{ label: string; view: Exclude<WorkflowView, "overview"> }> = [
    { label: "项目背景资料", view: "materials" },
    { label: "施工组织设计编制", view: "writer" },
    { label: "AI 审查", view: "review" },
    { label: "人工审核", view: "confirm" },
    { label: "人工上传", view: "manual" },
  ];
  return (
    <ol className="workbench-flow-steps" aria-label="投标执行步骤">
      {steps.map(({ label, view }, index) => {
        const number = index + 1;
        return (
          <li className={number < step ? "is-complete" : number === step ? "is-active" : ""} key={label}>
            <button className="workbench-flow-step-button" type="button" onClick={() => onNavigate(view)} aria-current={number === step ? "step" : undefined}>
              <span>{number < step ? <CheckCheck aria-hidden="true" /> : number}</span>
              <strong>{label}</strong>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function MaterialsView({
  opportunity,
  onNavigate,
  onDownloadOpportunityFile,
  onUploadBackgroundFiles,
  onConfirmMaterials,
  onPreviewPass,
}: {
  opportunity: Opportunity;
  onNavigate: (view: WorkflowView) => void;
  onDownloadOpportunityFile?: (opportunity: Opportunity, attachmentId: string, filename: string) => Promise<void>;
  onUploadBackgroundFiles?: (opportunity: Opportunity, category: BackgroundFileCategory, files: File[]) => Promise<Opportunity>;
  onConfirmMaterials?: (opportunity: Opportunity) => Promise<Opportunity>;
  onPreviewPass: () => void;
}) {
  const [selectedFiles, setSelectedFiles] = useState<Partial<Record<BackgroundFileCategory, File[]>>>({});
  const [uploadingCategory, setUploadingCategory] = useState<BackgroundFileCategory | null>(null);
  const [confirmingMaterials, setConfirmingMaterials] = useState(false);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const noticeFiles = opportunity.notice_files ?? [];

  async function uploadFiles(category: BackgroundFileCategory) {
    const files = selectedFiles[category] ?? [];
    if (!files.length || !onUploadBackgroundFiles) return;
    setUploadingCategory(category);
    setNotice(null);
    try {
      await onUploadBackgroundFiles(opportunity, category, files);
      setSelectedFiles((current) => ({ ...current, [category]: [] }));
      setNotice({ type: "success", text: `${files.length} 份文件已归档到${backgroundCategoryLabel(category)}。` });
    } catch (error) {
      setNotice({ type: "error", text: error instanceof Error ? error.message : "文件上传失败，文件选择已保留。" });
    } finally {
      setUploadingCategory(null);
    }
  }

  async function startBidDrafting() {
    if (!onConfirmMaterials || !["needs_data", "ready_for_decision", "material_confirmation"].includes(opportunity.status)) {
      onNavigate("writer");
      return;
    }
    setConfirmingMaterials(true);
    setNotice(null);
    try {
      await onConfirmMaterials(opportunity);
      onNavigate("writer");
    } catch (error) {
      setNotice({ type: "error", text: error instanceof Error ? error.message : "项目未能进入施工组织设计编制，请转人工接管。" });
    } finally {
      setConfirmingMaterials(false);
    }
  }

  return (
    <>
      <section className="workbench-flow-summary">
        <dl>
          <div><dt>项目编号</dt><dd>{opportunity.external_id || "后端未登记编号"}</dd></div>
          <div><dt>项目地区</dt><dd>{opportunity.region || "地区待核对"}</dd></div>
          <div><dt>工程类别</dt><dd>{opportunity.category || "类别待核对"}</dd></div>
          <div><dt>公告版本</dt><dd>V{opportunity.notice_version}</dd></div>
        </dl>
        {opportunity.source_url ? <a className="button button--ghost" href={opportunity.source_url} target="_blank" rel="noreferrer" aria-label="查看招标公告原文"><ExternalLink aria-hidden="true" />公告原文</a> : <span className="workbench-flow-missing">公告原文 URL 尚未登记</span>}
      </section>
      <section className="workspace-section workbench-flow-section" aria-label="项目背景资料文件区">
        <div className="section-title-row"><div><span>PROJECT BACKGROUND</span><h2>项目背景资料</h2></div><p>支持任意文件格式 · 单份不超过 900 MB</p></div>
        <div className="background-material-grid">
          {BACKGROUND_FILE_CATEGORIES.map((category) => {
            const categoryFiles = noticeFiles.filter((file) => file.file_category === category.key || category.legacyCategories?.includes(file.file_category ?? ""));
            const chosen = selectedFiles[category.key] ?? [];
            const isUploading = uploadingCategory === category.key;
            return <article className="background-material-card" key={category.key}>
              <header><FileText aria-hidden="true" /><div><h3>{category.label}</h3><p>{category.description}</p></div><strong>{categoryFiles.length}</strong></header>
              <div className="background-material-card__files">
                {categoryFiles.length ? categoryFiles.map((file) => <div className="background-material-file" key={file.id}><span><FileText aria-hidden="true" /><strong>{file.original_filename}</strong><small>{formatBytes(file.size)} · 已归档</small></span><button className="icon-button" type="button" aria-label={`下载${file.original_filename}`} title={`下载${file.original_filename}`} disabled={!onDownloadOpportunityFile} onClick={() => { void onDownloadOpportunityFile?.(opportunity, file.id, file.original_filename); }}><Download aria-hidden="true" /></button></div>) : <p className="background-material-card__empty">暂未归档</p>}
              </div>
              <footer>
                <label className="button button--ghost"><Upload aria-hidden="true" />选择文件<input className="sr-only" aria-label={`选择${category.label}`} type="file" multiple onChange={(event) => { setSelectedFiles((current) => ({ ...current, [category.key]: Array.from(event.target.files ?? []) })); event.currentTarget.value = ""; }} /></label>
                <button className="button button--primary" type="button" disabled={!chosen.length || isUploading || !onUploadBackgroundFiles} onClick={() => { void uploadFiles(category.key); }}><Upload aria-hidden="true" />{isUploading ? "正在上传" : `上传${category.label}`}</button>
              </footer>
              {chosen.length ? <p className="background-material-card__selected">已选择 {chosen.length} 份文件 · {formatBytes(chosen.reduce((sum, file) => sum + file.size, 0))}</p> : null}
            </article>;
          })}
        </div>
      </section>
      {notice ? <div className={`workbench-flow-notice${notice.type === "error" ? " workbench-flow-notice--error" : ""}`} role="status">{notice.type === "success" ? <CheckCheck aria-hidden="true" /> : <AlertTriangle aria-hidden="true" />}{notice.text}</div> : null}
      <div className="workbench-flow-actions">
        <button className="button button--primary" type="button" disabled={confirmingMaterials} onClick={() => { void startBidDrafting(); }}><FilePenLine aria-hidden="true" />{confirmingMaterials ? "正在进入编制" : "开始标书编制"}<ChevronRight aria-hidden="true" /></button>
        <button className="button button--ghost" type="button" disabled={confirmingMaterials} onClick={onPreviewPass}><CheckCheck aria-hidden="true" />流程预演通过，进入项目施工组织设计编制</button>
      </div>
    </>
  );
}

function WriterView({
  opportunity,
  onNavigate,
  onDownloadOpportunityFile,
  onUploadBackgroundFiles,
  onReopenMaterials,
  onStartConstructionDraft,
  onStartPreview,
  onPreviewPass,
  onDraftComplete,
}: {
  opportunity: Opportunity;
  onNavigate: (view: WorkflowView) => void;
  onDownloadOpportunityFile?: (opportunity: Opportunity, attachmentId: string, filename: string) => Promise<void>;
  onUploadBackgroundFiles?: (opportunity: Opportunity, category: BackgroundFileCategory, files: File[]) => Promise<Opportunity>;
  onReopenMaterials?: (opportunity: Opportunity) => Promise<Opportunity>;
  onStartConstructionDraft?: (opportunity: Opportunity, guidance: string) => Promise<Opportunity>;
  onStartPreview: () => void;
  onPreviewPass: () => void;
  onDraftComplete: (opportunity: Opportunity) => void;
}) {
  const [requirements, setRequirements] = useState<File[]>([]);
  const [guidance, setGuidance] = useState("");
  const [uploading, setUploading] = useState(false);
  const [running, setRunning] = useState(false);
  const [returningToMaterials, setReturningToMaterials] = useState(false);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const requirementFiles = (opportunity.notice_files ?? []).filter((file) => file.file_category === "construction_organization_requirements");
  const humanReviewFiles = (opportunity.notice_files ?? []).filter((file) => file.file_category === "human_review_revision");
  const canStartRealDraft = opportunity.status === "drafting" && Boolean(onStartConstructionDraft);
  const canStartPreview = opportunity.status !== "drafting";

  async function uploadRequirements() {
    if (!requirements.length || !onUploadBackgroundFiles) return;
    setUploading(true);
    setNotice(null);
    try {
      await onUploadBackgroundFiles(opportunity, "construction_organization_requirements", requirements);
      setRequirements([]);
      setNotice({ type: "success", text: `${requirements.length} 份施工组织设计编制要求已归档。` });
    } catch (error) {
      setNotice({ type: "error", text: error instanceof Error ? error.message : "上传失败，已保留文件选择。" });
    } finally {
      setUploading(false);
    }
  }

  async function startAiDraft() {
    if (!onStartConstructionDraft || opportunity.status !== "drafting") return;
    setRunning(true);
    setNotice(null);
    try {
      const updated = await onStartConstructionDraft(opportunity, guidance);
      onDraftComplete(updated);
    } catch (error) {
      setNotice({ type: "error", text: error instanceof Error ? error.message : "AI 编制失败，已保留人工要求供接管。" });
    } finally {
      setRunning(false);
    }
  }

  async function returnToMaterials() {
    if (!onReopenMaterials || opportunity.status !== "drafting") {
      onNavigate("materials");
      return;
    }
    setReturningToMaterials(true);
    setNotice(null);
    try {
      await onReopenMaterials(opportunity);
      onNavigate("materials");
    } catch (error) {
      setNotice({ type: "error", text: error instanceof Error ? error.message : "项目未能退回背景资料，请转人工接管。" });
    } finally {
      setReturningToMaterials(false);
    }
  }

  return (
    <>
      <section className="workbench-writer-command">
        <div><BookOpenCheck aria-hidden="true" /><div><strong>{opportunity.current_version ? `施工组织设计 V${opportunity.current_version.number} 已生成` : "等待 AI 编制"}</strong><span>上传要求与人工建议会与已归档项目资料一起进入真实模型任务，并写入模型调用台账。</span></div></div>
      </section>
      <section className="workspace-section workbench-flow-section">
        <div className="section-title-row"><div><span>CONSTRUCTION ORGANIZATION</span><h2>施工组织设计编制要求</h2></div><p>支持任意文件格式</p></div>
        <div className="workbench-requirement-files">
          {requirementFiles.length ? requirementFiles.map((file) => <article key={file.id}><FileText aria-hidden="true" /><div><strong>{file.original_filename}</strong><small>{formatBytes(file.size)} · 已归档</small></div><button className="icon-button" type="button" aria-label={`下载${file.original_filename}`} title={`下载${file.original_filename}`} disabled={!onDownloadOpportunityFile} onClick={() => { void onDownloadOpportunityFile?.(opportunity, file.id, file.original_filename); }}><Download aria-hidden="true" /></button></article>) : <p className="workbench-panel-empty">暂未归档施工组织设计编制要求。</p>}
        </div>
        <div className="workbench-requirement-actions">
          <label className="button button--ghost"><Upload aria-hidden="true" />上传编制要求<input className="sr-only" aria-label="上传施工组织设计编制要求" type="file" multiple onChange={(event) => { setRequirements(Array.from(event.target.files ?? [])); event.currentTarget.value = ""; }} /></label>
          <button className="button button--primary" type="button" disabled={!requirements.length || uploading || !onUploadBackgroundFiles} onClick={() => { void uploadRequirements(); }}><Upload aria-hidden="true" />{uploading ? "正在上传" : "归档编制要求"}</button>
          {requirements.length ? <span>已选择 {requirements.length} 份文件 · {formatBytes(requirements.reduce((sum, file) => sum + file.size, 0))}</span> : null}
        </div>
      </section>
      <section className="workspace-section workbench-flow-section">
        <div className="section-title-row"><div><span>HUMAN GUIDANCE</span><h2>人工编制要求或建议</h2></div><p>将随 AI 编制请求保存</p></div>
        <label className="workbench-writer-guidance"><textarea aria-label="人工编制要求或建议" value={guidance} onChange={(event) => setGuidance(event.target.value)} rows={5} placeholder="例如：重点说明施工部署、质量安全措施、关键节点进度安排与现场文明施工要求。" /></label>
      </section>
      {humanReviewFiles.length ? <section className="workspace-section workbench-flow-section" aria-label="人工审核回传资料">
        <div className="section-title-row"><div><span>HUMAN REVIEW HANDOFF</span><h2>人工审核回传资料</h2></div><p>将随本次 AI 编制一并读取</p></div>
        <div className="workbench-requirement-files">
          {humanReviewFiles.map((file) => <article key={file.id}><FileText aria-hidden="true" /><div><strong>{file.original_filename}</strong><small>{formatBytes(file.size)} · 人工审核归档</small></div><button className="icon-button" type="button" aria-label={`下载${file.original_filename}`} title={`下载${file.original_filename}`} disabled={!onDownloadOpportunityFile} onClick={() => { void onDownloadOpportunityFile?.(opportunity, file.id, file.original_filename); }}><Download aria-hidden="true" /></button></article>)}
        </div>
      </section> : null}
      <section className="workbench-ai-command">
        <div><WandSparkles aria-hidden="true" /><div><strong>AI 编制</strong><span>{canStartRealDraft ? "将立即调用模型生成施工组织设计初稿，并进入 AI 审查。" : canStartPreview ? "流程预演：进入 AI 审查步骤，不调用模型、不生成标书，也不修改项目状态。" : "当前账号没有发起 AI 编制的权限，请转人工接管。"}</span></div></div>
        <button className="button button--primary" type="button" disabled={running || (!canStartRealDraft && !canStartPreview)} onClick={() => { if (canStartRealDraft) { void startAiDraft(); return; } if (canStartPreview) onStartPreview(); }}><WandSparkles aria-hidden="true" />{running ? "AI 正在编制" : "开始 AI 编制"}</button>
        <button className="button button--ghost" type="button" disabled={running} onClick={onPreviewPass}><CheckCheck aria-hidden="true" />流程预演通过，进入AI审查</button>
      </section>
      {notice ? <div className={`workbench-flow-notice${notice.type === "error" ? " workbench-flow-notice--error" : ""}`} role="status">{notice.type === "success" ? <CheckCheck aria-hidden="true" /> : <AlertTriangle aria-hidden="true" />}{notice.text}</div> : null}
      <div className="workbench-flow-actions">
        <button className="button button--ghost" type="button" disabled={returningToMaterials} onClick={() => { void returnToMaterials(); }}><ArrowLeft aria-hidden="true" />{returningToMaterials ? "正在返回项目背景资料" : "返回项目背景资料"}</button>
      </div>
    </>
  );
}

function ReviewView({ opportunity, onNavigate, onStartReview, isPreview = false, onPreviewPass, onReviewComplete }: { opportunity: Opportunity; onNavigate: (view: WorkflowView) => void; onStartReview?: (opportunity: Opportunity, rules: string) => Promise<Opportunity>; isPreview?: boolean; onPreviewPass: () => void; onReviewComplete: (mode: "real" | "preview") => void }) {
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [rules, setRules] = useState("");
  const [reviewRunning, setReviewRunning] = useState(false);
  const issues = normalizeReviewIssues(opportunity);
  const canStartReview = opportunity.status === "ai_review" && Boolean(onStartReview);
  const canStartPreviewReview = isPreview;
  async function startAiReview() {
    if (!onStartReview || opportunity.status !== "ai_review") return;
    setReviewRunning(true);
    setNotice(null);
    try {
      await onStartReview(opportunity, rules);
      onReviewComplete("real");
    } catch (error) {
      setNotice({ type: "error", text: error instanceof Error ? `${error.message}；已转人工接管。` : "AI审查失败，已转人工接管。" });
    } finally {
      setReviewRunning(false);
    }
  }
  const canConfirm = isPreview || opportunity.status === "final_review";
  return (
    <>
      {isPreview ? <div className="workbench-flow-notice" role="status"><AlertTriangle aria-hidden="true" />流程预演：未发起模型调用，未生成或更新标书文件，项目状态和审计台账均未修改。</div> : null}
      <section className="workbench-review-summary">
        <div><strong>{issues.filter((item) => item.severity === "blocking").length}</strong><span>阻断问题</span></div>
        <div><strong>{issues.filter((item) => item.severity !== "blocking").length}</strong><span>警告事项</span></div>
        <div><strong>{opportunity.current_version ? `V${opportunity.current_version.number}` : "未生成"}</strong><span>审查版本</span></div>
      </section>
      <section className="workbench-review-command" aria-label="AI审查配置">
        <div className="workbench-review-command__roles">
          <ShieldCheck aria-hidden="true" />
          <div><strong>AI审查担任角色</strong><span>以双重专业视角检查标书内容的技术可执行性、评审符合性和时效风险。</span></div>
          <div className="workbench-review-role-list"><span>项目现场施工技术负责人</span><span>评标专家</span></div>
        </div>
        <label className="workbench-review-rules"><span>人工添加规则</span><textarea aria-label="人工添加规则" value={rules} onChange={(event) => setRules(event.target.value)} rows={3} placeholder="例如：不得出现公司名称；不得出现项目地域名称；检查工期、资质和承诺是否前后一致。" /><small>每行或用分号分隔一条规则，AI 将逐条执行并在审查结果中标记命中位置。</small></label>
        <div className="workbench-review-command__action"><span>{canStartReview ? "将对当前标书版本执行细致、精准、及时的 AI 审查。" : canStartPreviewReview ? "流程预演将进入人工审核，不调用模型、不生成审查结论，也不修改项目状态。" : opportunity.status === "revision_required" ? "当前存在待修改问题，请修改版本后重新审查。" : "当前版本暂不可发起 AI审查。"}</span><button className="button button--primary" type="button" disabled={(!canStartReview && !canStartPreviewReview) || reviewRunning} onClick={() => { if (canStartReview) { void startAiReview(); return; } if (canStartPreviewReview) onReviewComplete("preview"); }}><WandSparkles aria-hidden="true" />{reviewRunning ? "AI审查中" : "开始 AI审查"}</button><button className="button button--ghost" type="button" disabled={reviewRunning} onClick={onPreviewPass}><CheckCheck aria-hidden="true" />流程预演通过，进入人工审核</button></div>
      </section>
      {notice ? <div className={`workbench-flow-notice${notice.type === "error" ? " workbench-flow-notice--error" : ""}`} role={notice.type === "error" ? "alert" : "status"}>{notice.type === "success" ? <CheckCheck aria-hidden="true" /> : <AlertTriangle aria-hidden="true" />}{notice.text}</div> : null}
      <div className="workbench-flow-actions">
        <button className="button button--primary" type="button" disabled={!canConfirm} onClick={() => onNavigate("confirm")}><CheckCheck aria-hidden="true" />提交人工确权<ChevronRight aria-hidden="true" /></button>
      </div>
    </>
  );
}

function ConfirmView({
  opportunity,
  onNavigate,
  onDownloadBidDocument,
  onSubmitHumanReview,
  isPreview = false,
  onPreviewPass,
  onPreviewApproved,
}: {
  opportunity: Opportunity;
  onNavigate: (view: WorkflowView) => void;
  onDownloadBidDocument?: (opportunity: Opportunity) => Promise<void>;
  onSubmitHumanReview?: (opportunity: Opportunity, action: "approve" | "revise" | "reject", remarks: string, files: File[]) => Promise<Opportunity>;
  isPreview?: boolean;
  onPreviewPass: () => void;
  onPreviewApproved: () => void;
}) {
  const [decision, setDecision] = useState<"approve" | "revise" | "reject">("approve");
  const [remarks, setRemarks] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [action, setAction] = useState<"download" | "approve" | "revise" | "reject" | null>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const hasDocument = Boolean(opportunity.current_version);
  const canSubmit = isPreview ? decision === "approve" : decision === "approve" ? hasDocument : Boolean(remarks.trim() || files.length);

  async function runAction(kind: "download" | "approve" | "revise" | "reject", work: () => Promise<void>) {
    setAction(kind);
    setNotice(null);
    try {
      await work();
    } catch (error) {
      setNotice({ type: "error", text: error instanceof Error ? `${error.message}；已保留当前人工意见和文件选择。` : "操作未完成，当前人工意见和文件选择已保留。" });
    } finally {
      setAction(null);
    }
  }

  async function submitDecision() {
    if (!canSubmit) return;
    if (isPreview && decision === "approve") {
      onPreviewApproved();
      return;
    }
    if (!onSubmitHumanReview) return;
    await runAction(decision, async () => {
      await onSubmitHumanReview(opportunity, decision, remarks.trim(), files);
      if (decision === "approve") {
        setNotice({ type: "success", text: "人工审核已通过，审批记录已绑定当前标书版本，现可进入人工上传。" });
        onNavigate("manual");
      } else {
        setNotice({ type: "success", text: "人工审核意见与修改文件已归档，已回到第二步“项目施工组织设计编制”。" });
        onNavigate("writer");
      }
    });
  }

  return (
    <>
      <section className="workbench-confirm-banner"><FileCheck2 aria-hidden="true" /><div><strong>人工审核</strong><span>{isPreview ? "流程预演仅支持“通过”进入人工操作，不会提交真实审批，也不会修改项目状态或审计记录。" : "查看 AI 审查后的标书后，选择通过、标书修改并重新生成，或驳回并严格重新生成。所有处理均会写入流程状态与审计记录。"}</span></div></section>
      <section className="workspace-section workbench-flow-section">
        <div className="section-title-row"><div><span>AI REVIEW OUTPUT</span><h2>AI 审查后标书</h2></div><p>{hasDocument ? `V${opportunity.current_version?.number} · 当前审核版本` : "当前没有可审核标书"}</p></div>
        <div className="workbench-manual-file">
          <span><FileText aria-hidden="true" /></span>
          <div><strong>{hasDocument ? `中徽投标文件 · V${opportunity.current_version?.number}` : "尚未生成标书文件"}</strong><small>{hasDocument ? `内容指纹 ${opportunity.current_version?.content_hash.slice(0, 14)}...；AI 审查问题 ${opportunity.review_issues.length} 项。` : "请先完成项目施工组织设计编制与 AI 审查。"}</small></div>
          <button className="button button--primary" type="button" disabled={!hasDocument || action !== null || !onDownloadBidDocument} onClick={() => void runAction("download", async () => {
            await onDownloadBidDocument?.(opportunity);
            setNotice({ type: "success", text: "AI 审查后的标书已下载，可线下修改后上传更新版本。" });
          })}>{action === "download" ? <Save aria-hidden="true" /> : <Download aria-hidden="true" />}{action === "download" ? "下载中" : "下载标书"}</button>
        </div>
      </section>
      <section className="workspace-section workbench-flow-section" aria-label="人工审核处理意见">
        <div className="section-title-row"><div><span>HUMAN DECISION</span><h2>处理意见</h2></div><p>{isPreview ? "选择“通过”完成流程预演" : "选择后执行真实状态转换"}</p></div>
        <div className="workbench-flow-actions">
          <button className={`button ${decision === "approve" ? "button--primary" : "button--ghost"}`} type="button" onClick={() => setDecision("approve")}><CheckCheck aria-hidden="true" />通过</button>
          <button className={`button ${decision === "revise" ? "button--primary" : "button--ghost"}`} type="button" onClick={() => setDecision("revise")}><FilePenLine aria-hidden="true" />标书修改并重新生成</button>
          <button className={`button ${decision === "reject" ? "button--danger" : "button--ghost"}`} type="button" onClick={() => setDecision("reject")}><AlertTriangle aria-hidden="true" />驳回并重新生成</button>
        </div>
        {decision === "approve" ? <p className="workbench-panel-empty">{isPreview ? "预演通过后将进入“人工操作”，不会绑定标书版本或写入任何审批数据。" : "确认当前 AI 审查后的标书可用。通过后会绑定当前版本，并进入“人工操作”进行外部平台上传。"}</p> : null}
        {decision === "revise" ? <div className="workbench-manual-form">
          <label className="button button--ghost"><Upload aria-hidden="true" />上传修改后的标书<input className="sr-only" aria-label="上传修改后的标书" type="file" multiple onChange={(event) => { setFiles(Array.from(event.target.files ?? [])); event.currentTarget.value = ""; }} /></label>
          {files.length ? <p className="selected-file-summary">已选择 {files.length} 份修改文件：{files.map((file) => file.name).join("、")}</p> : null}
          <label className="workbench-confirm-opinion"><span>标书修改要求或限制</span><textarea aria-label="标书修改要求或限制" value={remarks} onChange={(event) => setRemarks(event.target.value)} rows={4} placeholder="例如：删除特定公司名称；补充项目经理业绩；严格核对工期、金额及地区表述。" /><small>上传文件或填写要求后，资料将归档并带回第二步供 AI 重新编制。</small></label>
        </div> : null}
        {decision === "reject" ? <label className="workbench-confirm-opinion"><span>驳回原因与重新生成要求</span><textarea aria-label="驳回原因与重新生成要求" value={remarks} onChange={(event) => setRemarks(event.target.value)} rows={5} placeholder="请说明需要核实的数据、遗漏纰漏及必须严格重写的内容。" /><small>驳回原因将作为新的编制依据归档，AI 重新生成时必须逐项处理。</small></label> : null}
      </section>
      {notice ? <div className={`workbench-flow-notice${notice.type === "error" ? " workbench-flow-notice--error" : ""}`} role={notice.type === "error" ? "alert" : "status"}>{notice.type === "success" ? <CheckCheck aria-hidden="true" /> : <AlertTriangle aria-hidden="true" />}{notice.text}</div> : null}
      <div className="workbench-flow-actions">
        <button className="button button--ghost" type="button" onClick={() => onNavigate("review")}><ArrowLeft aria-hidden="true" />返回 AI审查</button>
        {isPreview ? <button className="button button--ghost" type="button" onClick={onPreviewPass}><CheckCheck aria-hidden="true" />流程预演通过，进入人工操作</button> : null}
        <button className={decision === "reject" ? "button button--danger" : "button button--primary"} type="button" disabled={!canSubmit || action !== null || (!isPreview && !onSubmitHumanReview)} onClick={() => { void submitDecision(); }}>{action === decision ? <Save aria-hidden="true" /> : decision === "approve" ? <CheckCheck aria-hidden="true" /> : <WandSparkles aria-hidden="true" />}{action === decision ? "处理中" : decision === "approve" ? "确认通过" : decision === "revise" ? "归档修改并回到编制" : "驳回并回到编制"}</button>
      </div>
    </>
  );
}

function ManualOperationsView({
  opportunity,
  onOpenProject,
  onDownloadBidDocument,
  onArchiveSubmitted,
  onPreviewArchive,
  onRecordResult,
  isPreview = false,
}: {
  opportunity: Opportunity;
  onOpenProject: () => void;
  onDownloadBidDocument?: (opportunity: Opportunity) => Promise<void>;
  onArchiveSubmitted?: (opportunity: Opportunity) => Promise<Opportunity>;
  onPreviewArchive?: (opportunity: Opportunity) => void;
  onRecordResult?: (opportunity: Opportunity, payload: { result: string; actual_cost: number | null; actual_revenue: number | null; payment_days: number | null }) => Promise<Opportunity>;
  isPreview?: boolean;
}) {
  const [status, setStatus] = useState(isPreview && opportunity.status !== "submitted" ? "ready_to_upload" : opportunity.status);
  const [emailDelivery, setEmailDelivery] = useState<"delivered" | "not_delivered">("not_delivered");
  const [bidSubmission, setBidSubmission] = useState<"submitted" | "not_submitted">("not_submitted");
  const [result, setResult] = useState<"" | "won" | "lost">("");
  const [actualCost, setActualCost] = useState("");
  const [actualRevenue, setActualRevenue] = useState("");
  const [paymentDays, setPaymentDays] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [action, setAction] = useState<"download" | "archive" | "result" | null>(null);
  const isReadyToUpload = status === "ready_to_upload";
  const isSubmitted = status === "submitted";
  const hasDocument = isPreview || Boolean(opportunity.current_version);

  const runAction = async (kind: "download" | "archive" | "result", work: () => Promise<void>) => {
    setAction(kind); setError(""); setNotice("");
    try {
      await work();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "操作未完成，请稍后重试或转人工处理。");
    } finally {
      setAction(null);
    }
  };

  return (
    <>
      <section className="workbench-manual-banner">
        <Upload aria-hidden="true" />
        <div><strong>人工交付与结果收尾</strong><span>下载已冻结的标书后由工作人员在外部交易系统完成上传；本页只记录人工确认与投标结果，不会自动登录、上传或提交。</span></div>
        <span className={`workbench-status workbench-status--${statusTone(status)}`}>{statusLabel(status)}</span>
      </section>
      <section className="workspace-section workbench-flow-section">
        <div className="section-title-row"><div><span>DELIVERY REGISTER</span><h2>标书完整版</h2></div><p>{hasDocument ? (isPreview ? "流程预演版可下载" : `V${opportunity.current_version?.number} 已冻结`) : "暂无可下载版本"}</p></div>
        <div className="workbench-manual-file">
          <span><FileText aria-hidden="true" /></span>
          <div><strong>{hasDocument ? (isPreview ? "中徽投标文件 · 流程预演版" : `中徽投标文件 · V${opportunity.current_version?.number}`) : "尚未生成最终标书"}</strong><small>{hasDocument ? (isPreview ? "流程预演文件仅用于验证人工交付操作；不绑定真实版本或审批记录。" : `内容指纹 ${opportunity.current_version?.content_hash.slice(0, 14)}...；${opportunity.final_approval ? "已绑定最终审核" : "最终审核记录待核对"}`) : "请先在项目详情完成标书生成与最终审核。"}</small></div>
          <button className="button button--primary" type="button" disabled={!hasDocument || action !== null || (!isPreview && !onDownloadBidDocument)} onClick={() => void runAction("download", async () => {
            if (isPreview) downloadPreviewBidDocument(opportunity);
            else await onDownloadBidDocument?.(opportunity);
            setNotice(isPreview ? "流程预演标书已下载；未导出或修改真实标书版本。" : "最终标书已下载，请在外部交易系统人工上传并返回本页登记状态。");
          })}>{action === "download" ? <Save aria-hidden="true" /> : <Download aria-hidden="true" />}{action === "download" ? "下载中" : "下载最终标书"}</button>
        </div>
      </section>
      {isReadyToUpload ? <section className="workspace-section workbench-flow-section" aria-label="邮箱投递与归档">
        <div className="section-title-row"><div><span>EMAIL DELIVERY</span><h2>邮箱投递与归档</h2></div><p>确认后进入下方“已投项目”</p></div>
        <div className="workbench-manual-form">
          <fieldset className="workbench-choice-group workbench-choice-group--delivery"><legend>邮箱投递状态（手动勾选）</legend><label><input type="radio" name="email-delivery" checked={emailDelivery === "delivered"} onChange={() => setEmailDelivery("delivered")} />已投递</label><label><input type="radio" name="email-delivery" checked={emailDelivery === "not_delivered"} onChange={() => setEmailDelivery("not_delivered")} />未投递</label></fieldset>
          <fieldset className="workbench-choice-group workbench-choice-group--delivery"><legend>投标状态（手动勾选）</legend><label><input type="radio" name="bid-submission" checked={bidSubmission === "submitted"} onChange={() => setBidSubmission("submitted")} />已投标</label><label><input type="radio" name="bid-submission" checked={bidSubmission === "not_submitted"} onChange={() => setBidSubmission("not_submitted")} />未投标</label></fieldset>
        </div>
        {emailDelivery === "not_delivered" || bidSubmission === "not_submitted" ? <div className="workbench-flow-alert" role="alert"><AlertTriangle aria-hidden="true" />确认“已投递”和“已投标”后才能归档到已投项目；系统不会代替人工发送或投标。</div> : null}
        <div className="workbench-flow-actions"><button className="button button--primary" type="button" disabled={emailDelivery !== "delivered" || bidSubmission !== "submitted" || action !== null || (!isPreview && !onArchiveSubmitted)} onClick={() => void runAction("archive", async () => {
          if (isPreview) {
            onPreviewArchive?.(opportunity);
            setStatus("submitted");
            setNotice("邮箱投递流程预演已登记，项目已归档到仪表盘“已投项目”；未写入投递记录、项目状态或审计台账。");
            return;
          }
          const updated = await onArchiveSubmitted?.(opportunity);
          setStatus(updated?.status ?? "submitted");
          setNotice("邮箱投递已登记，项目已归档到已投项目。");
        })}>{action === "archive" ? <Save aria-hidden="true" /> : <CheckCheck aria-hidden="true" />}{action === "archive" ? "归档中" : "归档到已投项目"}</button></div>
      </section> : null}
      {(isReadyToUpload || isSubmitted) ? <section className="workspace-section workbench-flow-section">
        <div className="section-title-row"><div><span>RESULT FOLLOW-UP</span><h2>中标状态与复盘</h2></div><p>{isPreview ? "流程预演仅展示手动选择，不会写入项目或审计台账" : isSubmitted ? "真实结果会更新项目状态与审计台账" : "投递归档后可保存中标状态与复盘数据"}</p></div>
        <div className="workbench-result-form">
          <fieldset className="workbench-choice-group workbench-choice-group--result"><legend>中标状态（手动勾选）</legend><label><input type="radio" name="bid-result" checked={result === "won"} onChange={() => setResult("won")} />已中标</label><label><input type="radio" name="bid-result" checked={result === "lost"} onChange={() => setResult("lost")} />未中标</label></fieldset>
          <div className="workbench-result-metrics" aria-label="结果复盘数据">
            <label><span>实际成本</span><div className="workbench-metric-input"><input aria-label="实际成本（万元）" type="number" min="0" step="0.01" value={actualCost} onChange={(event) => setActualCost(event.target.value)} /><em>万元</em></div></label>
            <label><span>实际收入</span><div className="workbench-metric-input"><input aria-label="实际收入（万元）" type="number" min="0" step="0.01" value={actualRevenue} onChange={(event) => setActualRevenue(event.target.value)} /><em>万元</em></div></label>
            <label><span>预计回款周期</span><div className="workbench-metric-input"><input aria-label="预计回款周期（天）" type="number" min="0" step="1" value={paymentDays} onChange={(event) => setPaymentDays(event.target.value)} /><em>天</em></div></label>
          </div>
        </div>
        <div className="workbench-flow-actions"><button className="button button--ghost" type="button" onClick={onOpenProject}><FolderKanban aria-hidden="true" />查看项目详情</button>{isSubmitted ? <button className="button button--primary" type="button" disabled={!result || action !== null || (!isPreview && !onRecordResult)} onClick={() => void runAction("result", async () => {
          if (isPreview) {
            setNotice("中标状态流程预演已登记；未写入结果复盘或审计台账。");
            return;
          }
          const updated = await onRecordResult?.(opportunity, { result, actual_cost: yuanValue(actualCost), actual_revenue: yuanValue(actualRevenue), payment_days: wholeNumber(paymentDays) });
          setStatus(updated?.status ?? status);
          setNotice("投标结果已保存，项目状态与审计台账已更新。");
        })}>{action === "result" ? <Save aria-hidden="true" /> : <CheckCheck aria-hidden="true" />}{action === "result" ? "保存中" : "保存投标结果"}</button> : null}</div>
      </section> : null}
      {notice ? <div className="workbench-flow-notice" role="status"><CheckCheck aria-hidden="true" />{notice}</div> : null}
      {error ? <div className="workbench-flow-alert" role="alert"><AlertTriangle aria-hidden="true" />{error}</div> : null}
    </>
  );
}

function downloadPreviewBidDocument(opportunity: Opportunity) {
  const lines = [
    "中徽企业投标文件（流程预演版）",
    `项目：${opportunity.title}`,
    `地区：${opportunity.region || "待核对"}`,
    `金额：${formatWan(opportunity.amount)}`,
    `截止日期：${formatDeadline(opportunity.deadline)}`,
    "说明：该文件仅用于验证人工交付操作，不对应真实标书版本、投递记录或审批台账。",
  ];
  const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${opportunity.external_id || "preview-bid"}-bid-preview.txt`;
  link.click();
  URL.revokeObjectURL(url);
}

function yuanValue(value: string) {
  if (!value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.round(parsed * 10_000) : null;
}
function workflowViewForOpportunity(opportunity: Opportunity): Exclude<WorkflowView, "overview"> {
  if (["needs_data", "ready_for_decision", "material_confirmation"].includes(opportunity.status)) return "materials";
  if (opportunity.status === "drafting") return "writer";
  if (opportunity.status === "final_review") return "confirm";
  if (["ready_to_upload", "submitted"].includes(opportunity.status)) return "manual";
  return "review";
}
function wholeNumber(value: string) {
  if (!value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed) : null;
}
function qualificationLabel(value: string) { return { met: "硬性资格满足", unmet: "存在不满足的硬性资格", insufficient_data: "资料不足，等待人工补充" }[value] ?? value; }
function recommendationLabel(value: string) { return { recommend: "建议投标", not_recommend: "不建议投标", needs_data: "资料不足" }[value] ?? value; }

function normalizeReviewIssues(opportunity: Opportunity) {
  return opportunity.review_issues.map((issue, index) => ({
    key: `${stringValue(issue.title, "未命名审查问题")}-${index}`,
    title: stringValue(issue.title, "未命名审查问题"),
    location: stringValue(issue.location, "位置待核对"),
    severity: stringValue(issue.severity, "warning"),
  }));
}

function stringValue(value: unknown, fallback: string) {
  return typeof value === "string" && value.trim() ? value : fallback;
}

function uniqueOpportunities(buckets: DashboardData["work_buckets"]): Opportunity[] {
  const unique = new Map<number, Opportunity>();
  Object.values(buckets).flat().forEach((item) => unique.set(item.id, item));
  return [...unique.values()];
}

function uniqueByOpportunityId(items: Opportunity[]) {
  const unique = new Map<number, Opportunity>();
  items.forEach((item) => unique.set(item.id, item));
  return [...unique.values()];
}

function sortOpportunities(items: Opportunity[], sortBy: "deadline" | "amount") {
  return [...items].sort((left, right) => {
    if (sortBy === "amount") return (right.amount ?? -1) - (left.amount ?? -1);
    return deadlineValue(left.deadline) - deadlineValue(right.deadline);
  });
}

function deadlineValue(deadline: string | null) {
  if (!deadline) return Number.POSITIVE_INFINITY;
  const value = new Date(deadline).getTime();
  return Number.isNaN(value) ? Number.POSITIVE_INFINITY : value;
}

function workStatusHint(item: Opportunity) {
  if (item.status === "revision_required") return `${item.review_issues.length} 项问题待修改`;
  if (item.status === "ready_to_upload") return "已通过最终审核，等待人工上传";
  return formatDeadline(item.deadline);
}

function statusTone(status: string) {
  if (status === "revision_required") return "danger";
  if (["needs_data", "ready_for_decision", "ai_review", "drafting", "material_confirmation"].includes(status)) return "warning";
  return "success";
}

function statusLabel(status: string) {
  return {
    needs_data: "资料待补",
    ready_for_decision: "待负责人决策",
    material_confirmation: "材料确认",
    drafting: "编制中",
    ai_review: "AI 审查",
    revision_required: "待修改",
    final_review: "人工审核",
    ready_to_upload: "待上传",
    submitted: "已提交",
  }[status] ?? status;
}

function discoveryStatusLabel(status: string) {
  return {
    discovered: "待内勤确认",
    needs_data: "资料待补",
    ready_for_decision: "待负责人决策",
    material_confirmation: "待材料确认",
    drafting: "编制中",
    ai_review: "AI 审查中",
    revision_required: "退回修改",
    final_review: "待最终审核",
    ready_to_upload: "待人工上传",
    submitted: "已提交",
    won: "已中标",
    lost: "未中标",
    archived: "已归档",
  }[status] ?? status;
}

function discoveryQualificationLabel(status: string) {
  return { met: "资质满足", not_met: "资质不符", insufficient_data: "资料不足" }[status] ?? "待核验";
}

function formatDiscoveryAmount(amount: number | null) {
  if (amount === null) return "待解析";
  return `${(amount / 10_000).toLocaleString("zh-CN", { maximumFractionDigits: 0 })} 万元`;
}

function formatDiscoveryDeadline(value: string | null) {
  if (!value) return "待解析";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "待解析";
  return new Intl.DateTimeFormat("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).format(date);
}

function formatDeadlineInput(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function serializeDeadlineInput(value: string) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function workflowStageLabel(status: string) {
  if (["needs_data", "ready_for_decision", "material_confirmation"].includes(status)) return "项目背景资料";
  if (status === "drafting") return "项目施工组织设计编制";
  if (["ai_review", "revision_required"].includes(status)) return "AI审查";
  if (status === "final_review") return "人工审核";
  return "人工操作";
}

function formatToday() {
  return new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "long", day: "numeric", weekday: "long" }).format(new Date());
}

function formatDeadline(value: string | null) {
  if (!value) return "未设置截止时间";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "截止时间待核对";
  return `截止 ${new Intl.DateTimeFormat("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).format(date)}`;
}

function formatWan(value: number | null) {
  if (value === null) return "金额待定";
  const amount = value / 10_000;
  return `${amount.toLocaleString("zh-CN", { maximumFractionDigits: amount >= 100 ? 0 : 1 })}万`;
}

function formatBytes(value: number) {
  if (value < 1024 * 1024) return `${Math.max(1, Math.round(value / 1024))} KB`;
  return `${(value / 1024 / 1024).toFixed(1)} MB`;
}

function backgroundCategoryLabel(category: BackgroundFileCategory) {
  return BACKGROUND_FILE_CATEGORIES.find((item) => item.key === category)?.label ?? "项目背景资料";
}

function roleLabel(role: string) {
  return { collector: "标书内勤", manager: "部门负责人", writer: "标书编制", admin: "系统管理" }[role] ?? role;
}
