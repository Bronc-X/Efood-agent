import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";


async function loadWorkflowRail() {
  try {
    return await import("../components/WorkflowRail");
  } catch (error) {
    expect.fail(`WorkflowRail is not implemented: ${String(error)}`);
  }
}


test("workflow rail marks the current step and keeps all three human gates visible", async () => {
  const module = await loadWorkflowRail();
  const WorkflowRail = module!.WorkflowRail;

  render(<WorkflowRail status="ai_review" />);

  expect(screen.getByText("Gate 1 · 投标决策")).toBeVisible();
  expect(screen.getByText("Gate 2 · 材料确认")).toBeVisible();
  expect(screen.getByText("Gate 3 · 最终审核")).toBeVisible();
  expect(screen.getByText("AI 审查")).toHaveAttribute("aria-current", "step");
});

