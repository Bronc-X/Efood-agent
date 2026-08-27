import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";


test("decision dialog requires an explicit decision and reason", async () => {
  let ActionDialog: typeof import("../components/ActionDialog").ActionDialog;
  try {
    ActionDialog = (await import("../components/ActionDialog")).ActionDialog;
  } catch (error) {
    expect.fail(`ActionDialog is not implemented: ${String(error)}`);
    return;
  }
  const onSubmit = vi.fn();
  const user = userEvent.setup();
  render(
    <ActionDialog
      actionKey="decision"
      versionId={null}
      onClose={vi.fn()}
      onSubmit={onSubmit}
      busy={false}
    />,
  );

  await user.click(screen.getByRole("radio", { name: "批准投标" }));
  await user.type(screen.getByLabelText("审批意见"), "资质与财务测算均通过");
  await user.click(screen.getByRole("button", { name: "提交决策" }));

  expect(onSubmit).toHaveBeenCalledWith({
    approve: true,
    reason: "资质与财务测算均通过",
  });
});

