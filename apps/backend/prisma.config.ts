import 'dotenv/config';
import { defineConfig } from 'prisma/config';

// Prisma здесь только query-builder: схему читает `prisma db pull` из живой БД.
// Prisma Migrate НЕ используется — миграции в migrations/ (node-pg-migrate).
export default defineConfig({
  schema: 'src/infrastructure/prisma/schema.prisma',
  datasource: {
    url: process.env['DATABASE_URL'],
  },
});
