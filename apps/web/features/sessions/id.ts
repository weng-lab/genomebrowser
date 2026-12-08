import { z } from "zod";

/** Saved sessions are named by database-generated UUIDs. */
export const sessionIdSchema = z.uuid();
