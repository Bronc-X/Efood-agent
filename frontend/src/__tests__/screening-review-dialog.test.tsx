import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { ScreeningReviewDialog } from "../components/ScreeningReviewDialog";


test("screening review requires a reason for uncertain or contrary conclusions", async () => {
  const user = userEvent.setup();
  const onSubmit = vi.fn();
  render(
    <ScreeningReviewDialog
      action="follow_up"
      relevanceVerdict="uncertain"
      onClose={vi.fn()}
      onSubmit={onSubmit}
      busy={false}
    />,
  );

  await user.click(screen.getByRole("button", { name: "确认继续跟进" }));
  expect(screen.getByRole("alert")).toHaveTextContent("请填写审阅理由");
  expect(onSubmit).not.toHaveBeenCalled();

  await user.type(screen.getByLabelText("审阅理由"), "现场范围包含景观绿化，继续补证");
  await user.click(screen.getByRole("button", { name: "确认继续跟进" }));
  expect(onSubmit).toHaveBeenCalledWith({ action: "follow_up", reason: "现场范围包含景观绿化，继续补证" });
});
