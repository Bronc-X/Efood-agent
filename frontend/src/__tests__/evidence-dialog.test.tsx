import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { EvidenceDialog } from "../components/EvidenceDialog";
import { EnterpriseRecordDialog } from "../components/EnterpriseRecordDialog";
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


test("evidence dialog provides the six enterprise categories", async () => {
  const user = userEvent.setup();
  const onSubmit = vi.fn();
  render(<EvidenceDialog item={null} onClose={vi.fn()} onSubmit={onSubmit} busy={false} />);

  const typeSelect = screen.getByLabelText("资料类型") as HTMLSelectElement;
  expect(Array.from(typeSelect.options).map((option) => option.text)).toEqual([
    "企业基本信息",
    "企业资质",
    "企业业绩",
    "企业荣誉",
    "人员信息",
    "其它信息",
  ]);
  expect(typeSelect).toHaveValue("other");

  await user.selectOptions(typeSelect, "honor");
  await user.type(screen.getByLabelText("资料名称"), "优秀施工企业荣誉");
  await user.click(screen.getByRole("button", { name: "保存资料" }));
  expect(onSubmit).toHaveBeenCalledWith(
    expect.objectContaining({ evidence_type: "honor", name: "优秀施工企业荣誉" }),
    [],
  );
});


test("qualification editor adds and submits multiple child records", async () => {
  const user = userEvent.setup();
  const onSubmitQualificationBatch = vi.fn();
  const QualificationDialog = EvidenceDialog as ComponentType<ComponentProps<typeof EvidenceDialog> & { mode: "qualification" }>;
  render(
    <QualificationDialog
      mode="qualification"
      item={null}
      onClose={vi.fn()}
      onSubmit={vi.fn()}
      onSubmitQualificationBatch={onSubmitQualificationBatch}
      busy={false}
    />,
  );

  expect(screen.getByRole("columnheader", { name: "序号" })).toBeVisible();
  expect(screen.getByRole("columnheader", { name: "资质名称" })).toBeVisible();
  expect(screen.getByRole("columnheader", { name: "证书编号" })).toBeVisible();
  expect(screen.getByRole("columnheader", { name: "资质证书有效期" })).toBeVisible();
  await user.type(screen.getByLabelText("资质1名称"), "建筑工程施工总承包");
  await user.type(screen.getByLabelText("资质1证书编号"), "A-001");
  await user.type(screen.getByLabelText("资质1有效期"), "2029-12-31");
  const qualificationFile = new File(["qualification"], "建筑资质.pdf", { type: "application/pdf" });
  await user.upload(screen.getByLabelText("资质1证明文件"), qualificationFile);
  await user.click(screen.getByRole("button", { name: "新增一条资质" }));
  await user.type(screen.getByLabelText("资质2名称"), "城市及道路照明工程");
  await user.type(screen.getByLabelText("资质2证书编号"), "A-002");
  await user.click(screen.getByRole("button", { name: "保存资质" }));

  expect(onSubmitQualificationBatch).toHaveBeenCalledWith([
    expect.objectContaining({ payload: expect.objectContaining({ name: "建筑工程施工总承包", reference_no: "A-001", valid_until: "2029-12-31T00:00:00.000Z" }), files: [qualificationFile] }),
    expect.objectContaining({ payload: expect.objectContaining({ name: "城市及道路照明工程", reference_no: "A-002" }) }),
  ]);
});


test("company editor adds and submits multiple company records", async () => {
  const user = userEvent.setup();
  const onSubmit = vi.fn();
  render(<EnterpriseRecordDialog category="company" item={null} onClose={vi.fn()} onSubmit={onSubmit} busy={false} />);

  expect(screen.getByRole("columnheader", { name: "主体代码" })).toBeVisible();
  expect(screen.getByRole("columnheader", { name: "主体名称" })).toBeVisible();
  expect(screen.getByRole("columnheader", { name: "注册资本" })).toBeVisible();
  expect(screen.getByRole("columnheader", { name: "注册地址" })).toBeVisible();
  expect(screen.getByRole("columnheader", { name: "经营范围" })).toBeVisible();
  await user.type(screen.getByLabelText("主体信息1主体代码"), "91340100MA000001");
  await user.type(screen.getByLabelText("主体信息1主体名称"), "中徽生态环境有限公司");
  await user.type(screen.getByLabelText("主体信息1注册资本"), "5000万元");
  const licenseFile = new File(["license"], "营业执照.pdf", { type: "application/pdf" });
  await user.upload(screen.getByLabelText("主体信息1证明文件"), licenseFile);
  await user.click(screen.getByRole("button", { name: "新增一条主体信息" }));
  await user.type(screen.getByLabelText("主体信息2主体名称"), "中徽园林工程有限公司");
  await user.click(screen.getByRole("button", { name: "保存企业基本信息" }));

  expect(onSubmit).toHaveBeenCalledWith([
    expect.objectContaining({ payload: expect.objectContaining({ evidence_type: "company", name: "中徽生态环境有限公司", reference_no: "91340100MA000001", source_file: "营业执照.pdf", metadata: expect.objectContaining({ registered_capital: "5000万元" }) }), files: [licenseFile] }),
    expect.objectContaining({ payload: expect.objectContaining({ evidence_type: "company", name: "中徽园林工程有限公司" }) }),
  ]);
});


test("performance editor submits multiple structured project achievements", async () => {
  const user = userEvent.setup();
  const onSubmit = vi.fn();
  render(<EnterpriseRecordDialog category="performance" item={null} onClose={vi.fn()} onSubmit={onSubmit} busy={false} />);

  for (const heading of ["序号", "项目名称", "合同金额（万元）", "合同签订时间", "竣工验收时间", "项目经理"]) {
    expect(screen.getByRole("columnheader", { name: heading })).toBeVisible();
  }
  await user.type(screen.getByLabelText("企业业绩1项目名称"), "滨湖新区绿化提升项目");
  await user.type(screen.getByLabelText("企业业绩1合同金额（万元）"), "2860.5");
  await user.type(screen.getByLabelText("企业业绩1合同签订时间"), "2024-01-10");
  await user.type(screen.getByLabelText("企业业绩1竣工验收时间"), "2025-06-30");
  await user.type(screen.getByLabelText("企业业绩1项目经理"), "张建国");
  await user.click(screen.getByRole("button", { name: "新增一条企业业绩" }));
  await user.type(screen.getByLabelText("企业业绩2项目名称"), "公园生态修复项目");
  await user.click(screen.getByRole("button", { name: "保存企业业绩" }));

  expect(onSubmit).toHaveBeenCalledWith([
    expect.objectContaining({ payload: expect.objectContaining({ name: "滨湖新区绿化提升项目", metadata: expect.objectContaining({ performance_serial_number: 1, contract_amount_wan: 2860.5, contract_signed_date: "2024-01-10", completion_date: "2025-06-30", project_manager: "张建国" }) }) }),
    expect.objectContaining({ payload: expect.objectContaining({ name: "公园生态修复项目", metadata: expect.objectContaining({ performance_serial_number: 2 }) }) }),
  ]);
});


test("honor editor submits multiple award records", async () => {
  const user = userEvent.setup();
  const onSubmit = vi.fn();
  render(<EnterpriseRecordDialog category="honor" item={null} onClose={vi.fn()} onSubmit={onSubmit} busy={false} />);

  for (const heading of ["序号", "奖项荣誉名称", "颁发单位", "奖励类型", "颁发日期"]) {
    expect(screen.getByRole("columnheader", { name: heading })).toBeVisible();
  }
  await user.type(screen.getByLabelText("企业荣誉1奖项荣誉名称"), "优秀施工企业");
  await user.type(screen.getByLabelText("企业荣誉1颁发单位"), "安徽省行业协会");
  await user.type(screen.getByLabelText("企业荣誉1奖励类型"), "企业荣誉");
  await user.type(screen.getByLabelText("企业荣誉1颁发日期"), "2025-05-20");
  await user.click(screen.getByRole("button", { name: "新增一条企业荣誉" }));
  await user.type(screen.getByLabelText("企业荣誉2奖项荣誉名称"), "安全生产先进单位");
  await user.click(screen.getByRole("button", { name: "保存企业荣誉" }));

  expect(onSubmit).toHaveBeenCalledWith([
    expect.objectContaining({ payload: expect.objectContaining({ name: "优秀施工企业", metadata: expect.objectContaining({ honor_serial_number: 1, award_issuer: "安徽省行业协会", award_type: "企业荣誉", award_date: "2025-05-20" }) }) }),
    expect.objectContaining({ payload: expect.objectContaining({ name: "安全生产先进单位", metadata: expect.objectContaining({ honor_serial_number: 2 }) }) }),
  ]);
});


test("personnel editor submits multiple personnel records", async () => {
  const user = userEvent.setup();
  const onSubmit = vi.fn();
  render(<EnterpriseRecordDialog category="personnel" item={null} onClose={vi.fn()} onSubmit={onSubmit} busy={false} />);

  for (const heading of ["序号", "姓名", "资格证书", "职称证书"]) {
    expect(screen.getByRole("columnheader", { name: heading })).toBeVisible();
  }
  await user.type(screen.getByLabelText("人员信息1姓名"), "王建华");
  await user.type(screen.getByLabelText("人员信息1资格证书"), "一级建造师");
  await user.type(screen.getByLabelText("人员信息1职称证书"), "高级工程师");
  await user.click(screen.getByRole("button", { name: "新增一条人员信息" }));
  await user.type(screen.getByLabelText("人员信息2姓名"), "李明");
  await user.click(screen.getByRole("button", { name: "保存人员信息" }));

  expect(onSubmit).toHaveBeenCalledWith([
    expect.objectContaining({ payload: expect.objectContaining({ name: "王建华", reference_no: "一级建造师", metadata: expect.objectContaining({ personnel_serial_number: 1, qualification_certificate: "一级建造师", title_certificate: "高级工程师" }) }) }),
    expect.objectContaining({ payload: expect.objectContaining({ name: "李明", metadata: expect.objectContaining({ personnel_serial_number: 2 }) }) }),
  ]);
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
  render(<ProjectDialog mode="project" item={null} initialProjectArchiveCategory="won" onClose={vi.fn()} onSubmit={onSubmit} busy={false} />);

  expect(screen.getByLabelText("归档分类")).toHaveValue("won");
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
          archive_category: "won",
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
