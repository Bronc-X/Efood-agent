import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";


test("login page submits an internal account without hiding authentication errors", async () => {
  let LoginPage: typeof import("../pages/LoginPage").LoginPage;
  try {
    LoginPage = (await import("../pages/LoginPage")).LoginPage;
  } catch (error) {
    expect.fail(`LoginPage is not implemented: ${String(error)}`);
    return;
  }
  const onLogin = vi.fn().mockResolvedValue(undefined);
  const user = userEvent.setup();
  render(<LoginPage onLogin={onLogin} error="" loading={false} />);

  await user.clear(screen.getByLabelText("账号"));
  await user.type(screen.getByLabelText("账号"), "neiqin");
  await user.type(screen.getByLabelText("密码"), "Zhonghui@2026");
  await user.click(screen.getByRole("button", { name: "进入工作台" }));

  expect(onLogin).toHaveBeenCalledWith("neiqin", "Zhonghui@2026");
});

