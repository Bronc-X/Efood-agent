import { useEffect, useState } from "react";
import { Bot, CircleDot, ExternalLink, Play, RotateCcw, ServerCog } from "lucide-react";
import type { AgentRun, Role, SourceInfo } from "../types";


export function OperationsPage({ sources, runs, role, onRun, onResume, running }: { sources: SourceInfo[]; runs: AgentRun[]; role: Role; onRun: (targetDate?: string) => void; onResume: (taskId: string) => void; running: boolean }) {
  const canOperate = (["collector", "admin"] as Role[]).includes(role);
  const latestTarget = runs.find((run) => run.agent_type === "source_scan")?.payload?.target_date;
  const [targetDate, setTargetDate] = useState(latestTarget ?? previousLocalDate());
  useEffect(() => {
    if (latestTarget) setTargetDate(latestTarget);
  }, [latestTarget]);
  const candidates = Array.from(new Map(runs.flatMap((run) => [
    ...(run.result.candidates ?? []),
    ...collectionItems(run),
  ]).map((item) => [item.external_id, item])).values());
  return (
    <main className="workspace-page">
      <header className="page-heading">
        <div><p className="page-kicker">AGENT OPERATIONS</p><h1>Agent 运行</h1></div>
        {canOperate ? <div className="agent-run-controls"><label><span>目标日期</span><input aria-label="目标日期" type="date" value={targetDate} onChange={(event) => setTargetDate(event.target.value)} /></label><button className="button button--primary" type="button" onClick={() => onRun(targetDate)} disabled={running || !targetDate}><Play aria-hidden="true" />{running ? "巡检中" : "立即巡检"}</button></div> : null}
      </header>

      <section className="workspace-section">
        <div className="section-title-row"><div><span>SOURCE REGISTRY</span><h2>公开信息源</h2></div><p>每日 09:00 · 抓取前一日</p></div>
        <div className="table-shell"><table><thead><tr><th>信息源</th><th>运行状态</th><th>累计机会</th><th>自动采集</th><th>最近巡检</th></tr></thead><tbody>{sources.map((source) => <tr key={source.code}><td><a href={source.base_url} target="_blank" rel="noreferrer"><strong>{source.name}</strong></a></td><td><span className={`source-health source-health--${source.health}`}><CircleDot aria-hidden="true" />{source.health === "healthy" ? "正常" : "需关注"}</span></td><td>{source.notice_count}</td><td>{source.enabled && source.crawl_interval_minutes === 24 * 60 ? "每日 09:00" : "未启用自动采集"}</td><td>{source.last_run_at ? new Date(source.last_run_at).toLocaleString("zh-CN") : "尚未运行"}</td></tr>)}</tbody></table></div>
      </section>

      <section className="workspace-section">
        <div className="section-title-row"><div><span>RUN HISTORY</span><h2>任务检查点</h2></div><p>{runs.length} 次记录</p></div>
        {runs.length ? <ol className="run-ledger">{runs.map((run) => <li key={run.id}>
          <div className="run-ledger__icon">{run.agent_type === "source_scan" ? <Bot aria-hidden="true" /> : <ServerCog aria-hidden="true" />}</div>
          <div><strong>{agentName(run.agent_type)}</strong><span>{new Date(run.created_at).toLocaleString("zh-CN")} · 第 {run.attempt} 次{run.payload?.target_date ? ` · 目标 ${run.payload.target_date}` : ""}</span>{run.error ? <small className="run-error">{run.error}</small> : null}{run.result.message ? <small>{run.result.message}</small> : null}</div>
          <div className="checkpoint-list">{run.completed_steps.map((step) => <span key={step}>{checkpointLabel(step)}</span>)}</div>
          <div className="run-actions"><span className={`status-text status-text--${run.status}`}>{runStatus(run.status)}</span>{run.status === "failed" && canOperate ? <button className="icon-button" type="button" aria-label={`恢复任务 ${run.id}`} title="从检查点恢复" disabled={running} onClick={() => onResume(run.id)}><RotateCcw aria-hidden="true" /></button> : null}</div>
          {run.agent_type === "source_scan" && hasBatchSummary(run) ? <dl className="run-summary">
            <div><dt>总数</dt><dd>{numberValue(run.result.total)}</dd></div><div><dt>新增</dt><dd>{numberValue(run.result.new)}</dd></div><div><dt>更新</dt><dd>{numberValue(run.result.updated)}</dd></div><div><dt>完整</dt><dd>{numberValue(run.result.complete)}</dd></div><div><dt>缺附件</dt><dd>{numberValue(run.result.missing_attachments)}</dd></div><div><dt>分析失败</dt><dd>{numberValue(run.result.analysis_failed)}</dd></div>
          </dl> : null}
        </li>)}</ol> : <div className="empty-state">暂无 Agent 运行记录</div>}
      </section>

      {candidates.length ? <section className="workspace-section">
        <div className="section-title-row"><div><span>CANDIDATE QUEUE</span><h2>检索候选公告</h2></div><p>{candidates.length} 条待内勤核验</p></div>
        <div className="table-shell"><table className="candidate-register"><thead><tr><th>候选项目</th><th>来源</th><th>金额</th><th>识别结果</th><th>原文</th></tr></thead><tbody>{candidates.map((candidate) => <tr key={candidate.external_id}><td><strong>{candidate.title}</strong><small>{candidate.external_id}</small></td><td>{candidate.source_code}</td><td>{formatWan(candidate.amount)}</td><td><span className={`status-text status-text--${candidate.state === "new" ? "recommend" : "needs_data"}`}>{candidate.state === "new" ? "新发现" : "已更新"}</span></td><td><a className="candidate-link" href={candidate.url} target="_blank" rel="noreferrer" aria-label={`查看${candidate.title}原文`}><ExternalLink aria-hidden="true" /></a></td></tr>)}</tbody></table></div>
      </section> : null}
    </main>
  );
}

function agentName(type: string) { return { source_scan: "公开信源采集 Agent", opportunity_due_diligence: "逐项目尽调 Agent", document_parse: "文档解析 Agent", qualification: "资质匹配 Agent", financial: "财务测算 Agent" }[type] ?? type; }
function checkpointLabel(step: string) { return { fetch: "采集", parse: "解析", deduplicate: "去重", classify: "分类", collect_list: "公告列表", archive_details: "详情归档", download_tender_pdfs: "招标文件", due_diligence: "逐项尽调", parse_pdf: "按页解析", match_evidence: "证据匹配", build_conclusion: "形成结论" }[step] ?? step; }
function runStatus(status: string) { return { waiting_human: "等待人工", running: "运行中", failed: "失败待处理", queued: "排队中" }[status] ?? status; }
function formatWan(amount: number | null) { return amount === null ? "待解析" : `${(amount / 10_000).toLocaleString("zh-CN", { maximumFractionDigits: 2 })} 万元`; }

function previousLocalDate() {
  const value = new Date();
  value.setDate(value.getDate() - 1);
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function collectionItems(run: AgentRun) {
  const values = Array.isArray(run.result.items) ? run.result.items : [];
  return values.flatMap((value) => {
    if (!value || typeof value !== "object") return [];
    const item = value as Record<string, unknown>;
    return [{
      source_code: "hefei",
      external_id: String(item.external_id ?? ""),
      title: String(item.title ?? "未命名公告"),
      amount: null,
      url: String(item.url ?? ""),
      state: item.state === "updated" ? "updated" as const : "new" as const,
    }];
  });
}

function hasBatchSummary(run: AgentRun) { return "total" in run.result; }
function numberValue(value: unknown) { return typeof value === "number" ? value : 0; }
