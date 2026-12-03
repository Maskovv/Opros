import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";
import { Prisma } from "@prisma/client";
import { validate } from "../../common/api-error";
import { PrismaService } from "../../infrastructure/prisma/prisma.service";
import { previewQuestions } from "./document-import";
import { questionResponse, type QuestionRecord } from "./questions-commands";
import { questionListInput } from "./questions-input";

export class ListQuestions {
  constructor(readonly query: unknown) {}
}

export class PreviewQuestionImport {
  constructor(readonly file: Express.Multer.File | undefined) {}
}

@QueryHandler(ListQuestions)
export class ListQuestionsHandler implements IQueryHandler<ListQuestions> {
  constructor(private readonly db: PrismaService) {}

  async execute({ query }: ListQuestions) {
    const { page, pageSize, search, type, sort } = validate(
      questionListInput,
      query,
    );
    const direction = sort === "textDesc" ? Prisma.sql`DESC` : Prisma.sql`ASC`;
    const filter = type
      ? Prisma.sql`AND draft->>'type' = ${type}`
      : Prisma.empty;
    const offset = BigInt(page - 1) * BigInt(pageSize);
    const [result] = await this.db.$queryRaw<
      { items: QuestionRecord[]; total: bigint }[]
    >`
      WITH filtered AS (
        SELECT id, draft, (draft->>'text') COLLATE "und-x-icu" AS question_text FROM questions
        WHERE strpos(lower((draft->>'text') COLLATE "und-x-icu"), lower(${search}::text COLLATE "und-x-icu")) > 0 ${filter}
      ),
      page_items AS (
        SELECT * FROM filtered ORDER BY question_text ${direction}, id ASC LIMIT ${pageSize} OFFSET ${offset}
      )
      SELECT COALESCE(
        (SELECT jsonb_agg(page_items ORDER BY question_text ${direction}, id ASC) FROM page_items), '[]'::jsonb
      ) AS items, (SELECT count(*) FROM filtered) AS total
    `;
    return {
      items: result.items.map(questionResponse),
      total: Number(result.total),
      page,
      pageSize,
    };
  }
}

@QueryHandler(PreviewQuestionImport)
export class PreviewQuestionImportHandler implements IQueryHandler<PreviewQuestionImport> {
  execute({ file }: PreviewQuestionImport) {
    return previewQuestions(file);
  }
}
