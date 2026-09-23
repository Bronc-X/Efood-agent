import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import App from "../App";


const api = vi.hoisted(() => ({
  getDashboard: vi.fn(),
  getOpportunities: vi.fn(),
  getEvidence: vi.fn(),
  getSources: vi.fn(),
  getAgentRuns: vi.fn(),
  getAudit: vi.fn(),
  getModelCalls: vi.fn(),
  runSourceAgent: vi.fn(),
}));


vi.mock("../lib/api", () => ({
  ApiClient: class {
    getDashboard = api.getDashboard;
    getOpportunities = api.getOpportunities;
    getEvidence = api.getEvidence;
    getSources = api.getSources;
    getAgentRuns = api.getAgentRuns;
    getAudit = api.getAudit;
    getModelCalls = api.getModelCalls;
    runSourceAgent = api.runSourceAgent;
  },
}));


const admin = { id: 4, username: "admin", full_name: "系统管理员", role: "admin" as const };
const failedRun = {
  id: "failed-run",
  agent_type: "source_scan",
  status: "failed",
  completed_steps: [],
  next_step: "fetch:qa_failure_probe",
  attempt: 1,
  error: "信息源不能指向本机、内网或链路本地地址",
  result: { message: "巡检失败，已转入人工待办" },
  created_at: "2026-08-20T07:00:00Z",
  updated_at: "2026-08-20T07:00:00Z",
};


beforeEach(() => {
  localStorage.setItem("zhonghui-bid-token", "test-token");
  localStorage.setItem("zhonghui-bid-user", JSON.stringify(admin));
  api.getDashboard.mockResolvedValue({
    current_user: admin,
    counts: { discovered: 0, followable: 0, pending: 0, processing: 0, submitted: 0, archived: 0, due_pending: 0, maintenance: 0 },
    work_buckets: { discovered: [], followable: [], pending: [], processing: [], submitted: [], archived: [], due_pending: [], maintenance: [] },
    recent_opportunities: [],
  });
  api.getOpportunities.mockResolvedValue([]);
  api.getEvidence.mockResolvedValue([]);
  api.getSources.mockResolvedValue([]);
  api.getAgentRuns.mockResolvedValue([failedRun]);
  api.getAudit.mockResolvedValue([]);
  api.getModelCalls.mockResolvedValue([]);
  api.runSourceAgent.mockResolvedValue(failedRun);
});


afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.clearAllMocks();
});


test("failed source scans are surfaced as human work instead of success", async () => {
  const user = userEvent.setup();
  render(<App />);

  await screen.findByRole("heading", { name: "作业台" });
  await user.click(screen.getAllByRole("button", { name: "机会中心" })[0]);
  await user.click(screen.getByRole("button", { name: "按金额巡检" }));

  expect(await screen.findByRole("status")).toHaveTextContent(
    "巡检失败，已转入人工待办：信息源不能指向本机、内网或链路本地地址",
  );
  expect(screen.getByRole("status")).toHaveClass("toast--error");
});


test("queued source scans are reported as queued rather than completed", async () => {
  const user = userEvent.setup();
  api.runSourceAgent.mockResolvedValue({
    ...failedRun,
    status: "queued",
    next_step: "fetch",
    error: null,
    result: {},
  });
  render(<App />);

  await screen.findByRole("heading", { name: "作业台" });
  await user.click(screen.getAllByRole("button", { name: "机会中心" })[0]);
  await user.click(screen.getByRole("button", { name: "按金额巡检" }));

  expect(await screen.findByRole("status")).toHaveTextContent("公开信源采集已进入任务队列");
  expect(screen.getByRole("status")).toHaveClass("toast--success");
});
