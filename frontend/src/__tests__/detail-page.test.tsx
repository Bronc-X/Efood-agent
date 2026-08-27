import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { Opportunity } from "../types";

afterEach(cleanup);


test("detail page grounds the decision in qualification evidence and ROI scenarios", async () => {
  let OpportunityDetail: typeof import("../pages/OpportunityDetail").OpportunityDetail;
  try {
    OpportunityDetail = (await import("../pages/OpportunityDetail")).OpportunityDetail;
  } catch (error) {
    expect.fail(`OpportunityDetail is not implemented: ${String(error)}`);
    return;
  }
  const opportunity: Opportunity = {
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
    qualification: {
      overall: "met",
      items: [
        {
          name: "市政公用工程施工总承包",
          verdict: "met",
          reason: "资质材料匹配",
          evidence: "企业资料库/资质证书",
        },
      ],
    },
    financial: {
      status: "complete",
      recommendation: "recommend",
      contribution_profit: 6_580_000,
      project_margin: 0.23,
      scenarios: {
        low: { probability: 0.12, expected_net_value: 609_600, bid_roi: 3.39 },
        base: { probability: 0.22, expected_net_value: 1_267_600, bid_roi: 7.04 },
        high: { probability: 0.32, expected_net_value: 1_925_600, bid_roi: 10.7 },
      },
      ai_risk_analysis: {
        risk_factors: ["苗木价格波动"],
        parameter_suggestions: ["核实养护期成本"],
      },
    },
    ai_analysis: {
      summary: "安徽道路绿化项目，金额超过一千万元。",
      qualification_requirements: ["项目负责人资格"],
      risk_factors: ["工期要求待核对"],
      citations: ["招标公告第 3 页"],
    },
    review_issues: [],
    current_version: null,
    final_approval: null,
    created_at: "2026-08-20T00:00:00Z",
    updated_at: "2026-08-20T00:00:00Z",
  };

  render(
    <OpportunityDetail
      opportunity={opportunity}
      role="manager"
      onBack={() => undefined}
      onAction={vi.fn()}
      busy={false}
    />,
  );

  expect(screen.getByText("市政公用工程施工总承包")).toBeVisible();
  expect(screen.getByText("企业资料库/资质证书")).toBeVisible();
  expect(screen.getByText("基准情景")).toBeVisible();
  expect(screen.getByText("126.76 万元")).toBeVisible();
  expect(screen.getByText("安徽道路绿化项目，金额超过一千万元。")).toBeVisible();
  expect(screen.getByText("招标公告第 3 页")).toBeVisible();
  expect(screen.getByText("苗木价格波动")).toBeVisible();
  expect(screen.getByRole("button", { name: "进行投标决策" })).toBeVisible();
});


test("detail page shows collection failures diligence citations and screening actions", async () => {
  const OpportunityDetail = (await import("../pages/OpportunityDetail")).OpportunityDetail;
  const onAction = vi.fn();
  const opportunity = {
    id: 8,
    external_id: "HF-DD-008",
    source_code: "hefei",
    title: "合肥市道路绿化提升工程",
    region: "合肥市",
    category: "工程建设",
    amount: null,
    deadline: null,
    source_url: "https://ggzy.hefei.gov.cn/notice/8",
    published_at: "2026-08-24T17:20:00+08:00",
    crawl_date: "2026-08-25",
    collection_status: "download_failed",
    collection_detail: { failures: [{ stage: "download", attachment: "招标文件正文.pdf", reason: "HTTP 503" }] },
    due_diligence_status: "needs_attention",
    due_diligence_result: {
      summary: "公告范围涉及道路绿化，金额待解析。",
      project: { project_number: "2026BFAAZ50001", tenderer: "合肥市建设单位" },
      relevance: { verdict: "uncertain", reasons: [{ rule: "minimum_amount", matched: null, evidence: "金额字段缺失" }] },
      mandatory_qualifications: ["市政公用工程施工总承包二级资质"],
      evidence_matches: [],
      risks: ["存在无法提取文本的招标文件"],
      missing_information: ["项目金额"],
      recommendation: "信息不足，建议补充后再决定",
      citations: [{ filename: "招标文件正文.pdf", page: 3, quote: "投标人须具备市政公用工程施工总承包二级资质" }],
    },
    relevance_verdict: "uncertain",
    screening_review_status: "pending",
    status: "needs_data",
    notice_version: 1,
    notice_files: [{ id: "file-1", original_filename: "招标文件正文.pdf", content_type: "application/pdf", size: 1024, sha256: "a".repeat(64), source_url: "https://ggzy.hefei.gov.cn/file/1", attachment_identifier: "file-1", notice_version: 1, file_category: "tender_document", parse_status: "needs_attention", parsed_pages: [], created_at: "2026-08-25T01:00:00Z" }],
    qualification: { overall: "insufficient_data", items: [] },
    financial: { recommendation: "needs_data", status: "insufficient_data" },
    review_issues: [],
    current_version: null,
    final_approval: null,
    created_at: "2026-08-25T01:00:00Z",
    updated_at: "2026-08-25T01:00:00Z",
  } satisfies Opportunity;

  render(<OpportunityDetail opportunity={opportunity} role="collector" onBack={vi.fn()} onAction={onAction} busy={false} />);

  expect(screen.getByText("HTTP 503")).toBeVisible();
  expect(screen.getByText("公告范围涉及道路绿化，金额待解析。")).toBeVisible();
  expect(screen.getByText(/第 3 页/)).toBeVisible();
  expect(screen.getAllByText("需人工关注").length).toBeGreaterThan(0);
  screen.getByRole("button", { name: "继续跟进" }).click();
  screen.getByRole("button", { name: "忽略" }).click();
  expect(onAction).toHaveBeenCalledWith("screening_follow_up");
  expect(onAction).toHaveBeenCalledWith("screening_ignore");
});
