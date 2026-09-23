import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Bot,
  Cable,
  CheckCircle2,
  ChevronRight,
  CircleDot,
  Clock3,
  ExternalLink,
  FileCheck2,
  Gauge,
  History,
  Link2,
  ListChecks,
  LoaderCircle,
  Play,
  Radar,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ServerCog,
  Settings2,
  ShieldCheck,
  Sparkles,
  Wrench,
  XCircle,
} from "lucide-react";
import type { AgentCandidate, AgentRun, ModelGatewayStatus, Opportunity, Role, SourceInfo } from "../types";

type OpsView =
  | "overview"
  | "sources"
  | "quality"
  | "alerts"
  | "efficiency"
  | "repair"
  | "monitor"
  | "url-health"
  | "carry"
  | "resume"
  | "new-task"
  | "run-detail"
  | "config-source"
  | "config-match"
  | "config-writer";

interface OperationsProps {
  sources: SourceInfo[];
  opportunities?: Opportunity[];
  runs: AgentRun[];
  role: Role;
  onRun: (targetDate?: string, minAmount?: number, maxAmount?: number) => void;
  onResume: (taskId: string) => void;
  onUpdateSource?: (code: string, enabled: boolean, interval: 30 | 60 | 120 | 1440) => Promise<void>;
  onCollectSource?: (url: string) => Promise<AgentRun>;
  running: boolean;
  gateway?: ModelGatewayStatus | null;
  onTestGateway?: () => void;
  testingGateway?: boolean;
}

const agentCards = [
  { id: "source", title: "招标检索 Agent", subtitle: "公开公告采集、解析与去重", icon: Search, view: "config-source" as OpsView, tone: "blue" },
  { id: "match", title: "资质匹配 Agent", subtitle: "硬性条件核验与证据定位", icon: ShieldCheck, view: "config-match" as OpsView, tone: "green" },
  { id: "writer", title: "标书生成 Agent", subtitle: "依据资料生成初稿，人工审核", icon: FileCheck2, view: "config-writer" as OpsView, tone: "violet" },
];

const moduleCards = [
  { title: "信息源效能", note: "来源覆盖、产出与健康度", icon: Activity, view: "sources" as OpsView },
  { title: "公告质量检测", note: "完整度、去重与解析异常", icon: ListChecks, view: "quality" as OpsView },
  { title: "智能告警与竞争雷达", note: "高价值机会与时限告警", icon: Radar, view: "alerts" as OpsView },
  { title: "Agent 效能", note: "运行量、成功率与耗时", icon: Gauge, view: "efficiency" as OpsView },
  { title: "修复与调度", note: "失败恢复与人工接管", icon: Wrench, view: "repair" as OpsView },
  { title: "核心监控", note: "队列、检查点与服务状态", icon: ServerCog, view: "monitor" as OpsView },
];

export function OperationsPage({ sources, opportunities = [], runs, role, onRun, onResume, onUpdateSource, onCollectSource, running, gateway, onTestGateway, testingGateway = false }: OperationsProps) {
  const canOperate = (["collector", "admin"] as Role[]).includes(role);
  const latestTarget = runs.find((run) => run.agent_type === "source_scan")?.payload?.target_date;
  const [targetDate, setTargetDate] = useState(latestTarget ?? previousLocalDate());
  const [minAmountWan, setMinAmountWan] = useState("");
  const [maxAmountWan, setMaxAmountWan] = useState("");
  const amountRangeValid = !minAmountWan || !maxAmountWan || Number(minAmountWan) <= Number(maxAmountWan);
  const [view, setView] = useState<OpsView>("overview");
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [gatewayFeedback, setGatewayFeedback] = useState("");
  const candidates = useMemo(() => uniqueCandidates(runs), [runs]);
  const latestRun = runs[0] ?? null;

  useEffect(() => {
    if (latestTarget) setTargetDate(latestTarget);
  }, [latestTarget]);

  const openRun = (runId: string) => {
    setSelectedRunId(runId);
    setView("run-detail");
  };

  if (view !== "overview") {
    return (
      <OperationsSubview
        view={view}
        sources={sources}
        opportunities={opportunities}
        runs={runs}
        candidates={candidates}
        selectedRunId={selectedRunId}
        targetDate={targetDate}
        running={running}
        canOperate={canOperate}
        notice={notice}
        onBack={() => setView("overview")}
        onNavigate={setView}
        onNotice={setNotice}
        onRun={(date, minAmount, maxAmount) => {
          setNotice("任务请求已提交，返回总览可查看队列状态。");
          onRun(date, minAmount, maxAmount);
        }}
        onResume={(id) => {
          setNotice(`任务 ${id} 已请求从最近检查点恢复。`);
          onResume(id);
        }}
        onUpdateSource={onUpdateSource}
        onCollectSource={onCollectSource}
      />
    );
  }

  const activeCount = runs.filter((run) => ["queued", "running"].includes(run.status)).length;
  const waitingCount = runs.filter((run) => ["failed", "waiting_human"].includes(run.status)).length;
  const noticeCount = sources.reduce((total, source) => total + source.notice_count, 0);

  return (
    <main className="workspace-page ops-page">
      <header className="page-heading ops-heading">
        <div>
          <p className="page-kicker">AGENT COMMAND CENTER</p>
          <h1>Agent 运行</h1>
          <p className="ops-heading__copy">监控检索、匹配与标书编制任务，保留检查点并在异常时转交人工。</p>
        </div>
        {canOperate ? (
          <div className="ops-heading__actions">
            <label><span>目标日期</span><input aria-label="目标日期" type="date" value={targetDate} onChange={(event) => setTargetDate(event.target.value)} /></label>
            <label><span>最低金额（万元）</span><input aria-label="Agent 最低金额（万元）" type="number" min="0" step="0.01" value={minAmountWan} onChange={(event) => setMinAmountWan(event.target.value)} placeholder="不限" /></label>
            <label><span>最高金额（万元）</span><input aria-label="Agent 最高金额（万元）" type="number" min="0" step="0.01" value={maxAmountWan} onChange={(event) => setMaxAmountWan(event.target.value)} placeholder="不限" /></label>
            <button className="button button--ghost" type="button" disabled={running || !targetDate || !amountRangeValid} onClick={() => onRun(targetDate, minAmountWan ? Number(minAmountWan) * 10_000 : undefined, maxAmountWan ? Number(maxAmountWan) * 10_000 : undefined)}>
              <Activity aria-hidden="true" />{running ? "巡检中" : "立即巡检"}
            </button>
            <button className="button button--primary" type="button" onClick={() => setView("new-task")}>
              <Play aria-hidden="true" />启动新任务
            </button>
            {!amountRangeValid ? <small role="alert">最低金额不能高于最高金额</small> : null}
          </div>
        ) : null}
      </header>

      {gateway ? (
        <ModelGatewayStrip
          gateway={gateway}
          onTestGateway={onTestGateway}
          testingGateway={testingGateway}
          onExplain={() => setGatewayFeedback("模型配置由服务端环境变量和管理员审批控制；当前页面不会保存密钥或修改外发策略。")}
        />
      ) : (
        <section className="ops-gateway-unavailable" aria-label="模型网关状态">
          <Cable aria-hidden="true" />
          <span><strong>{role === "admin" ? "模型网关状态暂不可用" : "模型网关状态受权限保护"}</strong><small>{role === "admin" ? "服务端未返回网关状态，请检查管理接口后重试。" : "网关地址、模型和外发策略仅向系统管理员展示。"}</small></span>
        </section>
      )}
      {gatewayFeedback ? <div className="ops-inline-notice ops-gateway-feedback" role="status"><CheckCircle2 aria-hidden="true" />{gatewayFeedback}</div> : null}

      <section className="ops-kpis" aria-label="Agent 运行概览">
        <Kpi label="运行中" value={activeCount} suffix="个任务" icon={Activity} tone="blue" />
        <Kpi label="累计公告" value={noticeCount} suffix="条记录" icon={Search} tone="green" />
        <Kpi label="候选机会" value={candidates.length} suffix="条待核验" icon={Sparkles} tone="orange" />
        <Kpi label="需要处理" value={waitingCount} suffix="个事项" icon={AlertTriangle} tone="red" />
      </section>

      <section className="workspace-section ops-section">
        <div className="section-title-row">
          <div><span>AGENT FLEET</span><h2>智能体编队</h2></div>
          <p>3 个专业 Agent · 人工审核闭环</p>
        </div>
        <div className="ops-agent-grid">
          {agentCards.map((agent) => {
            const Icon = agent.icon;
            const related = runs.filter((run) => runMatchesAgent(run, agent.id));
            const state = related[0]?.status ?? "standby";
            return (
              <article className={`ops-agent-card ops-agent-card--${agent.tone}`} key={agent.id}>
                <div className="ops-agent-card__top">
                  <span className="ops-agent-card__icon"><Icon aria-hidden="true" /></span>
                  <span className={`ops-state ops-state--${state}`}><CircleDot aria-hidden="true" />{runStatus(state)}</span>
                </div>
                <h3>{agent.title}</h3>
                <p>{agent.subtitle}</p>
                <dl>
                  <div><dt>今日任务</dt><dd>{related.length}</dd></div>
                  <div><dt>最近状态</dt><dd>{related[0] ? runStatus(related[0].status) : "待命"}</dd></div>
                </dl>
                <div className="ops-agent-card__actions">
                  <button className="button button--ghost" type="button" aria-label={`配置${agent.title}`} onClick={() => setView(agent.view)}>
                    <Settings2 aria-hidden="true" />配置
                  </button>
                </div>
              </article>
            );
          })}
        </div>
        {notice ? <div className="ops-inline-notice" role="status"><CheckCircle2 aria-hidden="true" />{notice}</div> : null}
      </section>

      <section className="workspace-section ops-section">
        <div className="section-title-row">
          <div><span>OPERATIONS MODULES</span><h2>运行分析</h2></div>
          <p>从异常定位到检查点恢复</p>
        </div>
        <div className="ops-module-grid">
          {moduleCards.map((module) => {
            const Icon = module.icon;
            return (
              <button className="ops-module" type="button" key={module.title} onClick={() => setView(module.view)}>
                <span><Icon aria-hidden="true" /></span>
                <div><strong>{module.title}</strong><small>{module.note}</small></div>
                <ChevronRight aria-hidden="true" />
              </button>
            );
          })}
        </div>
      </section>

      <section className="workspace-section ops-section" aria-label="Agent 状态反馈">
        <div className="section-title-row">
          <div><span>LIVE FEEDBACK</span><h2>运行反馈</h2></div>
          <p>{latestRun ? `最近更新 ${formatDate(latestRun.updated_at)}` : "等待首次任务"}</p>
        </div>
        <div className={`ops-live-strip ops-live-strip--${latestRun?.status ?? "idle"}`}>
          <span className="ops-live-strip__pulse" />
          <div>
            <strong>{running ? "正在提交 Agent 任务" : latestRun ? runStatus(latestRun.status) : "队列空闲"}</strong>
            <p>{agentFeedback(latestRun, running)}</p>
          </div>
          {latestRun ? <button className="button button--ghost" type="button" onClick={() => openRun(latestRun.id)}>查看任务<ChevronRight aria-hidden="true" /></button> : null}
        </div>
      </section>

      <RunLedger runs={runs} canOperate={canOperate} running={running} onOpen={openRun} onResume={onResume} />
      <CandidateTable candidates={candidates} />

      <section className="workspace-section ops-section">
        <div className="section-title-row"><div><span>SCHEDULE</span><h2>自动调度</h2></div><p>Asia/Shanghai</p></div>
        <p className="ops-schedule-note">每日 09:00 采集 · 09:10 尽调</p>
        <div className="ops-schedule">
          <div><Clock3 aria-hidden="true" /><strong>09:00 公告采集</strong><span>抓取前一日公告与招标文件</span></div>
          <div><History aria-hidden="true" /><strong>09:10 企业尽调</strong><span>核验资质与项目资料，生成待人工审核结果</span></div>
          <button className="button button--ghost" type="button" onClick={() => setView("carry")}>查看跨日承接<ChevronRight aria-hidden="true" /></button>
        </div>
      </section>
    </main>
  );
}

function OperationsSubview(props: {
  view: OpsView;
  sources: SourceInfo[];
  opportunities: Opportunity[];
  runs: AgentRun[];
  candidates: AgentCandidate[];
  selectedRunId: string | null;
  targetDate: string;
  running: boolean;
  canOperate: boolean;
  notice: string;
  onBack: () => void;
  onNavigate: (view: OpsView) => void;
  onNotice: (notice: string) => void;
  onRun: (date?: string, minAmount?: number, maxAmount?: number) => void;
  onResume: (id: string) => void;
  onUpdateSource?: OperationsProps["onUpdateSource"];
  onCollectSource?: OperationsProps["onCollectSource"];
}) {
  const { view, sources, opportunities, runs, candidates, selectedRunId, targetDate, running, canOperate, notice, onBack, onNavigate, onNotice, onRun, onResume, onUpdateSource, onCollectSource } = props;
  const titles: Partial<Record<OpsView, [string, string]>> = {
    sources: ["信息源效能看板", "查看公开来源的覆盖、产出与采集健康度"],
    quality: ["公告质量检测", "跟踪字段完整性、重复公告与附件解析"],
    alerts: ["智能告警与竞争雷达", "聚合高价值机会、截止时限与人工关注项"],
    efficiency: ["Agent 效能分析", "按智能体核对任务量、状态与执行结果"],
    repair: ["修复与调度", "从失败检查点恢复任务或转交人工处理"],
    monitor: ["核心监控", "检查队列、任务链路与服务运行状态"],
    "url-health": ["URL 健康检查", "逐项验证信息源地址与最近采集结果"],
    carry: ["历史任务承接", "核对跨日未完成、等待人工与失败任务"],
    resume: ["断点续作监控", "从已保存检查点继续执行，不重跑已完成步骤"],
    "new-task": ["启动新任务", "选择任务范围、目标日期并提交到真实任务队列"],
    "run-detail": ["任务运行详情", "查看完整状态、检查点、结果与人工接管入口"],
  };

  if (view.startsWith("config-")) {
    return <AgentConfig view={view} sources={sources} notice={notice} onBack={onBack} onNotice={onNotice} onUpdateSource={onUpdateSource} onCollectSource={onCollectSource} />;
  }
  if (view === "new-task") {
    return <NewTask targetDate={targetDate} running={running} canOperate={canOperate} notice={notice} onBack={onBack} onNotice={onNotice} onRun={onRun} />;
  }
  if (view === "run-detail") {
    const run = runs.find((item) => item.id === selectedRunId) ?? runs[0];
    return <RunDetail run={run} running={running} canOperate={canOperate} onBack={onBack} onResume={onResume} />;
  }

  const [title, description] = titles[view] ?? ["Agent 运行", "运行管理"];
  const failedRuns = runs.filter((run) => run.status === "failed");
  const unresolvedRuns = runs.filter((run) => ["failed", "waiting_human", "queued", "running"].includes(run.status));

  return (
    <main className="workspace-page ops-page">
      <SubHeader title={title} description={description} onBack={onBack} />
      {view === "sources" || view === "url-health" ? (
        <>
          <section className="ops-kpis" aria-label="信息源指标">
            <Kpi label="已接入来源" value={sources.length} suffix="个" icon={Link2} tone="blue" />
            <Kpi label="健康来源" value={sources.filter((source) => source.health === "healthy").length} suffix="个" icon={CheckCircle2} tone="green" />
            <Kpi label="累计公告" value={sources.reduce((sum, source) => sum + source.notice_count, 0)} suffix="条" icon={Search} tone="orange" />
            <Kpi label="需要关注" value={sources.filter((source) => source.health !== "healthy").length} suffix="个" icon={AlertTriangle} tone="red" />
          </section>
          <SourceTable sources={sources} healthMode={view === "url-health"} />
          <div className="ops-action-band">
            <div><strong>{view === "url-health" ? "来源效能汇总" : "URL 连通性与采集状态"}</strong><span>每个来源保留原始地址、巡检频率和最近运行时间。</span></div>
            <button className="button button--ghost" type="button" onClick={() => onNavigate(view === "url-health" ? "sources" : "url-health")}>
              {view === "url-health" ? <Activity aria-hidden="true" /> : <Link2 aria-hidden="true" />}{view === "url-health" ? "返回效能看板" : "检查 URL 健康"}
            </button>
          </div>
        </>
      ) : null}

      {view === "quality" ? <QualityView runs={runs} candidates={candidates} /> : null}
      {view === "alerts" ? <AlertsView runs={runs} candidates={candidates} opportunities={opportunities} /> : null}
      {view === "efficiency" ? <EfficiencyView runs={runs} onNavigate={onNavigate} /> : null}
      {view === "repair" || view === "resume" ? (
        <RecoveryView runs={view === "repair" ? failedRuns : unresolvedRuns} running={running} canOperate={canOperate} resumeMode={view === "resume"} onResume={onResume} onNavigate={onNavigate} />
      ) : null}
      {view === "monitor" ? <MonitorView runs={runs} sources={sources} onNavigate={onNavigate} /> : null}
      {view === "carry" ? <CarryView runs={unresolvedRuns} onNavigate={onNavigate} /> : null}
    </main>
  );
}

function Kpi({ label, value, suffix, icon: Icon, tone }: { label: string; value: number; suffix: string; icon: typeof Activity; tone: string }) {
  return <article className={`ops-kpi ops-kpi--${tone}`}><span><Icon aria-hidden="true" /></span><div><small>{label}</small><strong>{value.toLocaleString("zh-CN")}</strong><em>{suffix}</em></div></article>;
}

function ModelGatewayStrip({ gateway, onTestGateway, testingGateway, onExplain }: { gateway: ModelGatewayStatus; onTestGateway?: () => void; testingGateway: boolean; onExplain: () => void }) {
  const endpoint = gateway.endpoint ? safeGatewayEndpoint(gateway.endpoint) : { label: "未配置服务地址", href: null };
  return (
    <section className="model-gateway-strip ops-gateway" aria-label="模型网关状态">
      <Cable aria-hidden="true" />
      <div><small>企业模型网关</small><strong>{gateway.model ?? "未指定模型"}</strong></div>
      <div><small>服务地址</small>{endpoint.href ? <a aria-label="打开模型网关服务地址" href={endpoint.href} target="_blank" rel="noreferrer"><strong>{endpoint.label}</strong><ExternalLink aria-hidden="true" /></a> : <strong>{endpoint.label}</strong>}</div>
      <div><small>数据分级</small><strong>{gateway.data_classification ?? "restricted"} · {gateway.external_calls_enabled ? "允许外发" : "AI 调用已禁用"}</strong></div>
      <span className={`gateway-state ${gateway.configured ? "is-ready" : "is-offline"}`}>{gateway.configured ? "已配置" : "未配置"}</span>
      <div className="ops-gateway__actions">{onTestGateway ? <button className="button button--secondary" type="button" onClick={onTestGateway} disabled={!gateway.configured || testingGateway}>{testingGateway ? <LoaderCircle aria-hidden="true" /> : <RefreshCw aria-hidden="true" />}{testingGateway ? "连接中" : "测试模型连接"}</button> : null}<button className="button button--ghost" type="button" onClick={onExplain}><Wrench aria-hidden="true" />配置说明</button></div>
    </section>
  );
}

function safeGatewayEndpoint(value: string) {
  try {
    const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
    url.username = "";
    url.password = "";
    for (const key of [...url.searchParams.keys()]) {
      if (/key|token|password|secret|credential/i.test(key)) url.searchParams.delete(key);
    }
    const endpoint = url.toString();
    return { label: endpoint, href: endpoint };
  } catch {
    return { label: "服务地址格式无效", href: null };
  }
}

function SubHeader({ title, description, onBack }: { title: string; description: string; onBack: () => void }) {
  return (
    <header className="ops-subheader">
      <button className="icon-button" type="button" aria-label="返回 Agent 总览" title="返回 Agent 总览" onClick={onBack}><ArrowLeft aria-hidden="true" /></button>
      <div><p className="page-kicker">AGENT OPERATIONS</p><h1>{title}</h1><p>{description}</p></div>
    </header>
  );
}

function SourceTable({ sources, healthMode = false }: { sources: SourceInfo[]; healthMode?: boolean }) {
  return (
    <section className="workspace-section ops-section">
      <div className="section-title-row"><div><span>SOURCE REGISTRY</span><h2>{healthMode ? "来源连通性" : "来源产出明细"}</h2></div><p>每日 09:00 采集</p></div>
      {sources.length ? (
        <div className="table-shell"><table className="ops-table"><thead><tr><th>信息源</th><th>URL / 来源代码</th><th>健康状态</th><th>累计公告</th><th>巡检频率</th><th>最近巡检</th></tr></thead><tbody>
          {sources.map((source) => <tr key={source.code}>
            <td><a href={source.base_url} target="_blank" rel="noreferrer">{source.name}</a></td>
            <td><a className="ops-url" href={source.base_url} target="_blank" rel="noreferrer">{source.base_url}</a><small>{source.code}</small></td>
            <td><span className={`source-health source-health--${source.health}`}><CircleDot aria-hidden="true" />{source.health === "healthy" ? "正常" : "需关注"}</span></td>
            <td>{source.notice_count}</td><td>{source.crawl_interval_minutes} 分钟</td><td>{source.last_run_at ? formatDate(source.last_run_at) : "尚未运行"}</td>
          </tr>)}
        </tbody></table></div>
      ) : <div className="empty-state"><strong>尚无已启用的信息源</strong><span>管理员启用真实公开来源后，这里将显示 URL、巡检频率和采集结果。</span></div>}
    </section>
  );
}

function QualityView({ runs, candidates }: { runs: AgentRun[]; candidates: AgentCandidate[] }) {
  const total = runs.reduce((sum, run) => sum + numberValue(run.result.total), 0);
  const sourceSummaries = runs.flatMap((run) => Object.values((run.result.sources ?? {}) as Record<string, Record<string, unknown>>));
  const missing = sourceSummaries.reduce((sum, source) => sum + numberValue(source.missing_attachments), 0);
  const failed = sourceSummaries.reduce((sum, source) => sum + numberValue(source.failed), 0);
  const newCount = runs.reduce((sum, run) => sum + numberValue(run.result.new), 0);
  const updatedCount = runs.reduce((sum, run) => sum + numberValue(run.result.updated), 0);
  const duplicates = Math.max(0, total - newCount - updatedCount);
  return (
    <>
      <section className="ops-kpis"><Kpi label="已检查公告" value={total || candidates.length} suffix="条" icon={ListChecks} tone="blue" /><Kpi label="有效候选" value={candidates.length} suffix="条" icon={CheckCircle2} tone="green" /><Kpi label="去重记录" value={duplicates} suffix="条" icon={History} tone="orange" /><Kpi label="解析待处理" value={missing + failed} suffix="条" icon={AlertTriangle} tone="red" /></section>
      <section className="workspace-section ops-section"><div className="section-title-row"><div><span>QUALITY RULES</span><h2>质量检查项</h2></div><p>检查结果来自任务台账</p></div>
        <div className="ops-check-grid">
          <QualityItem title="附件完整性" value={total ? Math.max(0, Math.round(((total - missing) / total) * 100)) : 0} detail="按实际采集摘要统计缺少的附件" />
          <QualityItem title="新发现比例" value={total ? Math.max(0, Math.round((newCount / total) * 100)) : 0} detail={`已更新 ${updatedCount} 条，未变化 ${duplicates} 条`} />
          <QualityItem title="附件处理" value={total ? Math.max(0, Math.round(((total - failed) / total) * 100)) : 0} detail="附件归档异常会转人工处理" />
        </div>
      </section>
      <CandidateTable candidates={candidates} />
    </>
  );
}

function QualityItem({ title, value, detail }: { title: string; value: number; detail: string }) {
  return <article className="ops-quality"><div><strong>{title}</strong><span>{detail}</span></div><b>{value}%</b><progress max="100" value={value}>{value}%</progress></article>;
}

function AlertsView({ runs, candidates, opportunities }: { runs: AgentRun[]; candidates: AgentCandidate[]; opportunities: Opportunity[] }) {
  const failed = runs.filter((run) => run.status === "failed");
  const active = opportunities.filter((item) => !["archived", "won", "lost"].includes(item.status));
  const deadlineAlerts = active.filter((item) => item.deadline && new Date(item.deadline).getTime() - Date.now() <= 7 * 86400000).sort((a, b) => new Date(a.deadline!).getTime() - new Date(b.deadline!).getTime());
  const amountLeaders = active.filter((item) => item.amount !== null).sort((a, b) => (b.amount ?? 0) - (a.amount ?? 0)).slice(0, 3);
  return (
    <>
      <section className="ops-alert-banner"><Radar aria-hidden="true" /><div><strong>竞争雷达已连接真实候选队列</strong><span>金额未解析或缺少附件的公告仍会保留，并明确标记等待人工核验。</span></div></section>
      <section className="workspace-section ops-section"><div className="section-title-row"><div><span>ACTIVE ALERTS</span><h2>当前告警</h2></div><p>{failed.length + deadlineAlerts.length + amountLeaders.length} 条信号</p></div>
        <div className="ops-alert-list">
          {failed.map((run) => <article key={run.id}><XCircle aria-hidden="true" /><div><strong>{agentName(run.agent_type)} 执行失败</strong><span>{run.error ?? "未返回错误详情，需人工检查 Worker 日志"}</span></div><time>{formatDate(run.updated_at)}</time></article>)}
          {deadlineAlerts.map((item) => <article key={`deadline-${item.id}`}><AlertTriangle aria-hidden="true" /><div><strong>{item.title} · 截止提醒</strong><span>截止时间 {formatDate(item.deadline!)}，请核对当前进程。</span></div><a href={item.source_url} target="_blank" rel="noreferrer">查看原文<ExternalLink aria-hidden="true" /></a></article>)}
          {amountLeaders.map((item) => <article key={`amount-${item.id}`}><Sparkles aria-hidden="true" /><div><strong>{item.title} · 金额靠前</strong><span>识别金额 {formatWan(item.amount)}；按当前可跟进项目金额排序。</span></div><a href={item.source_url} target="_blank" rel="noreferrer">查看原文<ExternalLink aria-hidden="true" /></a></article>)}
          {!failed.length && !deadlineAlerts.length && !amountLeaders.length ? <div className="empty-state"><strong>当前没有活动告警</strong><span>截止时间风险、金额靠前的机会或运行失败出现后会自动汇总到这里。</span></div> : null}
        </div>
      </section>
      <CandidateTable candidates={candidates} />
    </>
  );
}

function EfficiencyView({ runs, onNavigate }: { runs: AgentRun[]; onNavigate: (view: OpsView) => void }) {
  return (
    <section className="workspace-section ops-section"><div className="section-title-row"><div><span>FLEET PERFORMANCE</span><h2>智能体执行统计</h2></div><p>{runs.length} 次真实运行记录</p></div>
      <div className="ops-performance-list">{agentCards.map((agent) => {
        const related = runs.filter((run) => runMatchesAgent(run, agent.id));
        const completed = related.filter((run) => !["failed", "queued", "running"].includes(run.status)).length;
        const rate = related.length ? Math.round((completed / related.length) * 100) : 0;
        const finished = related.filter((run) => !["queued", "running"].includes(run.status));
        const averageMs = finished.length ? Math.round(finished.reduce((sum, run) => sum + Math.max(0, new Date(run.updated_at).getTime() - new Date(run.created_at).getTime()), 0) / finished.length) : null;
        const Icon = agent.icon;
        return <article key={agent.id}><span><Icon aria-hidden="true" /></span><div><strong>{agent.title}</strong><small>{related.length ? `${related.length} 次运行 · 平均耗时 ${averageMs === null ? "待完成" : `${(averageMs / 1000).toFixed(1)} 秒`}` : "暂无运行记录，当前待命"}</small></div><b>{rate}%</b><progress max="100" value={rate}>{rate}%</progress><button className="icon-button" type="button" aria-label={`配置${agent.title}`} onClick={() => onNavigate(agent.view)}><Settings2 aria-hidden="true" /></button></article>;
      })}</div>
    </section>
  );
}

function RecoveryView({ runs, running, canOperate, resumeMode, onResume, onNavigate }: { runs: AgentRun[]; running: boolean; canOperate: boolean; resumeMode: boolean; onResume: (id: string) => void; onNavigate: (view: OpsView) => void }) {
  return (
    <>
      <div className="ops-action-band"><div><strong>{resumeMode ? "检查点续作" : "失败任务修复"}</strong><span>系统只重跑未完成步骤；恢复失败后仍保留原任务和错误证据。</span></div><button className="button button--ghost" type="button" onClick={() => onNavigate(resumeMode ? "repair" : "resume")}><RotateCcw aria-hidden="true" />{resumeMode ? "查看失败任务" : "查看断点续作"}</button></div>
      <section className="workspace-section ops-section"><div className="section-title-row"><div><span>RECOVERY QUEUE</span><h2>{resumeMode ? "待续作任务" : "异常任务"}</h2></div><p>{runs.length} 个任务</p></div>
        {runs.length ? <div className="ops-recovery-list">{runs.map((run) => <article key={run.id}><span className={`ops-state ops-state--${run.status}`}>{runStatus(run.status)}</span><div><strong>{agentName(run.agent_type)}</strong><small>{run.error ?? run.result.message ?? "已保存运行上下文，等待下一步处理"}</small><div className="checkpoint-list">{run.completed_steps.length ? run.completed_steps.map((step) => <span key={step}>{checkpointLabel(step)}</span>) : <span>等待首个检查点</span>}</div></div><div><span>下一步：{run.next_step ? checkpointLabel(run.next_step) : "人工确认"}</span>{canOperate && run.status === "failed" ? <button className="button button--primary" type="button" disabled={running} onClick={() => onResume(run.id)}><RotateCcw aria-hidden="true" />恢复</button> : <small>保留现场</small>}</div></article>)}</div> : <div className="empty-state"><strong>没有需要恢复的任务</strong><span>失败或等待人工的任务会在此保留检查点、错误原因和接管入口。</span></div>}
      </section>
    </>
  );
}

function MonitorView({ runs, sources, onNavigate }: { runs: AgentRun[]; sources: SourceInfo[]; onNavigate: (view: OpsView) => void }) {
  const queueHealthy = !runs.some((run) => run.status === "failed");
  return (
    <>
      <section className="ops-monitor-grid">
        <article><span className={queueHealthy ? "is-ok" : "is-warn"}><ServerCog aria-hidden="true" /></span><div><strong>任务队列</strong><small>{queueHealthy ? "队列无未处理故障" : "存在失败任务，等待恢复或人工接管"}</small></div><b>{runs.filter((run) => ["queued", "running"].includes(run.status)).length} 活动</b></article>
        <article><span className={sources.every((source) => source.health === "healthy") ? "is-ok" : "is-warn"}><Link2 aria-hidden="true" /></span><div><strong>公开信息源</strong><small>{sources.length ? `${sources.length} 个来源已登记` : "尚未启用真实来源"}</small></div><button className="button button--ghost" type="button" onClick={() => onNavigate("url-health")}>查看</button></article>
        <article><span className="is-ok"><ShieldCheck aria-hidden="true" /></span><div><strong>检查点存储</strong><small>任务状态、已完成步骤和下一步均由后端持久化</small></div><button className="button button--ghost" type="button" onClick={() => onNavigate("resume")}>续作</button></article>
      </section>
      <RunLedger runs={runs.slice(0, 8)} canOperate={false} running={false} onOpen={() => undefined} onResume={() => undefined} compact />
    </>
  );
}

function CarryView({ runs, onNavigate }: { runs: AgentRun[]; onNavigate: (view: OpsView) => void }) {
  return (
    <section className="workspace-section ops-section"><div className="section-title-row"><div><span>DAY-TO-DAY HANDOFF</span><h2>跨日任务清单</h2></div><p>{runs.length} 个未闭环任务</p></div>
      {runs.length ? <div className="ops-carry-list">{runs.map((run) => <article key={run.id}><time>{new Date(run.created_at).toLocaleDateString("zh-CN")}</time><span /><div><strong>{agentName(run.agent_type)}</strong><small>{run.result.message ?? run.error ?? `下一步：${run.next_step ? checkpointLabel(run.next_step) : "人工确认"}`}</small></div><b>{runStatus(run.status)}</b></article>)}</div> : <div className="empty-state"><strong>没有跨日未闭环任务</strong><span>运行中、失败或等待人工的任务会自动承接到下一工作日。</span></div>}
      <div className="ops-footer-action"><button className="button button--ghost" type="button" onClick={() => onNavigate("resume")}><RotateCcw aria-hidden="true" />进入断点续作</button></div>
    </section>
  );
}

function AgentConfig({ view, sources, notice, onBack, onNotice, onUpdateSource, onCollectSource }: { view: OpsView; sources: SourceInfo[]; notice: string; onBack: () => void; onNotice: (notice: string) => void; onUpdateSource?: OperationsProps["onUpdateSource"]; onCollectSource?: OperationsProps["onCollectSource"] }) {
  const config = {
    "config-source": { title: "招标检索 Agent 配置", intro: "选择真实公开信源、保存抓取间隔，也可逐行输入多个网址立即抓取。", icon: Search },
    "config-match": { title: "资质匹配 Agent", intro: "公告入库后，对照企业资料库核验硬性条件并定位证据。", icon: ShieldCheck },
    "config-writer": { title: "标书生成 Agent", intro: "项目资料齐全后，从作业台的施工组织设计编制步骤启动。", icon: FileCheck2 },
  }[view as "config-source"];
  const Icon = config.icon;
  const [interval, setIntervalValue] = useState<30 | 60 | 120 | 1440>(((sources.find((source) => source.enabled) ?? sources[0])?.crawl_interval_minutes ?? 1440) as 30 | 60 | 120 | 1440);
  const [selected, setSelected] = useState<string[]>(() => sources.filter((source) => source.enabled).map((source) => source.code));
  const [urls, setUrls] = useState("");
  const [saving, setSaving] = useState(false);
  const [localError, setLocalError] = useState("");
  async function saveSources() {
    if (!onUpdateSource) return;
    setSaving(true); setLocalError("");
    try {
      for (const source of sources) await onUpdateSource(source.code, selected.includes(source.code), interval);
      onNotice("信息源和抓取间隔已保存；Windows 本地调度器将在下次轮询时使用新设置。");
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : "保存信息源失败");
    } finally { setSaving(false); }
  }
  async function collectUrls() {
    if (!onCollectSource) return;
    const addresses = [...new Set(urls.split(/[\r\n]+/).map((item) => item.trim()).filter(Boolean))];
    if (!addresses.length || addresses.length > 20) return setLocalError("请填写 1 至 20 个公开信源网址，每行一个。");
    setSaving(true); setLocalError("");
    let success = 0;
    const failures: string[] = [];
    for (const address of addresses) {
      try { await onCollectSource(address); success += 1; }
      catch (error) { failures.push(`${address}：${error instanceof Error ? error.message : "抓取失败"}`); }
    }
    setSaving(false);
    onNotice(`${success} 个网址已完成抓取，${failures.length} 个失败；任务结果已写入运行台账。`);
    if (failures.length) setLocalError(failures.join("\n"));
  }
  return (
    <main className="workspace-page ops-page">
      <SubHeader title={config.title} description={config.intro} onBack={onBack} />
      <section className="workspace-section ops-section ops-config">
        <div className="ops-config__intro"><span><Icon aria-hidden="true" /></span><div><strong>运行策略</strong><small>{view === "config-source" ? "配置会保存到后端；多网址抓取只接受已经接入的五个公开平台域名。" : "执行结果与异常保存在任务和审计台账。"}</small></div></div>
        {view === "config-source" ? <div className="ops-config-form">
          <label className="field-label"><span>检索间隔</span><select value={interval} onChange={(event) => setIntervalValue(Number(event.target.value) as 30 | 60 | 120 | 1440)}><option value="30">30 分钟</option><option value="60">60 分钟</option><option value="120">120 分钟</option><option value="1440">每日 09:00</option></select></label>
          <fieldset><legend>启用信息源</legend>{sources.length ? sources.map((source) => <label className="ops-check" key={source.code}><input type="checkbox" checked={selected.includes(source.code)} onChange={(event) => setSelected((current) => event.target.checked ? [...current, source.code] : current.filter((code) => code !== source.code))} /><span><strong>{source.name}</strong><small>{source.base_url}</small></span></label>) : <p className="ops-form-note">当前后端没有已登记来源。</p>}</fieldset>
          <div className="ops-form-actions"><button className="button button--primary" type="button" disabled={!onUpdateSource || saving} onClick={() => { void saveSources(); }}><Save aria-hidden="true" />{saving ? "处理中" : "保存信源与间隔"}</button></div>
          <label className="field-label ops-source-urls"><span>多网址立即抓取（每行一个）</span><textarea aria-label="多网址立即抓取" value={urls} onChange={(event) => setUrls(event.target.value)} rows={5} placeholder={sources.map((source) => source.base_url).join("\n")} /></label>
          <div className="ops-form-actions"><button className="button button--ghost" type="button" disabled={!onCollectSource || saving} onClick={() => { void collectUrls(); }}><Activity aria-hidden="true" />抓取这些网址</button></div>
        </div> : null}
        {view !== "config-source" ? <div className="ops-form-note">{view === "config-match" ? "资质匹配依据企业资料与招标要求自动运行；缺少证据时转人工，不允许跳过硬性条件。" : "上传编制要求并确认材料后，在作业台对应项目点击 AI 编制；生成结果需要人工审核。"}</div> : null}
        {notice ? <div className="ops-inline-notice" role="status"><CheckCircle2 aria-hidden="true" />{notice}</div> : null}
        {localError ? <div className="ops-inline-notice" role="alert">{localError}</div> : null}
      </section>
    </main>
  );
}

function NewTask({ targetDate, running, canOperate, notice, onBack, onNotice, onRun }: { targetDate: string; running: boolean; canOperate: boolean; notice: string; onBack: () => void; onNotice: (notice: string) => void; onRun: (date?: string, minAmount?: number, maxAmount?: number) => void }) {
  const [date, setDate] = useState(targetDate);
  const [minAmountWan, setMinAmountWan] = useState("");
  const [maxAmountWan, setMaxAmountWan] = useState("");
  const amountRangeValid = !minAmountWan || !maxAmountWan || Number(minAmountWan) <= Number(maxAmountWan);
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!canOperate) return onNotice("当前角色没有启动 Agent 任务的权限，已保留表单内容供查看。");
    if (!amountRangeValid) return;
    onRun(date, minAmountWan ? Number(minAmountWan) * 10_000 : undefined, maxAmountWan ? Number(maxAmountWan) * 10_000 : undefined);
  };
  return (
    <main className="workspace-page ops-page">
      <SubHeader title="启动新任务" description="选择任务范围、目标日期并提交到真实任务队列" onBack={onBack} />
      <section className="workspace-section ops-section ops-config">
        <form onSubmit={submit}>
          <label className="field-label"><span>执行范围</span><select aria-label="执行范围" defaultValue="source_scan"><option value="source_scan">公开来源巡检</option></select></label>
          <label className="field-label"><span>目标日期</span><input type="date" value={date} onChange={(event) => setDate(event.target.value)} required /></label>
          <div className="amount-filter-controls"><label>最低金额（万元）<input aria-label="新任务最低金额（万元）" type="number" min="0" step="0.01" value={minAmountWan} onChange={(event) => setMinAmountWan(event.target.value)} placeholder="不限" /></label><label>最高金额（万元）<input aria-label="新任务最高金额（万元）" type="number" min="0" step="0.01" value={maxAmountWan} onChange={(event) => setMaxAmountWan(event.target.value)} placeholder="不限" /></label></div>
          {!amountRangeValid ? <small role="alert">最低金额不能高于最高金额</small> : null}
          <div className="ops-scope-preview"><Bot aria-hidden="true" /><div><strong>采集 → 解析 → 去重 → 尽调</strong><span>金额未解析的公告仍会保留待人工核验；异常显示在任务台账中。</span></div></div>
          <div className="ops-form-actions"><button className="button button--primary" type="submit" disabled={running || !date || !amountRangeValid}>{running ? <Activity aria-hidden="true" /> : <Play aria-hidden="true" />}{running ? "提交中" : "确认启动"}</button></div>
        </form>
        {notice ? <div className="ops-inline-notice" role="status"><CheckCircle2 aria-hidden="true" />{notice}</div> : null}
      </section>
    </main>
  );
}

function RunDetail({ run, running, canOperate, onBack, onResume }: { run?: AgentRun; running: boolean; canOperate: boolean; onBack: () => void; onResume: (id: string) => void }) {
  return (
    <main className="workspace-page ops-page">
      <SubHeader title="任务运行详情" description="查看完整状态、检查点、结果与人工接管入口" onBack={onBack} />
      {!run ? <div className="empty-state"><strong>未找到任务记录</strong><span>任务可能尚未进入本地台账，请返回总览等待队列更新。</span></div> : (
        <>
          <section className="ops-run-hero"><div><span className={`ops-state ops-state--${run.status}`}>{runStatus(run.status)}</span><h2>{agentName(run.agent_type)}</h2><p>任务 ID：{run.id}</p></div><dl><div><dt>创建时间</dt><dd>{formatDate(run.created_at)}</dd></div><div><dt>尝试次数</dt><dd>{run.attempt}</dd></div><div><dt>目标日期</dt><dd>{String(run.payload?.target_date ?? "未指定")}</dd></div></dl></section>
          <section className="workspace-section ops-section"><div className="section-title-row"><div><span>CHECKPOINTS</span><h2>任务检查点</h2></div><p>下一步：{run.next_step ? checkpointLabel(run.next_step) : "等待人工确认"}</p></div>
            <div className="ops-checkpoint-flow">{run.completed_steps.length ? run.completed_steps.map((step, index) => <div key={step}><span><CheckCircle2 aria-hidden="true" /></span><strong>{checkpointLabel(step)}</strong><small>步骤 {index + 1} 已完成</small></div>) : <div><span><Clock3 aria-hidden="true" /></span><strong>等待首个检查点</strong><small>Worker 接收任务后开始记录</small></div>}</div>
          </section>
          <section className="workspace-section ops-section"><div className="section-title-row"><div><span>RESULT & ERROR</span><h2>结果与接管</h2></div><p>{formatDate(run.updated_at)}</p></div>
            <pre className="ops-result">{JSON.stringify(safeRunResult(run), null, 2)}</pre>
            {run.error ? <div className="ops-error"><AlertTriangle aria-hidden="true" /><div><strong>执行错误</strong><span>{run.error}</span></div></div> : null}
            {run.status === "failed" && canOperate ? <div className="ops-footer-action"><button className="button button--primary" type="button" disabled={running} onClick={() => onResume(run.id)}><RotateCcw aria-hidden="true" />从检查点恢复</button></div> : <div className="ops-inline-notice"><ShieldCheck aria-hidden="true" />当前状态已保留；需要人工确认时不会自动越过审批。</div>}
          </section>
        </>
      )}
    </main>
  );
}

function RunLedger({ runs, canOperate, running, onOpen, onResume, compact = false }: { runs: AgentRun[]; canOperate: boolean; running: boolean; onOpen: (id: string) => void; onResume: (id: string) => void; compact?: boolean }) {
  return (
    <section className="workspace-section ops-section">
      <div className="section-title-row"><div><span>RUN HISTORY</span><h2>任务检查点</h2></div><p>{runs.length} 次记录</p></div>
      {runs.length ? <ol className="run-ledger">{runs.map((run) => <li key={run.id}>
        <div className="run-ledger__icon">{run.agent_type === "source_scan" ? <Bot aria-hidden="true" /> : <ServerCog aria-hidden="true" />}</div>
        <div><button className="ops-text-button" type="button" onClick={() => onOpen(run.id)}>{agentName(run.agent_type)}</button><span>{formatDate(run.created_at)} · 第 {run.attempt} 次{run.payload?.target_date ? ` · 目标 ${run.payload.target_date}` : ""}</span>{run.error ? <small className="run-error">{run.error}</small> : null}{run.result.message ? <small>{run.result.message}</small> : null}</div>
        {!compact ? <div className="checkpoint-list">{run.completed_steps.length ? run.completed_steps.map((step) => <span key={step}>{checkpointLabel(step)}</span>) : <span>等待检查点</span>}</div> : null}
        <div className="run-actions"><span className={`status-text status-text--${run.status}`}>{runStatus(run.status)}</span>{run.status === "failed" && canOperate ? <button className="icon-button" type="button" aria-label={`恢复任务 ${run.id}`} title="从检查点恢复" disabled={running} onClick={() => onResume(run.id)}><RotateCcw aria-hidden="true" /></button> : null}</div>
        {!compact && run.agent_type === "source_scan" && hasBatchSummary(run) ? <dl className="run-summary"><div><dt>总数</dt><dd>{numberValue(run.result.total)}</dd></div><div><dt>新增</dt><dd>{numberValue(run.result.new)}</dd></div><div><dt>更新</dt><dd>{numberValue(run.result.updated)}</dd></div><div><dt>完整</dt><dd>{numberValue(run.result.complete)}</dd></div><div><dt>缺附件</dt><dd>{numberValue(run.result.missing_attachments)}</dd></div><div><dt>分析失败</dt><dd>{numberValue(run.result.analysis_failed)}</dd></div></dl> : null}
      </li>)}</ol> : <div className="empty-state"><strong>暂无 Agent 运行记录</strong><span>启动真实巡检任务后，队列状态和检查点会显示在这里。</span></div>}
    </section>
  );
}

function CandidateTable({ candidates }: { candidates: AgentCandidate[] }) {
  return (
    <section className="workspace-section ops-section">
      <div className="section-title-row"><div><span>CANDIDATE QUEUE</span><h2>检索候选公告</h2></div><p>{candidates.length} 条待内勤核验</p></div>
      {candidates.length ? <div className="table-shell"><table className="candidate-register ops-table"><thead><tr><th>候选项目</th><th>来源</th><th>金额</th><th>识别结果</th><th>原文</th></tr></thead><tbody>{candidates.map((candidate) => <tr key={candidate.external_id}><td><strong>{candidate.title}</strong><small>{candidate.external_id}</small></td><td>{candidate.source_code}</td><td>{formatWan(candidate.amount)}</td><td><span className={`status-text status-text--${candidate.state === "new" ? "recommend" : "needs_data"}`}>{candidate.state === "new" ? "新发现" : "已更新"}</span></td><td><a className="candidate-link" href={candidate.url} target="_blank" rel="noreferrer" aria-label={`查看${candidate.title}原文`}><ExternalLink aria-hidden="true" /></a></td></tr>)}</tbody></table></div> : <div className="empty-state"><strong>当前没有待核验候选</strong><span>巡检发现符合地区、领域及本次所选金额范围的公告后会进入这里。</span></div>}
    </section>
  );
}

function runMatchesAgent(run: AgentRun, agentId: string) {
  const mapping: Record<string, string[]> = { source: ["source_scan"], match: ["qualification", "opportunity_due_diligence"], writer: ["document_parse", "document_writer", "document_review"] };
  return mapping[agentId]?.includes(run.agent_type) ?? false;
}
function agentName(type: string) { return ({ source_scan: "公开信源采集 Agent", opportunity_due_diligence: "逐项目尽调 Agent", document_parse: "文档解析 Agent", qualification: "资质匹配 Agent", document_writer: "标书生成 Agent", document_review: "标书审查 Agent" } as Record<string, string>)[type] ?? type; }
function checkpointLabel(step: string) { return ({ fetch: "采集", parse: "解析", deduplicate: "去重", classify: "分类", collect_list: "公告列表", archive_details: "详情归档", download_tender_pdfs: "招标文件", due_diligence: "逐项尽调", parse_pdf: "按页解析", match_evidence: "证据匹配", build_conclusion: "形成结论", collector_review: "内勤确认" } as Record<string, string>)[step] ?? step; }
function runStatus(status: string) { return ({ waiting_human: "等待人工", running: "运行中", failed: "失败待处理", queued: "排队中", completed: "已完成", standby: "待命", idle: "空闲" } as Record<string, string>)[status] ?? status; }
function formatWan(amount: number | null) { return amount === null ? "待解析" : `${(amount / 10_000).toLocaleString("zh-CN", { maximumFractionDigits: 2 })} 万元`; }
function formatDate(value: string) { return new Date(value).toLocaleString("zh-CN", { hour12: false }); }

function agentFeedback(run: AgentRun | null, running: boolean) {
  if (running) return "正在向任务队列提交请求，按钮已锁定避免重复触发。";
  if (!run) return "还没有运行记录；内勤或管理员可选择目标日期后立即巡检。";
  if (run.status === "queued") return run.result.message ?? "任务已进入 Celery 队列，等待 Worker 执行。";
  if (run.status === "running") return `任务正在执行${run.next_step ? `，当前检查点：${checkpointLabel(run.next_step)}` : ""}。`;
  if (run.status === "failed") return `${run.result.message ?? "任务失败，已转入人工接管"}${run.error ? `：${run.error}` : ""}`;
  if (run.status === "waiting_human") return run.result.message ?? "Agent 已完成当前阶段，等待人工确认后继续。";
  return run.result.message ?? "任务状态已更新。";
}

function previousLocalDate() {
  const value = new Date();
  value.setDate(value.getDate() - 1);
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
}

function uniqueCandidates(runs: AgentRun[]) {
  return Array.from(new Map(runs.flatMap((run) => [...(run.result.candidates ?? []), ...collectionItems(run)]).map((item) => [item.external_id, item])).values());
}
function collectionItems(run: AgentRun) {
  const values = Array.isArray(run.result.items) ? run.result.items : [];
  return values.flatMap((value) => {
    if (!value || typeof value !== "object") return [];
    const item = value as Record<string, unknown>;
    return [{ source_code: String(item.source_code ?? "hefei"), external_id: String(item.external_id ?? ""), title: String(item.title ?? "未命名公告"), amount: typeof item.amount === "number" ? item.amount : null, url: String(item.url ?? ""), state: item.state === "updated" ? "updated" as const : "new" as const }];
  }).filter((item) => item.external_id && item.url);
}
function hasBatchSummary(run: AgentRun) { return "total" in run.result; }
function numberValue(value: unknown) { return typeof value === "number" ? value : 0; }
function safeRunResult(run: AgentRun) {
  const { candidates: _candidates, items: _items, ...summary } = run.result;
  return Object.keys(summary).length ? summary : { message: run.error ? "任务失败，等待恢复或人工接管" : "任务尚未产生汇总结果" };
}
