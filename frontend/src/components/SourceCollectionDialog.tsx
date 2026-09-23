import { FormEvent, useState } from "react";
import { Link2, Radar, X } from "lucide-react";

const DEFAULT_SOURCE = "https://www.ahggzyjt.com/jiaoyxx/020001/020001003/";

export function SourceCollectionDialog({
  onClose,
  onSubmit,
  busy,
}: {
  onClose: () => void;
  onSubmit: (payload: { source_url: string; target_date?: string }) => void;
  busy: boolean;
}) {
  const [sourceUrl, setSourceUrl] = useState(DEFAULT_SOURCE);
  const [targetDate, setTargetDate] = useState("");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSubmit({
      source_url: sourceUrl.trim(),
      ...(targetDate ? { target_date: targetDate } : {}),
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
          <footer>
            <button className="button button--secondary" type="button" onClick={onClose}>取消</button>
            <button className="button button--primary" type="submit" disabled={busy}><Radar aria-hidden="true" />{busy ? "正在抓取" : "抓取并加入机会中心"}</button>
          </footer>
        </form>
      </section>
    </div>
  );
}
