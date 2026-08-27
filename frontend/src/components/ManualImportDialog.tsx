import { ChangeEvent, FormEvent, useMemo, useState } from "react";
import { CheckCircle2, FileUp, X } from "lucide-react";

const MAX_FILE_BYTES = 900 * 1024 * 1024;
const MAX_BATCH_BYTES = 1024 * 1024 * 1024;

export function ManualImportDialog({
  onClose,
  onSubmit,
  busy,
}: {
  onClose: () => void;
  onSubmit: (payload: Record<string, unknown>, files: File[]) => void;
  busy: boolean;
}) {
  const initialDeadline = useMemo(() => {
    const date = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}T09:30`;
  }, []);
  const [form, setForm] = useState({
    external_id: "",
    title: "",
    region: "合肥市",
    amountWan: "1000",
    deadline: initialDeadline,
    source_url: "",
  });
  const [files, setFiles] = useState<File[]>([]);
  const [formError, setFormError] = useState("");

  function update(key: string, value: string) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function chooseFiles(event: ChangeEvent<HTMLInputElement>) {
    const next = Array.from(event.target.files ?? []);
    const oversized = next.find((file) => file.size > MAX_FILE_BYTES);
    if (oversized) {
      setFormError(`${oversized.name} 超过每份 900 MB 限制`);
      setFiles([]);
      return;
    }
    if (next.reduce((sum, file) => sum + file.size, 0) > MAX_BATCH_BYTES) {
      setFormError("公告文件总大小超过 1 GB 限制");
      setFiles([]);
      return;
    }
    setFiles(next);
    setFormError("");
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!files.length) {
      setFormError("请至少选择一份招标公告文件");
      return;
    }
    onSubmit({
      source_code: "manual",
      external_id: form.external_id,
      title: form.title,
      region: form.region,
      amount: Number(form.amountWan) * 10_000,
      deadline: new Date(form.deadline).toISOString(),
      source_url: form.source_url,
      category: "景观绿化工程",
    }, files);
  }

  return (
    <div className="dialog-backdrop" role="presentation">
      <section className="action-dialog action-dialog--wide" role="dialog" aria-modal="true" aria-labelledby="import-title">
        <header>
          <div><span>MANUAL DUE DILIGENCE</span><h2 id="import-title">人工上传招标公告</h2></div>
          <button className="icon-button" type="button" onClick={onClose} aria-label="关闭"><X aria-hidden="true" /></button>
        </header>
        <form className="import-form" onSubmit={submit}>
          <div className="manual-intake-note">
            <CheckCircle2 aria-hidden="true" />
            <div><strong>已完成前期尽调，上传后直接进入材料确定</strong><p>系统将跳过 AI 检索、AI 筛选和人工投标判断。</p></div>
          </div>
          <label className="manual-file-picker">
            <FileUp aria-hidden="true" />
            <span><strong>选择招标公告文件</strong><small>可多选任意格式文件，单份不超过 900 MB</small></span>
            <input aria-label="招标公告文件" type="file" multiple onChange={chooseFiles} />
          </label>
          {files.length ? <div className="selected-file-summary">已选择 {files.length} 份文件 · {formatBytes(files.reduce((sum, file) => sum + file.size, 0))}</div> : null}
          <label className="field-label">公告标题<input aria-label="公告标题" value={form.title} onChange={(event) => update("title", event.target.value)} required /></label>
          <div className="form-grid">
            <label className="field-label">公告编号<input aria-label="公告编号" value={form.external_id} onChange={(event) => update("external_id", event.target.value)} required /></label>
            <label className="field-label">地区<input value={form.region} onChange={(event) => update("region", event.target.value)} required /></label>
            <label className="field-label">金额（万元）<input type="number" min="1000" step="1" value={form.amountWan} onChange={(event) => update("amountWan", event.target.value)} required /></label>
            <label className="field-label">投标截止时间<input type="datetime-local" value={form.deadline} onChange={(event) => update("deadline", event.target.value)} required /></label>
          </div>
          <label className="field-label">公告原文地址（选填）<input type="url" value={form.source_url} onChange={(event) => update("source_url", event.target.value)} placeholder="https://" /></label>
          {formError ? <p className="form-error" role="alert">{formError}</p> : null}
          <footer>
            <button className="button button--secondary" type="button" onClick={onClose}>取消</button>
            <button className="button button--primary" type="submit" disabled={busy}><FileUp aria-hidden="true" />{busy ? "正在上传" : "上传并进入材料确定"}</button>
          </footer>
        </form>
      </section>
    </div>
  );
}

function formatBytes(value: number) {
  if (value < 1024 * 1024) return `${Math.max(1, Math.round(value / 1024))} KB`;
  return `${(value / 1024 / 1024).toFixed(1)} MB`;
}
