export const ENTERPRISE_EVIDENCE_CATEGORIES = [
  { value: "company", label: "企业基本信息" },
  { value: "qualification", label: "企业资质" },
  { value: "performance", label: "企业业绩" },
  { value: "honor", label: "企业荣誉" },
  { value: "personnel", label: "人员信息" },
  { value: "other", label: "其它信息" },
] as const;

export type EnterpriseEvidenceCategory = typeof ENTERPRISE_EVIDENCE_CATEGORIES[number]["value"];

export const STRUCTURED_ENTERPRISE_EVIDENCE_CATEGORIES = ["company", "performance", "honor", "personnel"] as const;

export type StructuredEnterpriseEvidenceCategory = typeof STRUCTURED_ENTERPRISE_EVIDENCE_CATEGORIES[number];

export function isStructuredEnterpriseEvidenceCategory(type: string): type is StructuredEnterpriseEvidenceCategory {
  return STRUCTURED_ENTERPRISE_EVIDENCE_CATEGORIES.some((category) => category === type);
}

export function normalizeEvidenceCategory(type: string): EnterpriseEvidenceCategory {
  if (type === "company" || type === "qualification" || type === "performance" || type === "honor" || type === "personnel") {
    return type;
  }
  return "other";
}

export function evidenceCategoryLabel(type: string) {
  const normalized = normalizeEvidenceCategory(type);
  return ENTERPRISE_EVIDENCE_CATEGORIES.find((category) => category.value === normalized)?.label ?? "其它信息";
}
