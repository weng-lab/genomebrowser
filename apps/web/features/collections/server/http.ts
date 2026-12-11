import "server-only";
import { z } from "zod";
import { readJsonBody } from "../../../platform/server/readJsonBody";
import { createResponder } from "../../../platform/server/respond";
import { CollectionsError } from "../schema";
import type { CollectionsErrorCode } from "../schema";

const statuses: Record<CollectionsErrorCode, number> = {
  INVALID_INPUT: 400,
  UNAUTHENTICATED: 401,
  NOT_FOUND: 404,
  TRACK_NOT_FOUND: 404,
  ASSEMBLY_MISMATCH: 409,
  LIMIT: 409,
};

/** Run one operation for a collections route. */
export const respond = createResponder(CollectionsError, statuses, {
  log: "Collections request failed",
  message: "Collections are unavailable",
});

/** Largest accepted request body, in bytes. */
const maxRequestBytes = 1_000_000;

/** Read and validate a JSON body of at most 1 MB. */
export async function readBody<T extends z.ZodType>(
  request: Request,
  schema: T,
): Promise<z.input<T>> {
  const body = await readJsonBody(request, {
    maxBytes: maxRequestBytes,
    tooLarge: () => new CollectionsError("INVALID_INPUT", "Requests are limited to 1 MB"),
    invalid: () => new CollectionsError("INVALID_INPUT", "The request body must be JSON"),
  });
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new CollectionsError("INVALID_INPUT", z.prettifyError(result.error));
  }
  // The operation validates its input again, so it receives the body as sent.
  return body as z.input<T>;
}

/** The `assembly` a listing names in its query. */
export function readAssembly(request: Request): string {
  const assembly = new URL(request.url).searchParams.get("assembly");
  if (!assembly) {
    throw new CollectionsError("INVALID_INPUT", "Name an assembly, such as hg38");
  }
  return assembly;
}
