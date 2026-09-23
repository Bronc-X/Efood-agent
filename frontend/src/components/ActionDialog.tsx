import { FormEvent, useState } from "react";
import { AlertTriangle, CheckCircle2, X } from "lucide-react";
import type { FinancialAssessment } from "../types";

export function ActionDialog({
  actionKey,
  versionId,
  initialContent = "",
  amount = 0,
  current,
  initialRequirements = [],
  onClose,
  onSubmit,
  busy,
}: {
  actionKey: string;
  versionId: string | null;
  initialContent?: string;
  amount?: number;
  current?: FinancialAssessment;
  initialRequirements?: string[];
  onClose: () => void;
  onSubmit: (payload: Record<string, unknown>) => void;
  busy: boolean;
}) {
  const [approve, setApprove] = useState(true);
  const [reason, setReason] = useState("");
  const [content, setContent] = useState(initialContent);
  const [result, setResult] = useState("won");
  const [requirements, setRequirements] = useState(initialRequirements.join("\n"));
  const [actualCost, setActualCost] = useState("");
  const [actualRevenue, setActualRevenue] = useState("");
  const [paymentDays, setPaymentDays] = useState("");
  const [financial, setFinancial] = useState(() => buildFinancialForm(amount, current));
  const meta = dialogMeta(actionKey);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (actionKey === "revise") {
      onSubmit({ reason, content });
      return;
    }
    if (actionKey === "result") {
      onSubmit({
        result,
        actual_cost: optionalYuan(actualCost),
        actual_revenue: optionalYuan(actualRevenue),
        payment_days: paymentDays ? Number(paymentDays) : null,
      });
      return;
    }
    if (actionKey === "draft") {
      onSubmit({ notes: reason });
      return;
    }
    if (actionKey === "financial") {
      onSubmit({
        contract_revenue: toYuan(financial.contractRevenue),
        tax: toYuan(financial.tax),
        direct_cost: toYuan(financial.directCost),
        management_cost: toYuan(financial.managementCost),
        bond_and_financing_cost: toYuan(financial.financingCost),
        risk_reserve: toYuan(financial.riskReserve),
        bid_cost: toYuan(financial.bidCost),
        probabilities: {
          low: Number(financial.lowProbability) / 100,
          base: Number(financial.baseProbability) / 100,
          high: Number(financial.highProbability) / 100,
        },
        minimum_margin: Number(financial.minimumMargin) / 100,
      });
      return;
    }
    if (actionKey === "qualification") {
      onSubmit({
        requirements: requirements
          .split("\n")
          .map((name) => name.trim())
          .filter(Boolean)
          .map((name) => ({ name, required: true })),
      });
      return;
    }
    onSubmit({ approve, reason, ...(actionKey === "final" ? { version_id: versionId } : {}) });
  }

  function updateFinancial(field: keyof FinancialForm, value: string) {
    setFinancial((currentValue) => ({ ...currentValue, [field]: value }));
  }

  return (
    <div className="dialog-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="action-dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title">
        <header>
          <div>
            <span>{meta.kicker}</span>
            <h2 id="dialog-title">{meta.title}</h2>
          </div>
          <button className="icon-button" type="button" onClick={onClose} aria-label="关闭">
            <X aria-hidden="true" />
          </button>
        </header>
        <form onSubmit={handleSubmit}>
          {actionKey === "financial" ? (
            <div className="financial-form-grid">
              <MoneyField label="合同收入（万元）" field="contractRevenue" value={financial.contractRevenue} update={updateFinancial} />
              <MoneyField label="税费（万元）" field="tax" value={financial.tax} update={updateFinancial} />
              <MoneyField label="直接成本（万元）" field="directCost" value={financial.directCost} update={updateFinancial} />
              <MoneyField label="管理成本（万元）" field="managementCost" value={financial.managementCost} update={updateFinancial} />
              <MoneyField label="保证金及融资成本（万元）" field="financingCost" value={financial.financingCost} update={updateFinancial} />
              <MoneyField label="风险准备（万元）" field="riskReserve" value={financial.riskReserve} update={updateFinancial} />
              <MoneyField label="投标成本（万元）" field="bidCost" value={financial.bidCost} update={updateFinancial} min="0.01" />
              <PercentField label="最低毛利率（%）" field="minimumMargin" value={financial.minimumMargin} update={updateFinancial} />
              <PercentField label="低情景中标概率（%）" field="lowProbability" value={financial.lowProbability} update={updateFinancial} />
              <PercentField label="基准情景中标概率（%）" field="baseProbability" value={financial.baseProbability} update={updateFinancial} />
              <PercentField label="高情景中标概率（%）" field="highProbability" value={financial.highProbability} update={updateFinancial} />
            </div>
          ) : null}
          {(actionKey === "decision" || actionKey === "final") ? (
            <fieldset className="decision-options">
              <legend>审批结论</legend>
              <label className={approve ? "decision-option is-selected" : "decision-option"}>
                <input aria-label={actionKey === "final" ? "审核通过" : "批准投标"} type="radio" name="approve" checked={approve} onChange={() => setApprove(true)} />
                <CheckCircle2 aria-hidden="true" />
                <span><strong>{actionKey === "final" ? "审核通过" : "批准投标"}</strong><small>{actionKey === "final" ? "冻结当前版本并进入人工上传" : "进入材料确认与标书编制"}</small></span>
              </label>
              <label className={!approve ? "decision-option is-selected decision-option--danger" : "decision-option decision-option--danger"}>
                <input aria-label={actionKey === "final" ? "退回修改" : "不参与投标"} type="radio" name="approve" checked={!approve} onChange={() => setApprove(false)} />
                <AlertTriangle aria-hidden="true" />
                <span><strong>{actionKey === "final" ? "退回修改" : "不参与投标"}</strong><small>保留结论、意见和操作人记录</small></span>
              </label>
            </fieldset>
          ) : null}

          {actionKey === "result" ? (
            <div>
              <label className="field-label">投标结果<select value={result} onChange={(event) => setResult(event.target.value)}><option value="won">已中标</option><option value="lost">未中标</option></select></label>
              <div className="form-grid">
                <label className="field-label">实际成本（万元）<input aria-label="实际成本（万元）" type="number" min="0" step="0.01" value={actualCost} onChange={(event) => setActualCost(event.target.value)} /></label>
                <label className="field-label">实际收入（万元）<input aria-label="实际收入（万元）" type="number" min="0" step="0.01" value={actualRevenue} onChange={(event) => setActualRevenue(event.target.value)} /></label>
              </div>
              <label className="field-label">回款周期（天）<input aria-label="回款周期（天）" type="number" min="0" step="1" value={paymentDays} onChange={(event) => setPaymentDays(event.target.value)} /></label>
            </div>
          ) : null}

          {actionKey === "qualification" ? <label className="field-label">硬性资格要求<textarea aria-label="硬性资格要求" value={requirements} onChange={(event) => setRequirements(event.target.value)} rows={7} required placeholder="每行填写一条招标文件中的硬性资格要求" /></label> : null}

          {actionKey === "revise" ? (
            <label className="field-label">修改后内容
              <textarea value={content} onChange={(event) => setContent(event.target.value)} required rows={7} />
            </label>
          ) : null}

          {!["result", "confirm", "materials", "review", "upload", "financial", "qualification"].includes(actionKey) ? (
            <label className="field-label" htmlFor="decision-reason">
              {actionKey === "draft" ? "编制说明" : actionKey === "revise" ? "修改说明" : "审批意见"}
              <textarea id="decision-reason" value={reason} onChange={(event) => setReason(event.target.value)} required rows={3} />
            </label>
          ) : null}

          <footer>
            <button className="button button--secondary" type="button" onClick={onClose}>取消</button>
            <button className="button button--primary" type="submit" disabled={busy || (actionKey === "final" && !versionId)}>
              {busy ? "正在提交" : meta.submit}
            </button>
          </footer>
        </form>
      </section>
    </div>
  );
}

function dialogMeta(actionKey: string) {
  return {
    decision: { kicker: "GATE 1", title: "投标立项决策", submit: "提交决策" },
    draft: { kicker: "DOCUMENT", title: "生成标书初稿", submit: "开始生成" },
    revise: { kicker: "REVISION", title: "提交修改版本", submit: "提交修改" },
    final: { kicker: "GATE 3", title: "最终文件审核", submit: "提交审核" },
    result: { kicker: "RESULT", title: "登记投标结果", submit: "保存结果" },
    confirm: { kicker: "COLLECT", title: "确认机会包完整", submit: "确认并提交" },
    materials: { kicker: "GATE 2", title: "确认材料与目录", submit: "确认进入编制" },
    review: { kicker: "AI REVIEW", title: "执行文件审查", submit: "开始审查" },
    upload: { kicker: "MANUAL", title: "确认已人工上传", submit: "登记为已提交" },
    financial: { kicker: "ROI MODEL", title: "财务情景参数", submit: "重新计算" },
    qualification: { kicker: "EVIDENCE MATCH", title: "重新核验资格", submit: "重新核验" },
  }[actionKey] ?? { kicker: "ACTION", title: "确认操作", submit: "确认" };
}

interface FinancialForm {
  contractRevenue: string;
  tax: string;
  directCost: string;
  managementCost: string;
  financingCost: string;
  riskReserve: string;
  bidCost: string;
  minimumMargin: string;
  lowProbability: string;
  baseProbability: string;
  highProbability: string;
}

function buildFinancialForm(amount: number, current?: FinancialAssessment): FinancialForm {
  const inputs = current?.inputs ?? {};
  const money = (key: string, defaultValue = "") => inputs[key] === undefined ? defaultValue : String(inputs[key] / 10_000);
  const percent = (key: string, defaultValue: string) => inputs[key] === undefined ? defaultValue : String(inputs[key] * 100);
  return {
    contractRevenue: money("contract_revenue", amount ? String(amount / 10_000) : ""),
    tax: money("tax"),
    directCost: money("direct_cost"),
    managementCost: money("management_cost"),
    financingCost: money("bond_and_financing_cost"),
    riskReserve: money("risk_reserve"),
    bidCost: money("bid_cost"),
    minimumMargin: percent("minimum_margin", "18"),
    lowProbability: percent("low_probability", "10"),
    baseProbability: percent("base_probability", "20"),
    highProbability: percent("high_probability", "30"),
  };
}

function MoneyField({ label, field, value, update, min = "0" }: { label: string; field: keyof FinancialForm; value: string; update: (field: keyof FinancialForm, value: string) => void; min?: string }) {
  return <label className="field-label">{label}<input aria-label={label} type="number" min={min} step="0.01" value={value} onChange={(event) => update(field, event.target.value)} required /></label>;
}

function PercentField({ label, field, value, update }: { label: string; field: keyof FinancialForm; value: string; update: (field: keyof FinancialForm, value: string) => void }) {
  return <label className="field-label">{label}<input aria-label={label} type="number" min="0" max="100" step="0.1" value={value} onChange={(event) => update(field, event.target.value)} required /></label>;
}

function toYuan(value: string) {
  return Number(value) * 10_000;
}

function optionalYuan(value: string) {
  return value ? Number(value) * 10_000 : null;
}
