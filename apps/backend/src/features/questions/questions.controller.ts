import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import { FileInterceptor } from "@nestjs/platform-express";
import { ApiBody, ApiConsumes, ApiTags } from "@nestjs/swagger";
import { AdminGuard } from "../../common/guards/session.guard";
import {
  ConfirmQuestions,
  CreateQuestion,
  UpdateQuestion,
} from "./questions-commands";
import { MAX_IMPORT_BYTES } from "./questions-input";
import { ListQuestions, PreviewQuestionImport } from "./questions-queries";

@ApiTags("admin-questions")
@Controller("admin/questions")
@UseGuards(AdminGuard)
export class QuestionsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get()
  @Header("Cache-Control", "no-store")
  list(@Query() query: unknown) {
    return this.queries.execute(new ListQuestions(query));
  }

  @Post()
  @Header("Cache-Control", "no-store")
  create(@Body() body: unknown) {
    return this.commands.execute(new CreateQuestion(body));
  }

  @Put(":id")
  @Header("Cache-Control", "no-store")
  update(@Param("id") id: string, @Body() body: unknown) {
    return this.commands.execute(new UpdateQuestion(id, body));
  }

  @Post("import/preview")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  @UseInterceptors(
    FileInterceptor("file", {
      limits: { fileSize: MAX_IMPORT_BYTES + 1, files: 1, fields: 0 },
    }),
  )
  @ApiConsumes("multipart/form-data")
  @ApiBody({
    schema: {
      type: "object",
      required: ["file"],
      properties: { file: { type: "string", format: "binary" } },
    },
  })
  preview(@UploadedFile() file: Express.Multer.File | undefined) {
    return this.queries.execute(new PreviewQuestionImport(file));
  }

  @Post("import/confirm")
  @Header("Cache-Control", "no-store")
  confirm(@Body() body: unknown) {
    return this.commands.execute(new ConfirmQuestions(body));
  }
}
