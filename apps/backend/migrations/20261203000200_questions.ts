import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { MigrationBuilder } from "node-pg-migrate";

function sql(direction: "up" | "down") {
  return readFileSync(
    join(
      process.cwd(),
      "migrations",
      "sqls",
      `20261203000200_questions-${direction}.sql`,
    ),
    "utf8",
  );
}

export function up(pgm: MigrationBuilder) {
  pgm.sql(sql("up"));
}

export function down(pgm: MigrationBuilder) {
  pgm.sql(sql("down"));
}
