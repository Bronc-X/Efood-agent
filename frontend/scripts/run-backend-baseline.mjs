import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const frontendRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repositoryRoot = resolve(frontendRoot, "..");
const pythonCandidates = process.platform === "win32"
  ? [resolve(repositoryRoot, ".venv", "Scripts", "python.exe")]
  : [resolve(repositoryRoot, ".venv", "bin", "python")];
const python = pythonCandidates.find(existsSync);

if (!python) {
  console.error(`Baseline Python environment not found. Create ${resolve(repositoryRoot, ".venv")} first.`);
  process.exit(1);
}

const pytestTemp = mkdtempSync(resolve(tmpdir(), "efood-baseline-"));
let result;

try {
  result = spawnSync(
    python,
    [
      "-m",
      "pytest",
      "-q",
      "--basetemp",
      pytestTemp,
      "tests/test_api.py",
      "-k",
      "enterprise_evidence_deletes_one_attachment_but_keeps_record_and_other_files or enterprise_evidence_delete_requires_admin_and_removes_record_files_and_tasks",
    ],
    { cwd: resolve(repositoryRoot, "backend"), stdio: "inherit" },
  );
} finally {
  rmSync(pytestTemp, { recursive: true, force: true });
}

if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}

process.exit(result.status ?? 1);
