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
  FileClock,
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

  const categoryCounts = useMemo(() => ({
    all: items.length,
    system: items.filter((item) => eventCategory(item) === "system").length,
    ai: items.filter((item) => eventCategory(item) === "ai").length,
    manual: items.filter((item) => eventCategory(item) === "manual").length,
    document: items.filter((item) => eventCategory(item) === "document").length,
    risk: items.filter((item) => eventCategory(item) === "risk").length,
    models: modelCalls.length,
    logs: modelCalls.filter((item) => !item.success).length + items.filter((item) => eventCategory(item) === "risk").length,
  }), [items, modelCalls]);

  const visibleEvents = useMemo(() => {
    const category = view === "all" ? null : view;
    return items.filter((item) => (!category || eventCategory(item) === category) && withinTimeRange(item.created_at, timeRange) && eventSearchText(item).includes(query.trim().toLowerCase()));
  }, [items, query, timeRange, view]);

  const visibleModels = useMemo(() => {
    return modelCalls.filter((item) => withinTimeRange(item.created_at, timeRange) && modelSearchText(item).includes(query.trim().toLowerCase()));
  }, [modelCalls, query, timeRange]);

  const incidentPool = useMemo(() => {
    return [
      ...modelCalls.filter((item) => !item.success && withinTimeRange(item.created_at, timeRange)).map(modelCallToIncident),
      ...items.filter((item) => eventCategory(item) === "risk" && withinTimeRange(item.created_at, timeRange)).map(auditEventToIncident),
    ];
  }, [items, modelCalls, timeRange]);

  const logs = useMemo(() => incidentPool.filter((item) =>
    (logKind === "all" || item.kind === logKind)
    && (severity === "all" || item.severity === severity)
    && logSearchText(item).includes(query.trim().toLowerCase())),
  [incidentPool, logKind, query, severity]);


  function navigate(next: AuditView) {
    setView(next);
    setExpandedId(null);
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

      {view === "models" ? <ModelLedger items={visibleModels} /> : null}
      {view === "logs" ? <LogMonitor logs={logs} allLogs={incidentPool} kind={logKind} severity={severity} onKind={setLogKind} onSeverity={setSeverity} /> : null}
      {!(["models", "logs"] as AuditView[]).includes(view) ? <EventLedger items={visibleEvents} expandedId={expandedId} onExpand={setExpandedId} /> : null}
    </main>
  );
}

function EventLedger({ items, expandedId, onExpand }: { items: AuditItem[]; expandedId: number | null; onExpand: (id: number | null) => void }) {
  return (
    <section className="audit-ledger-section" aria-labelledby="event-ledger-heading">
      <header><div><span>IMMUTABLE EVENT STREAM</span><h2 id="event-ledger-heading">审计事件台账</h2></div><p>详情字段已脱敏</p></header>
      <div className="table-shell"><table className="audit-table audit-event-table"><thead><tr><th>时间</th><th>类型</th><th>操作人</th><th>事件</th><th>对象</th><th>状态</th><th><span className="sr-only">操作</span></th></tr></thead><tbody>{items.length ? items.map((item) => {
        const expanded = expandedId === item.id;
        const category = eventCategory(item);
        return [
          <tr key={`row-${item.id}`}><td>{formatDate(item.created_at)}</td><td><span className={`audit-kind audit-kind--${category}`}>{categoryLabel(category)}</span></td><td><strong>{item.actor}</strong></td><td><strong>{displayAction(item)}</strong><small>{eventDescription(item)}</small></td><td>{item.entity_type}<small>{item.entity_id || "--"}</small></td><td><span className="audit-record-state">已留痕</span></td><td><button className="icon-button" type="button" aria-label={`${expanded ? "收起" : "查看"}${displayAction(item)}详情`} onClick={() => onExpand(expanded ? null : item.id)}>{expanded ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}</button></td></tr>,
          expanded ? <tr key={`detail-${item.id}`} className="audit-detail-row"><td colSpan={7}><div><strong>脱敏详情</strong><code>{safeDetail(item.detail)}</code><dl><div><dt>记录编号</dt><dd>{`AUD-${item.id}`}</dd></div><div><dt>对象指纹</dt><dd>{auditFingerprint(item)}</dd></div><div><dt>数据性质</dt><dd>后端只读审计事件</dd></div></dl></div></td></tr> : null,
        ];
      }) : <tr><td colSpan={7} className="table-empty">没有匹配记录。请清除搜索词或调整时间范围。</td></tr>}</tbody></table></div>
    </section>
  );
}

function ModelLedger({ items }: { items: ModelCallItem[] }) {
  return (
    <section className="audit-ledger-section" aria-labelledby="model-ledger-heading">
      <header><div><span>MODEL CALL ACCOUNTING</span><h2 id="model-ledger-heading">模型调用台账</h2></div><div className="audit-ledger-meta"><p>仅显示用途、路由、字段清单和输入输出指纹，不保存完整提示词</p></div></header>
      <div className="table-shell"><table className="audit-table model-call-table"><thead><tr><th>时间 / 用途</th><th>项目 / 版本</th><th>执行模型</th><th>路由 / 分级</th><th>外发字段</th><th>输入 / 输出指纹</th><th>结果</th></tr></thead><tbody>{items.length ? items.map((item) => <tr key={item.id}><td><strong>{purposeLabel(item.purpose)}</strong><small>{formatDate(item.created_at)}</small></td><td>#{item.opportunity_id ?? "--"}<small>{shortHash(item.document_version_id)}</small></td><td>{item.model}<small>{item.provider}</small></td><td>{routeLabel(item.route)} / {item.data_classification}<small>{item.route === "external" ? "经企业网关" : "数据不离域"}</small></td><td><span className="audit-field-list">{item.sent_fields.join("、") || "无外发字段"}</span></td><td><code title={`输入 ${item.input_hash}`}>IN {shortHash(item.input_hash)}</code><code title={`输出 ${item.output_hash}`}>OUT {shortHash(item.output_hash)}</code></td><td><span className={`call-result ${item.success ? "is-success" : "is-failed"}`}>{item.success ? "成功" : "失败"}</span><small>{item.latency_ms} ms{item.error ? ` / ${redactText(item.error)}` : ""}</small></td></tr>) : <tr><td colSpan={7} className="table-empty">没有匹配的模型调用。请清除搜索词或调整时间范围。</td></tr>}</tbody></table></div>
    </section>
  );
}

function LogMonitor({ logs, allLogs, kind, severity, onKind, onSeverity }: { logs: LogIncident[]; allLogs: LogIncident[]; kind: LogKind; severity: string; onKind: (kind: LogKind) => void; onSeverity: (severity: string) => void }) {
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
      <div className="audit-incident-list">{logs.length ? logs.map((incident) => <article className={`audit-incident audit-incident--${incident.severity.toLowerCase()}`} key={incident.id}><div className="audit-incident__level"><AlertTriangle aria-hidden="true" /><strong>{incident.severity}</strong><span>{kindLabel(incident.kind)}</span></div><div className="audit-incident__body"><header><div><strong>{incident.title}</strong><small>{incident.occurredAt} · 真实异常记录</small></div><code>{incident.code}</code></header><p>{incident.summary}</p><dl><div><dt>影响范围</dt><dd>{incident.impact}</dd></div><div><dt>重试状态</dt><dd>{incident.retry}</dd></div><div><dt>接管策略</dt><dd>保留检查点 · 人工核对</dd></div></dl></div></article>) : <div className="audit-log-empty"><CheckCheck aria-hidden="true" /><strong>当前筛选下没有异常</strong><span>调整严重程度或异常分类查看其他记录。</span></div>}</div>
    </section>
  );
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
function displayAction(item: AuditItem) { return actionLabel(item.action); }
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
  return { id: `model-${item.id}`, kind: item.route === "external" ? "network" : "model", severity: item.latency_ms >= 30000 ? "P0" : "P1", title: `${purposeLabel(item.purpose)}调用失败 · ${item.model}`, summary: item.error ? redactText(item.error) : "模型调用未返回成功结果，错误详情已写入模型调用台账。", code: item.route === "external" ? "MODEL_GATEWAY_ERROR" : "MODEL_CALL_ERROR", impact: item.opportunity_id ? `项目 #${item.opportunity_id}` : "网关连通测试", retry: "等待人工确认", occurredAt: formatDate(item.created_at) };
}

function auditEventToIncident(item: AuditItem): LogIncident {
  const action = item.action.toLowerCase();
  const kind: LogIncident["kind"] = action.includes("model") || action.includes("gateway") ? "network" : action.includes("parse") || action.includes("file") ? "tool" : "system";
  const detail = sanitizeDetail(item.detail);
  return {
    id: `audit-${item.id}`,
    kind,
    severity: action.includes("failed") ? "P1" : "P2",
    title: actionLabel(item.action),
    summary: String(detail.error ?? detail.reason ?? detail.summary ?? "风险事件已记录，请查看审计详情。"),
    code: item.action.toUpperCase().replaceAll(".", "_"),
    impact: `${item.entity_type} ${item.entity_id || ""}`.trim(),
    retry: "查看任务台账",
    occurredAt: formatDate(item.created_at),
  };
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
function purposeLabel(purpose: string) { return { draft: "标书编制", review: "标书审查", notice_analysis: "公告理解", qualification_analysis: "资质语义辅助", project_package_analysis: "项目资料理解", connectivity: "网关连通测试" }[purpose] ?? purpose; }
function routeLabel(route: string) { return { local: "本地", external: "外部网关" }[route] ?? route; }
