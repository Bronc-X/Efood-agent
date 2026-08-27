import { expect, test } from "vitest";


async function loadPermissions() {
  try {
    return await import("../lib/workflow");
  } catch (error) {
    expect.fail(`workflow permissions are not implemented: ${String(error)}`);
  }
}


test("only the responsible role receives the next workflow action", async () => {
  const { getPrimaryAction } = (await loadPermissions())!;

  expect(getPrimaryAction("discovered", "collector")?.key).toBe("confirm");
  expect(getPrimaryAction("ready_for_decision", "manager")?.key).toBe("decision");
  expect(getPrimaryAction("ready_for_decision", "writer")).toBeNull();
  expect(getPrimaryAction("material_confirmation", "writer")?.key).toBe(
    "materials"
  );
  expect(getPrimaryAction("final_review", "manager")?.key).toBe("final");
  expect(getPrimaryAction("ready_to_upload", "writer")?.key).toBe("upload");
});

