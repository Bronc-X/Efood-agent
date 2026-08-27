const steps = [
  { key: "discovered", label: "机会发现", statuses: ["discovered", "needs_data"] },
  { key: "ready_for_decision", label: "Gate 1 · 投标决策", statuses: ["ready_for_decision"] },
  { key: "material_confirmation", label: "Gate 2 · 材料确认", statuses: ["material_confirmation"] },
  { key: "drafting", label: "标书编制", statuses: ["drafting"] },
  { key: "ai_review", label: "AI 审查", statuses: ["ai_review", "revision_required"] },
  { key: "final_review", label: "Gate 3 · 最终审核", statuses: ["final_review"] },
  { key: "ready_to_upload", label: "人工上传", statuses: ["ready_to_upload", "submitted", "won", "lost"] },
];

export function WorkflowRail({ status, startAtMaterials = false }: { status: string; startAtMaterials?: boolean }) {
  const visibleSteps = startAtMaterials ? steps.slice(2) : steps;
  const currentIndex = Math.max(
    0,
    visibleSteps.findIndex((step) => step.statuses.includes(status)),
  );

  return (
    <ol className="workflow-rail" aria-label="投标工作流">
      {visibleSteps.map((step, index) => {
        const state = index < currentIndex ? "complete" : index === currentIndex ? "current" : "pending";
        return (
          <li key={step.key} className={`workflow-step workflow-step--${state}`}>
            <span className="workflow-step__marker" aria-hidden="true">
              {index + 1}
            </span>
            <span aria-current={state === "current" ? "step" : undefined}>
              {step.label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
