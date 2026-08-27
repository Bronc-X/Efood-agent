import type { Opportunity, Role } from "../types";
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  AlertTriangle,
  CalendarClock,
  Check,
  Download,
  ExternalLink,
  FileCheck2,
  MapPin,
  RefreshCw,
  ShieldAlert,
  SlidersHorizontal,
} from "lucide-react";
import { WorkflowRail } from "../components/WorkflowRail";
import { getPrimaryAction } from "../lib/workflow";
import { collectionLabel, diligenceLabel, relevanceLabel, statusLabel } from "../components/OpportunityTable";

interface OpportunityDetailProps {
  opportunity: Opportunity;
  role: Role;
  onBack: () => void;
  onAction: (key: string, payload?: Record<string, unknown>) => void;
  onDownloadNotice?: (attachmentId: string, filename: string) => void;
  busy: boolean;
}

export function OpportunityDetail({
  opportunity,
  role,
  onBack,
  onAction,
  onDownloadNotice = () => undefined,
  busy,
}: OpportunityDetailProps) {
  const action = getPrimaryAction(opportunity.status, role);
  const scenarios = opportunity.financial.scenarios ?? {};
  const isManualDueDiligence = opportunity.intake_mode === "manual_due_diligence";
  const dueDiligence = opportunity.due_diligence_result ?? {};
  const collectionFailures = opportunity.collection_detail?.failures ?? [];
  const canScreen = opportunity.source_code === "hefei"
    && opportunity.screening_review_status === "pending"
    && (["collector", "admin"] as Role[]).includes(role);

  return (
    <main className="detail-page">
      <header className="detail-header">
        <button className="icon-button" type="button" onClick={onBack} aria-label="返回机会列表">
          <ArrowLeft aria-hidden="true" />
        </button>
        <div className="detail-title">
          <div className="eyebrow-row">
            <span>{opportunity.external_id}</span>
            <span>公告 V{opportunity.notice_version}</span>
            <span>{statusLabel(opportunity.status)}</span>
            {opportunity.relevance_verdict ? <span>{relevanceLabel(opportunity.relevance_verdict)}</span> : null}
            {opportunity.due_diligence_status === "needs_attention" ? <span>需人工关注</span> : null}
            {opportunity.intake_mode === "manual_due_diligence" ? <span>人工尽调导入</span> : null}
          </div>
          <h1>{opportunity.title}</h1>
          <div className="detail-metadata">
            <span><MapPin aria-hidden="true" />{opportunity.region}</span>
            <span><CalendarClock aria-hidden="true" />{formatDateTime(opportunity.deadline)}</span>
            {opportunity.source_url ? <a href={opportunity.source_url} target="_blank" rel="noreferrer">
              查看公告原文<ExternalLink aria-hidden="true" />
            </a> : null}
          </div>
        </div>
        <div className="detail-amount">
          <small>控制金额</small>
          <strong>{formatWan(opportunity.amount)}</strong>
        </div>
      </header>

      <WorkflowRail status={opportunity.status} startAtMaterials={opportunity.intake_mode === "manual_due_diligence"} />

      <div className="detail-command-bar">
        <div>
          <span className={`decision-mark decision-mark--${opportunity.relevance_verdict ?? opportunity.financial.recommendation ?? "needs_data"}`}>
            {isManualDueDiligence || opportunity.relevance_verdict === "matched" || opportunity.financial.recommendation === "recommend" ? <Check aria-hidden="true" /> : <ShieldAlert aria-hidden="true" />}
            {isManualDueDiligence ? "人工尽调已确认" : opportunity.source_code === "hefei" ? relevanceLabel(opportunity.relevance_verdict) : financialLabel(opportunity.financial.recommendation)}
          </span>
          <p>{isManualDueDiligence ? "已跳过 AI 检索、AI 筛选和人工投标判断，当前从材料确定开始。" : dueDiligence.recommendation ?? "结论来自资质证据与财务情景，人工审批结果单独留痕。"}</p>
        </div>
        <div className="command-actions">
          {opportunity.current_version ? (
            <button className="button button--secondary" type="button" onClick={() => onAction("export")}>
              <Download aria-hidden="true" />导出 DOCX
            </button>
          ) : null}
          {canScreen ? <>
            <button className="button button--secondary" type="button" disabled={busy} onClick={() => onAction("screening_ignore")}>
              <Archive aria-hidden="true" />忽略
            </button>
            <button className="button button--primary" type="button" disabled={busy} onClick={() => onAction("screening_follow_up")}>
              <ArrowRight aria-hidden="true" />继续跟进
            </button>
          </> : action ? (
            <button className="button button--primary" type="button" disabled={busy} onClick={() => onAction(action.key)}>
              <FileCheck2 aria-hidden="true" />{busy ? "处理中" : action.label}
            </button>
          ) : null}
        </div>
      </div>

      <div className="detail-columns">
        {(opportunity.collection_status && opportunity.collection_status !== "complete") || collectionFailures.length ? (
          <section className="detail-section detail-section--wide collection-alert">
            <div className="section-heading"><div><span>!</span><h2>采集异常</h2></div><strong>{collectionLabel(opportunity.collection_status)}</strong></div>
            {collectionFailures.length ? <ul className="exception-ledger">{collectionFailures.map((failure, index) => <li key={`${failure.stage}-${index}`}>
              <AlertTriangle aria-hidden="true" />
              <span><strong>{failure.attachment ?? failureStageLabel(failure.stage)}</strong><small>{failure.reason}</small></span>
            </li>)}</ul> : <p className="muted-copy">采集资料不完整，已进入人工关注。</p>}
          </section>
        ) : null}
        {dueDiligence.summary ? (
          <section className="detail-section detail-section--wide diligence-report">
            <div className="section-heading"><div><span>DD</span><h2>尽调结论</h2></div><strong>{diligenceLabel(opportunity.due_diligence_status)}</strong></div>
            <p className="diligence-summary">{dueDiligence.summary}</p>
            <dl className="diligence-facts">
              {Object.entries(dueDiligence.project ?? {}).map(([key, value]) => <div key={key}><dt>{projectFieldLabel(key)}</dt><dd>{formatFact(value)}</dd></div>)}
            </dl>
            <div className="diligence-columns">
              <FactList label="硬性资格" values={dueDiligence.mandatory_qualifications} empty="尚未提取完整资格条款" />
              <FactList label="风险" values={dueDiligence.risks} empty="暂无新增风险" />
              <FactList label="缺失信息" values={dueDiligence.missing_information} empty="未发现关键缺失" />
            </div>
            {(dueDiligence.citations ?? []).length ? <div className="citation-ledger">
              <strong>原文依据</strong>
              <ol>{dueDiligence.citations?.map((citation, index) => <li key={`${citation.filename}-${citation.page}-${index}`}>
                <span>{citation.filename ?? "招标文件"} · 第 {citation.page ?? "?"} 页</span>
                <blockquote>{citation.quote}</blockquote>
              </li>)}</ol>
            </div> : null}
          </section>
        ) : null}
        {opportunity.ai_analysis?.summary ? (
          <section className="detail-section detail-section--wide ai-brief">
            <div className="section-heading"><div><span>AI</span><h2>公告理解</h2></div><strong>需人工确认</strong></div>
            <p className="ai-brief__summary">{opportunity.ai_analysis.summary}</p>
            <div className="ai-brief__columns">
              <AiFactList label="资格要求" values={opportunity.ai_analysis.qualification_requirements} />
              <AiFactList label="项目风险" values={opportunity.ai_analysis.risk_factors} />
              <AiFactList label="原文引用" values={opportunity.ai_analysis.citations} />
            </div>
          </section>
        ) : null}
        {(opportunity.notice_files ?? []).length ? (
          <section className="detail-section detail-section--wide">
            <div className="section-heading">
              <div><span>00</span><h2>招标公告资料</h2></div>
              <strong>{opportunity.notice_files?.length ?? 0} 份</strong>
            </div>
            <div className="notice-file-list">
              {(opportunity.notice_files ?? []).map((file) => (
                <div className="notice-file-row" key={file.id}>
                  <button type="button" onClick={() => onDownloadNotice(file.id, file.original_filename)}>
                    <span><strong>{file.original_filename}</strong><small>V{file.notice_version ?? opportunity.notice_version} · {formatFileSize(file.size)} · {parseStatusLabel(file.parse_status)}</small></span>
                    <Download aria-hidden="true" />
                  </button>
                  {file.source_url ? <a href={file.source_url} target="_blank" rel="noreferrer" aria-label={`查看 ${file.original_filename} 来源`} title="查看来源"><ExternalLink aria-hidden="true" /></a> : null}
                </div>
              ))}
            </div>
          </section>
        ) : null}
        <section className="detail-section detail-section--wide">
          <div className="section-heading">
            <div><span>01</span><h2>资格证据矩阵</h2></div>
            <div className="section-heading__actions"><strong>{isManualDueDiligence ? "人工尽调已确认" : qualificationLabel(opportunity.qualification.overall)}</strong>{!isManualDueDiligence && (["collector", "admin"] as Role[]).includes(role) ? <button className="icon-button" type="button" aria-label="重新核验资质" title="重新核验资质" onClick={() => onAction("qualification")}><RefreshCw aria-hidden="true" /></button> : null}</div>
          </div>
          {opportunity.qualification.items.length ? (
            <div className="table-shell">
              <table className="evidence-table">
                <thead><tr><th>要求</th><th>判断</th><th>依据</th><th>说明</th></tr></thead>
                <tbody>
                  {opportunity.qualification.items.map((item, index) => (
                    <tr key={`${item.name ?? "item"}-${index}`}>
                      <td>{item.name ?? "未命名要求"}</td>
                      <td><span className={`status-text status-text--${item.verdict}`}>{qualificationLabel(item.verdict)}</span></td>
                      <td>{item.evidence ?? "待补充"}</td>
                      <td>{item.reason ?? ""}{item.ai_advice ? <small className="ai-advice">AI 建议核对：{item.ai_advice.evidence_name}，{item.ai_advice.reason}</small> : null}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <div className="empty-state">{isManualDueDiligence ? "前期尽调由人工完成，从材料确定环节开始" : "尚未拆解资格条款"}</div>}
        </section>

        <section className="detail-section">
          <div className="section-heading">
            <div><span>02</span><h2>财务情景</h2></div>
            <div className="section-heading__actions">
              <strong>{formatPercent(opportunity.financial.project_margin)} 毛利率</strong>
              {!isManualDueDiligence && (["collector", "manager", "admin"] as Role[]).includes(role) ? <button className="icon-button" type="button" aria-label="调整财务参数" title="调整财务参数" onClick={() => onAction("financial")}><SlidersHorizontal aria-hidden="true" /></button> : null}
            </div>
          </div>
          {Object.keys(scenarios).length ? (
            <div className="scenario-strip">
              {(["low", "base", "high"] as const).map((key) => {
                const scenario = scenarios[key];
                if (!scenario) return null;
                return (
                  <div key={key} className={key === "base" ? "scenario scenario--base" : "scenario"}>
                    <span>{scenarioLabel(key)}</span>
                    <strong>{formatWan(scenario.expected_net_value)}</strong>
                    <small>中标概率 {formatPercent(scenario.probability)} · ROI {scenario.bid_roi.toFixed(2)}</small>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="data-gap">
              <ShieldAlert aria-hidden="true" />
              <div><strong>{isManualDueDiligence ? "人工尽调已确认" : "财务资料不足"}</strong><p>{isManualDueDiligence ? "本流程不重复执行 AI 财务筛选" : (opportunity.financial.missing_fields ?? []).join("、") || "待配置成本与概率参数"}</p></div>
            </div>
          )}
          <AiFactList label="AI 风险提示" values={opportunity.financial.ai_risk_analysis?.risk_factors} />
          <AiFactList label="参数核对建议" values={opportunity.financial.ai_risk_analysis?.parameter_suggestions} />
        </section>

        <section className="detail-section">
          <div className="section-heading">
            <div><span>03</span><h2>文件与审查</h2></div>
            <strong>{opportunity.current_version ? `V${String(opportunity.current_version.number)}` : "未生成"}</strong>
          </div>
          {opportunity.current_version ? (
            <dl className="document-facts">
              <div><dt>内容指纹</dt><dd>{String(opportunity.current_version.content_hash).slice(0, 14)}…</dd></div>
              <div><dt>编制人员</dt><dd>{String(opportunity.current_version.created_by)}</dd></div>
              <div><dt>审查问题</dt><dd>{opportunity.review_issues.length} 项</dd></div>
              <div><dt>最终审批</dt><dd>{opportunity.final_approval ? "已绑定当前版本" : "尚未完成"}</dd></div>
            </dl>
          ) : <div className="empty-state">立项并确认材料后生成标书</div>}
        </section>
      </div>
    </main>
  );
}

function AiFactList({ label, values = [] }: { label: string; values?: string[] }) {
  if (!values.length) return null;
  return <div className="ai-fact-list"><strong>{label}</strong><ul>{values.map((value) => <li key={value}>{value}</li>)}</ul></div>;
}

function formatWan(value?: number | null) {
  if (value === undefined || value === null) return "待解析";
  return `${(value / 10_000).toLocaleString("zh-CN", { minimumFractionDigits: 0, maximumFractionDigits: 2 })} 万元`;
}

function formatPercent(value?: number) {
  return value === undefined ? "--" : `${(value * 100).toFixed(0)}%`;
}

function formatDateTime(value: string | null) {
  if (!value) return "截止时间待解析";
  return new Intl.DateTimeFormat("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(value));
}

function failureStageLabel(value: string) {
  return { detail: "详情页面", attachment: "附件清单", download: "文件下载" }[value] ?? value;
}

function projectFieldLabel(value: string) {
  return { project_number: "项目编号", tenderer: "招标人", location: "项目地点", amount: "项目金额", deadline: "截止时间", scope: "招标范围" }[value] ?? value;
}

function formatFact(value: unknown) {
  if (value === null || value === undefined || value === "") return "待解析";
  if (typeof value === "number") return formatWan(value);
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}T/.test(value)) return formatDateTime(value);
  return String(value);
}

function parseStatusLabel(value?: string) {
  return { pending: "待解析", parsed: "已按页解析", needs_attention: "需人工关注", failed: "解析失败" }[value ?? ""] ?? "待解析";
}

function FactList({ label, values = [], empty }: { label: string; values?: string[]; empty: string }) {
  return <div className="diligence-list"><strong>{label}</strong>{values.length ? <ul>{values.map((value) => <li key={value}>{value}</li>)}</ul> : <p>{empty}</p>}</div>;
}

function formatFileSize(value: number) {
  if (value < 1024 * 1024) return `${Math.max(1, Math.round(value / 1024))} KB`;
  return `${(value / 1024 / 1024).toFixed(1)} MB`;
}

function scenarioLabel(key: string) {
  return { low: "低情景", base: "基准情景", high: "高情景" }[key] ?? key;
}

function qualificationLabel(value?: string) {
  return { met: "满足", not_met: "不满足", insufficient_data: "资料不足" }[value ?? ""] ?? "待核验";
}

function financialLabel(value?: string) {
  return { recommend: "经济上建议投标", do_not_recommend: "经济上不建议投标", needs_data: "财务资料不足" }[value ?? ""] ?? "待测算";
}
