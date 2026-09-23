import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";

import { AuditPage } from "../pages/AuditPage";

afterEach(cleanup);

test("audit page exposes traceable model calls as a separate read-only ledger", async () => {
  const user = userEvent.setup();
  render(
    <AuditPage
      items={[]}
      modelCalls={[
        {
          id: 9,
          purpose: "draft",
          opportunity_id: 3,
          document_version_id: "version-1",
          provider: "on-premise",
          model: "local-rules-and-retrieval",
          route: "local",
          data_classification: "restricted",
          sent_fields: ["title", "qualification"],
          input_hash: "a".repeat(64),
          output_hash: "b".repeat(64),
          success: true,
          latency_ms: 12,
          error: null,
          created_at: "2026-08-20T08:00:00Z",
        },
      ]}
    />,
  );

  await user.click(screen.getByRole("tab", { name: /模型调用/ }));

  expect(screen.getByText("标书编制")).toBeVisible();
  expect(screen.getByText("local-rules-and-retrieval")).toBeVisible();
  expect(screen.getByText("本地 / restricted")).toBeVisible();
  expect(screen.getByText(/aaaaaaaaaaaa/)).toBeVisible();
  expect(screen.getByText("成功")).toBeVisible();
});

test("audit page no longer renders gateway controls and redacts model failures", async () => {
  const user = userEvent.setup();
  const fakeApiKey = ["sk", "sensitive123"].join("-");
  const view = render(
    <AuditPage
      items={[]}
      modelCalls={[{
        id: 10,
        purpose: "draft",
        opportunity_id: 3,
        document_version_id: "version-2",
        provider: "enterprise-gateway",
        model: "gpt5.6sol",
        route: "external",
        data_classification: "restricted",
        sent_fields: ["notice_summary"],
        input_hash: "c".repeat(64),
        output_hash: "d".repeat(64),
        success: false,
        latency_ms: 30000,
        error: "Bearer private-token prompt=complete sensitive instructions",
        created_at: "2026-08-20T08:00:00Z",
      }]}
      gateway={{ configured: true, endpoint: `https://operator:private@testvideo.site/v1?api_key=${fakeApiKey}`, model: "gpt5.6sol", data_classification: "restricted", external_calls_enabled: true }}
    />,
  );

  expect(screen.queryByRole("region", { name: "模型网关状态" })).not.toBeInTheDocument();
  await user.click(screen.getByRole("tab", { name: /模型调用/ }));
  expect(view.container.textContent).not.toMatch(/private-token|complete sensitive instructions|sensitive123/);
  expect(view.container.textContent).toMatch(/已脱敏/);
});

test("audit page separates real records and shows empty states without sample events", async () => {
  const user = userEvent.setup();
  render(
    <AuditPage
      items={[{
        id: 31,
        actor: "系统管理员",
        action: "auth.login",
        entity_type: "user",
        entity_id: "4",
        detail: { source: "local", payload: { prompt: "sensitive full prompt", result: "登录成功" } },
        created_at: "2026-09-01T09:00:00+08:00",
      }, {
        id: 32,
        actor: "系统管理员",
        action: "agent.queue_dispatch_failed",
        entity_type: "agent_task",
        entity_id: "task-32",
        detail: { error: "队列不可用" },
        created_at: "2026-09-01T09:01:00+08:00",
      }]}
      modelCalls={[]}
      gateway={{ configured: false, endpoint: "testvideo.site", model: "gpt5.6sol", data_classification: "restricted", external_calls_enabled: false }}
    />,
  );

  expect(screen.getAllByRole("tab", { hidden: false })).toHaveLength(8);
  await user.click(screen.getByRole("button", { name: "查看登录系统详情" }));
  expect(screen.getByText(/\[已脱敏\]/)).toBeVisible();
  expect(screen.queryByText(/sensitive full prompt/)).not.toBeInTheDocument();

  for (const [tab, expected] of [
    ["AI 决策", "没有匹配记录"],
    ["人工确权", "没有匹配记录"],
    ["标书版本", "没有匹配记录"],
    ["风险告警", "agent.queue_dispatch_failed"],
  ]) {
    await user.click(screen.getByRole("tab", { name: new RegExp(tab) }));
    expect(screen.getByText(new RegExp(expected))).toBeVisible();
  }

  await user.click(screen.getByRole("tab", { name: /模型调用/ }));
  expect(screen.getByRole("heading", { name: "模型调用台账" })).toBeVisible();
  expect(screen.getByText(/没有匹配的模型调用/)).toBeVisible();
  expect(screen.queryByText("演练样本")).not.toBeInTheDocument();

  await user.click(screen.getByRole("tab", { name: /日志监控/ }));
  expect(screen.getByRole("heading", { name: "日志监控中心" })).toBeVisible();
  expect(screen.getByText("agent.queue_dispatch_failed")).toBeVisible();
  await user.click(screen.getByRole("tab", { name: /工具调用/ }));
  expect(screen.getByText(/当前筛选下没有异常/)).toBeVisible();
});
