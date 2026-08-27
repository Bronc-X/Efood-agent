import { expect, test } from "vitest";
import styles from "../styles.css?raw";

test("dashboard keeps eight work cards in a two-column ledger without an empty slot", () => {
  const ledgerRule = styles.match(/\.metric-ledger\s*\{([^}]*)\}/)?.[1];

  expect(ledgerRule).toBeDefined();
  expect(ledgerRule).toMatch(/grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
  expect(styles).not.toMatch(/\.metric-ledger__item:last-child\s*\{[^}]*grid-column/);
});
