import { expect, test } from "vitest";

import styles from "../styles.css?raw";

test("audit navigation and ledgers keep horizontal overflow inside their own controls", () => {
  expect(ruleBody(".audit-workspace")).toMatch(/min-width:\s*0/);

  const viewRail = ruleBody(".audit-view-rail");
  expect(viewRail).toMatch(/grid-template-columns:\s*repeat\(8,\s*minmax\(108px,\s*1fr\)\)/);
  expect(viewRail).toMatch(/contain:\s*inline-size layout paint/);
  expect(viewRail).toMatch(/overflow-x:\s*auto/);

  const tableShell = ruleBody(".audit-ledger-section .table-shell");
  expect(tableShell).toMatch(/max-width:\s*100%/);
  expect(tableShell).toMatch(/contain:\s*inline-size layout paint/);
  expect(tableShell).toMatch(/overflow-x:\s*auto/);

  const logTabs = ruleBody(".audit-log-tabs");
  expect(logTabs).toMatch(/grid-template-columns:\s*repeat\(5,\s*minmax\(120px,\s*1fr\)\)/);
  expect(logTabs).toMatch(/contain:\s*inline-size layout paint/);
  expect(logTabs).toMatch(/overflow-x:\s*auto/);
});

test("audit mobile layout preserves every view and log category without widening the page", () => {
  const mobileStart = styles.indexOf("@media screen and (max-width: 760px)");
  const mobileEnd = styles.indexOf("@media (max-width: 420px)", mobileStart);
  const mobileRules = styles.slice(mobileStart, mobileEnd);

  expect(mobileStart).toBeGreaterThan(-1);
  expect(mobileEnd).toBeGreaterThan(mobileStart);
  expect(mobileRules).toMatch(/\.audit-risk-ribbon\s*\{[^}]*grid-template-columns:\s*1fr/);
  expect(mobileRules).toMatch(/\.audit-view-rail\s*\{[^}]*grid-template-columns:\s*repeat\(8,\s*126px\)/);
  expect(mobileRules).toMatch(/\.audit-log-tabs\s*\{[^}]*grid-template-columns:\s*repeat\(5,\s*138px\)/);
});

function ruleBody(selector: string) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const body = styles.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`))?.[1];
  expect(body, `${selector} baseline rule is missing`).toBeDefined();
  return body ?? "";
}
