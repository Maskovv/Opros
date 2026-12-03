import { dirname, posix } from "node:path";
import { unzipSync } from "fflate";
import { SaxesParser } from "saxes";
import { apiError } from "../../common/api-error";
import {
  MAX_IMPORT_BYTES,
  MAX_IMPORT_ITEMS,
  type QuestionDraft,
} from "./questions-input";

const DOCX =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const PDF = "application/pdf";
const WORD_NAMESPACE =
  "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const STRICT_WORD_NAMESPACE =
  "http://purl.oclc.org/ooxml/wordprocessingml/main";
const WORD_DOCUMENT = "word/document.xml";
const MAX_DOCUMENT_XML_BYTES = 32 * 1024 * 1024;
const numberPrefix = /^\s*(?:(?:\d{1,3}[.)]|\(\d{1,3}\)|[•●▪])\s+)/u;
const knownPrompt =
  /^(?:вопрос|опишите|расскажите|назовите|перечислите|укажите|выберите|отметьте|оцените|ответьте)(?:\s|:)/iu;
const unsupportedChoice =
  /(?:выберите|отметьте)\s+(?:все|несколько|один|подходящие)|(?:вариант[а-яё]*\s+ответа)|\b(?:multiple choice|select all)\b/iu;
const ratingPrompt =
  /оцените|(?:балльн|баллов)|(?:по\s+шкале)|\b(?:rate|rating|scale)\b/iu;
const ratingRange =
  /(?:^|[\s(])(?:от\s+)?[01]\s*(?:до|to|[-–—…])\s*(\d{1,2})(?!\d)/iu;
const namedScale =
  /шкал[аеуы]\s+(?:в\s+)?(\d{1,2})(?!\d)|(\d{1,2})(?:\s+балл|[-‑](?:ти[-‑])?балл)/iu;
const binaryOptions =
  /(?:^|\s|[([])да\s*[/|]\s*нет(?:[\s\])?.!,;:]|$)|(?:^|\s)да\s+или\s+нет(?:[\s\])?.!,;:]|$)|\byes\s*[/|]\s*no\b/iu;
const binaryInstruction =
  /^[([]?(?:да\s*(?:[/|]|или)\s*нет|yes\s*[/|]\s*no)(?![а-яёa-z])/iu;
const allowsExplanation = /(?:почему|объясните|поясните)|\b(?:why|explain)\b/iu;
const allowsOther = /(?:другое|другой вариант)|\bother\b/iu;

type PreviewItem =
  | { status: "ready"; question: QuestionDraft }
  | {
      status: "needs_review";
      source: string;
      reason: "AMBIGUOUS" | "UNSUPPORTED_TYPE";
    };

export function extractDocxParagraphs(data: Uint8Array): string[] {
  let documentFound = false;
  const entries = unzipSync(data, {
    filter: ({ name, originalSize }) => {
      if (name !== WORD_DOCUMENT) return false;
      if (documentFound || originalSize > MAX_DOCUMENT_XML_BYTES)
        throw new Error("Invalid document XML entry");
      documentFound = true;
      return true;
    },
  });
  const document = entries[WORD_DOCUMENT];
  if (!document || document.length > MAX_DOCUMENT_XML_BYTES)
    throw new Error("Missing document XML");

  const paragraphs: string[] = [];
  const content: string[] = [];
  let wordDocument = false;
  let inText = false;
  const parser = new SaxesParser({ xmlns: true });

  parser.on("doctype", () => {
    throw new Error("Document types are unsupported");
  });
  parser.on("opentag", ({ uri, local }) => {
    if (uri !== WORD_NAMESPACE && uri !== STRICT_WORD_NAMESPACE) return;
    if (local === "document") wordDocument = true;
    if (local === "p") content.push("");
    if (local === "t") inText = true;
    if (
      (local === "tab" || local === "br" || local === "cr") &&
      content.length
    ) {
      content[content.length - 1] += " ";
    }
  });
  parser.on("text", (text) => {
    if (inText && content.length) content[content.length - 1] += text;
  });
  parser.on("closetag", ({ uri, local }) => {
    if (uri !== WORD_NAMESPACE && uri !== STRICT_WORD_NAMESPACE) return;
    if (local === "t") inText = false;
    if (local === "p") {
      const paragraph = content.pop()?.trim();
      if (paragraph) paragraphs.push(paragraph);
    }
  });

  parser
    .write(new TextDecoder("utf-8", { fatal: true }).decode(document))
    .close();
  if (!wordDocument) throw new Error("Missing Word document root");
  return paragraphs;
}

async function extractPdfLines(data: Uint8Array): Promise<string[]> {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const packageDir = dirname(
    require.resolve("pdfjs-dist/package.json"),
  ).replaceAll("\\", "/");
  const task = getDocument({
    data: new Uint8Array(data),
    cMapUrl: posix.join(packageDir, "cmaps/"),
    standardFontDataUrl: posix.join(packageDir, "standard_fonts/"),
    verbosity: 0,
    useWasm: false,
    disableFontFace: true,
    useSystemFonts: false,
    stopAtErrors: true,
  });

  try {
    const pdf = await task.promise;
    const lines: string[] = [];
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      const { items } = await page.getTextContent();
      let line = "";
      for (const item of items) {
        if (!("str" in item)) continue;
        line += item.str;
        if (item.hasEOL) {
          if (line.trim()) lines.push(line.trim());
          line = "";
        }
      }
      if (line.trim()) lines.push(line.trim());
      page.cleanup();
    }
    return lines;
  } finally {
    await task.destroy();
  }
}

export function recognizeQuestions(paragraphs: string[]): PreviewItem[] {
  const segments = paragraphs
    .map((paragraph) =>
      paragraph.replaceAll("\0", "").replace(/\s+/gu, " ").trim(),
    )
    .filter(Boolean);
  const items: PreviewItem[] = [];
  for (let index = 0; index < segments.length; index++) {
    const segment = segments[index];
    const numbered = numberPrefix.test(segment);
    let text = segment.replace(numberPrefix, "");
    if (!text || (!numbered && !text.includes("?") && !knownPrompt.test(text)))
      continue;

    const next = segments[index + 1];
    if (
      next &&
      (binaryInstruction.test(next) ||
        (unsupportedChoice.test(next) && !next.includes("?")))
    ) {
      text += ` ${next}`;
      index++;
    }

    if (unsupportedChoice.test(text)) {
      items.push({
        status: "needs_review",
        source: text,
        reason: "UNSUPPORTED_TYPE",
      });
    } else if (binaryOptions.test(text)) {
      items.push({
        status: "ready",
        question: {
          type: "yes_no",
          text,
          allowExplanation: allowsExplanation.test(text),
          allowOther: allowsOther.test(text),
        },
      });
    } else if (ratingPrompt.test(text)) {
      const named = namedScale.exec(text);
      const scale = Number(
        ratingRange.exec(text)?.[1] ?? named?.[1] ?? named?.[2],
      );
      items.push(
        scale === 5 || scale === 10
          ? {
              status: "ready",
              question: { type: "rating", text, scale },
            }
          : {
              status: "needs_review",
              source: text,
              reason: Number.isNaN(scale) ? "AMBIGUOUS" : "UNSUPPORTED_TYPE",
            },
      );
    } else if (text.includes("?") || knownPrompt.test(text)) {
      items.push({ status: "ready", question: { type: "open", text } });
    } else {
      items.push({ status: "needs_review", source: text, reason: "AMBIGUOUS" });
    }
    if (items.length > MAX_IMPORT_ITEMS) {
      throw apiError(422, "IMPORT_TOO_MANY_ITEMS");
    }
  }
  return items;
}

type IncomingDocument = { buffer: Uint8Array; mimetype: string };

export async function previewQuestions(file: IncomingDocument | undefined) {
  if (!file) throw apiError(400, "VALIDATION_ERROR", { file: "REQUIRED" });
  if (file.buffer.length > MAX_IMPORT_BYTES)
    throw apiError(413, "FILE_TOO_LARGE");
  if (file.mimetype !== DOCX && file.mimetype !== PDF)
    throw apiError(415, "UNSUPPORTED_FILE_TYPE");

  let paragraphs: string[];
  try {
    paragraphs =
      file.mimetype === DOCX
        ? extractDocxParagraphs(file.buffer)
        : await extractPdfLines(file.buffer);
  } catch {
    throw apiError(422, "DOCUMENT_UNREADABLE");
  }
  if (file.mimetype === PDF && !paragraphs.length)
    throw apiError(422, "DOCUMENT_NO_TEXT");

  return { items: recognizeQuestions(paragraphs) };
}
