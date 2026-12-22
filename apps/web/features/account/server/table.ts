import { boolean, pgTable, text } from "drizzle-orm/pg-core";
import type { AgentRemovals } from "../settings";

/** Saved preferences. An account without a row has the default settings. */
export const accountSettingsTable = pgTable("account_settings", {
  /** Clerk user ID. */
  userId: text("user_id").primaryKey(),
  remoteControl: boolean("remote_control").notNull().default(true),
  agentRemovals: text("agent_removals").$type<AgentRemovals>().notNull().default("ask"),
  /** The user's standing instructions for the agent, in every session. */
  agentPreferences: text("agent_preferences"),
});
