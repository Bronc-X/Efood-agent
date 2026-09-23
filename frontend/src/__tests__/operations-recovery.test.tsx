import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { OperationsPage } from "../pages/OperationsPage";

afterEach(cleanup);


test("agent operations exposes failed-task recovery and discovered candidates", () => {
  render(
    <OperationsPage
      sources={[]}
      role="collector"
      onRun={vi.fn()}
      onResume={vi.fn()}
      running={false}
      runs={[{
        id: "run-1",
        agent_type: "source_scan",
        status: "failed",
        completed_steps: ["fetch"],
        next_step: "parse:hefei",
        attempt: 1,
        error: "页面解析失败",
        result: {
          candidates: [{
            source_code: "hefei",
            external_id: "hefei-1",
            title: "合肥市道路绿化提升工程",
            amount: 28_600_000,
            url: "https://example.invalid/notice/1",
            state: "new",
          }],
        },
        payload: { target_date: "2026-08-24" },
        created_at: "2026-08-20T00:00:00Z",
        updated_at: "2026-08-20T00:00:00Z",
      }]}
    />,
  );

  expect(screen.getByText("合肥市道路绿化提升工程")).toBeVisible();
  expect(screen.getByText("页面解析失败")).toBeVisible();
  expect(screen.getByRole("button", { name: "恢复任务 run-1" })).toBeVisible();
  expect(screen.getByText("每日 09:00 · 抓取前一日")).toBeVisible();
  expect(screen.getByLabelText("目标日期")).toHaveValue("2026-08-24");
});


test("agent operations adopts the latest run target date after runs load", () => {
  const props = {
    sources: [],
    role: "collector" as const,
    onRun: vi.fn(),
    onResume: vi.fn(),
    running: false,
  };
  const { rerender } = render(<OperationsPage {...props} runs={[]} />);
  rerender(
    <OperationsPage
      {...props}
      runs={[{
        id: "run-2",
        agent_type: "source_scan",
        status: "waiting_human",
        completed_steps: [],
        next_step: "collector_review",
        attempt: 1,
        error: null,
        payload: { target_date: "2026-08-24" },
        result: {},
        created_at: "2026-08-25T01:00:00Z",
        updated_at: "2026-08-25T01:00:00Z",
      }]}
    />,
  );

  expect(screen.getByLabelText("目标日期")).toHaveValue("2026-08-24");
});


test("all registered daily sources show the 09:00 schedule", () => {
  render(
    <OperationsPage
      sources={[{
        code: "maanshan",
        name: "马鞍山市公共资源交易中心",
        base_url: "https://zbcg.mas.gov.cn/masggzynew/jyxx/002001/trade_info.html",
        enabled: true,
        health: "healthy",
        last_run_at: null,
        notice_count: 0,
        crawl_interval_minutes: 1440,
      }]}
      runs={[]}
      role="collector"
      onRun={vi.fn()}
      onResume={vi.fn()}
      running={false}
    />,
  );

  expect(screen.getByText("马鞍山市公共资源交易中心")).toBeVisible();
  expect(screen.getAllByText("每日 09:00")).toHaveLength(1);
});
