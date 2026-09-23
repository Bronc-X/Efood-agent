export const PROJECT_ARCHIVE_CATEGORIES = [
  { value: "won", label: "中标项目资料" },
  { value: "participated", label: "参标项目资料" },
  { value: "other", label: "其它项目资料" },
] as const;

export type ProjectArchiveCategory = typeof PROJECT_ARCHIVE_CATEGORIES[number]["value"];

export function normalizeProjectArchiveCategory(value: unknown): ProjectArchiveCategory {
  return value === "won" || value === "participated" ? value : "other";
}

export function projectArchiveCategoryLabel(value: unknown) {
  const normalized = normalizeProjectArchiveCategory(value);
  return PROJECT_ARCHIVE_CATEGORIES.find((category) => category.value === normalized)?.label ?? "其它项目资料";
}
