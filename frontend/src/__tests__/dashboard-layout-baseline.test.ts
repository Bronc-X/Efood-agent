import { expect, test } from "vitest";
import styles from "../styles.css?raw";

test("dashboard keeps eight work cards in a two-column ledger without an empty slot", () => {
  const ledgerRule = styles.match(/\.metric-ledger\s*\{([^}]*)\}/)?.[1];

  expect(ledgerRule).toBeDefined();
  expect(ledgerRule).toMatch(/grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
  expect(styles).not.toMatch(/\.metric-ledger__item:last-child\s*\{[^}]*grid-column/);
});

test("workbench keeps its verified priority and five-stage responsive layout", () => {
  const boardRule = ruleBodies(".workbench-board")[0];
  const boardSectionRules = ruleBodies(".workbench-board-section");
  const mobileStart = styles.lastIndexOf("@media (max-width: 760px)");
  const mobileEnd = styles.indexOf("@media (prefers-reduced-motion", mobileStart);
  const mobileRules = styles.slice(mobileStart, mobileEnd);

  expect(styles).toMatch(/\.workbench-priority-band\s*\{[^}]*background:\s*#984c16/);
  expect(styles).not.toMatch(/\.workbench-roi-band/);
  expect(styles).toMatch(/\.workbench-todo-grid\s*\{[^}]*grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\)/);
  expect(boardRule).toMatch(/grid-template-columns:\s*repeat\(5,\s*minmax\(190px,\s*1fr\)\)/);
  expect(boardSectionRules.some((rule) => /overflow-x:\s*auto/.test(rule))).toBe(true);
  expect(mobileRules).toMatch(/\.workbench-todo-grid\s*\{[^}]*grid-template-columns:\s*1fr/);
  expect(mobileRules).toMatch(/\.workbench-detail-grid\s*\{[^}]*grid-template-columns:\s*1fr/);
  expect(mobileRules).toMatch(/\.workbench-board\s*\{[^}]*min-width:\s*1040px/);
});

test("workbench result follow-up keeps decision and metrics visually grouped", () => {
  const resultForm = ruleBodies(".workbench-result-form")[0];
  const resultChoice = ruleBodies(".workbench-choice-group--result")[0];
  const metrics = ruleBodies(".workbench-result-metrics")[0];
  const mobileStart = styles.indexOf("@media (max-width: 720px)", styles.indexOf(".workbench-result-form"));
  const mobileEnd = styles.indexOf("@media (max-width: 1120px)", mobileStart);
  const mobileRules = styles.slice(mobileStart, mobileEnd);

  expect(resultForm).toMatch(/grid-template-columns:\s*minmax\(290px,\s*0\.9fr\)\s+minmax\(0,\s*1\.6fr\)/);
  expect(resultChoice).toMatch(/border-left:\s*4px\s+solid\s+#397160/);
  expect(metrics).toMatch(/grid-template-columns:\s*repeat\(3,\s*minmax\(120px,\s*1fr\)\)/);
  expect(styles).toMatch(/\.workbench-metric-input\s*\{[^}]*position:\s*relative/);
  expect(mobileRules).toMatch(/\.workbench-result-form\s*\{[^}]*grid-template-columns:\s*1fr/);
  expect(mobileRules).toMatch(/\.workbench-result-metrics\s*\{[^}]*border-top:\s*1px\s+solid\s+#dce3dd/);
});

function ruleBodies(selector: string) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return [...styles.matchAll(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`, "g"))].map((match) => match[1]);
}
