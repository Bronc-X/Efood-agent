import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { EvidenceDialog } from "../components/EvidenceDialog";
import type { ComponentProps, ComponentType } from "react";


afterEach(cleanup);


test("evidence dialog submits all selected source files", async () => {
  const user = userEvent.setup();
  const onSubmit = vi.fn();
  const files = [
    new File(["qualification"], "资质证书.pdf", { type: "application/pdf" }),
    new File(["appendix"], "资质附页.jpg", { type: "image/jpeg" }),
  ];
  render(<EvidenceDialog item={null} onClose={vi.fn()} onSubmit={onSubmit} busy={false} />);

  await user.type(screen.getByLabelText("资料名称"), "市政公用工程施工总承包");
  await user.upload(screen.getByLabelText("证明文件"), files);
  expect(screen.getByText("已选择 2 份文件")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "保存资料" }));

  expect(onSubmit).toHaveBeenCalledWith(
    expect.objectContaining({ name: "市政公用工程施工总承包" }),
    files,
  );
});


test("evidence dialog accepts arbitrary file formats for manual processing", async () => {
  const user = userEvent.setup();
  const onSubmit = vi.fn();
  const notes = new File(["notes"], "补充说明.txt", { type: "text/plain" });
  render(<EvidenceDialog item={null} onClose={vi.fn()} onSubmit={onSubmit} busy={false} />);

  await user.type(screen.getByLabelText("资料名称"), "企业补充说明");
  await user.upload(screen.getByLabelText("证明文件"), notes);
  await user.click(screen.getByRole("button", { name: "保存资料" }));

  expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ name: "企业补充说明" }), [notes]);
});


test("evidence dialog preserves the selected validity date in the submitted payload", async () => {
  const user = userEvent.setup();
  const onSubmit = vi.fn();
  render(<EvidenceDialog item={null} onClose={vi.fn()} onSubmit={onSubmit} busy={false} />);

  await user.type(screen.getByLabelText("资料名称"), "园林绿化工程履约能力证明");
  await user.type(screen.getByLabelText("有效期"), "2028-08-20");
  await user.click(screen.getByRole("button", { name: "保存资料" }));

  expect(onSubmit).toHaveBeenCalledWith(
    expect.objectContaining({ valid_until: "2028-08-20T00:00:00.000Z" }),
    [],
  );
});


test("project package dialog submits structured project data with a complete folder", async () => {
  const user = userEvent.setup();
  const onSubmit = vi.fn();
  const ProjectDialog = EvidenceDialog as ComponentType<ComponentProps<typeof EvidenceDialog> & { mode: "project" }>;
  const files = [
    new File(["contract"], "施工合同.pdf", { type: "application/pdf" }),
    new File(["acceptance"], "竣工验收.jpg", { type: "image/jpeg" }),
  ];
  Object.defineProperty(files[0], "webkitRelativePath", { value: "滨湖项目/合同/施工合同.pdf" });
  Object.defineProperty(files[1], "webkitRelativePath", { value: "滨湖项目/验收/竣工验收.jpg" });
  render(<ProjectDialog mode="project" item={null} onClose={vi.fn()} onSubmit={onSubmit} busy={false} />);

  await user.type(screen.getByLabelText("项目名称"), "滨湖新区道路绿化提升项目");
  await user.type(screen.getByLabelText("项目编号"), "ZH-2025-018");
  await user.type(screen.getByLabelText("项目地区"), "合肥市");
  await user.type(screen.getByLabelText("建设单位"), "合肥市某建设单位");
  await user.type(screen.getByLabelText("合同金额（万元）"), "2860");
  await user.type(screen.getByLabelText("完工日期"), "2025-06-30");
  await user.upload(screen.getByLabelText("选择完整项目文件夹"), files);
  expect(screen.getByText("已选择 2 份项目文件")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "加入项目列表" }));
  await user.click(screen.getByRole("button", { name: "录入 1 个项目" }));

  expect(onSubmit).toHaveBeenCalledWith(
    expect.objectContaining({
      evidence_type: "performance",
      name: "滨湖新区道路绿化提升项目",
      reference_no: "ZH-2025-018",
      status: "needs_review",
      metadata: expect.objectContaining({
        record_kind: "project_package",
        project: expect.objectContaining({
          region: "合肥市",
          owner: "合肥市某建设单位",
          contract_amount: 28_600_000,
          completion_date: "2025-06-30",
        }),
      }),
    }),
    files,
  );
});


test("project package accepts a 700 MB file under the 900 MB per-file limit", async () => {
  const user = userEvent.setup();
  const onSubmit = vi.fn();
  const ProjectDialog = EvidenceDialog as ComponentType<ComponentProps<typeof EvidenceDialog> & { mode: "project" }>;
  const file = new File(["contract"], "施工合同.pdf", { type: "application/pdf" });
  Object.defineProperty(file, "size", { value: 700 * 1024 * 1024 });
  Object.defineProperty(file, "webkitRelativePath", { value: "滨湖项目/合同/施工合同.pdf" });
  render(<ProjectDialog mode="project" item={null} onClose={vi.fn()} onSubmit={onSubmit} busy={false} />);

  await user.upload(screen.getByLabelText("选择完整项目文件夹"), file);

  expect(screen.getByText("保留所有子目录，单份文件上限 900 MB")).toBeVisible();
  expect(screen.getByText("已选择 1 份项目文件")).toBeVisible();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});


test("new project package requires at least one project file", async () => {
  const user = userEvent.setup();
  const onSubmit = vi.fn();
  const ProjectDialog = EvidenceDialog as ComponentType<ComponentProps<typeof EvidenceDialog> & { mode: "project" }>;
  render(<ProjectDialog mode="project" item={null} onClose={vi.fn()} onSubmit={onSubmit} busy={false} />);

  await user.type(screen.getByLabelText("项目名称"), "公园生态修复项目");
  await user.click(screen.getByRole("button", { name: "加入项目列表" }));

  expect(screen.getByRole("alert")).toHaveTextContent("请选择完整项目文件夹");
  expect(onSubmit).not.toHaveBeenCalled();
});


test("new project package accepts one complete folder and shows its structure", async () => {
  const user = userEvent.setup();
  const onSubmit = vi.fn();
  const ProjectDialog = EvidenceDialog as ComponentType<ComponentProps<typeof EvidenceDialog> & { mode: "project" }>;
  const files = [
    new File(["notice"], "招标文件.pdf", { type: "application/pdf" }),
    new File(["bill"], "工程量清单.xlsx", { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
    new File(["photo"], "现场照片.jpg", { type: "image/jpeg" }),
  ];
  Object.defineProperty(files[0], "webkitRelativePath", { value: "滨湖项目/招标文件/招标文件.pdf" });
  Object.defineProperty(files[1], "webkitRelativePath", { value: "滨湖项目/清单/工程量清单.xlsx" });
  Object.defineProperty(files[2], "webkitRelativePath", { value: "滨湖项目/现场资料/现场照片.jpg" });
  render(<ProjectDialog mode="project" item={null} onClose={vi.fn()} onSubmit={onSubmit} busy={false} />);

  expect(screen.queryByLabelText("选择多个项目文件")).not.toBeInTheDocument();
  await user.type(screen.getByLabelText("项目名称"), "滨湖新区道路绿化提升项目");
  await user.upload(screen.getByLabelText("选择完整项目文件夹"), files);

  expect(screen.getByText("滨湖项目")).toBeVisible();
  expect(screen.getByText("3 份文件 · 3 个子目录")).toBeVisible();
  expect(screen.getByText("Agent 将按整个文件夹建立一份项目上下文")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "加入项目列表" }));
  await user.click(screen.getByRole("button", { name: "录入 1 个项目" }));

  expect(onSubmit).toHaveBeenCalledWith(
    expect.objectContaining({
      name: "滨湖新区道路绿化提升项目",
      metadata: expect.objectContaining({ record_kind: "project_package" }),
    }),
    files,
  );
});


test("project package rejects files selected from different root folders", async () => {
  const user = userEvent.setup();
  const onSubmit = vi.fn();
  const ProjectDialog = EvidenceDialog as ComponentType<ComponentProps<typeof EvidenceDialog> & { mode: "project" }>;
  const files = [
    new File(["contract"], "合同.pdf", { type: "application/pdf" }),
    new File(["acceptance"], "验收.pdf", { type: "application/pdf" }),
  ];
  Object.defineProperty(files[0], "webkitRelativePath", { value: "项目甲/合同.pdf" });
  Object.defineProperty(files[1], "webkitRelativePath", { value: "项目乙/验收.pdf" });
  render(<ProjectDialog mode="project" item={null} onClose={vi.fn()} onSubmit={onSubmit} busy={false} />);

  await user.type(screen.getByLabelText("项目名称"), "混合目录项目");
  await user.upload(screen.getByLabelText("选择完整项目文件夹"), files);

  expect(screen.getByRole("alert")).toHaveTextContent("请选择同一个项目文件夹");
  expect(onSubmit).not.toHaveBeenCalled();
});


test("project package accepts arbitrary file formats for later manual processing", async () => {
  const user = userEvent.setup();
  const onSubmit = vi.fn();
  const ProjectDialog = EvidenceDialog as ComponentType<ComponentProps<typeof EvidenceDialog> & { mode: "project" }>;
  const supported = new File(["contract"], "合同.pdf", { type: "application/pdf" });
  const unsupported = new File(["notes"], "说明.txt", { type: "text/plain" });
  Object.defineProperty(supported, "webkitRelativePath", { value: "项目甲/合同/合同.pdf" });
  Object.defineProperty(unsupported, "webkitRelativePath", { value: "项目甲/说明.txt" });
  render(<ProjectDialog mode="project" item={null} onClose={vi.fn()} onSubmit={onSubmit} busy={false} />);

  const folderInput = screen.getByLabelText("选择完整项目文件夹");
  expect(folderInput).not.toHaveAttribute("accept");
  await user.type(screen.getByLabelText("项目名称"), "任意格式资料项目");
  await user.upload(folderInput, [supported, unsupported]);

  expect(screen.getByText("已选择 2 份项目文件")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "加入项目列表" }));
  await user.click(screen.getByRole("button", { name: "录入 1 个项目" }));
  expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ name: "任意格式资料项目" }), [supported, unsupported]);
});


test("new project package dialog batches independent project folders without mixing files", async () => {
  const user = userEvent.setup();
  const onSubmit = vi.fn();
  const onSubmitBatch = vi.fn();
  const BatchProjectDialog = EvidenceDialog as ComponentType<ComponentProps<typeof EvidenceDialog> & {
    mode: "project";
    onSubmitBatch: (projects: Array<{ payload: Record<string, unknown>; files: File[] }>) => void;
  }>;
  const projectA = new File(["contract-a"], "施工合同.pdf", { type: "application/pdf" });
  const projectB = new File(["contract-b"], "养护合同.pdf", { type: "application/pdf" });
  Object.defineProperty(projectA, "webkitRelativePath", { value: "道路绿化项目/合同/施工合同.pdf" });
  Object.defineProperty(projectB, "webkitRelativePath", { value: "公园养护项目/合同/养护合同.pdf" });

  render(
    <BatchProjectDialog
      mode="project"
      item={null}
      onClose={vi.fn()}
      onSubmit={onSubmit}
      onSubmitBatch={onSubmitBatch}
      busy={false}
    />,
  );

  await user.type(screen.getByLabelText("项目名称"), "道路绿化提升项目");
  await user.upload(screen.getByLabelText("选择完整项目文件夹"), projectA);
  await user.click(screen.getByRole("button", { name: "加入项目列表" }));

  await user.type(screen.getByLabelText("项目名称"), "公园绿化养护项目");
  await user.upload(screen.getByLabelText("选择完整项目文件夹"), projectB);
  await user.click(screen.getByRole("button", { name: "加入项目列表" }));

  expect(screen.getByText("待录入 2 个项目")).toBeVisible();
  expect(screen.getByText("道路绿化提升项目")).toBeVisible();
  expect(screen.getByText("公园绿化养护项目")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "录入 2 个项目" }));

  expect(onSubmitBatch).toHaveBeenCalledWith([
    expect.objectContaining({ payload: expect.objectContaining({ name: "道路绿化提升项目" }), files: [projectA] }),
    expect.objectContaining({ payload: expect.objectContaining({ name: "公园绿化养护项目" }), files: [projectB] }),
  ]);
  expect(onSubmit).not.toHaveBeenCalled();
});


test("batch project queue allows a duplicate project name to be corrected", async () => {
  const user = userEvent.setup();
  const firstFile = new File(["first"], "合同.pdf", { type: "application/pdf" });
  const secondFile = new File(["second"], "验收.pdf", { type: "application/pdf" });
  Object.defineProperty(firstFile, "webkitRelativePath", { value: "项目甲/合同.pdf" });
  Object.defineProperty(secondFile, "webkitRelativePath", { value: "项目乙/验收.pdf" });
  render(<EvidenceDialog mode="project" item={null} onClose={vi.fn()} onSubmit={vi.fn()} busy={false} />);

  await user.type(screen.getByLabelText("项目名称"), "道路提升项目");
  await user.upload(screen.getByLabelText("选择完整项目文件夹"), firstFile);
  await user.click(screen.getByRole("button", { name: "加入项目列表" }));

  await user.upload(screen.getByLabelText("选择完整项目文件夹"), secondFile);
  await user.clear(screen.getByLabelText("项目名称"));
  await user.type(screen.getByLabelText("项目名称"), "道路提升项目");
  await user.click(screen.getByRole("button", { name: "加入项目列表" }));
  expect(screen.getByRole("alert")).toHaveTextContent("待录入列表中已存在同名项目");

  await user.clear(screen.getByLabelText("项目名称"));
  await user.type(screen.getByLabelText("项目名称"), "公园养护项目");
  await user.click(screen.getByRole("button", { name: "加入项目列表" }));
  expect(screen.getByText("待录入 2 个项目")).toBeVisible();
});
