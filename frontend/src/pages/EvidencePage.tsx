import { useEffect, useState } from "react";
import { Download, FilePenLine, FileWarning, FolderOpen, FolderUp, Paperclip, Trash2, TriangleAlert, X } from "lucide-react";
import type { EvidenceAttachment, EvidenceItem, ProjectPackageDetails, ProjectPackageIngestion, Role } from "../types";


interface EvidencePageProps {
  evidence: EvidenceItem[];
  role: Role;
  onCreate: () => void;
  onEdit: (item: EvidenceItem) => void;
  onCreateProject?: () => void;
  onEditProject?: (item: EvidenceItem) => void;
  onDownload?: (item: EvidenceItem, attachment: EvidenceAttachment) => void;
  onDelete?: (item: EvidenceItem) => void;
  onDeleteAttachment?: (item: EvidenceItem, attachment: EvidenceAttachment) => void;
}

export function EvidencePage({ evidence, role, onCreate, onEdit, onCreateProject, onEditProject, onDownload, onDelete, onDeleteAttachment }: EvidencePageProps) {
  const canManage = role === "admin";
  const [openFolder, setOpenFolder] = useState<EvidenceItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<EvidenceItem | null>(null);
  const [deleteAttachmentTarget, setDeleteAttachmentTarget] = useState<{ item: EvidenceItem; attachment: EvidenceAttachment } | null>(null);
  const projectPackages = evidence.filter(isProjectPackage);
  const standardEvidence = evidence.filter((item) => !isProjectPackage(item));
  useEffect(() => {
    setOpenFolder((current) => current ? evidence.find((item) => item.id === current.id) ?? null : null);
  }, [evidence]);
  return (
    <main className="workspace-page">
      <header className="page-heading evidence-page-heading">
        <div><p className="page-kicker">EVIDENCE LIBRARY</p><h1>企业资料库</h1></div>
      </header>

      <section className="workspace-section">
        <div className="section-title-row section-title-row--action"><div><span>MASTER DATA</span><h2>资格与证明材料</h2></div><div className="section-title-row__aside"><p>{standardEvidence.length} 项资料</p>{canManage ? <button className="button button--secondary" type="button" onClick={onCreate}>新增资料</button> : null}</div></div>
        {standardEvidence.length ? (
          <div className="evidence-folder-grid">
            {standardEvidence.map((item) => (
              <EvidenceFolderCard
                key={item.id}
                item={item}
                canManage={canManage}
                onOpen={() => setOpenFolder(item)}
                onEdit={() => onEdit(item)}
                onSelectFileToDelete={() => setOpenFolder(item)}
              />
            ))}
          </div>
        ) : <div className="empty-state"><FileWarning aria-hidden="true" />尚未录入资格与证明材料</div>}
      </section>

      <section className="workspace-section project-package-section">
        <div className="section-title-row"><div><span>PROJECT ARCHIVE</span><h2>项目资料包</h2></div><p>{projectPackages.length} 个项目</p></div>
        {projectPackages.length ? (
          <div className="table-shell">
            <table className="project-package-register">
              <thead><tr><th>项目名称</th><th>类型 / 地区</th><th>建设单位</th><th>合同金额</th><th>完工日期</th><th>状态</th><th>项目文件</th>{canManage ? <th>操作</th> : null}</tr></thead>
              <tbody>{projectPackages.map((item) => {
                const project = item.metadata?.project ?? {};
                const attachments = evidenceAttachments(item);
                return (
                  <tr key={item.id}>
                    <td className="project-package-name"><strong>{item.name}</strong><small>{item.reference_no || "未设置项目编号"}</small></td>
                    <td><strong>{project.category || "景观绿化"}</strong><small className="table-secondary-line">{project.region || "地区待补充"}</small></td>
                    <td>{project.owner || "待补充"}</td>
                    <td className="tabular">{formatContractAmount(project.contract_amount)}</td>
                    <td className="tabular">{formatProjectDate(project.completion_date)}</td>
                    <td><span className={`status-text status-text--${item.status}`}>{evidenceStatus(item.status)}</span></td>
                    <td>
                      <ProjectFolderReadStatus ingestion={item.metadata?.ingestion} />
                      <ProjectAiSummary analysis={item.metadata?.ai_analysis} />
                      <EvidenceFiles item={item} attachments={attachments} onDownload={onDownload} showRelativePath />
                    </td>
                    {canManage ? <td><div className="table-row-actions"><button className="icon-button" type="button" aria-label={`编辑${item.name}`} title="编辑项目资料包" onClick={() => (onEditProject ?? onEdit)(item)}><FilePenLine aria-hidden="true" /></button><button className="project-delete-button" type="button" aria-label={`删除当前项目：${item.name}`} title="仅删除当前项目" onClick={() => setDeleteTarget(item)}><Trash2 aria-hidden="true" /><span>删除当前项目</span></button></div></td> : null}
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        ) : <div className="empty-state project-package-empty"><FolderUp aria-hidden="true" />尚未录入完整项目资料包</div>}
        {canManage && onCreateProject ? <div className="project-package-actions"><button className="button button--primary" type="button" onClick={onCreateProject}><FolderUp aria-hidden="true" />批量录入项目资料包</button></div> : null}
      </section>
      <section className="data-policy-band"><span>资料规则</span><p>项目资料包与企业资质必须完成正式归集和人工审核，Agent 才能引用；资料不足时不会推测或补写企业事实。</p></section>
      {openFolder ? (
        <div className="dialog-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && setOpenFolder(null)}>
          <section className="action-dialog evidence-folder-dialog" role="dialog" aria-modal="true" aria-labelledby="evidence-folder-title">
            <header>
              <div><span>资格与证明材料</span><h2 id="evidence-folder-title">{openFolder.name}</h2><p className="evidence-folder-dialog__subtitle">文件夹内的全部录入文件</p></div>
              <button className="icon-button" type="button" onClick={() => setOpenFolder(null)} aria-label="关闭"><X aria-hidden="true" /></button>
            </header>
            <div className="evidence-folder-dialog__meta">
              <span><small>资料类型</small><strong>{evidenceType(openFolder.type)}</strong></span>
              <span><small>证书/编号</small><strong>{openFolder.reference_no || "--"}</strong></span>
              <span><small>有效期</small><strong>{openFolder.valid_until ? new Date(openFolder.valid_until).toLocaleDateString("zh-CN") : "未设置"}</strong></span>
              <span><small>状态</small><strong>{evidenceStatus(openFolder.status)}</strong></span>
            </div>
            <div className="evidence-folder-dialog__files" role="region" aria-label="已录入文件">
              <div className="section-title-row"><div><span>FOLDER CONTENTS</span><h3>录入文件</h3></div><p>{evidenceAttachments(openFolder).length} 份</p></div>
              <EvidenceFiles
                item={openFolder}
                attachments={evidenceAttachments(openFolder)}
                onDownload={onDownload}
                onDelete={canManage ? (item, attachment) => setDeleteAttachmentTarget({ item, attachment }) : undefined}
                showRelativePath
              />
            </div>
          </section>
        </div>
      ) : null}
      {deleteAttachmentTarget ? (
        <div className="dialog-backdrop dialog-backdrop--nested" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && setDeleteAttachmentTarget(null)}>
          <section className="action-dialog delete-confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="delete-file-confirm-title">
            <header>
              <div><span>不可恢复操作</span><h2 id="delete-file-confirm-title">确认删除文件</h2></div>
              <button className="icon-button" type="button" onClick={() => setDeleteAttachmentTarget(null)} aria-label="关闭"><X aria-hidden="true" /></button>
            </header>
            <div className="delete-confirm-dialog__warning">
              <TriangleAlert aria-hidden="true" />
              <div><strong>{deleteAttachmentTarget.attachment.original_filename}</strong><p>仅删除当前选中的文件，当前资料名片及其他已录入文件不会受影响。删除后不可恢复。</p></div>
            </div>
            <footer>
              <button className="button button--secondary" type="button" onClick={() => setDeleteAttachmentTarget(null)}>暂不删除</button>
              <button className="button button--danger" type="button" onClick={() => { onDeleteAttachment?.(deleteAttachmentTarget.item, deleteAttachmentTarget.attachment); setDeleteAttachmentTarget(null); }}><Trash2 aria-hidden="true" />确认删除文件</button>
            </footer>
          </section>
        </div>
      ) : null}
      {deleteTarget ? (
        <div className="dialog-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && setDeleteTarget(null)}>
          <section className="action-dialog delete-confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="delete-confirm-title">
            <header>
              <div><span>不可恢复操作</span><h2 id="delete-confirm-title">{isProjectPackage(deleteTarget) ? "确认删除当前项目" : "确认删除资料"}</h2></div>
              <button className="icon-button" type="button" onClick={() => setDeleteTarget(null)} aria-label="关闭"><X aria-hidden="true" /></button>
            </header>
            <div className="delete-confirm-dialog__warning">
              <TriangleAlert aria-hidden="true" />
              <div><strong>{deleteTarget.name}</strong><p>{isProjectPackage(deleteTarget) ? `仅删除当前项目资料包及项目内的 ${evidenceAttachments(deleteTarget).length} 份附件，其他已录入项目不会受影响。删除后不可恢复。` : `将删除该项录入及其 ${evidenceAttachments(deleteTarget).length} 份附件，删除后不可恢复。`}</p></div>
            </div>
            <footer>
              <button className="button button--secondary" type="button" onClick={() => setDeleteTarget(null)}>暂不删除</button>
              <button className="button button--danger" type="button" onClick={() => { onDelete?.(deleteTarget); setDeleteTarget(null); }}><Trash2 aria-hidden="true" />{isProjectPackage(deleteTarget) ? "确认删除当前项目" : "确认删除"}</button>
            </footer>
          </section>
        </div>
      ) : null}
    </main>
  );
}

function EvidenceFolderCard({ item, canManage, onOpen, onEdit, onSelectFileToDelete }: { item: EvidenceItem; canManage: boolean; onOpen: () => void; onEdit: () => void; onSelectFileToDelete: () => void }) {
  const attachments = evidenceAttachments(item);
  return (
    <article className="evidence-folder-card">
      <button className="evidence-folder-card__open" type="button" onClick={onOpen} aria-label={`打开${item.name}文件夹`}>
        <FolderOpen aria-hidden="true" />
        <span className="evidence-folder-card__copy"><strong>{item.name}</strong><small>{evidenceType(item.type)} · {item.reference_no || "未设置编号"}</small></span>
        <span className="evidence-folder-card__count"><strong>{attachments.length}</strong><small>份文件</small></span>
      </button>
      <div className="evidence-folder-card__footer">
        <span className={`status-text status-text--${item.status}`}>{evidenceStatus(item.status)}</span>
        <span>{item.valid_until ? new Date(item.valid_until).toLocaleDateString("zh-CN") : "有效期未设置"}</span>
        {canManage ? <span className="evidence-folder-card__actions"><button className="icon-button" type="button" aria-label={`编辑${item.name}`} title="编辑资料" onClick={onEdit}><FilePenLine aria-hidden="true" /></button><button className="icon-button icon-button--danger" type="button" aria-label={`选择删除${item.name}中的文件`} title="选择要删除的文件" onClick={onSelectFileToDelete}><Trash2 aria-hidden="true" /></button></span> : null}
      </div>
    </article>
  );
}

function ProjectAiSummary({ analysis }: { analysis?: NonNullable<EvidenceItem["metadata"]>["ai_analysis"] }) {
  if (!analysis?.summary) return null;
  return <div className={`project-ai-summary ${analysis.status === "failed" ? "is-failed" : ""}`}><strong>AI 资料摘要</strong><p>{analysis.summary}</p>{analysis.missing_items?.length ? <small>待补：{analysis.missing_items.join("、")}</small> : null}</div>;
}

function EvidenceFiles({ item, attachments, onDownload, onDelete, showRelativePath = false }: { item: EvidenceItem; attachments: EvidenceAttachment[]; onDownload?: (item: EvidenceItem, attachment: EvidenceAttachment) => void; onDelete?: (item: EvidenceItem, attachment: EvidenceAttachment) => void; showRelativePath?: boolean }) {
  if (!attachments.length) return <div className="evidence-file-cell evidence-file-cell--empty"><span>{item.source_file || "待上传"}</span></div>;
  return (
    <div className="evidence-file-cell">
      <div className="evidence-file-count"><Paperclip aria-hidden="true" /><strong>{attachments.length} 份文件</strong></div>
      <ul className="evidence-attachment-list">
        {attachments.map((attachment) => {
          const label = showRelativePath ? attachment.relative_path || attachment.original_filename : attachment.original_filename;
          return (
            <li key={attachment.id}>
              <span title={label}>
                <strong>{label}</strong>
                <small>{[formatFileSize(attachment.size), parseStatusLabel(attachment.parse_status)].filter(Boolean).join(" · ")}</small>
                {attachment.parse_error ? <small className="file-parse-error">{attachment.parse_error}</small> : null}
              </span>
              {onDownload || onDelete ? <span className="evidence-attachment-actions">
                {onDownload ? <button className="icon-button" type="button" aria-label={`下载${label}`} title="下载文件" onClick={() => onDownload(item, attachment)}><Download aria-hidden="true" /></button> : null}
                {onDelete ? <button className="icon-button icon-button--danger" type="button" aria-label={`删除文件：${label}`} title="仅删除此文件" onClick={() => onDelete(item, attachment)}><Trash2 aria-hidden="true" /></button> : null}
              </span> : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function ProjectFolderReadStatus({ ingestion }: { ingestion?: ProjectPackageIngestion }) {
  if (!ingestion) return null;
  const labels: Record<string, string> = {
    queued: "Agent 正在等待读取",
    running: "Agent 正在读取整个文件夹",
    ready_for_review: "Agent 已读取整个文件夹",
    failed: "Agent 整包读取失败",
  };
  const status = ingestion.status ?? "queued";
  return (
    <div className={`project-folder-read-status project-folder-read-status--${status}`}>
      <FolderOpen aria-hidden="true" />
      <span>
        <strong>{ingestion.folder_name || "项目文件夹"}</strong>
        <small>{labels[status] ?? "等待 Agent 读取"}</small>
        {status === "ready_for_review" ? <small>{ingestion.indexed_file_count ?? 0} 份已索引，{ingestion.manual_review_file_count ?? 0} 份待人工处理</small> : null}
        {ingestion.error ? <small className="file-parse-error">{ingestion.error}</small> : null}
      </span>
    </div>
  );
}

function evidenceAttachments(item: EvidenceItem): EvidenceAttachment[] {
  if (item.metadata?.attachments?.length) return item.metadata.attachments;
  if (!item.metadata?.storage_key) return [];
  return [{
    id: "legacy",
    original_filename: item.metadata.original_filename || item.source_file || "资料文件",
    relative_path: item.metadata.relative_path,
    content_type: item.metadata.content_type,
    size: item.metadata.size || 0,
    sha256: item.metadata.sha256 || "",
    storage_key: item.metadata.storage_key,
  }];
}

function isProjectPackage(item: EvidenceItem) {
  return item.metadata?.record_kind === "project_package";
}

function formatContractAmount(amount: ProjectPackageDetails["contract_amount"]) {
  if (!amount) return "待补充";
  return `${new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 2 }).format(amount / 10_000)} 万元`;
}

function formatProjectDate(value: ProjectPackageDetails["completion_date"]) {
  if (!value) return "待补充";
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("zh-CN");
}

function formatFileSize(size: number) {
  if (!size) return "";
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function parseStatusLabel(status: EvidenceAttachment["parse_status"]) {
  const labels: Record<string, string> = {
    queued: "等待读取",
    indexed: "已索引",
    needs_ocr: "待 OCR",
    needs_conversion: "待格式转换",
    needs_review: "待人工检查",
    failed: "解析失败",
  };
  return labels[status ?? ""] ?? "";
}

function evidenceType(type: string) { return { company: "企业主体", qualification: "企业资质", personnel: "人员证书", performance: "历史业绩", equipment: "设备" }[type] ?? type; }
function evidenceStatus(status: string) { return { valid: "有效", pending: "待补充", needs_review: "待审核", expired: "已过期" }[status] ?? status; }
