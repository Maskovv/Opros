import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";
import { apiError, validate } from "../../common/api-error";
import { PrismaService } from "../../infrastructure/prisma/prisma.service";
import {
  confirmQuestionsInput,
  questionDraft,
  questionId,
  type QuestionDraft,
} from "./questions-input";

export type QuestionRecord = { id: string; draft: QuestionDraft };

export function questionResponse({ id, draft }: QuestionRecord) {
  return { ...draft, id };
}

export class CreateQuestion {
  constructor(readonly body: unknown) {}
}

export class UpdateQuestion {
  constructor(
    readonly id: string,
    readonly body: unknown,
  ) {}
}

export class ConfirmQuestions {
  constructor(readonly body: unknown) {}
}

@CommandHandler(CreateQuestion)
export class CreateQuestionHandler implements ICommandHandler<CreateQuestion> {
  constructor(private readonly db: PrismaService) {}

  async execute({ body }: CreateQuestion) {
    const draft = validate(questionDraft, body);
    const [question] = await this.db.$queryRaw<QuestionRecord[]>`
      INSERT INTO questions (draft) VALUES (${JSON.stringify(draft)}::jsonb) RETURNING id, draft
    `;
    return questionResponse(question);
  }
}

@CommandHandler(UpdateQuestion)
export class UpdateQuestionHandler implements ICommandHandler<UpdateQuestion> {
  constructor(private readonly db: PrismaService) {}

  async execute({ id, body }: UpdateQuestion) {
    validate(questionId, id);
    const draft = validate(questionDraft, body);
    const [question] = await this.db.$queryRaw<QuestionRecord[]>`
      UPDATE questions SET draft = ${JSON.stringify(draft)}::jsonb
      WHERE id = ${id}::uuid RETURNING id, draft
    `;
    if (!question) throw apiError(404, "QUESTION_NOT_FOUND");
    return questionResponse(question);
  }
}

@CommandHandler(ConfirmQuestions)
export class ConfirmQuestionsHandler implements ICommandHandler<ConfirmQuestions> {
  constructor(private readonly db: PrismaService) {}

  async execute({ body }: ConfirmQuestions) {
    const { questions } = validate(confirmQuestionsInput, body);
    const inserted = await this.db.$queryRaw<QuestionRecord[]>`
      WITH input AS MATERIALIZED (
        SELECT gen_random_uuid() AS id, value AS draft, ordinality
        FROM jsonb_array_elements(${JSON.stringify(questions)}::jsonb) WITH ORDINALITY
      ),
      inserted AS (
        INSERT INTO questions (id, draft) SELECT id, draft FROM input RETURNING id, draft
      )
      SELECT inserted.id, inserted.draft FROM inserted JOIN input USING (id) ORDER BY input.ordinality
    `;
    return { items: inserted.map(questionResponse) };
  }
}
