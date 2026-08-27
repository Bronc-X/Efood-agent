import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { ActionDialog } from "../components/ActionDialog";


test("qualification dialog submits one structured requirement per line", async () => {
  const user = userEvent.setup();
  const onSubmit = vi.fn();
  render(<ActionDialog actionKey="qualification" versionId={null} onClose={vi.fn()} onSubmit={onSubmit} busy={false} />);

  await user.type(screen.getByLabelText("硬性资格要求"), "市政公用工程施工总承包\n项目负责人业绩");
  await user.click(screen.getByRole("button", { name: "重新核验" }));

  expect(onSubmit).toHaveBeenCalledWith({
    requirements: [
      { name: "市政公用工程施工总承包", required: true },
      { name: "项目负责人业绩", required: true },
    ],
  });
});


test("result dialog captures actual cost revenue and payment cycle", async () => {
  const user = userEvent.setup();
  const onSubmit = vi.fn();
  render(<ActionDialog actionKey="result" versionId={null} onClose={vi.fn()} onSubmit={onSubmit} busy={false} />);

  await user.type(screen.getByLabelText("实际成本（万元）"), "2050");
  await user.type(screen.getByLabelText("实际收入（万元）"), "2860");
  await user.type(screen.getByLabelText("回款周期（天）"), "120");
  await user.click(screen.getByRole("button", { name: "保存结果" }));

  expect(onSubmit).toHaveBeenCalledWith({
    result: "won",
    actual_cost: 20_500_000,
    actual_revenue: 28_600_000,
    payment_days: 120,
  });
});
