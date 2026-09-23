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

test("audit page embeds every captured ledger and incident interaction without blank views", async () => {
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
    ["AI 决策", "AI 审查结论生成"],
    ["人工确权", "人工批准投标"],
    ["标书版本", "标书版本冻结"],
    ["风险告警", "模型网关连接异常"],
  ]) {
    await user.click(screen.getByRole("tab", { name: new RegExp(tab) }));
    expect(screen.getByText(expected)).toBeVisible();
    expect(screen.getByText(/当前后端没有该分类记录/)).toBeVisible();
  }

  await user.click(screen.getByRole("tab", { name: /模型调用/ }));
  expect(screen.getByRole("heading", { name: "模型调用台账" })).toBeVisible();
  expect(screen.getAllByText("gpt5.6sol").length).toBeGreaterThan(0);
  expect(screen.getAllByText("演练样本").length).toBeGreaterThan(0);

  await user.click(screen.getByRole("tab", { name: /日志监控/ }));
  expect(screen.getByRole("heading", { name: "日志监控中心" })).toBeVisible();
  await user.click(screen.getByRole("tab", { name: /工具调用/ }));
  expect(screen.getByText(/PDF 解析失败/)).toBeVisible();
  await user.selectOptions(screen.getByLabelText("严重程度"), "P2");
  await user.click(screen.getByRole("button", { name: "通知内勤" }));
  expect(screen.getByText(/未修改后端审计或任务状态/)).toBeVisible();
});
