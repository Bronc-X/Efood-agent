import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { ScreeningReviewDialog } from "../components/ScreeningReviewDialog";


test("screening review no longer depends on a relevance conclusion", async () => {
  const user = userEvent.setup();
  const onSubmit = vi.fn();
  render(
    <ScreeningReviewDialog
      action="follow_up"
      onClose={vi.fn()}
      onSubmit={onSubmit}
      busy={false}
    />,
  );

  await user.click(screen.getByRole("button", { name: "确认继续跟进" }));
  expect(onSubmit).toHaveBeenCalledWith({ action: "follow_up", reason: "" });
});
