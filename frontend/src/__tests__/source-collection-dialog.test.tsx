import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { SourceCollectionDialog } from "../components/SourceCollectionDialog";


test("source collection dialog submits a detail URL with the shared schedule", async () => {
  const user = userEvent.setup();
  const onSubmit = vi.fn();
  render(<SourceCollectionDialog onClose={vi.fn()} onSubmit={onSubmit} busy={false} />);

  const source = screen.getByLabelText("招标信息抓取信源");
  await user.clear(source);
  await user.type(
    source,
    "https://www.ahggzyjt.com/jiaoyxx/020001/020001003/20260914/5257d1f4-725a-488c-add6-f9b57a02cbe6.html",
  );
  await user.type(screen.getByLabelText("信源最低金额（万元）"), "350");
  await user.type(screen.getByLabelText("信源最高金额（万元）"), "800");
  await user.click(screen.getByRole("button", { name: "抓取并加入机会中心" }));

  expect(onSubmit).toHaveBeenCalledWith({
    source_url: "https://www.ahggzyjt.com/jiaoyxx/020001/020001003/20260914/5257d1f4-725a-488c-add6-f9b57a02cbe6.html",
    min_amount: 3_500_000,
    max_amount: 8_000_000,
  });
  expect(screen.getByText(/09:10 根据企业资质、业绩、荣誉、人员及其它资料执行尽调/)).toBeVisible();
  expect(screen.getByText(/已支持合肥、安徽交易集团、马鞍山、六安和滁州/)).toBeVisible();
});
