import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { OpportunitiesPage } from "../pages/OpportunitiesPage";
import type { Opportunity } from "../types";

afterEach(cleanup);


function opportunity(overrides: Partial<Opportunity>): Opportunity {
  return {
    id: 1,
    external_id: "HF-001",
    source_code: "hefei",
    title: "合肥市道路景观绿化提升工程",
    region: "合肥市",
    category: "工程建设",
    amount: 28_600_000,
    deadline: "2026-09-18T09:30:00+08:00",
    source_url: "https://ggzy.hefei.gov.cn/notice/1",
    published_at: "2026-08-24T17:20:00+08:00",
    crawl_date: "2026-08-25",
    collection_status: "complete",
    collection_detail: {},
    due_diligence_status: "completed",
    due_diligence_result: {},
    relevance_verdict: "matched",
    screening_review_status: "pending",
    status: "discovered",
    notice_version: 1,
    qualification: { overall: "met", items: [] },
    review_issues: [],
    current_version: null,
    final_approval: null,
    created_at: "2026-08-24T00:00:00Z",
    updated_at: "2026-08-24T00:00:00Z",
    ...overrides,
  };
}


test("opportunity center owns both source-agent search and manual notice intake", () => {
  render(
    <OpportunitiesPage
      opportunities={[]}
      role="collector"
      agentRuns={[]}
      onSelect={vi.fn()}
      onImport={vi.fn()}
      onRunAgent={vi.fn()}
      runningAgent={false}
    />,
  );

  expect(screen.getByText("检索 Agent")).toBeVisible();
  expect(screen.getByRole("button", { name: "按金额巡检" })).toBeVisible();
  expect(screen.getByRole("button", { name: /人工上传招标公告/ })).toBeVisible();
  expect(screen.getByRole("button", { name: /添加抓取信源/ })).toBeVisible();
});

test("manual scan sends the selected amount range in yuan", async () => {
  const user = userEvent.setup();
  const onRunAgent = vi.fn();
  render(<OpportunitiesPage opportunities={[]} role="collector" agentRuns={[]} onSelect={vi.fn()} onImport={vi.fn()} onRunAgent={onRunAgent} runningAgent={false} />);
  await user.type(screen.getByLabelText("巡检最低金额（万元）"), "350");
  await user.type(screen.getByLabelText("巡检最高金额（万元）"), "800");
  await user.click(screen.getByRole("button", { name: "按金额巡检" }));
  expect(onRunAgent).toHaveBeenCalledWith(3_500_000, 8_000_000);
});


test("opportunity center shows realtime model usage and nine ten schedule", () => {
  render(
    <OpportunitiesPage
      opportunities={[]}
      role="collector"
      agentRuns={[]}
      modelStatus={{
        configured: true,
        endpoint: "testvideo.site",
        model: "gpt-5.6-terra",
        status: "running",
        running_tasks: 2,
        pending_opportunities: 5,
        last_call_at: null,
        last_call_success: null,
        last_route: "external",
        last_purpose: "qualification_analysis",
      }}
      onSelect={vi.fn()}
      onImport={vi.fn()}
      onCollectSource={vi.fn()}
      onRunAgent={vi.fn()}
      runningAgent={false}
    />,
  );

  expect(screen.getByLabelText("本地大模型实时状态")).toHaveTextContent("正在调用模型匹配");
  expect(screen.getByLabelText("本地大模型实时状态")).toHaveTextContent("gpt-5.6-terra · 2 个任务处理中");
  expect(screen.getByLabelText("本地大模型实时状态")).toHaveTextContent("每日 09:10");
});


test("opportunity center distinguishes configured, connected and failed model states", () => {
  const baseStatus = {
    configured: true,
    endpoint: "testvideo.site",
    model: "gpt-5.6-terra",
    running_tasks: 0,
    pending_opportunities: 3,
    last_call_at: null,
    last_call_success: null,
    last_route: null,
    last_purpose: null,
  } as const;
  const props = {
    opportunities: [],
    role: "collector" as const,
    agentRuns: [],
    onSelect: vi.fn(),
    onImport: vi.fn(),
    onCollectSource: vi.fn(),
    onRunAgent: vi.fn(),
    runningAgent: false,
  };
  const view = render(
    <OpportunitiesPage
      {...props}
      modelStatus={{ ...baseStatus, status: "configured_unverified" }}
    />,
  );
  expect(screen.getByLabelText("本地大模型实时状态")).toHaveTextContent("配置完成，尚未验证");
  expect(screen.getByLabelText("本地大模型实时状态")).toHaveTextContent("尚未进行真实连接测试");

  view.rerender(
    <OpportunitiesPage
      {...props}
      modelStatus={{
        ...baseStatus,
        status: "connection_failed",
        last_call_at: "2026-09-15T09:30:00+08:00",
        last_call_success: false,
        last_purpose: "connectivity",
      }}
    />,
  );
  expect(screen.getByLabelText("本地大模型实时状态")).toHaveTextContent("连接失败");
  expect(screen.getByLabelText("本地大模型实时状态")).toHaveTextContent("最近连接验证失败");

  view.rerender(
    <OpportunitiesPage
      {...props}
      modelStatus={{
        ...baseStatus,
        status: "connected",
        last_call_at: "2026-09-15T09:35:00+08:00",
        last_call_success: true,
        last_purpose: "connectivity",
      }}
    />,
  );
  expect(screen.getByLabelText("本地大模型实时状态")).toHaveTextContent("连接成功");
});


test("opportunity center groups by publication date and opens only the newest day", async () => {
  const user = userEvent.setup();
  render(
    <OpportunitiesPage
      opportunities={[
        opportunity({ id: 2, external_id: "HF-NEW", title: "最新公告", published_at: "2026-08-24T17:20:00+08:00" }),
        opportunity({ id: 1, external_id: "HF-OLD", title: "历史公告", published_at: "2026-08-23T17:20:00+08:00" }),
      ]}
      role="collector"
      agentRuns={[]}
      onSelect={vi.fn()}
      onImport={vi.fn()}
      onRunAgent={vi.fn()}
      runningAgent={false}
    />,
  );

  expect(screen.getByText("最新公告")).toBeVisible();
  expect(screen.queryByText("历史公告")).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: /2026年8月23日/ }));
  expect(screen.getByText("历史公告")).toBeVisible();
});


test("opportunity center keeps undated notices after the newest publication day", () => {
  render(
    <OpportunitiesPage
      opportunities={[
        opportunity({ id: 2, title: "最新公告", published_at: "2026-08-25T17:20:00+08:00" }),
        opportunity({ id: 3, title: "日期待补公告", published_at: null }),
      ]}
      role="collector"
      agentRuns={[]}
      onSelect={vi.fn()}
      onImport={vi.fn()}
      onRunAgent={vi.fn()}
      runningAgent={false}
    />,
  );

  expect(screen.getByText("最新公告")).toBeVisible();
  expect(screen.queryByText("日期待补公告")).not.toBeInTheDocument();
});


test("opportunity center filters collection diligence and workflow states", async () => {
  const user = userEvent.setup();
  render(
    <OpportunitiesPage
      opportunities={[
        opportunity({ id: 1, title: "匹配项目", collection_status: "complete", relevance_verdict: "matched", due_diligence_status: "completed" }),
        opportunity({ id: 2, title: "待关注项目", collection_status: "missing_tender_pdf", relevance_verdict: "uncertain", due_diligence_status: "needs_attention", status: "needs_data" }),
      ]}
      role="collector"
      agentRuns={[]}
      onSelect={vi.fn()}
      onImport={vi.fn()}
      onRunAgent={vi.fn()}
      runningAgent={false}
    />,
  );

  await user.selectOptions(screen.getByLabelText("采集状态"), "missing_tender_pdf");
  expect(screen.getByText("待关注项目")).toBeVisible();
  expect(screen.queryByText("匹配项目")).not.toBeInTheDocument();
  expect(screen.queryByLabelText("相关性")).not.toBeInTheDocument();
  await user.selectOptions(screen.getByLabelText("尽调状态"), "completed");
  expect(screen.getByText("当前筛选条件下没有招标机会")).toBeVisible();
});
