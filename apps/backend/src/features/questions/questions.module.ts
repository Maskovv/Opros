import { Module } from "@nestjs/common";
import {
  ConfirmQuestionsHandler,
  CreateQuestionHandler,
  UpdateQuestionHandler,
} from "./questions-commands";
import {
  ListQuestionsHandler,
  PreviewQuestionImportHandler,
} from "./questions-queries";
import { QuestionsController } from "./questions.controller";

const commandHandlers = [
  CreateQuestionHandler,
  UpdateQuestionHandler,
  ConfirmQuestionsHandler,
];
const queryHandlers = [ListQuestionsHandler, PreviewQuestionImportHandler];

@Module({
  controllers: [QuestionsController],
  providers: [...commandHandlers, ...queryHandlers],
})
export class QuestionsModule {}
