import { useMemo, useState } from "react";
import { Activity, ArrowRight, Bot, ChevronDown, FileUp, Link2, Search } from "lucide-react";
import type { AgentRun, Opportunity, OpportunityModelStatus, Role } from "../types";
import { OpportunityTable } from "../components/OpportunityTable";

export function OpportunitiesPage({
  opportunities,
  role,
  agentRuns,
  onSelect,
  onImport,
  onRunAgent,
  runningAgent,
  modelStatus,
  onCollectSource,
}: {
  opportunities: Opportunity[];
  role: Role;
  agentRuns: AgentRun[];
  onSelect: (opportunity: Opportunity) => void;
  onImport: () => void;
  onRunAgent: (minAmount?: number, maxAmount?: number) => void;
  runningAgent: boolean;
  modelStatus?: OpportunityModelStatus | null;
  onCollectSource?: () => void;
}) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [collectionStatus, setCollectionStatus] = useState("all");
  const [diligenceStatus, setDiligenceStatus] = useState("all");
  const [expandedDates, setExpandedDates] = useState<string[] | null>(null);
  const [minAmountWan, setMinAmountWan] = useState("");
  const [maxAmountWan, setMaxAmountWan] = useState("");
  const amountRangeValid = !minAmountWan || !maxAmountWan || Number(minAmountWan) <= Number(maxAmountWan);
  const filtered = useMemo(() => opportunities.filter((item) => {
    const matchesQuery = !query || `${item.title}${item.region}${item.external_id}`.toLowerCase().includes(query.toLowerCase());
    return matchesQuery
      && (status === "all" || item.status === status)
      && (collectionStatus === "all" || item.collection_status === collectionStatus)
      && (diligenceStatus === "all" || item.due_diligence_status === diligenceStatus);
  }), [opportunities, query, status, collectionStatus, diligenceStatus]);
  const groups = useMemo(() => groupByPublicationDate(filtered), [filtered]);
  const newestDate = groups[0]?.key;
  const latestRun = agentRuns.find((run) => run.agent_type === "source_scan");
  const canCollect = (["collector", "admin"] as Role[]).includes(role);

  return (
    <main className="workspace-page">
      <header className="page-heading">
        <div><p className="page-kicker">OPPORTUNITY REGISTER</p><h1>机会中心</h1></div>
        {canCollect ? <div className="page-heading__actions"><button className="button button--secondary" type="button" onClick={onCollectSource}><Link2 aria-hidden="true" />添加抓取信源</button><button className="button button--primary" type="button" onClick={onImport}><FileUp aria-hidden="true" />人工上传招标公告</button></div> : null}
      </header>

      <section className="agent-console agent-console--opportunities">
        <div className="agent-console__signal" aria-hidden="true">
          <Bot />
          <span className={runningAgent ? "pulse-dot pulse-dot--active" : "pulse-dot"} />
        </div>
        <div className="agent-console__copy">
          <span>检索 Agent</span>
          <strong>{runningAgent ? "正在巡检公开来源" : latestRun ? agentStatus(latestRun.status) : "等待首次巡检"}</strong>
          <small>{latestRun ? `最近任务 ${formatTime(latestRun.created_at)}${latestRun.payload?.target_date ? ` · 目标 ${latestRun.payload.target_date}` : ""}` : "每日 09:00 · 抓取前一日公告和 PDF"}</small>
        </div>
        <div className="agent-console__track" aria-hidden="true"><span /></div>
        {canCollect ? <div className="amount-filter-controls">
          <label>最低金额（万元）<input aria-label="巡检最低金额（万元）" type="number" min="0" step="0.01" value={minAmountWan} onChange={(event) => setMinAmountWan(event.target.value)} placeholder="不限" /></label>
          <label>最高金额（万元）<input aria-label="巡检最高金额（万元）" type="number" min="0" step="0.01" value={maxAmountWan} onChange={(event) => setMaxAmountWan(event.target.value)} placeholder="不限" /></label>
          <button className="button button--primary" type="button" onClick={() => onRunAgent(minAmountWan ? Number(minAmountWan) * 10_000 : undefined, maxAmountWan ? Number(maxAmountWan) * 10_000 : undefined)} disabled={runningAgent || !amountRangeValid}>{runningAgent ? "巡检中" : "按金额巡检"}<ArrowRight aria-hidden="true" /></button>
          {!amountRangeValid ? <small role="alert">最低金额不能高于最高金额</small> : null}
        </div> : null}
      </section>

      <section className={`model-runtime-card model-runtime-card--${modelStatus?.status ?? "unavailable"}`} aria-label="本地大模型实时状态">
        <div className="model-runtime-card__icon"><Activity aria-hidden="true" /><span /></div>
        <div><span>企业资料匹配模型</span><strong>{modelRuntimeLabel(modelStatus?.status)}</strong><small>{modelRuntimeDetail(modelStatus)}</small></div>
        <div className="model-runtime-card__schedule"><span>自动尽调</span><strong>每日 09:10</strong><small>资质 · 业绩 · 荣誉 · 人员 · 其它资料</small></div>
      </section>

      <div className="filter-bar">
        <label className="search-field"><Search aria-hidden="true" /><span className="sr-only">搜索机会</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="项目、地区或公告编号" /></label>
        <label><span className="sr-only">采集状态</span><select aria-label="采集状态" value={collectionStatus} onChange={(event) => setCollectionStatus(event.target.value)}><option value="all">全部采集状态</option><option value="complete">采集完整</option><option value="missing_tender_pdf">缺招标文件</option><option value="detail_failed">详情失败</option><option value="download_failed">下载失败</option><option value="collecting">采集中</option></select></label>
        <label><span className="sr-only">尽调状态</span><select aria-label="尽调状态" value={diligenceStatus} onChange={(event) => setDiligenceStatus(event.target.value)}><option value="all">全部尽调状态</option><option value="pending">待处理</option><option value="running">处理中</option><option value="completed">已完成</option><option value="needs_attention">需关注</option><option value="failed">分析失败</option></select></label>
        <label><span className="sr-only">流程状态</span><select aria-label="流程状态" value={status} onChange={(event) => setStatus(event.target.value)}><option value="all">全部流程状态</option><option value="discovered">待内勤确认</option><option value="needs_data">资料待补</option><option value="ready_for_decision">待负责人决策</option><option value="material_confirmation">待材料确认</option><option value="drafting">编制中</option><option value="ai_review">AI审查中</option><option value="final_review">待最终审核</option><option value="ready_to_upload">待人工上传</option><option value="submitted">已提交待结果</option><option value="won">已中标</option><option value="lost">未中标</option><option value="archived">已归档</option></select></label>
        <span className="filter-result">{filtered.length} / {opportunities.length}</span>
      </div>
      {groups.length ? <div className="opportunity-date-groups">
        {groups.map((group) => {
          const openDates = expandedDates ?? (newestDate ? [newestDate] : []);
          const expanded = openDates.includes(group.key);
          return <section className={expanded ? "opportunity-date-group is-open" : "opportunity-date-group"} key={group.key}>
            <button
              className="opportunity-date-toggle"
              type="button"
              aria-expanded={expanded}
              onClick={() => setExpandedDates(toggleDate(openDates, group.key))}
            >
              <span><strong>{publicationDateLabel(group.key)}</strong><small>{group.items.length} 条公告</small></span>
              <ChevronDown aria-hidden="true" />
            </button>
            {expanded ? <OpportunityTable opportunities={group.items} onSelect={onSelect} /> : null}
          </section>;
        })}
      </div> : <div className="empty-state">当前筛选条件下没有招标机会</div>}
    </main>
  );
}

function formatTime(value: string) {
  return new Intl.DateTimeFormat("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(value));
}

function agentStatus(status: string) {
  return { waiting_human: "采集完成，等待 09:10 尽调", running: "任务运行中", failed: "任务失败，等待处理", queued: "任务排队中" }[status] ?? status;
}

function modelRuntimeLabel(status?: OpportunityModelStatus["status"]) {
  return {
    running: "正在调用模型匹配",
    connected: "连接成功",
    connection_failed: "连接失败",
    configured_unverified: "配置完成，尚未验证",
    not_configured: "模型尚未配置",
    unavailable: "状态暂不可用",
  }[status ?? "unavailable"];
}

function modelRuntimeDetail(status?: OpportunityModelStatus | null) {
  if (!status) return "正在获取模型运行状态";
  const model = status.model ?? "本地规则引擎";
  if (status.status === "running") return `${model} · ${status.running_tasks} 个任务处理中`;
  if (status.status === "configured_unverified") return `${model} · 尚未进行真实连接测试 · 待处理 ${status.pending_opportunities} 条`;
  if (status.status === "connection_failed") return `${model} · 最近连接验证失败 · 待处理 ${status.pending_opportunities} 条`;
  if (status.status === "connected" && status.last_call_at) return `${model} · 最近连接 ${formatTime(status.last_call_at)} · 待处理 ${status.pending_opportunities} 条`;
  if (status.last_call_at) return `${model} · 最近调用 ${formatTime(status.last_call_at)} · 待处理 ${status.pending_opportunities} 条`;
  return `${model} · 待处理 ${status.pending_opportunities} 条`;
}

function groupByPublicationDate(opportunities: Opportunity[]) {
  const grouped = new Map<string, Opportunity[]>();
  opportunities.forEach((item) => {
    const key = item.published_at?.slice(0, 10) || "unknown";
    grouped.set(key, [...(grouped.get(key) ?? []), item]);
  });
  return Array.from(grouped, ([key, items]) => ({
    key,
    items: [...items].sort((left, right) => (right.published_at ?? "").localeCompare(left.published_at ?? "")),
  })).sort((left, right) => {
    if (left.key === "unknown") return 1;
    if (right.key === "unknown") return -1;
    return right.key.localeCompare(left.key);
  });
}

function publicationDateLabel(value: string) {
  if (value === "unknown") return "发布日期待补";
  const [year, month, day] = value.split("-").map(Number);
  return `${year}年${month}月${day}日`;
}

function toggleDate(values: string[], target: string) {
  return values.includes(target) ? values.filter((value) => value !== target) : [...values, target];
}
