import { render, screen, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { AppShell } from "../components/AppShell";

test("app shell uses the requested navigation order and full company brand", () => {
  render(
    <AppShell
      user={{ id: 1, username: "admin", full_name: "系统管理员", role: "admin" }}
      currentPage="dashboard"
      onNavigate={vi.fn()}
      onLogout={vi.fn()}
    >
      <div>页面内容</div>
    </AppShell>,
  );

  const primaryNavigation = screen.getByRole("navigation", { name: "主导航" });
  expect(within(primaryNavigation).getAllByRole("button").map((button) => button.textContent)).toEqual([
    "企业资料",
    "机会中心",
    "作业台",
    "Agent 运行",
    "审计记录",
  ]);

  const brands = screen.getAllByLabelText("中徽生态环境有限公司");
  expect(brands).toHaveLength(2);
  for (const brand of brands) {
    expect(within(brand).getByText("中徽").tagName).toBe("STRONG");
    expect(within(brand).getByText("生态环境有限公司").tagName).toBe("SPAN");
  }
});
