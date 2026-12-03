import { strict as assert } from "node:assert";
import { test } from "node:test";
import { HttpException } from "@nestjs/common";
import { strToU8, zipSync } from "fflate";
import {
  extractDocxParagraphs,
  previewQuestions,
  recognizeQuestions,
} from "./document-import";

void test("extracts Word paragraphs, preserving split runs and ignoring XML comment text", () => {
  const doc = zipSync({
    "word/document.xml": strToU8(
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
        "<w:p><w:r><w:t>Как </w:t></w:r><w:r><w:t>дела &amp; планы?</w:t></w:r></w:p>" +
        "<!-- <w:t>Не включать</w:t> --><w:p><w:r><w:t>Следующий вопрос?</w:t></w:r></w:p>" +
        "</w:body></w:document>",
    ),
  });
  assert.deepEqual(extractDocxParagraphs(doc), [
    "Как дела & планы?",
    "Следующий вопрос?",
  ]);
});

void test("recognizes numbered prompts in order and flags unsupported or ambiguous types", () => {
  assert.deepEqual(
    recognizeQuestions([
      "Опрос для участников",
      "1. Какие мастерские вам запомнились?",
      "2. Оцените встречу по шкале от 1 до 10.",
      "3. Как вы узнали о нас? Выберите все подходящие варианты.",
      "4. Оцените качество встречи.",
    ]),
    [
      {
        status: "ready",
        question: { type: "open", text: "Какие мастерские вам запомнились?" },
      },
      {
        status: "ready",
        question: {
          type: "rating",
          text: "Оцените встречу по шкале от 1 до 10.",
          scale: 10,
        },
      },
      {
        status: "needs_review",
        source: "Как вы узнали о нас? Выберите все подходящие варианты.",
        reason: "UNSUPPORTED_TYPE",
      },
      {
        status: "needs_review",
        source: "Оцените качество встречи.",
        reason: "AMBIGUOUS",
      },
    ],
  );
});

void test("recognizes line-based answer instructions for binary questions and supported scales", () => {
  assert.deepEqual(
    recognizeQuestions([
      "Понравилась ли встреча?",
      "Да / Нет",
      "Оцените встречу по шкале от 1 до 5, где 5 — лучший результат.",
      "Оцените встречу по шкале от 1 до 7.",
    ]),
    [
      {
        status: "ready",
        question: {
          type: "yes_no",
          text: "Понравилась ли встреча? Да / Нет",
          allowExplanation: false,
          allowOther: false,
        },
      },
      {
        status: "ready",
        question: {
          type: "rating",
          text: "Оцените встречу по шкале от 1 до 5, где 5 — лучший результат.",
          scale: 5,
        },
      },
      {
        status: "needs_review",
        source: "Оцените встречу по шкале от 1 до 7.",
        reason: "UNSUPPORTED_TYPE",
      },
    ],
  );
});

function pdfFixture(prompt = "") {
  const stream = prompt ? `BT /F1 14 Tf 50 700 Td (${prompt}) Tj ET` : "";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Count 1 /Kids [3 0 R] >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
  ];
  let contents = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => {
    const offset = contents.length;
    contents += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = contents.length;
  contents += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets)
    contents += `${String(offset).padStart(10, "0")} 00000 n \n`;
  contents += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return strToU8(contents);
}

void test("reads PDF text and reports when the PDF has no text layer", async () => {
  assert.deepEqual(
    await previewQuestions({
      buffer: pdfFixture("What worked?"),
      mimetype: "application/pdf",
    }),
    {
      items: [
        { status: "ready", question: { type: "open", text: "What worked?" } },
      ],
    },
  );
  await assert.rejects(
    previewQuestions({ buffer: pdfFixture(), mimetype: "application/pdf" }),
    (error: unknown) =>
      error instanceof HttpException &&
      error.getStatus() === 422 &&
      JSON.stringify(error.getResponse()) ===
        JSON.stringify({
          error: { code: "DOCUMENT_NO_TEXT", message: "DOCUMENT_NO_TEXT" },
        }),
  );
});
