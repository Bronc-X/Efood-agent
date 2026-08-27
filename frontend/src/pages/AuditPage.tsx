import { Cable, LoaderCircle, Search, ShieldCheck } from "lucide-react";
import { useMemo, useState } from "react";
import type { AuditItem, ModelCallItem, ModelGatewayStatus } from "../types";

export function AuditPage({ items, modelCalls = [], gateway, onTestGateway, testingGateway = false }: { items: AuditItem[]; modelCalls?: ModelCallItem[]; gateway?: ModelGatewayStatus | null; onTestGateway?: () => void; testingGateway?: boolean }) {
  const [query, setQuery] = useState("");
  const [view, setView] = useState<"events" | "models">("events");
  const filtered = useMemo(() => items.filter((item) => !query || `${item.actor}${item.action}${item.entity_id}`.toLowerCase().includes(query.toLowerCase())), [items, query]);
  const filteredModels = useMemo(
    () => modelCalls.filter((item) => !query || `${item.purpose}${item.model}${item.provider}${item.opportunity_id ?? ""}`.toLowerCase().includes(query.toLowerCase())),
    [modelCalls, query],
  );
  const count = view === "events" ? filtered.length : filteredModels.length;
  return (
    <main className="workspace-page">
      <header className="page-heading"><div><p className="page-kicker">AUDIT TRAIL</p><h1>审计记录</h1></div><div className="header-stamp"><ShieldCheck aria-hidden="true" /><span>只读追溯</span></div></header>
      {gateway ? <section className="model-gateway-strip" aria-label="模型网关状态"><Cable aria-hidden="true" /><div><small>企业模型网关</small><strong>{gateway.model ?? "未指定模型"}</strong></div><div><small>服务地址</small><strong>{gateway.endpoint ?? "未配置"}</strong></div><span className={`gateway-state ${gateway.configured ? "is-ready" : "is-offline"}`}>{gateway.configured ? "已配置" : "未配置"}</span>{onTestGateway ? <button className="button button--secondary" type="button" onClick={onTestGateway} disabled={!gateway.configured || testingGateway}>{testingGateway ? <LoaderCircle aria-hidden="true" /> : <Cable aria-hidden="true" />}{testingGateway ? "连接中" : "测试模型连接"}</button> : null}</section> : null}
      <div className="audit-controls">
        <div className="audit-tabs" role="tablist" aria-label="审计记录类型">
          <button type="button" role="tab" aria-selected={view === "events"} onClick={() => setView("events")}>业务事件 <span>{items.length}</span></button>
          <button type="button" role="tab" aria-selected={view === "models"} onClick={() => setView("models")}>模型调用 <span>{modelCalls.length}</span></button>
        </div>
        <div className="filter-bar"><label className="search-field"><Search aria-hidden="true" /><span className="sr-only">搜索审计记录</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={view === "events" ? "操作人、事件或对象编号" : "用途、模型或项目编号"} /></label><span className="filter-result">{count} 条</span></div>
      </div>
      {view === "events" ? (
        <div className="table-shell"><table className="audit-table"><thead><tr><th>时间</th><th>操作人</th><th>事件</th><th>对象</th><th>详情</th></tr></thead><tbody>{filtered.length ? filtered.map((item) => <tr key={item.id}><td>{new Date(item.created_at).toLocaleString("zh-CN")}</td><td><strong>{item.actor}</strong></td><td>{actionLabel(item.action)}</td><td>{item.entity_type} / {item.entity_id || "--"}</td><td><code>{JSON.stringify(item.detail)}</code></td></tr>) : <tr><td colSpan={5} className="table-empty">暂无匹配的业务事件</td></tr>}</tbody></table></div>
      ) : (
        <div className="table-shell"><table className="audit-table model-call-table"><thead><tr><th>时间 / 用途</th><th>项目 / 版本</th><th>执行模型</th><th>路由 / 分级</th><th>输入 / 输出指纹</th><th>结果</th></tr></thead><tbody>{filteredModels.length ? filteredModels.map((item) => <tr key={item.id}><td><strong>{purposeLabel(item.purpose)}</strong><small>{new Date(item.created_at).toLocaleString("zh-CN")}</small></td><td>#{item.opportunity_id ?? "--"}<small>{shortHash(item.document_version_id)}</small></td><td>{item.model}<small>{item.provider}</small></td><td>{routeLabel(item.route)} / {item.data_classification}<small>{item.sent_fields.join("、") || "无外发字段"}</small></td><td><code title={`输入 ${item.input_hash}`}>IN {shortHash(item.input_hash)}</code><code title={`输出 ${item.output_hash}`}>OUT {shortHash(item.output_hash)}</code></td><td><span className={`call-result ${item.success ? "is-success" : "is-failed"}`}>{item.success ? "成功" : "失败"}</span><small>{item.latency_ms} ms{item.error ? ` / ${item.error}` : ""}</small></td></tr>) : <tr><td colSpan={6} className="table-empty">暂无匹配的模型调用</td></tr>}</tbody></table></div>
      )}
    </main>
  );
}

function actionLabel(action: string) { return { "auth.login": "登录系统", "notice.imported": "导入公告", "notice.updated": "更新公告", "workflow.opportunity_confirmed": "确认机会包", "workflow.bid_approved": "批准投标", "workflow.bid_rejected": "拒绝投标", "workflow.materials_confirmed": "确认材料", "document.generated": "生成标书", "document.reviewed": "审查标书", "workflow.final_approved": "最终通过", "workflow.final_rejected": "退回修改", "workflow.approval_invalidated": "审批失效", "document.revised": "修改标书", "document.exported": "导出文件", "agent.source_scan_completed": "Agent巡检完成" }[action] ?? action; }
function purposeLabel(purpose: string) { return { draft: "标书编制", review: "标书审查", notice_analysis: "公告理解", qualification_analysis: "资质语义辅助", financial_risk_analysis: "财务风险提取", project_package_analysis: "项目资料理解", connectivity: "网关连通测试" }[purpose] ?? purpose; }
function routeLabel(route: string) { return { local: "本地", external: "外部网关" }[route] ?? route; }
function shortHash(value: string | null) { return value ? `${value.slice(0, 12)}...` : "--"; }
