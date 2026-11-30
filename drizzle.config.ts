import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  out: './drizzle',
  schema: './services/worker/schema.ts',
  dialect: 'sqlite'
});
