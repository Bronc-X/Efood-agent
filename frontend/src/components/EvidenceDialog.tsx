import { FormEvent, useEffect, useRef, useState } from "react";
import { ArchiveRestore, FileText, FolderOpen, FolderUp, ListPlus, Trash2, X } from "lucide-react";
import type { EvidenceItem } from "../types";


type EvidenceDialogMode = "evidence" | "project";

export interface ProjectPackageSubmission {
  payload: Record<string, unknown>;
  files: File[];
}

interface QueuedProject extends ProjectPackageSubmission {
  id: string;
  name: string;
  folderName: string;
}

interface EvidenceDialogProps {
  item: EvidenceItem | null;
  mode?: EvidenceDialogMode;
  onClose: () => void;
  onSubmit: (payload: Record<string, unknown>, files: File[]) => void;
  onSubmitBatch?: (projects: ProjectPackageSubmission[]) => void;
  busy: boolean;
}

export function EvidenceDialog({ item, mode = "evidence", onClose, onSubmit, onSubmitBatch, busy }: EvidenceDialogProps) {
  const isProject = mode === "project";
  const folderInput = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [projectQueue, setProjectQueue] = useState<QueuedProject[]>([]);
  const [formError, setFormError] = useState("");
  const [form, setForm] = useState(() => ({
    evidence_type: item?.type ?? "qualification",
    name: item?.name ?? "",
    reference_no: item?.reference_no ?? "",
    valid_until: item?.valid_until ? item.valid_until.slice(0, 10) : "",
    status: item?.status ?? "needs_review",
    source_file: item?.source_file ?? "",
  }));
  const project = item?.metadata?.project;
  const [projectForm, setProjectForm] = useState(() => ({
    category: project?.category ?? "道路绿化",
    region: project?.region ?? "",
    owner: project?.owner ?? "",
    contract_amount: project?.contract_amount ? String(project.contract_amount / 10_000) : "",
    completion_date: project?.completion_date ?? "",
    description: project?.description ?? "",
  }));
  const folderSummary = summarizeProjectFolder(files);

  useEffect(() => {
    if (!isProject || !folderInput.current) return;
    folderInput.current.setAttribute("webkitdirectory", "");
    folderInput.current.setAttribute("directory", "");
  }, [isProject]);

  function update(key: string, value: string) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function updateProject(key: string, value: string) {
    setProjectForm((current) => ({ ...current, [key]: value }));
  }

  function selectProjectFolder(nextFiles: File[]) {
    setFiles([]);
    if (!nextFiles.length) {
      setFormError("");
      return;
    }
    const summary = summarizeProjectFolder(nextFiles);
    if (summary.error) {
      setFormError(summary.error);
      return;
    }
    const oversized = nextFiles.find((file) => file.size > MAX_PROJECT_FILE_BYTES);
    if (oversized) {
      setFormError(`${oversized.name} 超过每份 900 MB 限制`);
      return;
    }
    const totalSize = nextFiles.reduce((total, file) => total + file.size, 0);
    if (totalSize > MAX_PROJECT_FOLDER_BYTES) {
      setFormError("项目文件夹总大小超过 1 GB 限制");
      return;
    }
    setFormError("");
    setFiles(nextFiles);
    if (!item && !form.name.trim()) {
      setForm((current) => ({ ...current, name: summary.folderName }));
    }
  }

  function buildProjectPayload(selectedFiles: File[]) {
    const amountInWan = projectForm.contract_amount.trim()
      ? Number(projectForm.contract_amount)
      : null;
    return {
      evidence_type: "performance",
      name: form.name.trim(),
      reference_no: form.reference_no.trim(),
      valid_until: null,
      status: form.status,
      source_file: selectedFiles.length ? selectedFiles[selectedFiles.length - 1].name : form.source_file,
      metadata: {
        ...(item?.metadata ?? {}),
        record_kind: "project_package",
        project: {
          category: projectForm.category,
          region: projectForm.region.trim(),
          owner: projectForm.owner.trim(),
          contract_amount: amountInWan === null ? null : Math.round(amountInWan * 10_000),
          completion_date: projectForm.completion_date || null,
          description: projectForm.description.trim(),
        },
      },
    };
  }

  function addProjectToQueue() {
    const projectName = form.name.trim();
    if (!projectName) {
      setFormError("请填写项目名称");
      return;
    }
    if (!files.length) {
      setFormError("请选择完整项目文件夹");
      return;
    }
    if (projectQueue.some((projectItem) => projectItem.name === projectName)) {
      setFormError("待录入列表中已存在同名项目");
      return;
    }
    if (projectQueue.some((projectItem) => projectItem.folderName === folderSummary.folderName)) {
      setFormError("该项目文件夹已加入待录入列表");
      return;
    }
    setProjectQueue((current) => [
      ...current,
      {
        id: `${folderSummary.folderName}-${fileIdentity(files[0])}`,
        name: projectName,
        folderName: folderSummary.folderName,
        payload: buildProjectPayload(files),
        files: [...files],
      },
    ]);
    setFiles([]);
    setForm((current) => ({ ...current, name: "", reference_no: "", source_file: "", status: "needs_review" }));
    setProjectForm({ category: "道路绿化", region: "", owner: "", contract_amount: "", completion_date: "", description: "" });
    setFormError("");
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isProject) {
      if (!item) {
        if (!projectQueue.length) {
          setFormError("请先加入至少一个项目");
          return;
        }
        if (files.length || form.name.trim()) {
          setFormError("当前项目尚未加入待录入列表");
          return;
        }
        const submissions = projectQueue.map(({ payload, files: projectFiles }) => ({ payload, files: projectFiles }));
        if (onSubmitBatch) onSubmitBatch(submissions);
        else if (submissions.length === 1) onSubmit(submissions[0].payload, submissions[0].files);
        else setFormError("批量录入功能尚未连接");
        return;
      }
      if (formError) {
        return;
      }
      onSubmit(buildProjectPayload(files), files);
      return;
    }
    onSubmit({
      ...form,
      source_file: files.length ? files[files.length - 1].name : form.source_file,
      valid_until: form.valid_until ? `${form.valid_until}T00:00:00.000Z` : null,
      metadata: item?.metadata ?? {},
    }, files);
  }

  return (
    <div className="dialog-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className={`action-dialog${isProject ? " action-dialog--wide project-package-dialog" : ""}`} role="dialog" aria-modal="true" aria-labelledby="evidence-dialog-title">
        <header>
          <div><span>{isProject ? "PROJECT EVIDENCE PACKAGE" : "EVIDENCE RECORD"}</span><h2 id="evidence-dialog-title">{isProject ? (item ? "编辑项目资料包" : "批量录入项目资料包") : (item ? "编辑企业资料" : "新增企业资料")}</h2></div>
          <button className="icon-button" type="button" onClick={onClose} aria-label="关闭"><X aria-hidden="true" /></button>
        </header>
        <form onSubmit={submit}>
          {isProject ? (
            <>
              <div className="project-form-grid">
                <label className="field-label project-name-field">项目名称<input value={form.name} onChange={(event) => update("name", event.target.value)} required={Boolean(item)} /></label>
                <label className="field-label">项目编号<input value={form.reference_no} onChange={(event) => update("reference_no", event.target.value)} /></label>
                <label className="field-label">项目类型<select value={projectForm.category} onChange={(event) => updateProject("category", event.target.value)}><option value="道路绿化">道路绿化</option><option value="公园景观">公园景观</option><option value="小区景观附属">小区景观附属</option><option value="其他景观绿化">其他景观绿化</option></select></label>
                <label className="field-label">项目地区<input value={projectForm.region} onChange={(event) => updateProject("region", event.target.value)} placeholder="例如：安徽省合肥市" /></label>
                <label className="field-label">建设单位<input value={projectForm.owner} onChange={(event) => updateProject("owner", event.target.value)} /></label>
                <label className="field-label">合同金额（万元）<input type="number" min="0" step="0.01" value={projectForm.contract_amount} onChange={(event) => updateProject("contract_amount", event.target.value)} /></label>
                <label className="field-label">完工日期<input type="date" value={projectForm.completion_date} onChange={(event) => updateProject("completion_date", event.target.value)} /></label>
                <label className="field-label">资料状态<select value={form.status} onChange={(event) => update("status", event.target.value)}><option value="needs_review">待审核</option><option value="valid">有效</option><option value="pending">待补充</option><option value="expired">已过期</option></select></label>
                <label className="field-label project-description-field">项目说明<textarea rows={3} value={projectForm.description} onChange={(event) => updateProject("description", event.target.value)} /></label>
              </div>
              <fieldset className="project-file-picker">
                <legend>完整项目文件夹</legend>
                <label className="project-upload-action project-upload-action--folder">
                  <FolderUp aria-hidden="true" />
                  <span><strong>选择完整项目文件夹</strong><small>保留所有子目录，单份文件上限 900 MB</small></span>
                  <input ref={folderInput} className="sr-only" aria-label="选择完整项目文件夹" type="file" multiple onChange={(event) => { selectProjectFolder(Array.from(event.target.files ?? [])); event.currentTarget.value = ""; }} />
                </label>
              </fieldset>
              {item?.metadata?.attachments?.length ? <p className="existing-project-files"><FileText aria-hidden="true" />当前已归档 {item.metadata.attachments.length} 份文件；重新选择文件夹将替换整包并重新读取</p> : null}
              {files.length ? (
                <div className="project-file-manifest" aria-live="polite">
                  <div className="project-folder-summary">
                    <FolderOpen aria-hidden="true" />
                    <span><strong>{folderSummary.folderName}</strong><small>已选择 {files.length} 份项目文件</small></span>
                    <small>{files.length} 份文件 · {folderSummary.subdirectoryCount} 个子目录</small>
                    <small>{formatFileSize(files.reduce((total, file) => total + file.size, 0))}</small>
                  </div>
                  <p className="project-folder-context">Agent 将按整个文件夹建立一份项目上下文</p>
                  <ul>{files.map((file) => (
                    <li key={fileIdentity(file)}>
                      <FileText aria-hidden="true" />
                      <span title={fileRelativePath(file)}>{fileRelativePath(file)}<small>{formatFileSize(file.size)}</small></span>
                    </li>
                  ))}</ul>
                  <button className="project-files-clear" type="button" onClick={() => setFiles([])}><Trash2 aria-hidden="true" />清空本次选择</button>
                </div>
              ) : null}
              {!item ? <button className="button button--secondary project-queue-add" type="button" onClick={addProjectToQueue}><ListPlus aria-hidden="true" />加入项目列表</button> : null}
              {!item && projectQueue.length ? (
                <section className="project-batch-queue" aria-label="待录入项目">
                  <div className="project-batch-queue__heading"><div><span>UPLOAD QUEUE</span><h3>待录入 {projectQueue.length} 个项目</h3></div><small>每个项目独立建档，文件不会交叉</small></div>
                  <ol>{projectQueue.map((queued, index) => (
                    <li key={queued.id}>
                      <span className="project-batch-queue__index">{String(index + 1).padStart(2, "0")}</span>
                      <FolderOpen aria-hidden="true" />
                      <span><strong>{queued.name}</strong><small>{queued.folderName} · {queued.files.length} 份文件</small></span>
                      <button className="icon-button" type="button" aria-label={`移除${queued.name}`} title="移出待录入列表" onClick={() => setProjectQueue((current) => current.filter((projectItem) => projectItem.id !== queued.id))}><X aria-hidden="true" /></button>
                    </li>
                  ))}</ol>
                </section>
              ) : null}
              {formError ? <div className="form-error" role="alert">{formError}</div> : null}
            </>
          ) : (
            <>
              <div className="form-grid">
                <label className="field-label">资料类型<select value={form.evidence_type} onChange={(event) => update("evidence_type", event.target.value)}><option value="company">企业主体</option><option value="qualification">企业资质</option><option value="personnel">人员证书</option><option value="performance">历史业绩</option><option value="equipment">设备</option></select></label>
                <label className="field-label">状态<select value={form.status} onChange={(event) => update("status", event.target.value)}><option value="valid">有效</option><option value="needs_review">待审核</option><option value="pending">待补充</option><option value="expired">已过期</option></select></label>
              </div>
              <label className="field-label">资料名称<input value={form.name} onChange={(event) => update("name", event.target.value)} required /></label>
              <div className="form-grid">
                <label className="field-label">证书或项目编号<input value={form.reference_no} onChange={(event) => update("reference_no", event.target.value)} /></label>
                <label className="field-label">有效期<input type="date" value={form.valid_until} onChange={(event) => update("valid_until", event.target.value)} /></label>
              </div>
              <label className="field-label">文件位置<input value={form.source_file} onChange={(event) => update("source_file", event.target.value)} placeholder="例如：企业资料/资质证书.pdf" /></label>
              <label className="field-label">证明文件<input aria-label="证明文件" type="file" multiple onChange={(event) => setFiles(Array.from(event.target.files ?? []))} /></label>
              {files.length ? <div className="selected-evidence-files" aria-live="polite"><strong>已选择 {files.length} 份文件</strong><ul>{files.map((file) => <li key={fileIdentity(file)}><span>{file.name}</span><small>{formatFileSize(file.size)}</small></li>)}</ul></div> : null}
            </>
          )}
          <footer>
            <button className="button button--secondary" type="button" onClick={onClose}>取消</button>
            <button className="button button--primary" type="submit" disabled={busy || (isProject && !item && !projectQueue.length)}><ArchiveRestore aria-hidden="true" />{busy ? (isProject && !item ? `正在录入 ${projectQueue.length} 个项目` : isProject && files.length ? "正在上传并读取" : "正在保存") : isProject ? (!item ? `录入 ${projectQueue.length} 个项目` : (files.length ? "上传文件夹并开始读取" : "保存项目信息")) : "保存资料"}</button>
          </footer>
        </form>
      </section>
    </div>
  );
}

function fileRelativePath(file: File) {
  return file.webkitRelativePath || file.name;
}

function summarizeProjectFolder(files: File[]) {
  if (!files.length) return { folderName: "", subdirectoryCount: 0, error: "" };
  const paths = files.map((file) => fileRelativePath(file).replace(/\\/g, "/"));
  const parts = paths.map((path) => path.split("/").filter(Boolean));
  if (parts.some((pathParts) => pathParts.length < 2)) {
    return { folderName: "", subdirectoryCount: 0, error: "请选择完整项目文件夹" };
  }
  const roots = new Set(parts.map((pathParts) => pathParts[0]));
  if (roots.size !== 1) {
    return { folderName: "", subdirectoryCount: 0, error: "请选择同一个项目文件夹" };
  }
  const subdirectories = new Set<string>();
  parts.forEach((pathParts) => {
    for (let depth = 2; depth < pathParts.length; depth += 1) {
      subdirectories.add(pathParts.slice(1, depth).join("/"));
    }
  });
  return {
    folderName: parts[0][0],
    subdirectoryCount: subdirectories.size,
    error: "",
  };
}

function fileIdentity(file: File) {
  return `${fileRelativePath(file)}-${file.size}-${file.lastModified}`;
}

function formatFileSize(size: number) {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

const MAX_PROJECT_FILE_BYTES = 900 * 1024 * 1024;
const MAX_PROJECT_FOLDER_BYTES = 1024 * 1024 * 1024;
