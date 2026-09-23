import {
  AlertTriangle,
  Bot,
  Cable,
  CalendarDays,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  CircleUserRound,
  Clock3,
  Download,
  ExternalLink,
  FileClock,
  FileText,
  Gauge,
  Network,
  Search,
  ServerCog,
  ShieldAlert,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import { useMemo, useState } from "react";
import type { AuditItem, ModelCallItem, ModelGatewayStatus } from "../types";

type AuditView = "all" | "system" | "ai" | "manual" | "document" | "risk" | "models" | "logs";
type LogKind = "all" | "system" | "tool" | "model" | "network";

interface LogIncident {
  id: string;
  kind: Exclude<LogKind, "all">;
  severity: "P0" | "P1" | "P2";
  title: string;
  summary: string;
  code: string;
  impact: string;
  retry: string;
  occurredAt: string;
  source: "real" | "preview";
  actions: string[];
}

const NAV_ITEMS: Array<{ key: AuditView; label: string; icon: typeof ShieldCheck }> = [
  { key: "all", label: "全部", icon: ShieldCheck },
  { key: "system", label: "系统操作", icon: ServerCog },
  { key: "ai", label: "AI 决策", icon: Bot },
  { key: "manual", label: "人工确权", icon: CircleUserRound },
  { key: "document", label: "标书版本", icon: FileClock },
  { key: "risk", label: "风险告警", icon: ShieldAlert },
  { key: "models", label: "模型调用", icon: Cable },
  { key: "logs", label: "日志监控", icon: Gauge },
];

const PREVIEW_EVENTS: AuditItem[] = [
  previewEvent(-101, "ai", "AI 审查结论生成", "六安市水环境综合治理工程", "AI 识别 1 项阻断问题与 2 项警告，等待编制人员复核"),
  previewEvent(-102, "manual", "人工批准投标", "庐阳区安置房 EPC 改造项目", "部门负责人确认收益测算和资格证据后批准进入材料确认"),
  previewEvent(-103, "document", "标书版本冻结", "巢湖流域 EPC 项目 / V3", "版本指纹已绑定，后续修改将使既有审批失效"),
  previewEvent(-104, "risk", "模型网关连接异常", "企业模型网关", "连续请求失败，生成任务已保存检查点并转入人工接管"),
  previewEvent(-105, "system", "Agent 巡检完成", "合肥公共资源交易中心", "完成采集、解析、去重和相关性分类"),
];

const PREVIEW_MODELS: ModelCallItem[] = [
  {
    id: -201,
    purpose: "draft",
    opportunity_id: 13,
    document_version_id: "preview-version-3",
    provider: "enterprise-gateway",
    model: "gpt5.6sol",
    route: "external",
    data_classification: "restricted",
    sent_fields: ["招标要求摘要", "脱敏企业能力", "章节指令"],
    input_hash: "preview-input-4b89d2f0c18a",
    output_hash: "preview-output-8c77a10e39fd",
    success: false,
    latency_ms: 30000,
    error: "连接超时，任务检查点已保存",
    created_at: "2026-08-31T14:28:15+08:00",
  },
  {
    id: -202,
    purpose: "review",
    opportunity_id: 10,
    document_version_id: "preview-version-2",
    provider: "local-rules",
    model: "compliance-review-v2",
    route: "local",
    data_classification: "restricted",
    sent_fields: [],
    input_hash: "preview-input-5c31e2d790af",
    output_hash: "preview-output-118fe9a280c4",
    success: true,
    latency_ms: 1840,
    error: null,
    created_at: "2026-08-31T13:52:08+08:00",
  },
];

const PREVIEW_LOGS: LogIncident[] = [
  { id: "preview-model-429", kind: "model", severity: "P1", title: "模型服务繁忙 · HTTP 429", summary: "标书生成任务在技术方案章节被限流，系统已保存 68% 检查点。", code: "HTTP_429", impact: "单任务暂停", retry: "3/5", occurredAt: "2026-08-31 14:35:22", source: "preview", actions: ["立即重试", "切换备用模型", "稍后处理"] },
  { id: "preview-network-502", kind: "network", severity: "P0", title: "企业模型网关连接超时", summary: "网关连续 5 次连接失败，8 个待测算任务保留在队列并转入降级模式。", code: "HTTP_502", impact: "批量 8 个任务", retry: "已达上限", occurredAt: "2026-08-31 14:28:15", source: "preview", actions: ["发送紧急告警", "启用本地降级", "记录故障工单"] },
  { id: "preview-system-pool", kind: "system", severity: "P0", title: "数据库连接池达到上限", summary: "批量写入公告时连接池繁忙，记录保留在内存队列等待自动重试。", code: "DB_POOL_EXHAUSTED", impact: "52 条公告延迟", retry: "2/3", occurredAt: "2026-08-31 14:25:10", source: "preview", actions: ["查看连接", "转人工接管"] },
  { id: "preview-tool-pdf", kind: "tool", severity: "P2", title: "PDF 解析失败 · 文件受密码保护", summary: "原始招标文件无法自动提取，已保留文件并等待内勤解密后重新上传。", code: "PDF_ENCRYPTED", impact: "单文件", retry: "待人工", occurredAt: "2026-08-31 14:20:33", source: "preview", actions: ["通知内勤", "标记待补件"] },
  { id: "preview-tool-ocr", kind: "tool", severity: "P2", title: "OCR 置信度低于阈值", summary: "资质扫描件关键编号识别置信度为 61%，未自动写入资格结论。", code: "OCR_LOW_CONFIDENCE", impact: "1 项资格证据", retry: "无需重试", occurredAt: "2026-08-31 13:58:41", source: "preview", actions: ["打开人工核验", "保留原件"] },
];

export function AuditPage({
  items,
  modelCalls = [],
  gateway,
}: {
  items: AuditItem[];
  modelCalls?: ModelCallItem[];
  gateway?: ModelGatewayStatus | null;
}) {
  const [view, setView] = useState<AuditView>("all");
  const [query, setQuery] = useState("");
  const [timeRange, setTimeRange] = useState("all");
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [logKind, setLogKind] = useState<LogKind>("all");
  const [severity, setSeverity] = useState("all");
  const [feedback, setFeedback] = useState("");

  const categoryCounts = useMemo(() => ({
    all: items.length,
    system: items.filter((item) => eventCategory(item) === "system").length,
    ai: items.filter((item) => eventCategory(item) === "ai").length,
    manual: items.filter((item) => eventCategory(item) === "manual").length,
    document: items.filter((item) => eventCategory(item) === "document").length,
    risk: items.filter((item) => eventCategory(item) === "risk").length,
    models: modelCalls.length,
    logs: modelCalls.filter((item) => !item.success).length,
  }), [items, modelCalls]);

  const visibleEvents = useMemo(() => {
    const category = view === "all" ? null : view;
    const real = items.filter((item) => (!category || eventCategory(item) === category) && withinTimeRange(item.created_at, timeRange));
    const source = real.length || query ? real : PREVIEW_EVENTS.filter((item) => !category || eventCategory(item) === category);
    return source.filter((item) => eventSearchText(item).includes(query.trim().toLowerCase()));
  }, [items, query, timeRange, view]);

  const visibleModels = useMemo(() => {
    const source = modelCalls.length || query ? modelCalls : PREVIEW_MODELS;
    return source.filter((item) => withinTimeRange(item.created_at, timeRange) && modelSearchText(item).includes(query.trim().toLowerCase()));
  }, [modelCalls, query, timeRange]);

  const incidentPool = useMemo(() => {
    const real = modelCalls.filter((item) => !item.success).map(modelCallToIncident);
    return real.length ? [...real, ...PREVIEW_LOGS.filter((item) => item.kind !== "model")] : PREVIEW_LOGS;
  }, [modelCalls]);

  const logs = useMemo(() => incidentPool.filter((item) =>
    (logKind === "all" || item.kind === logKind)
    && (severity === "all" || item.severity === severity)
    && logSearchText(item).includes(query.trim().toLowerCase())),
  [incidentPool, logKind, query, severity]);

  const previewMode = view === "models"
    ? modelCalls.length === 0
    : view === "logs"
      ? logs.some((item) => item.source === "preview")
      : visibleEvents.some((item) => item.id < 0);

  function navigate(next: AuditView) {
    setView(next);
    setExpandedId(null);
    setFeedback("");
  }

  function sessionAction(message: string) {
    setFeedback(`${message}。仅记录为当前页面反馈，未修改后端审计或任务状态。`);
  }

  return (
    <main className="workspace-page audit-workspace">
      <header className="page-heading audit-workspace__heading">
        <div><p className="page-kicker">AUDIT CONTROL LEDGER</p><h1>审计记录</h1><p>业务事件、模型调用、人工确权与异常处置统一追溯</p></div>
        <div className="header-stamp"><ShieldCheck aria-hidden="true" /><span>只读追溯 · 敏感字段脱敏</span></div>
      </header>

      <section className="audit-health-strip" aria-label="审计健康概览">
        <button type="button" onClick={() => navigate("all")}><ShieldCheck aria-hidden="true" /><span><strong>{items.length}</strong><small>真实审计记录</small></span><b>持续留痕</b></button>
        <button type="button" onClick={() => navigate("system")}><ServerCog aria-hidden="true" /><span><strong>{categoryCounts.system}</strong><small>系统操作</small></span><b>接口与任务</b></button>
        <button type="button" onClick={() => navigate("ai")}><Bot aria-hidden="true" /><span><strong>{modelCalls.length + categoryCounts.ai}</strong><small>AI 决策与调用</small></span><b>指纹可验</b></button>
        <button type="button" onClick={() => navigate("manual")}><CircleUserRound aria-hidden="true" /><span><strong>{categoryCounts.manual}</strong><small>人工确权</small></span><b>责任到人</b></button>
        <button className={categoryCounts.risk || modelCalls.some((item) => !item.success) ? "is-alert" : ""} type="button" onClick={() => navigate("logs")}><AlertTriangle aria-hidden="true" /><span><strong>{categoryCounts.risk + modelCalls.filter((item) => !item.success).length}</strong><small>开放异常</small></span><b>人工接管</b></button>
      </section>

      <section className="audit-risk-ribbon" aria-label="审计风险提示">
        <div className={gateway?.configured && gateway.external_calls_enabled ? "is-ready" : "is-critical"}><Cable aria-hidden="true" /><span><strong>{gateway?.configured ? "模型网关配置可追溯" : "模型网关尚未配置"}</strong><small>{gateway?.configured ? `${gateway.model ?? "未指定模型"} · ${gateway.data_classification ?? "restricted"}` : "AI 生成和审查将受限，任务应保留检查点并允许人工接管"}</small></span><button type="button" onClick={() => navigate("models")}>查看调用台账</button></div>
        <div className="is-warning"><CircleUserRound aria-hidden="true" /><span><strong>人工确权必须保留责任人</strong><small>最终投标决定、版本指纹和理由不可由前端会话反馈替代</small></span><button type="button" onClick={() => navigate("manual")}>核对确权记录</button></div>
      </section>

      <nav className="audit-view-rail" role="tablist" aria-label="审计记录类型">
        {NAV_ITEMS.map(({ key, label, icon: Icon }) => (
          <button key={key} type="button" role="tab" aria-selected={view === key} onClick={() => navigate(key)}>
            <Icon aria-hidden="true" /><span>{label}</span><b>{categoryCounts[key]}</b>
          </button>
        ))}
      </nav>

      <section className="audit-command-bar" aria-label="审计筛选工具">
        <label className="search-field"><Search aria-hidden="true" /><span className="sr-only">搜索审计记录</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={view === "logs" ? "错误码、异常标题或影响范围" : view === "models" ? "用途、模型、路由或项目编号" : "操作人、事件、对象或详情"} /></label>
        <label><CalendarDays aria-hidden="true" /><span className="sr-only">时间范围</span><select aria-label="时间范围" value={timeRange} onChange={(event) => setTimeRange(event.target.value)}><option value="all">全部时间</option><option value="today">今日</option><option value="7d">近 7 天</option><option value="30d">近 30 天</option></select></label>
        <button className="button button--ghost" type="button" onClick={() => downloadAuditExport(view, visibleEvents, visibleModels, logs)}><Download aria-hidden="true" />导出当前视图</button>
        <span>{view === "logs" ? logs.length : view === "models" ? visibleModels.length : visibleEvents.length} 条</span>
      </section>

      {previewMode && !query ? <div className="audit-preview-notice" role="status"><FileText aria-hidden="true" /><span><strong>交互演练数据</strong>当前后端没有该分类记录，以下样本用于完整展示交互，不计入真实统计，也不会写回数据库。</span></div> : null}
      {feedback ? <div className="audit-session-feedback" role="status"><CheckCheck aria-hidden="true" />{feedback}</div> : null}

      {view === "models" ? <ModelLedger items={visibleModels} preview={modelCalls.length === 0} /> : null}
      {view === "logs" ? <LogMonitor logs={logs} allLogs={incidentPool} kind={logKind} severity={severity} onKind={setLogKind} onSeverity={setSeverity} onAction={sessionAction} /> : null}
      {!(["models", "logs"] as AuditView[]).includes(view) ? <EventLedger items={visibleEvents} expandedId={expandedId} onExpand={setExpandedId} /> : null}
    </main>
  );
}

function EventLedger({ items, expandedId, onExpand }: { items: AuditItem[]; expandedId: number | null; onExpand: (id: number | null) => void }) {
  return (
    <section className="audit-ledger-section" aria-labelledby="event-ledger-heading">
      <header><div><span>IMMUTABLE EVENT STREAM</span><h2 id="event-ledger-heading">审计事件台账</h2></div><p>详情字段已脱敏，演练样本不会写回后端</p></header>
      <div className="table-shell"><table className="audit-table audit-event-table"><thead><tr><th>时间</th><th>类型</th><th>操作人</th><th>事件</th><th>对象</th><th>状态</th><th><span className="sr-only">操作</span></th></tr></thead><tbody>{items.length ? items.map((item) => {
        const expanded = expandedId === item.id;
        const category = eventCategory(item);
        return [
          <tr key={`row-${item.id}`} className={item.id < 0 ? "is-preview" : ""}><td>{formatDate(item.created_at)}</td><td><span className={`audit-kind audit-kind--${category}`}>{categoryLabel(category)}</span></td><td><strong>{item.actor}</strong></td><td><strong>{displayAction(item)}</strong><small>{eventDescription(item)}</small></td><td>{item.entity_type}<small>{item.entity_id || "--"}</small></td><td><span className="audit-record-state">{item.id < 0 ? "演练样本" : "已留痕"}</span></td><td><button className="icon-button" type="button" aria-label={`${expanded ? "收起" : "查看"}${displayAction(item)}详情`} onClick={() => onExpand(expanded ? null : item.id)}>{expanded ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}</button></td></tr>,
          expanded ? <tr key={`detail-${item.id}`} className="audit-detail-row"><td colSpan={7}><div><strong>脱敏详情</strong><code>{safeDetail(item.detail)}</code><dl><div><dt>记录编号</dt><dd>{item.id < 0 ? `PREVIEW-${Math.abs(item.id)}` : `AUD-${item.id}`}</dd></div><div><dt>对象指纹</dt><dd>{auditFingerprint(item)}</dd></div><div><dt>数据性质</dt><dd>{item.id < 0 ? "交互演练，不属于正式审计" : "后端只读审计事件"}</dd></div></dl></div></td></tr> : null,
        ];
      }) : <tr><td colSpan={7} className="table-empty">没有匹配记录。请清除搜索词或调整时间范围。</td></tr>}</tbody></table></div>
    </section>
  );
}

function ModelLedger({ items, preview }: { items: ModelCallItem[]; preview: boolean }) {
  return (
    <section className="audit-ledger-section" aria-labelledby="model-ledger-heading">
      <header><div><span>MODEL CALL ACCOUNTING</span><h2 id="model-ledger-heading">模型调用台账</h2></div><div className="audit-ledger-meta"><p>仅显示用途、路由、字段清单和输入输出指纹，不保存完整提示词</p>{preview ? <a href="https://testvideo.site/v1" target="_blank" rel="noreferrer" aria-label="打开原型演练网关 URL">原型演练网关 URL · https://testvideo.site/v1<ExternalLink aria-hidden="true" /></a> : null}</div></header>
      <div className="table-shell"><table className="audit-table model-call-table"><thead><tr><th>时间 / 用途</th><th>项目 / 版本</th><th>执行模型</th><th>路由 / 分级</th><th>外发字段</th><th>输入 / 输出指纹</th><th>结果</th></tr></thead><tbody>{items.length ? items.map((item) => <tr key={item.id} className={item.id < 0 ? "is-preview" : ""}><td><strong>{purposeLabel(item.purpose)}</strong><small>{formatDate(item.created_at)}</small></td><td>#{item.opportunity_id ?? "--"}<small>{shortHash(item.document_version_id)}</small></td><td>{item.model}<small>{item.provider}</small></td><td>{routeLabel(item.route)} / {item.data_classification}<small>{item.route === "external" ? "经企业网关" : "数据不离域"}</small></td><td><span className="audit-field-list">{item.sent_fields.join("、") || "无外发字段"}</span></td><td><code title={`输入 ${item.input_hash}`}>IN {shortHash(item.input_hash)}</code><code title={`输出 ${item.output_hash}`}>OUT {shortHash(item.output_hash)}</code></td><td><span className={`call-result ${item.success ? "is-success" : "is-failed"}`}>{item.success ? "成功" : "失败"}</span><small>{item.latency_ms} ms{item.error ? ` / ${redactText(item.error)}` : ""}</small>{preview ? <b>演练样本</b> : null}</td></tr>) : <tr><td colSpan={7} className="table-empty">没有匹配的模型调用。请清除搜索词或调整时间范围。</td></tr>}</tbody></table></div>
    </section>
  );
}

function LogMonitor({ logs, allLogs, kind, severity, onKind, onSeverity, onAction }: { logs: LogIncident[]; allLogs: LogIncident[]; kind: LogKind; severity: string; onKind: (kind: LogKind) => void; onSeverity: (severity: string) => void; onAction: (message: string) => void }) {
  const kinds: Array<{ key: LogKind; label: string; icon: typeof Gauge }> = [
    { key: "all", label: "全部异常", icon: Gauge },
    { key: "system", label: "系统调用", icon: ServerCog },
    { key: "tool", label: "工具调用", icon: Wrench },
    { key: "model", label: "模型调用", icon: Bot },
    { key: "network", label: "网关 / 网络", icon: Network },
  ];
  return (
    <section className="audit-log-monitor" aria-labelledby="log-monitor-heading">
      <header><div><span>INCIDENT RESPONSE</span><h2 id="log-monitor-heading">日志监控中心</h2></div><div><Clock3 aria-hidden="true" /><span>页面载入时更新</span></div></header>
      <div className="audit-log-tabs" role="tablist" aria-label="日志异常分类">{kinds.map(({ key, label, icon: Icon }) => <button key={key} type="button" role="tab" aria-selected={kind === key} onClick={() => onKind(key)}><Icon aria-hidden="true" />{label}<span>{allLogs.filter((item) => key === "all" || item.kind === key).length}</span></button>)}</div>
      <div className="audit-log-tools"><label><span>严重程度</span><select aria-label="严重程度" value={severity} onChange={(event) => onSeverity(event.target.value)}><option value="all">全部级别</option><option value="P0">P0 系统级</option><option value="P1">P1 服务级</option><option value="P2">P2 任务级</option></select></label><button className="button button--ghost" type="button" onClick={() => downloadLogCsv(logs)}><Download aria-hidden="true" />导出异常 CSV</button></div>
      <div className="audit-incident-list">{logs.length ? logs.map((incident) => <article className={`audit-incident audit-incident--${incident.severity.toLowerCase()}`} key={incident.id}><div className="audit-incident__level"><AlertTriangle aria-hidden="true" /><strong>{incident.severity}</strong><span>{kindLabel(incident.kind)}</span></div><div className="audit-incident__body"><header><div><strong>{incident.title}</strong><small>{incident.occurredAt} · {incident.source === "preview" ? "交互演练样本" : "真实模型调用失败"}</small></div><code>{incident.code}</code></header><p>{incident.summary}</p><dl><div><dt>影响范围</dt><dd>{incident.impact}</dd></div><div><dt>重试状态</dt><dd>{incident.retry}</dd></div><div><dt>接管策略</dt><dd>保留检查点 · 禁止静默失败</dd></div></dl><footer>{incident.actions.map((action) => <button className={incident.severity === "P0" && action.includes("告警") ? "button button--danger" : "button button--ghost"} type="button" key={action} onClick={() => onAction(`${action}已登记`)}>{action}</button>)}</footer></div></article>) : <div className="audit-log-empty"><CheckCheck aria-hidden="true" /><strong>当前筛选下没有异常</strong><span>调整严重程度或异常分类查看其他记录。</span></div>}</div>
    </section>
  );
}

function previewEvent(id: number, category: Exclude<AuditView, "all" | "models" | "logs">, title: string, entity: string, summary: string): AuditItem {
  const actions = { system: "agent.source_scan_completed", ai: "document.reviewed", manual: "workflow.bid_approved", document: "document.revised", risk: "workflow.approval_invalidated" };
  return { id, actor: category === "manual" ? "部门负责人（演练）" : "交互演练", action: actions[category], entity_type: entity, entity_id: `preview-${Math.abs(id)}`, detail: { title, summary, source: "interaction_preview" }, created_at: "2026-08-31T14:35:22+08:00" };
}

function eventCategory(item: AuditItem): Exclude<AuditView, "all" | "models" | "logs"> {
  const action = item.action.toLowerCase();
  if (action.includes("invalidated") || action.includes("failed") || action.includes("risk") || action.includes("error")) return "risk";
  if (action.startsWith("document.")) return item.actor.includes("AI") || action.includes("reviewed") || action.includes("generated") ? "ai" : "document";
  if (action.includes("approved") || action.includes("rejected") || action.includes("confirmed") || action.includes("decision")) return "manual";
  if (action.includes("model") || action.includes("analysis")) return "ai";
  return "system";
}

function categoryLabel(category: ReturnType<typeof eventCategory>) { return { system: "系统操作", ai: "AI 决策", manual: "人工确权", document: "标书版本", risk: "风险告警" }[category]; }
function kindLabel(kind: LogIncident["kind"]) { return { system: "系统调用", tool: "工具调用", model: "模型调用", network: "网关 / 网络" }[kind]; }
function displayAction(item: AuditItem) { const title = sanitizeDetail(item.detail).title; return item.id < 0 && typeof title === "string" ? title : actionLabel(item.action); }
function eventDescription(item: AuditItem) { const detail = sanitizeDetail(item.detail); return String(detail.summary ?? detail.reason ?? detail.title ?? "事件详情已记录"); }
function eventSearchText(item: AuditItem) { return `${item.actor} ${item.action} ${actionLabel(item.action)} ${item.entity_type} ${item.entity_id} ${safeDetail(item.detail)}`.toLowerCase(); }
function modelSearchText(item: ModelCallItem) { return `${item.purpose} ${purposeLabel(item.purpose)} ${item.model} ${item.provider} ${item.route} ${item.opportunity_id ?? ""} ${item.error ?? ""}`.toLowerCase(); }
function logSearchText(item: LogIncident) { return `${item.title} ${item.summary} ${item.code} ${item.impact} ${item.retry}`.toLowerCase(); }
function formatDate(value: string) { return new Date(value).toLocaleString("zh-CN", { hour12: false }); }
function shortHash(value: string | null) { return value ? `${value.slice(0, 12)}...` : "--"; }
function auditFingerprint(item: AuditItem) { return `${item.entity_type}:${item.entity_id || "none"}:${Math.abs(item.id).toString(16).padStart(8, "0")}`; }

function withinTimeRange(value: string, range: string) {
  if (range === "all") return true;
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return false;
  const now = Date.now();
  if (range === "today") return new Date(value).toDateString() === new Date(now).toDateString();
  const days = range === "7d" ? 7 : 30;
  return timestamp >= now - days * 24 * 60 * 60 * 1000;
}

function sanitizeDetail(detail: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(detail).map(([key, value]) => [
    key,
    /key|token|password|prompt|secret|credential/i.test(key) ? "[已脱敏]" : sanitizeValue(value),
  ]));
}

function sanitizeValue(value: unknown): unknown {
  if (typeof value === "string") {
    const redacted = redactText(value);
    return redacted.length > 240 ? `${redacted.slice(0, 240)}...` : redacted;
  }
  if (Array.isArray(value)) return value.map(sanitizeValue);
  if (value && typeof value === "object") return sanitizeDetail(value as Record<string, unknown>);
  return value;
}

function safeDetail(detail: Record<string, unknown>) { return JSON.stringify(sanitizeDetail(detail)); }

function redactText(value: string) {
  return value
    .replace(/\bsk-[A-Za-z0-9_-]{8,}\b/gi, "[已脱敏]")
    .replace(/\bBearer\s+[A-Za-z0-9._~+\/-]+=*/gi, "Bearer [已脱敏]")
    .replace(/((?:api[_-]?key|access[_-]?token|password|prompt|secret|credential)\s*[:=]\s*).+$/gim, "$1[已脱敏]");
}

function modelCallToIncident(item: ModelCallItem): LogIncident {
  return { id: `model-${item.id}`, kind: item.route === "external" ? "network" : "model", severity: item.latency_ms >= 30000 ? "P0" : "P1", title: `${purposeLabel(item.purpose)}调用失败 · ${item.model}`, summary: item.error ? redactText(item.error) : "模型调用未返回成功结果，错误详情已写入模型调用台账。", code: item.route === "external" ? "MODEL_GATEWAY_ERROR" : "MODEL_CALL_ERROR", impact: item.opportunity_id ? `项目 #${item.opportunity_id}` : "网关连通测试", retry: "等待人工确认", occurredAt: formatDate(item.created_at), source: "real", actions: ["立即重试", "转人工接管", "记录故障工单"] };
}

function downloadAuditExport(view: AuditView, events: AuditItem[], models: ModelCallItem[], logs: LogIncident[]) {
  if (view === "logs") return downloadText("中徽审计-异常日志.csv", incidentCsv(logs), "text/csv;charset=utf-8");
  if (view === "models") return downloadText("中徽审计-模型调用.csv", modelCsv(models), "text/csv;charset=utf-8");
  return downloadText("中徽审计-业务事件.csv", eventCsv(events), "text/csv;charset=utf-8");
}
function downloadLogCsv(logs: LogIncident[]) { downloadText("中徽审计-异常日志.csv", incidentCsv(logs), "text/csv;charset=utf-8"); }
function eventCsv(items: AuditItem[]) { return csv([["时间", "类型", "操作人", "事件", "对象", "详情"], ...items.map((item) => [formatDate(item.created_at), categoryLabel(eventCategory(item)), item.actor, actionLabel(item.action), `${item.entity_type}/${item.entity_id}`, safeDetail(item.detail)])]); }
function modelCsv(items: ModelCallItem[]) { return csv([["时间", "用途", "项目", "模型", "路由", "分级", "外发字段", "结果", "耗时"], ...items.map((item) => [formatDate(item.created_at), purposeLabel(item.purpose), item.opportunity_id ?? "--", item.model, routeLabel(item.route), item.data_classification, item.sent_fields.join("、"), item.success ? "成功" : "失败", item.latency_ms])]); }
function incidentCsv(items: LogIncident[]) { return csv([["时间", "级别", "分类", "标题", "错误码", "影响", "重试"], ...items.map((item) => [item.occurredAt, item.severity, kindLabel(item.kind), item.title, item.code, item.impact, item.retry])]); }
function csv(rows: Array<Array<string | number>>) { return `\uFEFF${rows.map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(",")).join("\r\n")}`; }
function downloadText(filename: string, content: string, type: string) { const url = URL.createObjectURL(new Blob([content], { type })); const anchor = document.createElement("a"); anchor.href = url; anchor.download = filename; anchor.click(); URL.revokeObjectURL(url); }

function actionLabel(action: string) { return { "auth.login": "登录系统", "notice.imported": "导入公告", "notice.updated": "更新公告", "workflow.opportunity_confirmed": "确认机会包", "workflow.bid_approved": "批准投标", "workflow.bid_rejected": "拒绝投标", "workflow.materials_confirmed": "确认材料", "document.generated": "生成标书", "document.reviewed": "审查标书", "workflow.final_approved": "最终通过", "workflow.final_rejected": "退回修改", "workflow.approval_invalidated": "审批失效", "document.revised": "修改标书", "document.exported": "导出文件", "agent.source_scan_completed": "Agent 巡检完成" }[action] ?? action; }
function purposeLabel(purpose: string) { return { draft: "标书编制", review: "标书审查", notice_analysis: "公告理解", qualification_analysis: "资质语义辅助", financial_risk_analysis: "财务风险提取", project_package_analysis: "项目资料理解", connectivity: "网关连通测试" }[purpose] ?? purpose; }
function routeLabel(route: string) { return { local: "本地", external: "外部网关" }[route] ?? route; }
