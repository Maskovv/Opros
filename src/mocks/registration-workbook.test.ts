import { strFromU8, unzipSync } from "fflate";
import { expect, it } from "vitest";
import { mockRegistrationWorkbook } from "./registration-workbook";

it("exports all values as text and escapes XML in XLSX cells", async () => {
  const blob = mockRegistrationWorkbook(new Map([["name", "Имя"], ["historical", "Старое поле"]]), [
    { name: "Участник & гость", historical: "=1+1" },
  ]);
  const archive = unzipSync(new Uint8Array(await blob.arrayBuffer()));
  const sheet = strFromU8(archive["xl/worksheets/sheet1.xml"]);
  expect(sheet).toContain("Старое поле");
  expect(sheet).toContain("Участник &amp; гость");
  expect(sheet).toContain('<c t="inlineStr"><is><t xml:space="preserve">=1+1');
  expect(sheet).not.toContain("<f>");
});
