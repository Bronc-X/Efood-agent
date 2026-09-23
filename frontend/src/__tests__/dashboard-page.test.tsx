import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import type { DashboardData } from "../types";

afterEach(cleanup);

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
  const cards = within(screen.getByRole("region", { name: "全部工作分类" }))
    .getAllByRole("button", { name: /项，查看详情/ });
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

test("dashboard turns real workflow data into the execution workbench", async () => {
  const { DashboardPage } = await import("../pages/DashboardPage");
  const onSelect = vi.fn();
  const user = userEvent.setup();
  const base = makeOpportunity({
    id: 11,
    title: "合肥市园林绿化养护项目",
    status: "drafting",
    amount: 42_000_000,
    deadline: "2026-09-15T09:30:00+08:00",
    financial: {
      status: "complete",
      recommendation: "recommend",
      contribution_profit: 6_580_000,
      project_margin: 0.23,
      scenarios: { base: { probability: 0.22, expected_net_value: 1_267_600, bid_roi: 7.04 } },
    },
  });
  const review = makeOpportunity({
    id: 12,
    title: "六安市水环境综合治理工程",
    status: "revision_required",
    amount: 60_000_000,
    deadline: "2026-09-10T09:30:00+08:00",
    review_issues: [
      { severity: "blocking", title: "业绩证明附件缺失", location: "附件", status: "open" },
      { severity: "warning", title: "保证金金额待核实", location: "商务标", status: "open" },
      { severity: "warning", title: "技术方案缺少施工进度图", location: "技术标", status: "open" },
    ],
    current_version: {
      id: "version-12",
      number: 2,
      content_hash: "hash-12",
      content: "draft",
      notes: "",
      created_by: "writer",
      created_at: "2026-08-28T08:00:00Z",
    },
    financial: {
      status: "complete",
      recommendation: "recommend",
      contribution_profit: 8_200_000,
      project_margin: 0.2,
      scenarios: { base: { probability: 0.2, expected_net_value: 1_100_000, bid_roi: 5 } },
    },
  });
  const material = makeOpportunity({
    id: 13,
    title: "巢湖流域土壤修复工程",
    status: "material_confirmation",
    amount: 85_000_000,
    deadline: "2026-09-20T09:30:00+08:00",
  });
  const data = makeDashboard([base, review, material], [base, review, material]);

  render(<DashboardPage data={data} onSelect={onSelect} />);

  expect(screen.getByRole("heading", { name: "今日待办" })).toBeVisible();
  expect(screen.getByText("3 项待处理")).toBeVisible();
  expect(screen.getByRole("button", { name: "AI审查待确认 1 项，查看详情" })).toBeVisible();
  expect(screen.getByRole("button", { name: "项目施工组织设计编制 1 项，查看详情" })).toBeVisible();
  expect(screen.getByRole("button", { name: "材料待补 1 项，查看详情" })).toBeVisible();
  expect(screen.getByRole("button", { name: "人工审核与上传 0 项，查看详情" })).toBeVisible();
  expect(screen.queryByRole("heading", { name: "ROI 决策面板" })).not.toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "可跟进的项目" })).toBeVisible();
  expect(screen.getByRole("button", { name: "查看项目列表" })).toBeVisible();
  for (const stage of ["项目背景资料", "项目施工组织设计编制", "AI审查", "人工审核", "人工操作"]) {
    expect(screen.getByRole("article", { name: new RegExp(`${stage} \\d+ 个项目`) })).toBeVisible();
  }
  const materialStage = screen.getByRole("region", { name: "1. 项目背景资料项目" });
  const draftingStage = screen.getByRole("region", { name: "2. 项目施工组织设计编制项目" });
  const reviewStage = screen.getByRole("region", { name: "3. AI审查项目" });
  expect(within(materialStage).getByRole("button", { name: "巢湖流域土壤修复工程" })).toBeVisible();
  expect(within(draftingStage).getByRole("button", { name: "合肥市园林绿化养护项目" })).toBeVisible();
  expect(within(reviewStage).getByRole("button", { name: "六安市水环境综合治理工程" })).toBeVisible();
  expect(within(screen.getByRole("region", { name: "4. 人工审核项目" })).getByText("暂无项目")).toBeVisible();
  expect(screen.queryByRole("heading", { name: "AI 标书工作区" })).not.toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "AI审查" })).not.toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "查看项目列表" }));
  const followableDialog = screen.getByRole("dialog", { name: "可跟进的项目" });
  expect(within(followableDialog).getByLabelText("可跟进项目列表")).toBeVisible();
  expect(within(followableDialog).getByText("项目施工组织设计编制")).toBeVisible();
  expect(onSelect).not.toHaveBeenCalled();
});

test("project background materials offer five independent real upload categories", async () => {
  const { DashboardPage } = await import("../pages/DashboardPage");
  const user = userEvent.setup();
  const material = makeOpportunity({
    id: 17,
    title: "滨湖新区道路绿化提升工程",
    status: "material_confirmation",
    notice_files: [{
      id: "legacy-notice",
      original_filename: "招标公告.pdf",
      content_type: "application/pdf",
      size: 1024,
      sha256: "legacy-file",
      file_category: "notice_file",
      created_at: "2026-09-16T08:00:00Z",
    }],
  });
  const uploaded = {
    ...material,
    notice_files: [...material.notice_files, {
      id: "drawing-file",
      original_filename: "总平面图.dwg",
      content_type: "application/octet-stream",
      size: 7,
      sha256: "drawing-file",
      file_category: "drawings",
      created_at: "2026-09-16T08:10:00Z",
    }],
  };
  const onUploadBackgroundFiles = vi.fn().mockResolvedValue(uploaded);
  const onDownloadOpportunityFile = vi.fn().mockResolvedValue(undefined);

  render(
    <DashboardPage
      data={makeDashboard([material], [material])}
      onSelect={vi.fn()}
      onUploadBackgroundFiles={onUploadBackgroundFiles}
      onDownloadOpportunityFile={onDownloadOpportunityFile}
    />,
  );

  await user.click(screen.getByRole("button", { name: "查看项目列表" }));
  const followableRow = within(screen.getByLabelText("可跟进项目列表")).getByText("滨湖新区道路绿化提升工程").closest("article");
  expect(followableRow).not.toBeNull();
  await user.click(within(followableRow as HTMLElement).getByRole("button", { name: "开始填写" }));
  const workflowDialog = screen.getByRole("dialog", { name: "项目工作流" });
  expect(within(workflowDialog).getAllByRole("heading", { name: "项目背景资料" })).toHaveLength(2);
  for (const category of ["招标文件", "图纸", "工程量清单", "现场踏勘照片", "其它文件"]) {
    expect(screen.getByRole("heading", { name: category })).toBeVisible();
    expect(screen.getByLabelText(`选择${category}`)).toHaveAttribute("type", "file");
  }
  expect(screen.getByText("招标公告.pdf")).toBeVisible();

  const drawing = new File(["drawing"], "总平面图.dwg", { type: "application/octet-stream" });
  await user.upload(screen.getByLabelText("选择图纸"), drawing);
  expect(screen.getByText("已选择 1 份文件 · 1 KB")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "上传图纸" }));
  expect(onUploadBackgroundFiles).toHaveBeenCalledWith(material, "drawings", [drawing]);
  expect(await screen.findByText("总平面图.dwg")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "下载总平面图.dwg" }));
  expect(onDownloadOpportunityFile).toHaveBeenCalledWith(uploaded, "drawing-file", "总平面图.dwg");
});

test("discovery leads keep their field ledger, save human edits, and enter followable projects", async () => {
  const { DashboardPage } = await import("../pages/DashboardPage");
  const user = userEvent.setup();
  const discovery = makeOpportunity({
    id: 79,
    title: "AI 发现的市政绿化工程",
    region: "合肥市",
    amount: 26_000_000,
    deadline: "2026-10-12T09:30:00+08:00",
    status: "discovered",
    relevance_verdict: "matched",
    collection_status: "complete",
    due_diligence_status: "completed",
    screening_review_status: "pending",
    qualification: { overall: "met", items: [] },
    financial: { recommendation: "recommend", status: "complete" },
  });
  const saved = { ...discovery, title: "人工核对后的市政绿化工程", region: "合肥市包河区" };
  const followed = { ...saved, status: "ready_for_decision", screening_review_status: "follow_up" };
  const onUpdateDiscovery = vi.fn().mockResolvedValue(saved);
  const onReviewDiscovery = vi.fn().mockResolvedValue(followed);

  render(
    <DashboardPage
      data={makeDashboard([discovery], [])}
      onSelect={vi.fn()}
      onUpdateDiscovery={onUpdateDiscovery}
      onReviewDiscovery={onReviewDiscovery}
    />,
  );

  await user.click(screen.getByRole("button", { name: "发现机会 1 项，查看详情" }));
  const leadDialog = screen.getByRole("dialog", { name: "发现机会" });
  for (const field of ["项目", "地区", "金额", "截止日期", "相关性", "采集", "尽调", "资质", "财务判断", "流程状态"]) {
    expect(within(leadDialog).getByRole("columnheader", { name: field })).toBeVisible();
  }
  expect(within(leadDialog).getByText("AI 发现的市政绿化工程")).toBeVisible();

  await user.click(within(leadDialog).getByRole("button", { name: "编辑" }));
  const editor = screen.getByRole("dialog", { name: "人工编辑与处置" });
  await user.clear(within(editor).getByLabelText("项目"));
  await user.type(within(editor).getByLabelText("项目"), "人工核对后的市政绿化工程");
  await user.clear(within(editor).getByLabelText("地区"));
  await user.type(within(editor).getByLabelText("地区"), "合肥市包河区");
  await user.click(within(editor).getByRole("button", { name: "保存修改" }));
  expect(onUpdateDiscovery).toHaveBeenCalledWith(discovery, expect.objectContaining({
    title: "人工核对后的市政绿化工程",
    region: "合肥市包河区",
  }));
  expect(await within(editor).findByRole("status")).toHaveTextContent("线索信息已保存");

  await user.type(within(editor).getByLabelText("人工审阅说明"), "人工核对后纳入本周跟进");
  await user.click(within(editor).getByRole("button", { name: "跟进" }));
  expect(onReviewDiscovery).toHaveBeenCalledWith(saved, "follow_up", "人工核对后纳入本周跟进");
  const followable = screen.getByRole("dialog", { name: "可跟进的项目" });
  expect(within(followable).getByText("人工核对后的市政绿化工程")).toBeVisible();
  expect(within(followable).getByRole("status")).toHaveTextContent("已进入可跟进项目");
});

test("followable leads awaiting a decision remain in the project background stage", async () => {
  const { DashboardPage } = await import("../pages/DashboardPage");
  const awaitingDecision = makeOpportunity({ id: 80, status: "ready_for_decision" });
  const user = userEvent.setup();

  render(<DashboardPage data={makeDashboard([awaitingDecision], [awaitingDecision])} onSelect={vi.fn()} />);

  expect(screen.getByRole("article", { name: "1. 项目背景资料 1 个项目" })).toBeVisible();
  await user.click(screen.getByRole("button", { name: "查看项目列表" }));
  expect(screen.getByRole("button", { name: "测试项目 当前阶段：项目背景资料" })).toBeVisible();
  await user.click(screen.getByRole("button", { name: "测试项目 当前阶段：项目背景资料" }));
  expect(screen.getByRole("dialog", { name: "项目工作流" })).toHaveTextContent("项目背景资料");
});

test("followable project dialog sorts projects and provides stage, start, and archive actions", async () => {
  const { DashboardPage } = await import("../pages/DashboardPage");
  const user = userEvent.setup();
  const laterLarge = makeOpportunity({
    id: 21,
    title: "后截止高金额项目",
    status: "drafting",
    amount: 90_000_000,
    deadline: "2026-10-20T09:30:00+08:00",
  });
  const soonerSmall = makeOpportunity({
    id: 22,
    title: "先截止低金额项目",
    status: "drafting",
    amount: 30_000_000,
    deadline: "2026-09-01T09:30:00+08:00",
  });
  const onArchiveFollowable = vi.fn().mockResolvedValue({ ...laterLarge, status: "archived" });
  const data = makeDashboard([laterLarge, soonerSmall], [laterLarge, soonerSmall]);

  render(<DashboardPage data={data} onSelect={vi.fn()} onArchiveFollowable={onArchiveFollowable} />);

  await user.click(screen.getByRole("button", { name: "查看项目列表" }));
  const list = screen.getByLabelText("可跟进项目列表");
  expect(within(list).getAllByRole("article")[0]).toHaveTextContent("先截止低金额项目");
  expect(within(list).getAllByText("项目施工组织设计编制")).toHaveLength(2);
  await user.click(screen.getByRole("button", { name: "按金额排序" }));
  expect(within(list).getAllByRole("article")[0]).toHaveTextContent("后截止高金额项目");
  const archivedRow = within(list).getByText("后截止高金额项目").closest("article");
  expect(archivedRow).not.toBeNull();
  await user.click(within(archivedRow as HTMLElement).getByRole("button", { name: "归档" }));
  expect(onArchiveFollowable).toHaveBeenCalledWith(laterLarge);
  expect(await screen.findByRole("status")).toHaveTextContent("已归档");
  expect(within(list).queryByText("后截止高金额项目")).not.toBeInTheDocument();
});

test("manual operations records email delivery, archives the bid, then records its outcome", async () => {
  const { DashboardPage } = await import("../pages/DashboardPage");
  const user = userEvent.setup();
  const readyToUpload = makeOpportunity({
    id: 24,
    title: "待上传的绿化工程",
    status: "ready_to_upload",
    current_version: {
      id: "version-24",
      number: 3,
      content_hash: "hash-24",
      content: "draft",
      notes: "",
      created_by: "writer",
      created_at: "2026-09-15T08:00:00Z",
    },
    final_approval: { version_id: "version-24", reason: "审核通过", created_at: "2026-09-15T08:10:00Z" },
  });
  const submitted = { ...readyToUpload, id: 25, title: "已提交的绿化工程", status: "submitted" };
  const onDownloadBidDocument = vi.fn().mockResolvedValue(undefined);
  const onArchiveSubmitted = vi.fn().mockResolvedValue({ ...readyToUpload, status: "submitted" });
  const onRecordResult = vi.fn().mockResolvedValue({ ...submitted, status: "won" });

  render(
    <DashboardPage
      data={makeDashboard([readyToUpload, submitted], [readyToUpload, submitted])}
      onSelect={vi.fn()}
      onDownloadBidDocument={onDownloadBidDocument}
      onArchiveSubmitted={onArchiveSubmitted}
      onRecordResult={onRecordResult}
    />,
  );

  await user.click(screen.getByRole("button", { name: "查看项目列表" }));
  const manualList = screen.getByLabelText("可跟进项目列表");
  const readyToUploadRow = within(manualList).getByText("待上传的绿化工程").closest("article");
  expect(readyToUploadRow).not.toBeNull();
  await user.click(within(readyToUploadRow as HTMLElement).getByRole("button", { name: "待上传的绿化工程 当前阶段：人工操作" }));
  expect(within(screen.getByRole("dialog", { name: "项目工作流" })).getByRole("heading", { name: "人工操作" })).toBeVisible();
  await user.click(screen.getByRole("button", { name: "下载最终标书" }));
  expect(onDownloadBidDocument).toHaveBeenCalledWith(readyToUpload);
  expect(screen.getByText("邮箱投递状态（手动勾选）")).toBeVisible();
  expect(screen.getByRole("button", { name: "归档到已投项目" })).toBeDisabled();
  await user.click(screen.getByRole("radio", { name: "已投递" }));
  await user.click(screen.getByRole("button", { name: "归档到已投项目" }));
  expect(onArchiveSubmitted).toHaveBeenCalledWith(readyToUpload);
  expect(await screen.findByRole("status")).toHaveTextContent("邮箱投递已登记，项目已归档到已投项目");
  expect(screen.getByText("中标状态（手动勾选）")).toBeVisible();

  await user.click(screen.getByRole("button", { name: "关闭工作流" }));
  await user.click(screen.getByRole("button", { name: "查看项目列表" }));
  const submittedRow = within(screen.getByLabelText("可跟进项目列表")).getByText("已提交的绿化工程").closest("article");
  expect(submittedRow).not.toBeNull();
  await user.click(within(submittedRow as HTMLElement).getByRole("button", { name: "已提交的绿化工程 当前阶段：人工操作" }));
  await user.click(screen.getByRole("radio", { name: "已中标" }));
  await user.type(screen.getByLabelText("实际成本（万元）"), "120");
  await user.click(screen.getByRole("button", { name: "保存投标结果" }));
  expect(onRecordResult).toHaveBeenCalledWith(submitted, expect.objectContaining({ result: "won", actual_cost: 1_200_000 }));
});

test("construction organization drafting archives requirements and starts the real AI drafting action", async () => {
  const { DashboardPage } = await import("../pages/DashboardPage");
  const user = userEvent.setup();
  const drafting = makeOpportunity({
    id: 31,
    title: "六安市水环境综合治理工程",
    status: "drafting",
    source_url: "https://example.invalid/notices/LA-031",
    notice_files: [{
      id: "notice-1",
      original_filename: "招标文件.pdf",
      content_type: "application/pdf",
      size: 1024,
      sha256: "sha256-notice-1",
      created_at: "2026-08-28T08:00:00Z",
    }],
  });
  const uploaded = {
    ...drafting,
    notice_files: [...drafting.notice_files, {
      id: "requirements-31",
      original_filename: "施工组织设计要求.docx",
      content_type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      size: 12,
      sha256: "requirements-31",
      file_category: "construction_organization_requirements",
      created_at: "2026-09-16T08:00:00Z",
    }],
  };
  const generated = {
    ...uploaded,
    status: "ai_review",
    current_version: {
      id: "version-31",
      number: 3,
      content_hash: "hash-31",
      content: "draft",
      notes: "重点说明施工部署",
      created_by: "writer",
      created_at: "2026-09-16T08:01:00Z",
    },
  };
  const onUploadBackgroundFiles = vi.fn().mockResolvedValue(uploaded);
  const onStartConstructionDraft = vi.fn().mockResolvedValue(generated);
  render(<DashboardPage data={makeDashboard([drafting], [drafting])} onSelect={vi.fn()} onUploadBackgroundFiles={onUploadBackgroundFiles} onStartConstructionDraft={onStartConstructionDraft} />);

  expect(screen.getByText("1. 项目背景资料")).toBeVisible();
  expect(screen.getByText("2. 项目施工组织设计编制")).toBeVisible();
  expect(screen.getByText("3. AI审查")).toBeVisible();
  expect(screen.getByText("4. 人工审核")).toBeVisible();
  expect(screen.getByText("5. 人工操作")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "查看项目列表" }));
  const draftingRow = within(screen.getByLabelText("可跟进项目列表")).getByText(drafting.title).closest("article");
  expect(draftingRow).not.toBeNull();
  await user.click(within(draftingRow as HTMLElement).getByRole("button", { name: "开始填写" }));
  await user.click(screen.getByRole("button", { name: "开始标书编制" }));
  const workflow = screen.getByRole("dialog", { name: "项目工作流" });
  expect(within(workflow).getByRole("heading", { name: "项目施工组织设计编制" })).toBeVisible();
  await user.click(within(workflow).getByRole("button", { name: "返回项目背景资料" }));
  expect(within(workflow).getAllByRole("heading", { name: "项目背景资料" })).toHaveLength(2);
  await user.click(within(workflow).getByRole("button", { name: "开始标书编制" }));
  expect(within(workflow).getByRole("heading", { name: "项目施工组织设计编制" })).toBeVisible();
  expect(screen.getByLabelText("上传施工组织设计编制要求")).toHaveAttribute("type", "file");
  const requirements = new File(["requirements"], "施工组织设计要求.docx", { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
  await user.upload(screen.getByLabelText("上传施工组织设计编制要求"), requirements);
  await user.click(screen.getByRole("button", { name: "归档编制要求" }));
  expect(onUploadBackgroundFiles).toHaveBeenCalledWith(drafting, "construction_organization_requirements", [requirements]);
  expect(await screen.findByText("施工组织设计要求.docx")).toBeVisible();
  await user.type(screen.getByLabelText("人工编制要求或建议"), "重点说明施工部署");
  await user.click(screen.getByRole("button", { name: "开始 AI 编制" }));
  expect(onStartConstructionDraft).toHaveBeenCalledWith(uploaded, "重点说明施工部署");
  expect(within(screen.getByRole("dialog", { name: "项目工作流" })).getByRole("heading", { name: "AI审查" })).toBeVisible();
  expect(screen.getByRole("article", { name: "2. 项目施工组织设计编制 0 个项目" })).toBeVisible();
  expect(screen.getByRole("article", { name: "3. AI审查 1 个项目" })).toBeVisible();
  expect(await screen.findByRole("status")).toHaveTextContent("已生成 V3，现已进入 AI审查");
});

test("materials confirmation moves a project into drafting and can return it to background materials", async () => {
  const { DashboardPage } = await import("../pages/DashboardPage");
  const user = userEvent.setup();
  const material = makeOpportunity({ id: 36, title: "阶段回退项目", status: "material_confirmation" });
  const drafting = { ...material, status: "drafting" };
  const returned = { ...material, status: "material_confirmation" };
  const onConfirmMaterials = vi.fn().mockResolvedValue(drafting);
  const onReopenMaterials = vi.fn().mockResolvedValue(returned);

  render(
    <DashboardPage
      data={makeDashboard([material], [material])}
      onSelect={vi.fn()}
      onConfirmMaterials={onConfirmMaterials}
      onReopenMaterials={onReopenMaterials}
    />,
  );

  await user.click(screen.getByRole("button", { name: "查看项目列表" }));
  await user.click(within(screen.getByLabelText("可跟进项目列表")).getByRole("button", { name: "开始填写" }));
  await user.click(screen.getByRole("button", { name: "开始标书编制" }));

  expect(onConfirmMaterials).toHaveBeenCalledWith(material);
  expect(await within(screen.getByRole("dialog", { name: "项目工作流" })).findByRole("heading", { name: "项目施工组织设计编制" })).toBeVisible();
  expect(screen.getByRole("article", { name: "2. 项目施工组织设计编制 1 个项目" })).toBeVisible();

  await user.click(screen.getByRole("button", { name: "返回项目背景资料" }));

  expect(onReopenMaterials).toHaveBeenCalledWith(drafting);
  expect(await within(screen.getByRole("dialog", { name: "项目工作流" })).findAllByRole("heading", { name: "项目背景资料" })).toHaveLength(2);
  expect(screen.getByRole("article", { name: "1. 项目背景资料 1 个项目" })).toBeVisible();
});

test("starting a followed-up background project moves it into the drafting column", async () => {
  const { DashboardPage } = await import("../pages/DashboardPage");
  const user = userEvent.setup();
  const material = makeOpportunity({ id: 38, title: "待补资料跟进项目", status: "needs_data" });
  const drafting = { ...material, status: "drafting" };
  const onConfirmMaterials = vi.fn().mockResolvedValue(drafting);

  render(<DashboardPage data={makeDashboard([material], [material])} onSelect={vi.fn()} onConfirmMaterials={onConfirmMaterials} />);

  await user.click(screen.getByRole("button", { name: "查看项目列表" }));
  await user.click(within(screen.getByLabelText("可跟进项目列表")).getByRole("button", { name: "开始填写" }));
  await user.click(screen.getByRole("button", { name: "开始标书编制" }));

  expect(onConfirmMaterials).toHaveBeenCalledWith(material);
  expect(await within(screen.getByRole("dialog", { name: "项目工作流" })).findByRole("heading", { name: "项目施工组织设计编制" })).toBeVisible();
  expect(screen.getByRole("article", { name: "2. 项目施工组织设计编制 1 个项目" })).toBeVisible();
});

test("every workflow stage tab opens its corresponding workbench page", async () => {
  const { DashboardPage } = await import("../pages/DashboardPage");
  const user = userEvent.setup();
  const material = makeOpportunity({ id: 37, title: "阶段跳转项目", status: "material_confirmation" });

  render(<DashboardPage data={makeDashboard([material], [material])} onSelect={vi.fn()} />);

  await user.click(screen.getByRole("button", { name: "查看项目列表" }));
  await user.click(within(screen.getByLabelText("可跟进项目列表")).getByRole("button", { name: "开始填写" }));

  const workflow = screen.getByRole("dialog", { name: "项目工作流" });
  const destinations = [
    ["施工组织设计编制", "项目施工组织设计编制"],
    ["AI 审查", "AI审查"],
    ["人工审核", "人工审核"],
    ["人工上传", "人工操作"],
    ["项目背景资料", "项目背景资料"],
  ];

  const stepNavigation = within(workflow).getByRole("list", { name: "投标执行步骤" });
  for (const [tab, heading] of destinations) {
    await user.click(within(stepNavigation).getByRole("button", { name: new RegExp(tab) }));
    expect(within(workflow).getByRole("heading", { name: heading, level: 1 })).toBeVisible();
  }
});

test("dashboard keeps the captured workflow clickable when the real queues are empty", async () => {
  const { DashboardPage } = await import("../pages/DashboardPage");
  const user = userEvent.setup();
  const discovered = makeOpportunity({
    id: 41,
    title: "真实公告流程预演项目",
    status: "discovered",
    source_url: "https://example.invalid/notices/HF-041",
  });
  const onSubmitHumanReview = vi.fn();
  const onArchiveSubmitted = vi.fn();
  const onRecordResult = vi.fn();

  render(<DashboardPage data={makeDashboard([discovered], [discovered])} onSelect={vi.fn()} onSubmitHumanReview={onSubmitHumanReview} onArchiveSubmitted={onArchiveSubmitted} onRecordResult={onRecordResult} />);

  expect(screen.queryByRole("heading", { name: "AI 标书工作区" })).not.toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "AI审查" })).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "查看项目列表" }));
  const previewRow = within(screen.getByLabelText("可跟进项目列表")).getByText("真实公告流程预演项目").closest("article");
  expect(previewRow).not.toBeNull();
  await user.click(within(previewRow as HTMLElement).getByRole("button", { name: "开始填写" }));
  expect(within(screen.getByRole("dialog", { name: "项目工作流" })).getAllByRole("heading", { name: "项目背景资料" })).toHaveLength(2);
  await user.click(screen.getByRole("button", { name: "关闭工作流" }));
  await user.click(screen.getByRole("button", { name: "AI审查待确认 0 项，查看详情" }));
  const previewDialog = screen.getByRole("dialog", { name: "AI审查待确认 · 流程预演" });
  expect(within(previewDialog).getByText("真实公告流程预演项目")).toBeVisible();
  await user.click(within(previewDialog).getByRole("button", { name: "关闭" }));
  await user.click(screen.getByRole("button", { name: "查看项目列表" }));
  const previewWriterRow = within(screen.getByLabelText("可跟进项目列表")).getByText(discovered.title).closest("article");
  expect(previewWriterRow).not.toBeNull();
  await user.click(within(previewWriterRow as HTMLElement).getByRole("button", { name: "开始填写" }));
  await user.click(screen.getByRole("button", { name: "开始标书编制" }));
  expect(within(screen.getByRole("dialog", { name: "项目工作流" })).getByRole("heading", { name: "项目施工组织设计编制" })).toBeVisible();
  expect(screen.getByLabelText("人工编制要求或建议")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "开始 AI 编制" }));
  expect(within(screen.getByRole("dialog", { name: "项目工作流" })).getByRole("heading", { name: "AI审查" })).toBeVisible();
  expect(screen.getByRole("status")).toHaveTextContent("流程预演");
  expect(screen.getByRole("status")).toHaveTextContent("未发起模型调用");
  await user.click(screen.getByRole("button", { name: "开始 AI审查" }));
  expect(within(screen.getByRole("dialog", { name: "项目工作流" })).getByRole("heading", { name: "人工审核" })).toBeVisible();
  expect(screen.getByRole("status")).toHaveTextContent("AI审查流程预演");
  expect(screen.getByRole("status")).toHaveTextContent("未发起模型调用");
  await user.click(screen.getByRole("button", { name: "通过" }));
  await user.click(screen.getByRole("button", { name: "确认通过" }));
  expect(within(screen.getByRole("dialog", { name: "项目工作流" })).getByRole("heading", { name: "人工操作" })).toBeVisible();
  expect(screen.getByRole("status")).toHaveTextContent("人工审核流程预演已通过");
  expect(screen.getByText("邮箱投递状态（手动勾选）")).toBeVisible();
  expect(screen.getByText("中标状态（手动勾选）")).toBeVisible();
  expect(screen.getByRole("button", { name: "下载最终标书" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "归档到已投项目" })).toBeDisabled();
  await user.click(screen.getByRole("radio", { name: "已投递" }));
  await user.click(screen.getByRole("radio", { name: "已中标" }));
  await user.click(screen.getByRole("button", { name: "归档到已投项目" }));
  expect(await screen.findByText(/邮箱投递流程预演已登记，项目已归档到仪表盘“已投项目”/)).toBeVisible();
  expect(onArchiveSubmitted).not.toHaveBeenCalled();
  expect(onRecordResult).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "关闭工作流" }));
  await user.click(screen.getByRole("button", { name: "已投项目 1 项，查看详情" }));
  expect(within(screen.getByRole("dialog", { name: "已投项目" })).getByText("真实公告流程预演项目")).toBeVisible();
  expect(onSubmitHumanReview).not.toHaveBeenCalled();
});

test("workflow preview passes a project through all five stages without calling real actions", async () => {
  const { DashboardPage } = await import("../pages/DashboardPage");
  const user = userEvent.setup();
  const material = makeOpportunity({ id: 49, title: "五步流程预演项目", status: "material_confirmation" });
  const onConfirmMaterials = vi.fn();
  const onStartConstructionDraft = vi.fn();
  const onStartReview = vi.fn();
  const onSubmitHumanReview = vi.fn();

  render(
    <DashboardPage
      data={makeDashboard([material], [material])}
      onSelect={vi.fn()}
      onConfirmMaterials={onConfirmMaterials}
      onStartConstructionDraft={onStartConstructionDraft}
      onStartReview={onStartReview}
      onSubmitHumanReview={onSubmitHumanReview}
    />,
  );

  await user.click(screen.getByRole("button", { name: "查看项目列表" }));
  await user.click(within(screen.getByLabelText("可跟进项目列表")).getByRole("button", { name: "开始填写" }));
  await user.click(screen.getByRole("button", { name: "流程预演通过，进入项目施工组织设计编制" }));
  expect(within(screen.getByRole("dialog", { name: "项目工作流" })).getByRole("heading", { name: "项目施工组织设计编制" })).toBeVisible();
  expect(screen.getByRole("article", { name: "1. 项目背景资料 0 个项目" })).toBeVisible();
  expect(screen.getByRole("article", { name: "2. 项目施工组织设计编制 1 个项目" })).toBeVisible();

  await user.click(screen.getByRole("button", { name: "流程预演通过，进入AI审查" }));
  expect(within(screen.getByRole("dialog", { name: "项目工作流" })).getByRole("heading", { name: "AI审查" })).toBeVisible();
  expect(screen.getByRole("article", { name: "2. 项目施工组织设计编制 0 个项目" })).toBeVisible();
  expect(screen.getByRole("article", { name: "3. AI审查 1 个项目" })).toBeVisible();

  await user.click(screen.getByRole("button", { name: "流程预演通过，进入人工审核" }));
  expect(within(screen.getByRole("dialog", { name: "项目工作流" })).getByRole("heading", { name: "人工审核" })).toBeVisible();
  expect(screen.getByRole("article", { name: "3. AI审查 0 个项目" })).toBeVisible();
  expect(screen.getByRole("article", { name: "4. 人工审核 1 个项目" })).toBeVisible();

  await user.click(screen.getByRole("button", { name: "流程预演通过，进入人工操作" }));
  expect(within(screen.getByRole("dialog", { name: "项目工作流" })).getByRole("heading", { name: "人工操作" })).toBeVisible();
  expect(screen.getByRole("article", { name: "4. 人工审核 0 个项目" })).toBeVisible();
  expect(screen.getByRole("article", { name: "5. 人工操作 1 个项目" })).toBeVisible();
  expect(onConfirmMaterials).not.toHaveBeenCalled();
  expect(onStartConstructionDraft).not.toHaveBeenCalled();
  expect(onStartReview).not.toHaveBeenCalled();
  expect(onSubmitHumanReview).not.toHaveBeenCalled();
});

test("human review downloads the reviewed bid and returns revised work to drafting", async () => {
  const { DashboardPage } = await import("../pages/DashboardPage");
  const user = userEvent.setup();
  const reviewed = makeOpportunity({
    id: 51,
    title: "人工审核闭环项目",
    status: "final_review",
    review_issues: [{ severity: "warning", title: "工期表述待统一", location: "施工组织设计" }],
    current_version: {
      id: "version-51",
      number: 2,
      content_hash: "hash-51",
      content: "已完成 AI 审查的标书正文",
      notes: "",
      created_by: "writer",
      created_at: "2026-09-16T08:00:00Z",
    },
  });
  const returnedToDrafting = {
    ...reviewed,
    status: "drafting",
    review_issues: [],
    notice_files: [{
      id: "human-review-file-51",
      original_filename: "人工审核-标书修改意见.txt",
      content_type: "text/plain",
      size: 48,
      sha256: "human-review-file-51",
      file_category: "human_review_revision",
      created_at: "2026-09-16T09:00:00Z",
    }],
  };
  const onDownloadBidDocument = vi.fn().mockResolvedValue(undefined);
  const onSubmitHumanReview = vi.fn().mockResolvedValue(returnedToDrafting);
  render(<DashboardPage data={makeDashboard([reviewed], [reviewed])} onSelect={vi.fn()} onDownloadBidDocument={onDownloadBidDocument} onSubmitHumanReview={onSubmitHumanReview} />);

  await user.click(screen.getByRole("button", { name: "查看项目列表" }));
  const reviewedRow = within(screen.getByLabelText("可跟进项目列表")).getByText("人工审核闭环项目").closest("article");
  expect(reviewedRow).not.toBeNull();
  await user.click(within(reviewedRow as HTMLElement).getByRole("button", { name: "人工审核闭环项目 当前阶段：人工审核" }));
  const workflow = screen.getByRole("dialog", { name: "项目工作流" });
  expect(within(workflow).getByRole("heading", { name: "人工审核" })).toBeVisible();
  await user.click(within(workflow).getByRole("button", { name: "下载标书" }));
  expect(onDownloadBidDocument).toHaveBeenCalledWith(reviewed);
  await user.click(within(workflow).getByRole("button", { name: "标书修改并重新生成" }));
  const revisedFile = new File(["revised bid"], "更新后的标书.docx", { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
  await user.upload(within(workflow).getByLabelText("上传修改后的标书"), revisedFile);
  await user.type(within(workflow).getByLabelText("标书修改要求或限制"), "工期与项目经理业绩必须前后一致");
  await user.click(within(workflow).getByRole("button", { name: "归档修改并回到编制" }));
  expect(onSubmitHumanReview).toHaveBeenCalledWith(reviewed, "revise", "工期与项目经理业绩必须前后一致", [revisedFile]);
  expect(await within(workflow).findByRole("heading", { name: "项目施工组织设计编制" })).toBeVisible();
  expect(within(workflow).getByRole("region", { name: "人工审核回传资料" })).toHaveTextContent("人工审核-标书修改意见.txt");
});

test("AI review exposes dual expert roles and applies human rules through the real review action", async () => {
  const { DashboardPage } = await import("../pages/DashboardPage");
  const user = userEvent.setup();
  const reviewable = makeOpportunity({
    id: 52,
    title: "人工规则审查项目",
    status: "ai_review",
    current_version: {
      id: "version-52",
      number: 1,
      content_hash: "hash-52",
      content: "施工组织设计正文",
      notes: "",
      created_by: "writer",
      created_at: "2026-09-16T08:00:00Z",
    },
  });
  const reviewed = { ...reviewable, status: "final_review", review_issues: [] };
  const onStartReview = vi.fn().mockResolvedValue(reviewed);

  render(
    <DashboardPage
      data={makeDashboard([reviewable], [reviewable])}
      onSelect={vi.fn()}
      onStartReview={onStartReview}
    />,
  );

  await user.click(screen.getByRole("button", { name: "查看项目列表" }));
  const reviewableRow = within(screen.getByLabelText("可跟进项目列表")).getByText("人工规则审查项目").closest("article");
  expect(reviewableRow).not.toBeNull();
  await user.click(within(reviewableRow as HTMLElement).getByRole("button", { name: "人工规则审查项目 当前阶段：AI审查" }));
  const workflow = screen.getByRole("dialog", { name: "项目工作流" });
  expect(within(workflow).getByRole("heading", { name: "AI审查" })).toBeVisible();
  expect(within(workflow).getByText("项目现场施工技术负责人")).toBeVisible();
  expect(within(workflow).getByText("评标专家")).toBeVisible();
  expect(within(workflow).queryByRole("heading", { name: "逐项审查清单" })).not.toBeInTheDocument();
  expect(within(workflow).queryByRole("button", { name: "下载审查摘要" })).not.toBeInTheDocument();
  expect(within(workflow).queryByRole("button", { name: "打开项目正式修正" })).not.toBeInTheDocument();
  const rules = within(workflow).getByLabelText("人工添加规则");
  await user.type(rules, "不得出现公司名称；不得出现项目地域名称");
  await user.click(within(workflow).getByRole("button", { name: "开始 AI审查" }));
  expect(onStartReview).toHaveBeenCalledWith(reviewable, "不得出现公司名称；不得出现项目地域名称");
  expect(within(workflow).getByRole("heading", { name: "人工审核" })).toBeVisible();
  expect(await within(workflow).findByRole("status")).toHaveTextContent("AI审查已完成，结果已进入人工审核");
});

function makeOpportunity(overrides: Partial<DashboardData["recent_opportunities"][number]>) {
  return {
    id: 1,
    external_id: "HF-001",
    source_code: "hefei",
    title: "测试项目",
    region: "合肥市",
    category: "景观绿化工程",
    amount: 20_000_000,
    deadline: "2026-09-18T09:30:00+08:00",
    source_url: "",
    status: "material_confirmation",
    notice_version: 1,
    qualification: { overall: "met", items: [] },
    financial: { recommendation: "needs_data", status: "insufficient_data" },
    review_issues: [],
    notice_files: [],
    current_version: null,
    final_approval: null,
    created_at: "2026-08-20T00:00:00Z",
    updated_at: "2026-08-20T00:00:00Z",
    ...overrides,
  };
}

function makeDashboard(
  opportunities: DashboardData["recent_opportunities"],
  followable: DashboardData["recent_opportunities"],
) {
  const emptyCounts = {
    discovered: opportunities.length,
    followable: followable.length,
    pending: opportunities.filter((item) => item.status === "material_confirmation").length,
    processing: 0,
    submitted: 0,
    archived: 0,
    due_pending: opportunities.length,
    maintenance: 0,
  };
  return {
    current_user: { id: 1, username: "admin", full_name: "系统管理员", role: "admin" },
    counts: emptyCounts,
    work_buckets: {
      discovered: opportunities,
      followable,
      pending: opportunities.filter((item) => item.status === "material_confirmation"),
      processing: [],
      submitted: [],
      archived: [],
      due_pending: opportunities,
      maintenance: [],
    },
    recent_opportunities: opportunities,
  } as DashboardData;
}
