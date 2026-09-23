import { FormEvent, useState } from "react";
import { ArchiveRestore, ListPlus, Trash2, X } from "lucide-react";
import type { EvidenceItem } from "../types";
import { evidenceCategoryLabel, type StructuredEnterpriseEvidenceCategory } from "../lib/evidenceCategories";

export interface EnterpriseRecordSubmission {
  itemId?: number;
  payload: Record<string, unknown>;
  files: File[];
}

interface EnterpriseRecordDialogProps {
  category: StructuredEnterpriseEvidenceCategory;
  item: EvidenceItem | null;
  onClose: () => void;
  onSubmit: (entries: EnterpriseRecordSubmission[]) => void;
  busy: boolean;
}

type EnterpriseRecordRow = Record<EnterpriseRecordFieldKey, string> & { files: File[] };

type EnterpriseRecordFieldKey =
  | "serial_number"
  | "name"
  | "subject_code"
  | "registered_capital"
  | "registered_address"
  | "business_scope"
  | "contract_amount_wan"
  | "contract_signed_date"
  | "completion_date"
  | "project_manager"
  | "award_issuer"
  | "award_type"
  | "award_date"
  | "qualification_certificate"
  | "title_certificate";

interface EnterpriseRecordField {
  key: EnterpriseRecordFieldKey;
  label: string;
  type?: "text" | "number" | "date";
  min?: string;
  step?: string;
  required?: boolean;
}

const FIELD_CONFIG: Record<StructuredEnterpriseEvidenceCategory, EnterpriseRecordField[]> = {
  company: [
    { key: "subject_code", label: "主体代码" },
    { key: "name", label: "主体名称", required: true },
    { key: "registered_capital", label: "注册资本" },
    { key: "registered_address", label: "注册地址" },
    { key: "business_scope", label: "经营范围" },
  ],
  performance: [
    { key: "serial_number", label: "序号", type: "number", min: "1", required: true },
    { key: "name", label: "项目名称", required: true },
    { key: "contract_amount_wan", label: "合同金额（万元）", type: "number", min: "0", step: "0.01" },
    { key: "contract_signed_date", label: "合同签订时间", type: "date" },
    { key: "completion_date", label: "竣工验收时间", type: "date" },
    { key: "project_manager", label: "项目经理" },
  ],
  honor: [
    { key: "serial_number", label: "序号", type: "number", min: "1", required: true },
    { key: "name", label: "奖项荣誉名称", required: true },
    { key: "award_issuer", label: "颁发单位" },
    { key: "award_type", label: "奖励类型" },
    { key: "award_date", label: "颁发日期", type: "date" },
  ],
  personnel: [
    { key: "serial_number", label: "序号", type: "number", min: "1", required: true },
    { key: "name", label: "姓名", required: true },
    { key: "qualification_certificate", label: "资格证书" },
    { key: "title_certificate", label: "职称证书" },
  ],
};

const ENTRY_LABEL: Record<StructuredEnterpriseEvidenceCategory, string> = {
  company: "主体信息",
  performance: "企业业绩",
  honor: "企业荣誉",
  personnel: "人员信息",
};

export function EnterpriseRecordDialog({ category, item, onClose, onSubmit, busy }: EnterpriseRecordDialogProps) {
  const [rows, setRows] = useState<EnterpriseRecordRow[]>(() => [rowFromItem(category, item)]);
  const [formError, setFormError] = useState("");
  const categoryLabel = evidenceCategoryLabel(category);
  const fields = FIELD_CONFIG[category];

  function updateRow(index: number, key: EnterpriseRecordFieldKey, value: string) {
    setRows((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, [key]: value } : row));
  }

  function updateRowFiles(index: number, nextFiles: File[]) {
    setRows((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, files: nextFiles } : row));
  }

  function addRow() {
    setRows((current) => [...current, emptyRow(current.length + 1)]);
    setFormError("");
  }

  function removeRow(index: number) {
    setRows((current) => current
      .filter((_, rowIndex) => rowIndex !== index)
      .map((row, rowIndex) => ({ ...row, serial_number: String(rowIndex + 1) })));
    setFormError("");
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (rows.some((row) => !row.name.trim())) {
      setFormError(`请填写每一行的${primaryFieldLabel(category)}`);
      return;
    }
    onSubmit(rows.map((row, index) => ({
      itemId: item && index === 0 ? item.id : undefined,
      payload: buildPayload(category, row, index === 0 ? item : null),
      files: row.files,
    })));
  }

  return (
    <div className="dialog-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="action-dialog action-dialog--wide qualification-editor-dialog enterprise-record-editor-dialog" role="dialog" aria-modal="true" aria-labelledby="enterprise-record-dialog-title">
        <header>
          <div><span>ENTERPRISE REGISTER</span><h2 id="enterprise-record-dialog-title">{item ? `编辑${categoryLabel}` : `新增${categoryLabel}`}</h2></div>
          <button className="icon-button" type="button" onClick={onClose} aria-label="关闭"><X aria-hidden="true" /></button>
        </header>
        <form onSubmit={submit}>
          <p className="qualification-editor-intro">一条记录一行，可在本次编辑中连续新增多条{ENTRY_LABEL[category]}。</p>
          <div className="qualification-editor-table-wrap enterprise-record-editor-table-wrap">
            <table className="qualification-editor-table enterprise-record-editor-table">
              <thead><tr>{fields.map((field) => <th key={field.key}>{field.label}</th>)}<th>证明文件</th><th aria-label="操作" /></tr></thead>
              <tbody>{rows.map((row, index) => (
                <tr key={index}>
                  {fields.map((field) => (
                    <td key={field.key}>
                      <input
                        aria-label={`${ENTRY_LABEL[category]}${index + 1}${field.label}`}
                        type={field.type ?? "text"}
                        min={field.min}
                        step={field.step}
                        value={row[field.key]}
                        required={field.required}
                        onChange={(event) => updateRow(index, field.key, event.target.value)}
                      />
                    </td>
                  ))}
                  <td><input aria-label={`${ENTRY_LABEL[category]}${index + 1}证明文件`} type="file" multiple onChange={(event) => updateRowFiles(index, Array.from(event.target.files ?? []))} />{row.files.length ? <small>{row.files.length} 份上传后自动通过</small> : null}</td>
                  <td>{rows.length > 1 ? <button className="icon-button icon-button--danger" type="button" aria-label={`删除第${index + 1}条${ENTRY_LABEL[category]}`} title="删除此行" onClick={() => removeRow(index)}><Trash2 aria-hidden="true" /></button> : null}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <button className="button button--secondary qualification-add-row" type="button" onClick={addRow}><ListPlus aria-hidden="true" />新增一条{ENTRY_LABEL[category]}</button>
          {formError ? <div className="form-error" role="alert">{formError}</div> : null}
          <footer>
            <button className="button button--secondary" type="button" onClick={onClose}>取消</button>
            <button className="button button--primary" type="submit" disabled={busy}><ArchiveRestore aria-hidden="true" />{busy ? "正在保存" : `保存${categoryLabel}`}</button>
          </footer>
        </form>
      </section>
    </div>
  );
}

function emptyRow(serialNumber = 1): EnterpriseRecordRow {
  return {
    serial_number: String(serialNumber),
    name: "",
    subject_code: "",
    registered_capital: "",
    registered_address: "",
    business_scope: "",
    contract_amount_wan: "",
    contract_signed_date: "",
    completion_date: "",
    project_manager: "",
    award_issuer: "",
    award_type: "",
    award_date: "",
    qualification_certificate: "",
    title_certificate: "",
    files: [],
  };
}

function rowFromItem(category: StructuredEnterpriseEvidenceCategory, item: EvidenceItem | null): EnterpriseRecordRow {
  const row = emptyRow(serialNumberFromItem(category, item));
  if (!item) return row;
  const metadata = item.metadata ?? {};
  row.name = item.name;
  if (category === "company") {
    row.subject_code = stringValue(metadata.subject_code) || item.reference_no;
    row.registered_capital = stringValue(metadata.registered_capital);
    row.registered_address = stringValue(metadata.registered_address);
    row.business_scope = stringValue(metadata.business_scope);
  } else if (category === "performance") {
    row.contract_amount_wan = numericString(metadata.contract_amount_wan);
    row.contract_signed_date = stringValue(metadata.contract_signed_date);
    row.completion_date = stringValue(metadata.completion_date);
    row.project_manager = stringValue(metadata.project_manager);
  } else if (category === "honor") {
    row.award_issuer = stringValue(metadata.award_issuer);
    row.award_type = stringValue(metadata.award_type);
    row.award_date = stringValue(metadata.award_date);
  } else {
    row.qualification_certificate = stringValue(metadata.qualification_certificate) || item.reference_no;
    row.title_certificate = stringValue(metadata.title_certificate);
  }
  return row;
}

function buildPayload(category: StructuredEnterpriseEvidenceCategory, row: EnterpriseRecordRow, item: EvidenceItem | null) {
  const metadata = item?.metadata ?? {};
  const common = {
    evidence_type: category,
    name: row.name.trim(),
    reference_no: "",
    valid_until: null,
    status: item?.status ?? "needs_review",
    source_file: row.files.length ? row.files[row.files.length - 1].name : item?.source_file ?? "",
  };
  if (category === "company") {
    return {
      ...common,
      reference_no: row.subject_code.trim(),
      metadata: {
        ...metadata,
        subject_code: row.subject_code.trim(),
        registered_capital: row.registered_capital.trim(),
        registered_address: row.registered_address.trim(),
        business_scope: row.business_scope.trim(),
      },
    };
  }
  if (category === "performance") {
    return {
      ...common,
      metadata: {
        ...metadata,
        performance_serial_number: positiveNumber(row.serial_number),
        contract_amount_wan: optionalNumber(row.contract_amount_wan),
        contract_signed_date: row.contract_signed_date || null,
        completion_date: row.completion_date || null,
        project_manager: row.project_manager.trim(),
      },
    };
  }
  if (category === "honor") {
    return {
      ...common,
      metadata: {
        ...metadata,
        honor_serial_number: positiveNumber(row.serial_number),
        award_issuer: row.award_issuer.trim(),
        award_type: row.award_type.trim(),
        award_date: row.award_date || null,
      },
    };
  }
  return {
    ...common,
    reference_no: row.qualification_certificate.trim(),
    metadata: {
      ...metadata,
      personnel_serial_number: positiveNumber(row.serial_number),
      qualification_certificate: row.qualification_certificate.trim(),
      title_certificate: row.title_certificate.trim(),
    },
  };
}

function serialNumberFromItem(category: StructuredEnterpriseEvidenceCategory, item: EvidenceItem | null) {
  if (!item) return 1;
  const key = category === "performance" ? "performance_serial_number" : category === "honor" ? "honor_serial_number" : "personnel_serial_number";
  const value = item.metadata?.[key];
  return typeof value === "number" && value > 0 ? value : 1;
}

function primaryFieldLabel(category: StructuredEnterpriseEvidenceCategory) {
  return category === "company" ? "主体名称" : category === "performance" ? "项目名称" : category === "honor" ? "奖项荣誉名称" : "姓名";
}

function stringValue(value: unknown) {
  return typeof value === "string" ? value : "";
}

function numericString(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? String(value) : stringValue(value);
}

function optionalNumber(value: string) {
  return value.trim() ? Number(value) : null;
}

function positiveNumber(value: string) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}
