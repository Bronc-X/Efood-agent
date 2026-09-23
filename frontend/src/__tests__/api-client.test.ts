import { afterEach, expect, test, vi } from "vitest";


afterEach(() => {
  vi.restoreAllMocks();
});


test("API client sends the bearer token and surfaces backend errors", async () => {
  let ApiClient: typeof import("../lib/api").ApiClient;
  try {
    ApiClient = (await import("../lib/api")).ApiClient;
  } catch (error) {
    expect.fail(`API client is not implemented: ${String(error)}`);
    return;
  }
  const fetchMock = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(
      new Response(JSON.stringify({ counts: {} }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    )
    .mockResolvedValueOnce(
      new Response(JSON.stringify({ detail: "当前角色无权执行该操作" }), {
        status: 403,
        headers: { "Content-Type": "application/json" },
      }),
    );
  const client = new ApiClient("test-token");

  await client.getDashboard();
  await expect(client.getAudit()).rejects.toThrow("当前角色无权执行该操作");

  expect(fetchMock.mock.calls[0][1]).toMatchObject({
    headers: expect.objectContaining({ Authorization: "Bearer test-token" }),
  });
});


test("API client submits a public source URL for opportunity collection", async () => {
  const { ApiClient } = await import("../lib/api");
  const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(JSON.stringify({ id: "run-1", status: "waiting_human" }), {
      status: 201,
      headers: { "Content-Type": "application/json" },
    }),
  );
  const payload = {
    source_url: "https://www.ahggzyjt.com/jiaoyxx/020001/020001003/",
    target_date: "2026-09-14",
  };

  await new ApiClient("test-token").collectOpportunitySource(payload);

  expect(fetchMock).toHaveBeenCalledWith(
    "/api/opportunities/source-collection",
    expect.objectContaining({ method: "POST", body: JSON.stringify(payload) }),
  );
});


test("API client sends multiple evidence files in one request", async () => {
  const { ApiClient } = await import("../lib/api");
  const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(JSON.stringify({ id: 7, metadata: { attachments: [] } }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }),
  );
  const files = [
    new File(["license"], "营业执照.pdf", { type: "application/pdf" }),
    new File(["appendix"], "营业执照附页.jpg", { type: "image/jpeg" }),
  ];
  Object.defineProperty(files[0], "webkitRelativePath", { value: "滨湖项目/证照/营业执照.pdf" });
  Object.defineProperty(files[1], "webkitRelativePath", { value: "滨湖项目/证照/营业执照附页.jpg" });

  await new ApiClient("test-token").uploadEvidenceFiles(7, files);

  const request = fetchMock.mock.calls[0][1];
  expect(request?.body).toBeInstanceOf(FormData);
  expect((request?.body as FormData).getAll("file")).toEqual(files);
  expect((request?.body as FormData).getAll("relative_path")).toEqual([
    "滨湖项目/证照/营业执照.pdf",
    "滨湖项目/证照/营业执照附页.jpg",
  ]);
});


test("API client uploads project background files with their category", async () => {
  const { ApiClient } = await import("../lib/api");
  const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(JSON.stringify({ id: 7, notice_files: [] }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }),
  );
  const files = [
    new File(["drawing"], "总平面图.dwg", { type: "application/octet-stream" }),
    new File(["note"], "图纸说明.txt", { type: "text/plain" }),
  ];

  await new ApiClient("test-token").uploadOpportunityBackgroundFiles(7, "drawings", files);

  expect(fetchMock.mock.calls[0][0]).toBe("/api/opportunities/7/background-files");
  const request = fetchMock.mock.calls[0][1];
  expect(request).toMatchObject({ method: "POST" });
  expect((request?.body as FormData).get("file_category")).toBe("drawings");
  expect((request?.body as FormData).getAll("file")).toEqual(files);
});


test("API client creates a project package with one atomic folder request", async () => {
  const { ApiClient } = await import("../lib/api");
  const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(JSON.stringify({ id: 12, metadata: { ingestion: { status: "ready_for_review" } } }), {
      status: 201,
      headers: { "Content-Type": "application/json" },
    }),
  );
  const files = [
    new File(["notice"], "招标文件.pdf", { type: "application/pdf" }),
    new File(["bill"], "工程量清单.xlsx", { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
  ];
  Object.defineProperty(files[0], "webkitRelativePath", { value: "滨湖项目/招标文件/招标文件.pdf" });
  Object.defineProperty(files[1], "webkitRelativePath", { value: "滨湖项目/清单/工程量清单.xlsx" });
  const payload = { name: "滨湖项目", metadata: { record_kind: "project_package" } };

  await new ApiClient("test-token").createProjectPackageFromFolder(payload, files);

  expect(fetchMock).toHaveBeenCalledOnce();
  expect(fetchMock.mock.calls[0][0]).toBe("/api/enterprise/project-packages/folder");
  const request = fetchMock.mock.calls[0][1];
  expect(request).toMatchObject({ method: "POST" });
  expect((request?.body as FormData).getAll("file")).toEqual(files);
  expect((request?.body as FormData).getAll("relative_path")).toEqual([
    "滨湖项目/招标文件/招标文件.pdf",
    "滨湖项目/清单/工程量清单.xlsx",
  ]);
  expect(JSON.parse(String((request?.body as FormData).get("payload")))).toEqual(payload);
});


test("API client batches project folders as isolated atomic requests", async () => {
  const { ApiClient } = await import("../lib/api");
  const fetchMock = vi.spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(new Response(JSON.stringify({ id: 21 }), { status: 201, headers: { "Content-Type": "application/json" } }))
    .mockResolvedValueOnce(new Response(JSON.stringify({ id: 22 }), { status: 201, headers: { "Content-Type": "application/json" } }));
  const roadFile = new File(["road"], "道路合同.pdf", { type: "application/pdf" });
  const parkFile = new File(["park"], "公园合同.pdf", { type: "application/pdf" });
  Object.defineProperty(roadFile, "webkitRelativePath", { value: "道路项目/合同/道路合同.pdf" });
  Object.defineProperty(parkFile, "webkitRelativePath", { value: "公园项目/合同/公园合同.pdf" });

  const result = await new ApiClient("test-token").createProjectPackagesFromFolders([
    { payload: { name: "道路项目" }, files: [roadFile] },
    { payload: { name: "公园项目" }, files: [parkFile] },
  ]);

  expect(result.map((item) => item.id)).toEqual([21, 22]);
  expect(fetchMock).toHaveBeenCalledTimes(2);
  const firstBody = fetchMock.mock.calls[0][1]?.body as FormData;
  const secondBody = fetchMock.mock.calls[1][1]?.body as FormData;
  expect(firstBody.getAll("file")).toEqual([roadFile]);
  expect(firstBody.getAll("relative_path")).toEqual(["道路项目/合同/道路合同.pdf"]);
  expect(secondBody.getAll("file")).toEqual([parkFile]);
  expect(secondBody.getAll("relative_path")).toEqual(["公园项目/合同/公园合同.pdf"]);
});


test("API client deletes one enterprise evidence record", async () => {
  const { ApiClient } = await import("../lib/api");
  const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 204 }));

  await new ApiClient("test-token").deleteEvidence(27);

  expect(fetchMock).toHaveBeenCalledWith(
    "/api/enterprise/evidence/27",
    expect.objectContaining({ method: "DELETE" }),
  );
});


test("API client deletes one attachment from an enterprise evidence record", async () => {
  const { ApiClient } = await import("../lib/api");
  const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(JSON.stringify({ id: 27, metadata: { attachments: [] } }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }),
  );

  await new ApiClient("test-token").deleteEvidenceAttachment(27, "file/2");

  expect(fetchMock).toHaveBeenCalledWith(
    "/api/enterprise/evidence/27/files/file%2F2",
    expect.objectContaining({ method: "DELETE" }),
  );
});
