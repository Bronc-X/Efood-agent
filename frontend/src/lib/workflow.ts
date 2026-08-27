import type { Role } from "../types";

export interface WorkflowAction {
  key: string;
  label: string;
}

export function getPrimaryAction(
  status: string,
  role: Role,
): WorkflowAction | null {
  const effectiveRoles: Role[] = role === "admin" ? ["collector", "manager", "writer"] : [role];
  const actionMap: Record<
    string,
    { roles: Role[]; action: WorkflowAction }
  > = {
    discovered: {
      roles: ["collector"],
      action: { key: "confirm", label: "确认机会包" },
    },
    needs_data: {
      roles: ["collector"],
      action: { key: "confirm", label: "补齐并确认" },
    },
    ready_for_decision: {
      roles: ["manager"],
      action: { key: "decision", label: "进行投标决策" },
    },
    material_confirmation: {
      roles: ["writer"],
      action: { key: "materials", label: "确认材料与目录" },
    },
    drafting: {
      roles: ["writer"],
      action: { key: "draft", label: "生成标书初稿" },
    },
    ai_review: {
      roles: ["writer"],
      action: { key: "review", label: "执行 AI 审查" },
    },
    revision_required: {
      roles: ["writer"],
      action: { key: "revise", label: "提交修改版本" },
    },
    final_review: {
      roles: ["manager"],
      action: { key: "final", label: "进行最终审核" },
    },
    ready_to_upload: {
      roles: ["writer"],
      action: { key: "upload", label: "确认人工上传" },
    },
    submitted: {
      roles: ["writer", "manager"],
      action: { key: "result", label: "登记投标结果" },
    },
  };
  const configured = actionMap[status];
  if (!configured || !effectiveRoles.some((item) => configured.roles.includes(item))) {
    return null;
  }
  return configured.action;
}
