import { FormEvent, useState } from "react";
import { Archive, ArrowRight, X } from "lucide-react";


export function ScreeningReviewDialog({
  action,
  relevanceVerdict,
  onClose,
  onSubmit,
  busy,
}: {
  action: "follow_up" | "ignore";
  relevanceVerdict: string;
  onClose: () => void;
  onSubmit: (payload: { action: "follow_up" | "ignore"; reason: string }) => void;
  busy: boolean;
}) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const contrary = relevanceVerdict === "uncertain"
    || (action === "follow_up" && relevanceVerdict === "not_matched")
    || (action === "ignore" && relevanceVerdict === "matched");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleaned = reason.trim();
    if (contrary && !cleaned) {
      setError("请填写审阅理由");
      return;
    }
    setError("");
    onSubmit({ action, reason: cleaned });
  }

  const following = action === "follow_up";
  return (
    <div className="dialog-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="action-dialog screening-dialog" role="dialog" aria-modal="true" aria-labelledby="screening-dialog-title">
        <header>
          <div>
            <span>SCREENING REVIEW</span>
            <h2 id="screening-dialog-title">{following ? "继续跟进" : "忽略并归档"}</h2>
          </div>
          <button className="icon-button" type="button" onClick={onClose} aria-label="关闭">
            <X aria-hidden="true" />
          </button>
        </header>
        <form onSubmit={submit}>
          <div className={`screening-decision screening-decision--${following ? "follow" : "ignore"}`}>
            {following ? <ArrowRight aria-hidden="true" /> : <Archive aria-hidden="true" />}
            <div>
              <strong>{following ? "进入后续投标判断" : "从当前作业队列归档"}</strong>
              <p>{following ? "资格证据不足时将进入资料补充，不会跳过硬性资格。" : "公告与尽调记录仍按发布日期保留，可在归档筛选中查看。"}</p>
            </div>
          </div>
          <label className="field-label" htmlFor="screening-reason">
            审阅理由{contrary ? "（必填）" : "（选填）"}
            <textarea id="screening-reason" aria-label="审阅理由" value={reason} onChange={(event) => setReason(event.target.value)} rows={4} aria-invalid={Boolean(error)} />
          </label>
          {error ? <p className="form-error" role="alert">{error}</p> : null}
          <footer>
            <button className="button button--secondary" type="button" onClick={onClose}>取消</button>
            <button className={following ? "button button--primary" : "button button--danger"} type="submit" disabled={busy}>
              {busy ? "正在提交" : following ? "确认继续跟进" : "确认忽略"}
            </button>
          </footer>
        </form>
      </section>
    </div>
  );
}
