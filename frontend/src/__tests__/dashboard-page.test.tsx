import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import type { DashboardData } from "../types";


test("dashboard includes a clickable due-and-pending work bucket", async () => {
  let DashboardPage: typeof import("../pages/DashboardPage").DashboardPage;
  try {
    DashboardPage = (await import("../pages/DashboardPage")).DashboardPage;
  } catch (error) {
    expect.fail(`DashboardPage is not implemented: ${String(error)}`);
    return;
  }
  const pending = {
    id: 1,
    external_id: "HF-001",
    source_code: "manual",
    title: "合肥市道路绿化提升工程",
    region: "合肥市",
    category: "景观绿化工程",
    amount: 28_600_000,
    deadline: "2026-09-18T09:30:00+08:00",
    source_url: "",
    status: "material_confirmation",
    notice_version: 1,
    qualification: { overall: "insufficient_data", items: [] },
    financial: { recommendation: "needs_data", status: "insufficient_data" },
    review_issues: [],
    notice_files: [],
    intake_mode: "manual_due_diligence",
    current_version: null,
    final_approval: null,
    created_at: "2026-08-20T00:00:00Z",
    updated_at: "2026-08-20T00:00:00Z",
  };
  const maintenance = { ...pending, id: 2, title: "合肥市公园绿化养护项目", status: "won" };
  const data = {
    current_user: { id: 1, username: "neiqin", full_name: "周敏", role: "collector" },
    counts: {
      discovered: 12,
      followable: 4,
      pending: 1,
      processing: 3,
      submitted: 2,
      archived: 5,
      due_pending: 1,
      maintenance: 1,
    },
    work_buckets: {
      discovered: [],
      followable: [pending],
      pending: [pending],
      processing: [],
      submitted: [],
      archived: [],
      due_pending: [pending],
      maintenance: [maintenance],
    },
    recent_opportunities: [pending],
  } as unknown as DashboardData;
  const user = userEvent.setup();

  render(
    <DashboardPage
      data={data}
      onSelect={vi.fn()}
    />,
  );

  for (const label of ["发现机会", "可跟进项目", "待处理事项", "处理中", "已投项目", "临近截止与待办机会", "后期运维项目", "存档"]) {
    expect(screen.getByRole("button", { name: new RegExp(label) })).toBeVisible();
  }
  const cards = screen.getAllByRole("button", { name: /项，查看详情/ });
  expect(cards.map((card) => card.getAttribute("aria-label")?.split(" ")[0])).toEqual([
    "发现机会",
    "可跟进项目",
    "待处理事项",
    "处理中",
    "已投项目",
    "临近截止与待办机会",
    "后期运维项目",
    "存档",
  ]);
  expect(screen.queryByText("检索 Agent")).not.toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "临近截止与待办机会" })).not.toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: /临近截止与待办机会/ }));
  const dialog = screen.getByRole("dialog", { name: "临近截止与待办机会" });
  expect(dialog).toBeVisible();
  expect(within(dialog).getByText("合肥市道路绿化提升工程")).toBeVisible();
  await user.click(within(dialog).getByRole("button", { name: "关闭" }));

  await user.click(screen.getByRole("button", { name: /后期运维项目/ }));
  const maintenanceDialog = screen.getByRole("dialog", { name: "后期运维项目" });
  expect(within(maintenanceDialog).getByText("合肥市公园绿化养护项目")).toBeVisible();
});
