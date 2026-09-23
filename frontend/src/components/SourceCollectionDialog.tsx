import { FormEvent, useState } from "react";
import { Link2, Radar, X } from "lucide-react";

const DEFAULT_SOURCE = "https://www.ahggzyjt.com/jiaoyxx/020001/020001003/";

export function SourceCollectionDialog({
  onClose,
  onSubmit,
  busy,
}: {
  onClose: () => void;
  onSubmit: (payload: { source_url: string; target_date?: string; min_amount?: number; max_amount?: number }) => void;
  busy: boolean;
}) {
  const [sourceUrl, setSourceUrl] = useState(DEFAULT_SOURCE);
  const [targetDate, setTargetDate] = useState("");
  const [minAmountWan, setMinAmountWan] = useState("");
  const [maxAmountWan, setMaxAmountWan] = useState("");
  const amountRangeValid = !minAmountWan || !maxAmountWan || Number(minAmountWan) <= Number(maxAmountWan);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!amountRangeValid) return;
    onSubmit({
      source_url: sourceUrl.trim(),
      ...(targetDate ? { target_date: targetDate } : {}),
      ...(minAmountWan ? { min_amount: Number(minAmountWan) * 10_000 } : {}),
      ...(maxAmountWan ? { max_amount: Number(maxAmountWan) * 10_000 } : {}),
    });
  }

  return (
    <div className="dialog-backdrop" role="presentation">
      <section className="action-dialog action-dialog--wide source-collection-dialog" role="dialog" aria-modal="true" aria-labelledby="source-collection-title">
        <header>
          <div><span>PUBLIC SOURCE COLLECTION</span><h2 id="source-collection-title">添加招标信息抓取信源</h2></div>
          <button className="icon-button" type="button" onClick={onClose} aria-label="关闭"><X aria-hidden="true" /></button>
        </header>
        <form className="import-form" onSubmit={submit}>
          <div className="manual-intake-note">
            <Radar aria-hidden="true" />
            <div><strong>沿用公开信源安全抓取与企业资料匹配规则</strong><p>已支持合肥、安徽交易集团、马鞍山、六安和滁州；09:00 抓取前一日公告和 PDF，09:10 根据企业资质、业绩、荣誉、人员及其它资料执行尽调。</p></div>
          </div>
          <label className="field-label">信源地址
            <span className="source-url-field"><Link2 aria-hidden="true" /><input aria-label="招标信息抓取信源" type="url" value={sourceUrl} onChange={(event) => setSourceUrl(event.target.value)} required /></span>
          </label>
          <label className="field-label">抓取日期（选填）<input aria-label="抓取日期" type="date" value={targetDate} onChange={(event) => setTargetDate(event.target.value)} /><small>详情链接自动采用链接中的发布日期；栏目链接留空时默认抓取前一天。</small></label>
          <div className="amount-filter-controls">
            <label>最低金额（万元）<input aria-label="信源最低金额（万元）" type="number" min="0" step="0.01" value={minAmountWan} onChange={(event) => setMinAmountWan(event.target.value)} placeholder="不限" /></label>
            <label>最高金额（万元）<input aria-label="信源最高金额（万元）" type="number" min="0" step="0.01" value={maxAmountWan} onChange={(event) => setMaxAmountWan(event.target.value)} placeholder="不限" /></label>
          </div>
          {!amountRangeValid ? <small role="alert">最低金额不能高于最高金额</small> : null}
          <p className="ops-form-note">金额未解析的公告仍会保留，供内勤核验。</p>
          <footer>
            <button className="button button--secondary" type="button" onClick={onClose}>取消</button>
            <button className="button button--primary" type="submit" disabled={busy || !amountRangeValid}><Radar aria-hidden="true" />{busy ? "正在抓取" : "抓取并加入机会中心"}</button>
          </footer>
        </form>
      </section>
    </div>
  );
}
