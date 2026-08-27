import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";


test("financial dialog exposes all assumptions and submits normalized values", async () => {
  const { ActionDialog } = await import("../components/ActionDialog");
  const onSubmit = vi.fn();
  const user = userEvent.setup();
  render(
    <ActionDialog
      actionKey="financial"
      versionId={null}
      amount={28_600_000}
      current={{
        inputs: {
          contract_revenue: 28_600_000,
          tax: 2_574_000,
          direct_cost: 17_000_000,
          management_cost: 1_500_000,
          bond_and_financing_cost: 450_000,
          risk_reserve: 700_000,
          bid_cost: 180_000,
          low_probability: 0.12,
          base_probability: 0.22,
          high_probability: 0.32,
          minimum_margin: 0.18,
        },
      }}
      onClose={vi.fn()}
      onSubmit={onSubmit}
      busy={false}
    />,
  );

  expect(screen.getByLabelText("合同收入（万元）")).toHaveValue(2860);
  expect(screen.getByLabelText("基准情景中标概率（%）")).toHaveValue(22);
  await user.click(screen.getByRole("button", { name: "重新计算" }));

  expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({
    contract_revenue: 28_600_000,
    direct_cost: 17_000_000,
    probabilities: { low: 0.12, base: 0.22, high: 0.32 },
    minimum_margin: 0.18,
  }));
});
