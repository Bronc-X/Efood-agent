import { useEffect, useState } from "react";
import { Award, BadgeCheck, BriefcaseBusiness, Building2, Download, FilePenLine, FileQuestion, FileWarning, FolderOpen, FolderUp, ListPlus, Paperclip, Trash2, TriangleAlert, Users, X } from "lucide-react";
import type { EvidenceAttachment, EvidenceItem, ProjectPackageDetails, ProjectPackageIngestion, Role } from "../types";
import { ENTERPRISE_EVIDENCE_CATEGORIES, evidenceCategoryLabel, isStructuredEnterpriseEvidenceCategory, normalizeEvidenceCategory, type EnterpriseEvidenceCategory, type StructuredEnterpriseEvidenceCategory } from "../lib/evidenceCategories";
import { PROJECT_ARCHIVE_CATEGORIES, normalizeProjectArchiveCategory, projectArchiveCategoryLabel, type ProjectArchiveCategory } from "../lib/projectArchiveCategories";


interface EvidencePageProps {
  evidence: EvidenceItem[];
  role: Role;
  onCreate: () => void;
  onEdit: (item: EvidenceItem) => void;
  onCreateStructured?: (category: StructuredEnterpriseEvidenceCategory) => void;
  onEditStructured?: (category: StructuredEnterpriseEvidenceCategory, item: EvidenceItem) => void;
  onCreateQualification?: () => void;
  onEditQualification?: (item: EvidenceItem) => void;
  onCreateProject?: (category: ProjectArchiveCategory) => void;
  onEditProject?: (item: EvidenceItem) => void;
  onDownload?: (item: EvidenceItem, attachment: EvidenceAttachment) => void;
  onDelete?: (item: EvidenceItem) => void;
  onDeleteAttachment?: (item: EvidenceItem, attachment: EvidenceAttachment) => void;
}

export function EvidencePage({ evidence, role, onCreate, onEdit, onCreateStructured, onEditStructured, onCreateQualification, onEditQualification, onCreateProject, onEditProject, onDownload, onDelete, onDeleteAttachment }: EvidencePageProps) {
  const canManage = role === "admin";
  const [openFolder, setOpenFolder] = useState<EvidenceItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<EvidenceItem | null>(null);
  const [deleteAttachmentTarget, setDeleteAttachmentTarget] = useState<{ item: EvidenceItem; attachment: EvidenceAttachment } | null>(null);
  const projectPackages = evidence.filter(isProjectPackage);
  const standardEvidence = evidence.filter((item) => !isProjectPackage(item));
  const [activeCategory, setActiveCategory] = useState<EnterpriseEvidenceCategory>(() => {
    const firstCategoryWithData = ENTERPRISE_EVIDENCE_CATEGORIES.find((category) =>
      standardEvidence.some((item) => normalizeEvidenceCategory(item.type) === category.value),
    );
    return firstCategoryWithData?.value ?? "company";
  });
  const activeCategoryLabel = evidenceCategoryLabel(activeCategory);
  const activeEvidence = standardEvidence.filter((item) => normalizeEvidenceCategory(item.type) === activeCategory);
  const [activeProjectArchiveCategory, setActiveProjectArchiveCategory] = useState<ProjectArchiveCategory>(() => firstProjectArchiveCategory(projectPackages));
  const activeProjectPackages = projectPackages.filter((item) => projectArchiveCategory(item) === activeProjectArchiveCategory);
  const activeProjectArchiveLabel = projectArchiveCategoryLabel(activeProjectArchiveCategory);
  useEffect(() => {
    setOpenFolder((current) => current ? evidence.find((item) => item.id === current.id) ?? null : null);
  }, [evidence]);
  useEffect(() => {
    setActiveProjectArchiveCategory((current) => projectPackages.some((item) => projectArchiveCategory(item) === current) ? current : firstProjectArchiveCategory(projectPackages));
  }, [evidence]);
  useEffect(() => {
    setActiveCategory((current) => {
      if (standardEvidence.some((item) => normalizeEvidenceCategory(item.type) === current)) return current;
      return ENTERPRISE_EVIDENCE_CATEGORIES.find((category) => standardEvidence.some((item) => normalizeEvidenceCategory(item.type) === category.value))?.value ?? "company";
    });
  }, [evidence]);
  return (
    <main className="workspace-page">
      <header className="page-heading evidence-page-heading">
        <div><p className="page-kicker">EVIDENCE LIBRARY</p><h1>企业资料库</h1></div>
      </header>

      <section className="workspace-section">
        <div className="section-title-row section-title-row--action"><div><span>ENTERPRISE ARCHIVE</span><h2>企业资料</h2></div><div className="section-title-row__aside"><p>{standardEvidence.length} 项资料</p></div></div>
        <div className="evidence-category-tabs" role="tablist" aria-label="企业资料分类">
          {ENTERPRISE_EVIDENCE_CATEGORIES.map((category) => {
            const Icon = evidenceCategoryIcon(category.value);
            const count = standardEvidence.filter((item) => normalizeEvidenceCategory(item.type) === category.value).length;
            return (
              <button
                key={category.value}
                className={`evidence-category-tab${activeCategory === category.value ? " is-active" : ""}`}
                type="button"
                role="tab"
                aria-selected={activeCategory === category.value}
                aria-controls="enterprise-evidence-panel"
                onClick={() => setActiveCategory(category.value)}
              >
                <Icon aria-hidden="true" />
                <span>{category.label}</span>
                <strong>{count}</strong>
              </button>
            );
          })}
        </div>
        <div id="enterprise-evidence-panel" className="evidence-category-panel" role="tabpanel" aria-label={activeCategoryLabel}>
          <div className="evidence-category-panel__heading"><h3>{activeCategoryLabel}</h3><p>{activeEvidence.length} 项资料</p></div>
        {activeCategory === "qualification" ? (
          <QualificationRegister
            items={activeEvidence}
            canManage={canManage}
            onCreate={onCreateQualification ?? onCreate}
            onOpen={(item) => setOpenFolder(item)}
            onEdit={onEditQualification ?? onEdit}
            onSelectFileToDelete={(item) => setOpenFolder(item)}
          />
        ) : isStructuredEnterpriseEvidenceCategory(activeCategory) ? (
          <EnterpriseStructuredRegister
            category={activeCategory}
            items={activeEvidence}
            canManage={canManage}
            onCreate={() => onCreateStructured ? onCreateStructured(activeCategory) : onCreate()}
            onOpen={(item) => setOpenFolder(item)}
            onEdit={(item) => onEditStructured ? onEditStructured(activeCategory, item) : onEdit(item)}
          />
        ) : activeEvidence.length ? (
          <>
            <div className="evidence-folder-grid">
              {activeEvidence.map((item) => (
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
            {canManage ? <div className="qualification-register__footer"><button className="button button--secondary" type="button" onClick={onCreate}><ListPlus aria-hidden="true" />新增其它信息</button></div> : null}
          </>
        ) : <div className="empty-state qualification-register-empty"><FileWarning aria-hidden="true" /><span>尚未录入{activeCategoryLabel}</span>{canManage ? <button className="button button--secondary" type="button" onClick={onCreate}>新增其它信息</button> : null}</div>}
        </div>
      </section>

      <section className="workspace-section project-package-section">
        <div className="section-title-row"><div><span>PROJECT ARCHIVE</span><h2>项目资料包</h2></div><p>{projectPackages.length} 个项目</p></div>
        <div className="project-archive-tabs" role="tablist" aria-label="项目资料分类">
          {PROJECT_ARCHIVE_CATEGORIES.map((category) => {
            const count = projectPackages.filter((item) => projectArchiveCategory(item) === category.value).length;
            const Icon = projectArchiveIcon(category.value);
            return (
              <button
                key={category.value}
                className={`project-archive-tab${activeProjectArchiveCategory === category.value ? " is-active" : ""}`}
                type="button"
                role="tab"
                aria-selected={activeProjectArchiveCategory === category.value}
                aria-controls="project-archive-panel"
                onClick={() => setActiveProjectArchiveCategory(category.value)}
              >
                <Icon aria-hidden="true" />
                <span>{category.label}</span>
                <strong>{count}</strong>
              </button>
            );
          })}
        </div>
        <div id="project-archive-panel" className="project-archive-panel" role="tabpanel" aria-label={activeProjectArchiveLabel}>
          <div className="project-archive-panel__heading"><div><h3>{activeProjectArchiveLabel}</h3><p>{activeProjectPackages.length} 个项目资料包</p></div>{canManage && onCreateProject ? <button className="button button--primary" type="button" onClick={() => onCreateProject(activeProjectArchiveCategory)}><FolderUp aria-hidden="true" />导入{activeProjectArchiveLabel}</button> : null}</div>
        {activeProjectPackages.length ? (
          <div className="table-shell">
            <table className="project-package-register">
              <thead><tr><th>项目名称</th><th>类型 / 地区</th><th>建设单位</th><th>合同金额</th><th>完工日期</th><th>状态</th><th>项目文件</th>{canManage ? <th>操作</th> : null}</tr></thead>
              <tbody>{activeProjectPackages.map((item) => {
                const project = item.metadata?.project ?? {};
                const attachments = evidenceAttachments(item);
                return (
                  <tr key={item.id}>
                    <td className="project-package-name"><strong>{item.name}</strong><small>{item.reference_no || "未设置项目编号"}</small></td>
                    <td><strong>{project.category || "景观绿化"}</strong><small className="table-secondary-line">{project.region || "地区待补充"}</small></td>
                    <td>{project.owner || "待补充"}</td>
                    <td className="tabular">{formatContractAmount(project.contract_amount)}</td>
                    <td className="tabular">{formatProjectDate(project.completion_date)}</td>
                    <td><span className={`status-text status-text--${item.status}`}>{evidenceDisplayStatus(item)}</span></td>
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
        ) : <div className="empty-state project-package-empty"><FolderUp aria-hidden="true" />尚未导入{activeProjectArchiveLabel}</div>}
        </div>
      </section>
      <section className="data-policy-band"><span>资料规则</span><p>项目资料包与企业资料人工上传成功后自动通过，无需审核，并可由 Agent 引用；文件读取或格式转换异常只影响全文检索，不撤销通过状态。</p></section>
      {openFolder ? (
        <div className="dialog-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && setOpenFolder(null)}>
          <section className="action-dialog evidence-folder-dialog" role="dialog" aria-modal="true" aria-labelledby="evidence-folder-title">
            <header>
              <div><span>{evidenceCategoryLabel(openFolder.type)}</span><h2 id="evidence-folder-title">{openFolder.name}</h2><p className="evidence-folder-dialog__subtitle">文件夹内的全部录入文件</p></div>
              <button className="icon-button" type="button" onClick={() => setOpenFolder(null)} aria-label="关闭"><X aria-hidden="true" /></button>
            </header>
            <div className="evidence-folder-dialog__meta">
              <span><small>资料类型</small><strong>{evidenceCategoryLabel(openFolder.type)}</strong></span>
              <span><small>证书/编号</small><strong>{openFolder.reference_no || "--"}</strong></span>
              <span><small>有效期</small><strong>{openFolder.valid_until ? new Date(openFolder.valid_until).toLocaleDateString("zh-CN") : "未设置"}</strong></span>
              <span><small>状态</small><strong>{evidenceDisplayStatus(openFolder)}</strong></span>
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

function QualificationRegister({ items, canManage, onCreate, onOpen, onEdit, onSelectFileToDelete }: { items: EvidenceItem[]; canManage: boolean; onCreate: () => void; onOpen: (item: EvidenceItem) => void; onEdit: (item: EvidenceItem) => void; onSelectFileToDelete: (item: EvidenceItem) => void }) {
  if (!items.length) {
    return <div className="empty-state qualification-register-empty"><BadgeCheck aria-hidden="true" /><span>尚未录入企业资质</span>{canManage ? <button className="button button--secondary" type="button" onClick={onCreate}>新增企业资质</button> : null}</div>;
  }
  return (
    <div className="table-shell qualification-register-shell">
      <table className="qualification-register">
        <thead><tr><th>序号</th><th>资质名称</th><th>证书编号</th><th>资质证书有效期</th><th>状态</th><th>证明文件</th>{canManage ? <th aria-label="操作" /> : null}</tr></thead>
        <tbody>{items.map((item, index) => {
          const attachments = evidenceAttachments(item);
          return (
            <tr key={item.id}>
              <td className="tabular">{qualificationSerialNumber(item, index)}</td>
              <td><button className="qualification-register__name" type="button" onClick={() => onOpen(item)} aria-label={`打开${item.name}文件夹`}><strong>{item.name}</strong></button></td>
              <td className="tabular">{item.reference_no || "--"}</td>
              <td className="tabular">{item.valid_until ? new Date(item.valid_until).toLocaleDateString("zh-CN") : "未设置"}</td>
              <td><span className={`status-text status-text--${item.status}`}>{evidenceDisplayStatus(item)}</span></td>
              <td><button className="qualification-register__files" type="button" onClick={() => onOpen(item)} aria-label={`查看${item.name}证明文件`}>{attachments.length ? <><strong>{attachments.length}</strong><small>份文件</small></> : "待上传"}</button></td>
              {canManage ? <td><div className="table-row-actions"><button className="icon-button" type="button" aria-label={`编辑${item.name}`} title="编辑资质" onClick={() => onEdit(item)}><FilePenLine aria-hidden="true" /></button><button className="icon-button icon-button--danger" type="button" aria-label={`选择删除${item.name}中的文件`} title="选择要删除的文件" onClick={() => onSelectFileToDelete(item)}><Trash2 aria-hidden="true" /></button></div></td> : null}
            </tr>
          );
        })}</tbody>
      </table>
      {canManage ? <div className="qualification-register__footer"><button className="button button--secondary" type="button" onClick={onCreate}><ListPlus aria-hidden="true" />新增企业资质</button></div> : null}
    </div>
  );
}

function EnterpriseStructuredRegister({ category, items, canManage, onCreate, onOpen, onEdit }: { category: StructuredEnterpriseEvidenceCategory; items: EvidenceItem[]; canManage: boolean; onCreate: () => void; onOpen: (item: EvidenceItem) => void; onEdit: (item: EvidenceItem) => void }) {
  const categoryLabel = evidenceCategoryLabel(category);
  const columns = structuredRegisterColumns(category);
  const Icon = evidenceCategoryIcon(category);
  if (!items.length) {
    return <div className="empty-state qualification-register-empty"><Icon aria-hidden="true" /><span>尚未录入{categoryLabel}</span>{canManage ? <button className="button button--secondary" type="button" onClick={onCreate}>新增{categoryLabel}</button> : null}</div>;
  }
  return (
    <div className="table-shell qualification-register-shell enterprise-structured-register-shell">
      <table className="qualification-register enterprise-structured-register">
        <thead><tr>{columns.map((column) => <th key={column.label}>{column.label}</th>)}<th>资料状态</th>{canManage ? <th aria-label="操作" /> : null}</tr></thead>
        <tbody>{items.map((item, index) => (
          <tr key={item.id}>
            {columns.map((column, columnIndex) => (
              <td key={column.label} className={column.tabular ? "tabular" : undefined}>
                {columnIndex === 1 ? <button className="qualification-register__name" type="button" onClick={() => onOpen(item)} aria-label={`打开${item.name}文件夹`}><strong>{column.value(item, index)}</strong></button> : column.value(item, index)}
              </td>
            ))}
            <td><span className={`status-text status-text--${item.status}`}>{evidenceDisplayStatus(item)}</span></td>
            {canManage ? <td><div className="table-row-actions"><button className="icon-button" type="button" aria-label={`编辑${item.name}`} title={`编辑${categoryLabel}`} onClick={() => onEdit(item)}><FilePenLine aria-hidden="true" /></button><button className="icon-button" type="button" aria-label={`查看${item.name}资料文件`} title="查看资料文件" onClick={() => onOpen(item)}><FolderOpen aria-hidden="true" /></button></div></td> : null}
          </tr>
        ))}</tbody>
      </table>
      {canManage ? <div className="qualification-register__footer"><button className="button button--secondary" type="button" onClick={onCreate}><ListPlus aria-hidden="true" />新增{categoryLabel}</button></div> : null}
    </div>
  );
}

interface StructuredRegisterColumn {
  label: string;
  value: (item: EvidenceItem, index: number) => string | number;
  tabular?: boolean;
}

function structuredRegisterColumns(category: StructuredEnterpriseEvidenceCategory): StructuredRegisterColumn[] {
  if (category === "company") {
    return [
      { label: "主体代码", value: (item) => metadataText(item, "subject_code") || item.reference_no || "--", tabular: true },
      { label: "主体名称", value: (item) => item.name },
      { label: "注册资本", value: (item) => metadataText(item, "registered_capital") || "--" },
      { label: "注册地址", value: (item) => metadataText(item, "registered_address") || "--" },
      { label: "经营范围", value: (item) => metadataText(item, "business_scope") || "--" },
    ];
  }
  if (category === "performance") {
    return [
      { label: "序号", value: (item, index) => structuredSerialNumber(item, "performance_serial_number", index), tabular: true },
      { label: "项目名称", value: (item) => item.name },
      { label: "合同金额（万元）", value: (item) => formatWanAmount(item.metadata?.contract_amount_wan), tabular: true },
      { label: "合同签订时间", value: (item) => formatMetadataDate(item, "contract_signed_date"), tabular: true },
      { label: "竣工验收时间", value: (item) => formatMetadataDate(item, "completion_date"), tabular: true },
      { label: "项目经理", value: (item) => metadataText(item, "project_manager") || "--" },
    ];
  }
  if (category === "honor") {
    return [
      { label: "序号", value: (item, index) => structuredSerialNumber(item, "honor_serial_number", index), tabular: true },
      { label: "奖项荣誉名称", value: (item) => item.name },
      { label: "颁发单位", value: (item) => metadataText(item, "award_issuer") || "--" },
      { label: "奖励类型", value: (item) => metadataText(item, "award_type") || "--" },
      { label: "颁发日期", value: (item) => formatMetadataDate(item, "award_date"), tabular: true },
    ];
  }
  return [
    { label: "序号", value: (item, index) => structuredSerialNumber(item, "personnel_serial_number", index), tabular: true },
    { label: "姓名", value: (item) => item.name },
    { label: "资格证书", value: (item) => metadataText(item, "qualification_certificate") || item.reference_no || "--" },
    { label: "职称证书", value: (item) => metadataText(item, "title_certificate") || "--" },
  ];
}

function metadataText(item: EvidenceItem, key: string) {
  const value = item.metadata?.[key];
  return typeof value === "string" ? value : "";
}

function structuredSerialNumber(item: EvidenceItem, key: string, index: number) {
  const value = item.metadata?.[key];
  return typeof value === "number" && value > 0 ? value : index + 1;
}

function formatWanAmount(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? `${value.toLocaleString("zh-CN", { maximumFractionDigits: 2 })} 万元` : "--";
}

function formatMetadataDate(item: EvidenceItem, key: string) {
  const value = metadataText(item, key);
  if (!value) return "未设置";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleDateString("zh-CN");
}

function EvidenceFolderCard({ item, canManage, onOpen, onEdit, onSelectFileToDelete }: { item: EvidenceItem; canManage: boolean; onOpen: () => void; onEdit: () => void; onSelectFileToDelete: () => void }) {
  const attachments = evidenceAttachments(item);
  return (
    <article className="evidence-folder-card">
      <button className="evidence-folder-card__open" type="button" onClick={onOpen} aria-label={`打开${item.name}文件夹`}>
        <FolderOpen aria-hidden="true" />
        <span className="evidence-folder-card__copy"><strong>{item.name}</strong><small>{evidenceCategoryLabel(item.type)} · {item.reference_no || "未设置编号"}</small></span>
        <span className="evidence-folder-card__count"><strong>{attachments.length}</strong><small>份文件</small></span>
      </button>
      <div className="evidence-folder-card__footer">
        <span className={`status-text status-text--${item.status}`}>{evidenceDisplayStatus(item)}</span>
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
                <small>{[formatFileSize(attachment.size), parseStatusLabel(attachment.parse_status), referenceStatusLabel(attachment.reference_status)].filter(Boolean).join(" · ")}</small>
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
    queued: "资料已通过，等待 Agent 读取",
    processing: "资料已通过，Agent 正在读取",
    ready: "资料已通过，可全文检索",
    ready_with_warnings: "资料已通过，部分文件待转换",
    failed: "资料已通过，自动索引失败",
  };
  const status = ingestion.status ?? "queued";
  return (
    <div className={`project-folder-read-status project-folder-read-status--${status}`}>
      <FolderOpen aria-hidden="true" />
      <span>
        <strong>{ingestion.folder_name || "项目文件夹"}</strong>
        <small>{labels[status] ?? "等待 Agent 读取"}</small>
        {status === "ready" || status === "ready_with_warnings" ? <small>{ingestion.indexed_file_count ?? 0} 份可检索，{ingestion.manual_review_file_count ?? ingestion.unreadable_file_count ?? 0} 份待转换</small> : null}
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

function projectArchiveCategory(item: EvidenceItem) {
  return normalizeProjectArchiveCategory(item.metadata?.project?.archive_category);
}

function firstProjectArchiveCategory(items: EvidenceItem[]): ProjectArchiveCategory {
  return PROJECT_ARCHIVE_CATEGORIES.find((category) => items.some((item) => projectArchiveCategory(item) === category.value))?.value ?? "won";
}

function projectArchiveIcon(category: ProjectArchiveCategory) {
  return {
    won: Award,
    participated: BriefcaseBusiness,
    other: FolderOpen,
  }[category];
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

function evidenceCategoryIcon(category: EnterpriseEvidenceCategory) {
  return {
    company: Building2,
    qualification: BadgeCheck,
    performance: BriefcaseBusiness,
    honor: Award,
    personnel: Users,
    other: FileQuestion,
  }[category];
}

function referenceStatusLabel(status: EvidenceAttachment["reference_status"]) {
  if (!status) return "";
  return { uploaded: "已自动通过", indexed: "已自动通过，可检索" }[status];
}
function qualificationSerialNumber(item: EvidenceItem, index: number) {
  const serial = item.metadata?.qualification_serial_number;
  return typeof serial === "number" && serial > 0 ? serial : index + 1;
}
function evidenceStatus(status: string) { return { valid: "有效", pending: "待补充", needs_review: "待审核", expired: "已过期" }[status] ?? status; }
function evidenceDisplayStatus(item: EvidenceItem) {
  if (item.metadata?.auto_approval?.status === "approved") return "已自动通过";
  if (item.status === "needs_review") return "待上传";
  return evidenceStatus(item.status);
}
