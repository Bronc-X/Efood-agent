import { FormEvent, useState } from "react";
import { AlertTriangle, CheckCircle2, X } from "lucide-react";

export function ActionDialog({
  actionKey,
  versionId,
  initialContent = "",
  initialRequirements = [],
  onClose,
  onSubmit,
  busy,
}: {
  actionKey: string;
  versionId: string | null;
  initialContent?: string;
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

          {!["result", "confirm", "materials", "review", "upload", "qualification"].includes(actionKey) ? (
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
    qualification: { kicker: "EVIDENCE MATCH", title: "重新核验资格", submit: "重新核验" },
  }[actionKey] ?? { kicker: "ACTION", title: "确认操作", submit: "确认" };
}

function optionalYuan(value: string) {
  return value ? Number(value) * 10_000 : null;
}
