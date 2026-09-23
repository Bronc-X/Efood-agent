import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";

afterEach(cleanup);


async function loadTable() {
  try {
    return await import("../components/OpportunityTable");
  } catch (error) {
    expect.fail(`OpportunityTable is not implemented: ${String(error)}`);
  }
}


test("opportunity table exposes amount deadline and qualification without canceled judgments", async () => {
  const { OpportunityTable } = (await loadTable())!;
  render(
    <OpportunityTable
      opportunities={[
        {
          id: 1,
          external_id: "HF-001",
          source_code: "hefei",
          title: "合肥市道路绿化提升工程",
          region: "合肥市",
          category: "景观绿化工程",
          amount: 28_600_000,
          deadline: "2026-09-18T09:30:00+08:00",
          source_url: "https://example.invalid",
          status: "ready_for_decision",
          notice_version: 1,
          qualification: { overall: "met", items: [] },
          financial: { recommendation: "recommend", status: "complete" },
          review_issues: [],
          current_version: null,
          final_approval: null,
          created_at: "2026-08-20T00:00:00Z",
          updated_at: "2026-08-20T00:00:00Z"
        },
      ]}
      onSelect={() => undefined}
    />
  );

  expect(screen.getByText("合肥市道路绿化提升工程")).toBeVisible();
  expect(screen.getByText("2,860 万元")).toBeVisible();
  expect(screen.getByText("资质满足")).toBeVisible();
  expect(screen.queryByRole("columnheader", { name: "相关性" })).not.toBeInTheDocument();
  expect(screen.queryByRole("columnheader", { name: "财务判断" })).not.toBeInTheDocument();
});


test("opportunity table renders missing collection fields as pending parsing", async () => {
  const { OpportunityTable } = (await loadTable())!;
  render(
    <OpportunityTable
      opportunities={[{
        id: 9,
        external_id: "HF-MISSING",
        source_code: "hefei",
        title: "详情获取失败的公告",
        region: "合肥市",
        category: "工程建设",
        amount: null,
        deadline: null,
        source_url: "https://ggzy.hefei.gov.cn/notice/9",
        published_at: "2026-08-24T09:00:00+08:00",
        crawl_date: "2026-08-25",
        collection_status: "detail_failed",
        collection_detail: { failures: [{ stage: "detail", reason: "页面超时" }] },
        due_diligence_status: "needs_attention",
        due_diligence_result: {},
        relevance_verdict: "uncertain",
        screening_review_status: "pending",
        status: "needs_data",
        notice_version: 1,
        qualification: { overall: "insufficient_data", items: [] },
        financial: { recommendation: "needs_data", status: "insufficient_data" },
        review_issues: [],
        current_version: null,
        final_approval: null,
        created_at: "2026-08-25T01:00:00Z",
        updated_at: "2026-08-25T01:00:00Z",
      }]}
      onSelect={() => undefined}
    />,
  );

  expect(screen.getAllByText("待解析")).toHaveLength(2);
  expect(screen.getByText("详情失败")).toBeVisible();
  expect(screen.getByText("资料不足")).toBeVisible();
});
