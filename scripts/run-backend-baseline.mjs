import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const backend = path.join(root, "backend");
const candidates = [
  path.join(backend, ".venv", "Scripts", "python.exe"),
  path.join(backend, ".venv", "bin", "python"),
  path.join(root, ".venv", "Scripts", "python.exe"),
  path.join(root, ".venv", "bin", "python"),
  "python3",
  "python",
];
const python = candidates.find((candidate) => candidate.includes(path.sep) ? existsSync(candidate) : true);

if (!python) {
  console.error("No Python interpreter found for backend baseline tests.");
  process.exit(1);
}

const result = spawnSync(
  python,
  [
    "-m",
    "pytest",
    "-q",
    "tests/test_api.py",
    "-k",
    "enterprise_evidence_deletes_one_attachment_but_keeps_record_and_other_files or enterprise_evidence_delete_requires_admin_and_removes_record_files_and_tasks",
  ],
  { cwd: backend, stdio: "inherit" },
);

if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}

process.exit(result.status ?? 1);
