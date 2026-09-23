import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { ManualImportDialog } from "../components/ManualImportDialog";


afterEach(cleanup);


test("manual notice intake uploads files and declares the skipped workflow stages", async () => {
  const onSubmit = vi.fn();
  const user = userEvent.setup();
  render(<ManualImportDialog onClose={vi.fn()} onSubmit={onSubmit} busy={false} />);

  expect(screen.getByText("已完成前期尽调，上传后直接进入材料确定")).toBeVisible();
  const files = [
    new File(["notice"], "招标公告.pdf", { type: "application/pdf" }),
    new File(["bill"], "工程量清单.xlsx", { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
  ];
  await user.upload(screen.getByLabelText("招标公告文件"), files);
  await user.type(screen.getByLabelText("公告标题"), "合肥市公园景观提升工程");
  await user.type(screen.getByLabelText("公告编号"), "MANUAL-001");
  await user.type(screen.getByLabelText("金额（万元）"), "350");
  await user.click(screen.getByRole("button", { name: "上传并进入材料确定" }));

  expect(onSubmit).toHaveBeenCalledOnce();
  expect(onSubmit.mock.calls[0][1]).toEqual(files);
});


test("manual notice intake accepts a 700 MB file under the 900 MB limit", async () => {
  const user = userEvent.setup();
  const file = new File(["notice"], "招标公告.pdf", { type: "application/pdf" });
  Object.defineProperty(file, "size", { value: 700 * 1024 * 1024 });
  render(<ManualImportDialog onClose={vi.fn()} onSubmit={vi.fn()} busy={false} />);

  await user.upload(screen.getByLabelText("招标公告文件"), file);

  expect(screen.getByText("可多选任意格式文件，单份不超过 900 MB")).toBeVisible();
  expect(screen.getByText("已选择 1 份文件 · 700.0 MB")).toBeVisible();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});
