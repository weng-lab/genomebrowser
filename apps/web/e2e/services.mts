/** The same local services as compose.yaml. Never migrate the developer's DATABASE_URL. */
export const postgresUrl =
  process.env.GB_TEST_DATABASE_URL ??
  "postgres://genomebrowser:genomebrowser@127.0.0.1:5432/postgres";
export const redisUrl = process.env.GB_TEST_REDIS_URL ?? "redis://127.0.0.1:6379";
