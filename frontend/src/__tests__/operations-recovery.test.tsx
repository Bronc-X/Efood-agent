import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { OperationsPage } from "../pages/OperationsPage";
import type { AgentRun } from "../types";

afterEach(cleanup);

test("admin saves source interval and collects multiple registered URLs", async () => {
  const user = userEvent.setup();
  const onUpdateSource = vi.fn(async () => undefined);
  const onCollectSource = vi.fn(async () => ({} as AgentRun));
  render(<OperationsPage
    sources={[{ code: "hefei", name: "合肥", base_url: "https://ggzy.hefei.gov.cn/jyxx/002001/engineer2.html", enabled: true, health: "healthy", last_run_at: null, notice_count: 0, crawl_interval_minutes: 1440 }]}
    runs={[]} role="admin" onRun={vi.fn()} onResume={vi.fn()} onUpdateSource={onUpdateSource} onCollectSource={onCollectSource} running={false}
  />);
  await user.click(screen.getByRole("button", { name: /配置招标检索 Agent/ }));
  await user.selectOptions(screen.getByLabelText("检索间隔"), "30");
  await user.click(screen.getByRole("button", { name: "保存信源与间隔" }));
  await waitFor(() => expect(onUpdateSource).toHaveBeenCalledWith("hefei", true, 30));
  await user.type(screen.getByLabelText("多网址立即抓取"), "https://ggzy.hefei.gov.cn/jyxx/002001/engineer2.html{enter}https://www.ahggzyjt.com/jiaoyxx/020001/020001003/");
  await user.click(screen.getByRole("button", { name: "抓取这些网址" }));
  await waitFor(() => expect(onCollectSource).toHaveBeenCalledTimes(2));
});

test("agent operations owns the model gateway status and connectivity controls", async () => {
  const user = userEvent.setup();
  const onTestGateway = vi.fn();
  const fakeApiKey = ["sk", "sensitive123"].join("-");
  const view = render(
    <OperationsPage
      sources={[]}
      runs={[]}
      role="admin"
      onRun={vi.fn()}
      onResume={vi.fn()}
      running={false}
      gateway={{ configured: true, endpoint: `https://operator:private@testvideo.site/v1?api_key=${fakeApiKey}`, model: "gpt5.6sol", data_classification: "internal", external_calls_enabled: true }}
      onTestGateway={onTestGateway}
      testingGateway={false}
    />,
  );

  const gateway = screen.getByRole("region", { name: "模型网关状态" });
  expect(gateway).toHaveTextContent("gpt5.6sol");
  expect(gateway).toHaveTextContent("internal · 允许外发");
  expect(gateway).toHaveTextContent("已配置");
  expect(view.container.textContent).not.toMatch(/operator|private|sensitive123/);
  expect(screen.getByRole("link", { name: "打开模型网关服务地址" }).getAttribute("href")).not.toMatch(/operator|private|sensitive123/);
  await user.click(screen.getByRole("button", { name: "测试模型连接" }));
  expect(onTestGateway).toHaveBeenCalledOnce();
  await user.click(screen.getByRole("button", { name: "配置说明" }));
  expect(screen.getByRole("status")).toHaveTextContent("服务端环境变量和管理员审批");
});

test("agent operations explains when model calls are disabled", () => {
  render(
    <OperationsPage
      sources={[]}
      runs={[]}
      role="admin"
      onRun={vi.fn()}
      onResume={vi.fn()}
      running={false}
      gateway={{ configured: false, endpoint: "testvideo.site", model: "gpt5.6sol", data_classification: "restricted", external_calls_enabled: false }}
    />,
  );

  expect(screen.getByText("restricted · AI 调用已禁用")).toBeVisible();
  expect(screen.getByText("未配置")).toBeVisible();
});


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
  expect(screen.getByText("运行反馈")).toBeVisible();
  expect(screen.getByText(/任务失败，已转入人工接管：页面解析失败/)).toBeVisible();
  expect(screen.getByText("每日 09:00 采集 · 09:10 尽调")).toBeVisible();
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

test("agent operations exposes the captured monitoring modules and working subviews", async () => {
  const user = userEvent.setup();
  render(
    <OperationsPage
      role="collector"
      onRun={vi.fn()}
      onResume={vi.fn()}
      running={false}
      sources={[{
        code: "hefei",
        name: "合肥市公共资源交易中心",
        base_url: "https://ggzy.hefei.gov.cn/",
        enabled: true,
        health: "healthy",
        last_run_at: "2026-08-31T06:30:00Z",
        notice_count: 386,
        crawl_interval_minutes: 60,
      }]}
      runs={[]}
    />,
  );

  for (const module of ["信息源效能", "公告质量检测", "智能告警与竞争雷达", "Agent 效能", "修复与调度", "核心监控"]) {
    expect(screen.getByRole("button", { name: new RegExp(module) })).toBeVisible();
  }

  await user.click(screen.getByRole("button", { name: /信息源效能/ }));
  expect(screen.getByRole("heading", { name: "信息源效能看板" })).toBeVisible();
  expect(screen.getByRole("link", { name: "合肥市公共资源交易中心" })).toHaveAttribute("href", "https://ggzy.hefei.gov.cn/");
  await user.click(screen.getByRole("button", { name: "返回 Agent 总览" }));

  await user.click(screen.getByRole("button", { name: /配置招标检索 Agent/ }));
  expect(screen.getByRole("heading", { name: "招标检索 Agent 配置" })).toBeVisible();
  expect(screen.getByLabelText("检索间隔")).toHaveValue("60");
  await user.click(screen.getByRole("button", { name: "返回 Agent 总览" }));

  await user.click(screen.getByRole("button", { name: "启动新任务" }));
  expect(screen.getByRole("heading", { name: "启动新任务" })).toBeVisible();
  expect(screen.getByLabelText("执行范围")).toHaveValue("source_scan");
});
