import { strToU8, zipSync } from "fflate";

const xml = '<?xml version="1.0" encoding="UTF-8"?>';
const spreadsheet = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const relationships =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const packageRelationships =
  "http://schemas.openxmlformats.org/package/2006/relationships";
export const REGISTRATION_WORKBOOK_MIME =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

function escapeCell(value: string) {
  return Array.from(value, (character) => {
    const point = character.codePointAt(0) ?? 0;
    const invalidXmlCharacter =
      (point < 32 && !["\t", "\n", "\r"].includes(character)) ||
      (point >= 0xd800 && point <= 0xdfff) ||
      point === 0xfffe ||
      point === 0xffff;
    return invalidXmlCharacter ? "" : character;
  })
    .join("")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\r", "&#13;");
}

export function registrationWorkbook(
  columns: ReadonlyMap<string, string>,
  registrations: Record<string, string>[],
) {
  const keys = [...columns.keys()];
  const rows = [
    [...columns.values()],
    ...registrations.map((values) =>
      keys.map((key) => (Object.hasOwn(values, key) ? values[key] : "")),
    ),
  ];
  const sheet = rows
    .map(
      (row) =>
        "<row>" +
        row
          .map(
            (value) =>
              `<c t="inlineStr"><is><t xml:space="preserve">${escapeCell(value)}</t></is></c>`,
          )
          .join("") +
        "</row>",
    )
    .join("");
  const entries = {
    "[Content_Types].xml": `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${REGISTRATION_WORKBOOK_MIME}.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
    "_rels/.rels": `<Relationships xmlns="${packageRelationships}"><Relationship Id="rId1" Type="${relationships}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `<workbook xmlns="${spreadsheet}" xmlns:r="${relationships}"><sheets><sheet name="Регистрации" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<Relationships xmlns="${packageRelationships}"><Relationship Id="rId1" Type="${relationships}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
    "xl/worksheets/sheet1.xml": `<worksheet xmlns="${spreadsheet}"><sheetData>${sheet}</sheetData></worksheet>`,
  };
  const archive = zipSync(
    Object.fromEntries(
      Object.entries(entries).map(([name, content]) => [
        name,
        strToU8(xml + content),
      ]),
    ),
  );
  return Buffer.from(archive);
}
