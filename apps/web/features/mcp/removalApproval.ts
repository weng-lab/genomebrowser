// Imported by both Next.js and Eve's Nitro runtime, so this file cannot import `server-only`.

/**
 * The header AI Assist's connection sends on a tool call the user approved, naming the user who
 * approved it. The server believes it only alongside Eve's session-scoped credential.
 */
export const removalApprovalHeader = "x-genomebrowser-approved-by";
