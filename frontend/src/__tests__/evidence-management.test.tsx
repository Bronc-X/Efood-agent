import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { EvidencePage } from "../pages/EvidencePage";
import type { ComponentProps, ComponentType } from "react";


afterEach(cleanup);


const evidence = [{
  id: 7,
  type: "qualification",
  name: "市政公用工程施工总承包",
  reference_no: "D234000001",
  valid_until: "2028-08-20T00:00:00+08:00",
  status: "valid",
  source_file: "资质证书.pdf",
  metadata: {
    attachments: [
      { id: "file-1", original_filename: "资质证书.pdf", size: 1024, sha256: "a".repeat(64) },
      { id: "file-2", original_filename: "资质附页.jpg", size: 2048, sha256: "b".repeat(64) },
    ],
  },
}];


test("enterprise evidence management is available only to administrators", () => {
  const onCreate = vi.fn();
  const onEdit = vi.fn();
  const { rerender } = render(
    <EvidencePage evidence={evidence} role="admin" onCreate={onCreate} onEdit={onEdit} />,
  );

  expect(screen.getByRole("button", { name: "新增企业资质" })).toBeVisible();
  expect(screen.getByRole("button", { name: "编辑市政公用工程施工总承包" })).toBeVisible();

  rerender(
    <EvidencePage evidence={evidence} role="collector" onCreate={onCreate} onEdit={onEdit} />,
  );
  expect(screen.queryByRole("button", { name: "新增企业资质" })).not.toBeInTheDocument();
});


test("structured enterprise categories expose their dedicated child editors", async () => {
  const user = userEvent.setup();
  const onCreateStructured = vi.fn();
  render(
    <EvidencePage evidence={[]} role="admin" onCreate={vi.fn()} onEdit={vi.fn()} onCreateStructured={onCreateStructured} />,
  );

  await user.click(screen.getByRole("button", { name: "新增企业基本信息" }));
  expect(onCreateStructured).toHaveBeenLastCalledWith("company");
  await user.click(screen.getByRole("tab", { name: /企业业绩/ }));
  await user.click(screen.getByRole("button", { name: "新增企业业绩" }));
  expect(onCreateStructured).toHaveBeenLastCalledWith("performance");
  await user.click(screen.getByRole("tab", { name: /企业荣誉/ }));
  await user.click(screen.getByRole("button", { name: "新增企业荣誉" }));
  expect(onCreateStructured).toHaveBeenLastCalledWith("honor");
  await user.click(screen.getByRole("tab", { name: /人员信息/ }));
  await user.click(screen.getByRole("button", { name: "新增人员信息" }));
  expect(onCreateStructured).toHaveBeenLastCalledWith("personnel");
});


test("enterprise evidence is organized into the six business categories", async () => {
  const user = userEvent.setup();
  const categorizedEvidence = [
    ...evidence,
    { ...evidence[0], id: 8, type: "company", name: "企业营业执照" },
    { ...evidence[0], id: 9, type: "performance", name: "道路绿化项目业绩" },
    { ...evidence[0], id: 10, type: "honor", name: "优秀施工企业荣誉" },
    { ...evidence[0], id: 11, type: "personnel", name: "项目负责人证书" },
    { ...evidence[0], id: 12, type: "equipment", name: "机械设备清单" },
  ];
  render(
    <EvidencePage evidence={categorizedEvidence} role="admin" onCreate={vi.fn()} onEdit={vi.fn()} />,
  );

  expect(within(screen.getByRole("tablist", { name: "企业资料分类" })).getAllByRole("tab")).toHaveLength(6);
  expect(screen.getByRole("tab", { name: /企业基本信息/ })).toBeVisible();
  expect(screen.getByRole("tab", { name: /企业资质/ })).toBeVisible();
  expect(screen.getByRole("tab", { name: /企业业绩/ })).toBeVisible();
  expect(screen.getByRole("tab", { name: /企业荣誉/ })).toBeVisible();
  expect(screen.getByRole("tab", { name: /人员信息/ })).toBeVisible();
  expect(screen.getByRole("tab", { name: /其它信息/ })).toBeVisible();
  expect(screen.getByText("企业营业执照")).toBeVisible();

  await user.click(screen.getByRole("tab", { name: /人员信息/ }));
  expect(screen.getByText("项目负责人证书")).toBeVisible();
  expect(screen.queryByText("企业营业执照")).not.toBeInTheDocument();

  await user.click(screen.getByRole("tab", { name: /其它信息/ }));
  expect(screen.getByText("机械设备清单")).toBeVisible();
});


test("enterprise evidence lists and downloads each attachment", async () => {
  const onDownload = vi.fn();
  const user = userEvent.setup();
  render(
    <EvidencePage
      evidence={evidence}
      role="admin"
      onCreate={vi.fn()}
      onEdit={vi.fn()}
      onDownload={onDownload}
    />,
  );

  expect(screen.getByText("份文件")).toBeVisible();
  expect(screen.queryByText("资质附页.jpg")).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "打开市政公用工程施工总承包文件夹" }));
  expect(screen.getByRole("dialog", { name: "市政公用工程施工总承包" })).toBeVisible();
  expect(screen.getByRole("region", { name: "已录入文件" })).toBeVisible();
  expect(screen.getByText("资质附页.jpg")).toBeVisible();
  await screen.getByRole("button", { name: "下载资质附页.jpg" }).click();
  expect(onDownload).toHaveBeenCalledWith(evidence[0], expect.objectContaining({ id: "file-2" }));
});


test("project packages have a dedicated ledger and management entry", async () => {
  const onCreateProject = vi.fn();
  const onEditProject = vi.fn();
  const ProjectEvidencePage = EvidencePage as ComponentType<ComponentProps<typeof EvidencePage> & {
    onCreateProject: (category: "won" | "participated" | "other") => void;
    onEditProject: (item: typeof evidence[number]) => void;
  }>;
  const project = {
    id: 9,
    type: "performance",
    name: "滨湖新区道路绿化提升项目",
    reference_no: "ZH-2025-018",
    valid_until: null,
    status: "needs_review",
    source_file: "竣工验收.jpg",
    metadata: {
      record_kind: "project_package",
      project: {
        archive_category: "won" as const,
        category: "道路绿化",
        region: "合肥市",
        owner: "合肥市某建设单位",
        contract_amount: 28_600_000,
        completion_date: "2025-06-30",
      },
      ingestion: {
        folder_name: "滨湖项目",
        status: "ready_with_warnings",
        file_count: 2,
        indexed_file_count: 2,
        manual_review_file_count: 0,
        task_id: "task-1",
      },
      auto_approval: { status: "approved" as const, reason: "人工上传成功后自动通过，无需审核" },
      ai_analysis: {
        summary: "已完工道路绿化项目资料包。",
        project_facts: ["包含合同与验收材料"],
        missing_items: ["回款证明待核验"],
        citations: ["合同/施工合同.pdf"],
      },
      attachments: [
        { id: "project-file-1", original_filename: "施工合同.pdf", relative_path: "合同/施工合同.pdf", size: 4096, sha256: "c".repeat(64) },
        { id: "project-file-2", original_filename: "竣工验收.jpg", relative_path: "验收/竣工验收.jpg", size: 2048, sha256: "d".repeat(64) },
      ],
    },
  };

  render(
    <ProjectEvidencePage
      evidence={[...evidence, project]}
      role="admin"
      onCreate={vi.fn()}
      onEdit={vi.fn()}
      onCreateProject={onCreateProject}
      onEditProject={onEditProject}
    />,
  );

  expect(screen.getByRole("heading", { name: "项目资料包" })).toBeVisible();
  expect(screen.getByText("2,860 万元")).toBeVisible();
  expect(screen.getByText("合肥市某建设单位")).toBeVisible();
  expect(screen.getByText("滨湖项目")).toBeVisible();
  expect(screen.getByText("资料已通过，部分文件待转换")).toBeVisible();
  expect(screen.getByText("已自动通过")).toBeVisible();
  expect(screen.getByText("已完工道路绿化项目资料包。")).toBeVisible();
  expect(screen.getByText(/回款证明待核验/)).toBeVisible();
  await screen.getByRole("button", { name: "导入中标项目资料" }).click();
  await screen.getByRole("button", { name: "编辑滨湖新区道路绿化提升项目" }).click();
  expect(onCreateProject).toHaveBeenCalledWith("won");
  expect(onEditProject).toHaveBeenCalledWith(project);
});


test("evidence policy explains automatic acceptance without review", () => {
  render(<EvidencePage evidence={evidence} role="admin" onCreate={vi.fn()} onEdit={vi.fn()} />);

  expect(screen.getByText(/人工上传成功后自动通过，无需审核/)).toBeVisible();
  expect(screen.getByText(/并可由 Agent 引用/)).toBeVisible();
});


test("project packages are separated into won participated and other archives", async () => {
  const user = userEvent.setup();
  const onCreateProject = vi.fn();
  const baseProject = {
    id: 20,
    type: "performance",
    name: "中标道路绿化项目",
    reference_no: "WON-001",
    valid_until: null,
    status: "needs_review",
    source_file: "中标项目",
    metadata: {
      record_kind: "project_package",
      project: { archive_category: "won" as const, category: "道路绿化" },
      attachments: [],
    },
  };
  const participatedProject = {
    ...baseProject,
    id: 21,
    name: "参标公园景观项目",
    reference_no: "BID-001",
    metadata: { ...baseProject.metadata, project: { archive_category: "participated" as const, category: "公园景观" } },
  };
  const legacyProject = {
    ...baseProject,
    id: 22,
    name: "历史项目资料",
    reference_no: "OTHER-001",
    metadata: { ...baseProject.metadata, project: { category: "其它景观绿化" } },
  };
  render(
    <EvidencePage evidence={[baseProject, participatedProject, legacyProject]} role="admin" onCreate={vi.fn()} onEdit={vi.fn()} onCreateProject={onCreateProject} />,
  );

  const tabs = within(screen.getByRole("tablist", { name: "项目资料分类" }));
  expect(tabs.getByRole("tab", { name: /中标项目资料 1/ })).toBeVisible();
  expect(tabs.getByRole("tab", { name: /参标项目资料 1/ })).toBeVisible();
  expect(tabs.getByRole("tab", { name: /其它项目资料 1/ })).toBeVisible();
  expect(screen.getByText("中标道路绿化项目")).toBeVisible();
  expect(screen.queryByText("参标公园景观项目")).not.toBeInTheDocument();

  await user.click(tabs.getByRole("tab", { name: /参标项目资料/ }));
  expect(screen.getByText("参标公园景观项目")).toBeVisible();
  expect(screen.queryByText("中标道路绿化项目")).not.toBeInTheDocument();

  await user.click(tabs.getByRole("tab", { name: /其它项目资料/ }));
  expect(screen.getByText("历史项目资料")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "导入其它项目资料" }));
  expect(onCreateProject).toHaveBeenCalledWith("other");
});


test("administrator deletes one file from a qualification folder after confirmation", async () => {
  const user = userEvent.setup();
  const onDeleteAttachment = vi.fn();
  render(
    <EvidencePage
      evidence={evidence}
      role="admin"
      onCreate={vi.fn()}
      onEdit={vi.fn()}
      onDeleteAttachment={onDeleteAttachment}
    />,
  );

  expect(screen.queryByRole("button", { name: "删除市政公用工程施工总承包" })).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "选择删除市政公用工程施工总承包中的文件" }));
  expect(screen.getByRole("dialog", { name: "市政公用工程施工总承包" })).toBeVisible();
  await user.click(screen.getByRole("button", { name: "删除文件：资质附页.jpg" }));

  const cancelDialog = screen.getByRole("dialog", { name: "确认删除文件" });
  expect(cancelDialog).toHaveTextContent("资质附页.jpg");
  expect(cancelDialog).toHaveTextContent("当前资料名片及其他已录入文件不会受影响");
  await user.click(screen.getByRole("button", { name: "暂不删除" }));
  expect(onDeleteAttachment).not.toHaveBeenCalled();

  await user.click(screen.getByRole("button", { name: "删除文件：资质附页.jpg" }));
  await user.click(screen.getByRole("button", { name: "确认删除文件" }));
  expect(onDeleteAttachment).toHaveBeenCalledWith(
    evidence[0],
    expect.objectContaining({ id: "file-2", original_filename: "资质附页.jpg" }),
  );
  expect(screen.getByText("资质证书.pdf")).toBeVisible();
});


test("administrator must confirm before deleting a project package", async () => {
  const user = userEvent.setup();
  const onDelete = vi.fn();
  const project = {
    id: 9,
    type: "performance",
    name: "滨湖新区道路绿化提升项目",
    reference_no: "ZH-2025-018",
    valid_until: null,
    status: "needs_review",
    source_file: "滨湖项目",
    metadata: {
      record_kind: "project_package",
      attachments: [{ id: "project-file", original_filename: "合同.pdf", size: 4096, sha256: "c".repeat(64) }],
    },
  };
  const siblingProject = {
    ...project,
    id: 10,
    name: "蜀山区街头绿地项目",
    reference_no: "ZH-2025-019",
    metadata: {
      ...project.metadata,
      attachments: [{ id: "sibling-file", original_filename: "验收单.pdf", size: 2048, sha256: "d".repeat(64) }],
    },
  };
  render(
    <EvidencePage
      evidence={[...evidence, project, siblingProject]}
      role="admin"
      onCreate={vi.fn()}
      onEdit={vi.fn()}
      onDelete={onDelete}
    />,
  );

  await user.click(screen.getByRole("button", { name: "删除当前项目：滨湖新区道路绿化提升项目" }));
  const confirmDialog = screen.getByRole("dialog", { name: "确认删除当前项目" });
  expect(confirmDialog).toHaveTextContent("仅删除当前项目资料包及项目内的 1 份附件");
  expect(confirmDialog).toHaveTextContent("其他已录入项目不会受影响");
  expect(screen.getByText("蜀山区街头绿地项目")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "确认删除当前项目" }));
  expect(onDelete).toHaveBeenCalledWith(project);
});
