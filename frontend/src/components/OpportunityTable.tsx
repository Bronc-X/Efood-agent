import type { Opportunity } from "../types";

export function OpportunityTable({
  opportunities,
  onSelect,
}: {
  opportunities: Opportunity[];
  onSelect: (opportunity: Opportunity) => void;
}) {
  if (opportunities.length === 0) {
    return <div className="empty-state">当前筛选条件下没有招标机会</div>;
  }

  return (
    <div className="table-shell">
      <table className="opportunity-table" aria-label="招标机会">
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
            <th scope="col">财务判断</th>
            <th scope="col">流程状态</th>
          </tr>
        </thead>
        <tbody>
          {opportunities.map((item) => (
            <tr key={item.id}>
              <td data-label="项目">
                <button
                  type="button"
                  className="project-link"
                  onClick={() => onSelect(item)}
                >
                  <span>{item.title}</span>
                  <small>{item.external_id} · V{item.notice_version}</small>
                </button>
              </td>
              <td data-label="地区">{item.region}</td>
              <td data-label="金额" className="tabular">{formatAmount(item.amount)}</td>
              <td data-label="截止" className="tabular">{formatDate(item.deadline)}</td>
              <td data-label="相关性"><span className={`status-text status-text--${item.relevance_verdict ?? "uncertain"}`}>{relevanceLabel(item.relevance_verdict)}</span></td>
              <td data-label="采集"><span className={`status-text status-text--${item.collection_status ?? "complete"}`}>{collectionLabel(item.collection_status)}</span></td>
              <td data-label="尽调"><span className={`status-text status-text--${item.due_diligence_status ?? "pending"}`}>{diligenceLabel(item.due_diligence_status)}</span></td>
              <td data-label="资质">
                <span className={`status-text status-text--${item.intake_mode === "manual_due_diligence" ? "met" : item.qualification.overall}`}>
                  {item.intake_mode === "manual_due_diligence" ? "人工尽调" : qualificationLabel(item.qualification.overall)}
                </span>
              </td>
              <td data-label="财务">
                <span className={`status-text status-text--${item.intake_mode === "manual_due_diligence" ? "recommend" : String(item.financial.recommendation ?? "needs_data")}`}>
                  {item.intake_mode === "manual_due_diligence" ? "人工尽调" : financialLabel(String(item.financial.recommendation ?? "needs_data"))}
                </span>
              </td>
              <td data-label="流程">{statusLabel(item.status)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function formatAmount(amount: number | null) {
  if (amount === null) return "待解析";
  return `${(amount / 10_000).toLocaleString("zh-CN", { maximumFractionDigits: 0 })} 万元`;
}

function formatDate(value: string | null) {
  if (!value) return "待解析";
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(value));
}

export function relevanceLabel(value?: string) {
  return { matched: "匹配", not_matched: "不匹配", uncertain: "不确定" }[value ?? ""] ?? "不确定";
}

export function collectionLabel(value?: string) {
  return { complete: "采集完整", collecting: "采集中", missing_tender_pdf: "缺招标文件", detail_failed: "详情失败", download_failed: "下载失败" }[value ?? ""] ?? "待采集";
}

export function diligenceLabel(value?: string) {
  return { pending: "待尽调", running: "处理中", completed: "已完成", needs_attention: "需人工关注", failed: "分析失败" }[value ?? ""] ?? "待尽调";
}

function qualificationLabel(status: string) {
  return {
    met: "资质满足",
    not_met: "资质不符",
    insufficient_data: "资料不足",
  }[status] ?? "待核验";
}

function financialLabel(recommendation: string) {
  return {
    recommend: "建议投标",
    do_not_recommend: "不建议投标",
    needs_data: "待测算",
  }[recommendation] ?? "待测算";
}

export function statusLabel(status: string) {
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
