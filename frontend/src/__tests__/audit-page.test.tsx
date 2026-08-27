import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";

import { AuditPage } from "../pages/AuditPage";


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

test("audit page exposes model gateway status and connectivity action", async () => {
  const user = userEvent.setup();
  const onTestGateway = vi.fn();
  render(
    <AuditPage
      items={[]}
      modelCalls={[]}
      gateway={{ configured: true, endpoint: "testvideo.site", model: "gpt5.6sol" }}
      onTestGateway={onTestGateway}
      testingGateway={false}
    />,
  );

  expect(screen.getByText("gpt5.6sol")).toBeVisible();
  expect(screen.getByText("testvideo.site")).toBeVisible();
  expect(screen.getByText("已配置")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "测试模型连接" }));
  expect(onTestGateway).toHaveBeenCalledOnce();
});
