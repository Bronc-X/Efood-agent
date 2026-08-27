import { expect, test } from "vitest";
import styles from "../styles.css?raw";


function rule(selector: string) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return styles.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`))?.[1];
}


test("opened evidence folders reserve a roomy scrolling area for related files", () => {
  const dialogRule = rule(".evidence-folder-dialog");
  const filesRule = rule(".evidence-folder-dialog__files");
  const listRule = rule(".evidence-folder-dialog__files .evidence-attachment-list");
  const filenameRule = rule(".evidence-folder-dialog__files .evidence-attachment-list li > span > strong");
  const metadataRule = rule(".evidence-folder-dialog__meta");

  expect(dialogRule).toMatch(/grid-template-rows:\s*auto\s+auto\s+minmax\(0,\s*1fr\)/);
  expect(dialogRule).toMatch(/height:\s*min\(760px,\s*calc\(100vh\s*-\s*44px\)\)/);
  expect(filesRule).toMatch(/min-height:\s*0/);
  expect(listRule).toMatch(/max-height:\s*none/);
  expect(listRule).toMatch(/overflow-y:\s*auto/);
  expect(filenameRule).toMatch(/font-size:\s*14px/);
  expect(metadataRule).toMatch(/margin:\s*0/);
});


test("file deletion confirmation stays above the open evidence folder", () => {
  const backdropRule = rule(".dialog-backdrop");
  const nestedBackdropRule = rule(".dialog-backdrop--nested");
  const backdropLayer = Number(backdropRule?.match(/z-index:\s*(\d+)/)?.[1]);
  const nestedLayer = Number(nestedBackdropRule?.match(/z-index:\s*(\d+)/)?.[1]);

  expect(nestedLayer).toBeGreaterThan(backdropLayer);
});
