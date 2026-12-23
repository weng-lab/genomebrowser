import { useEffect, useState } from "react";
import { screenSearchUrl } from "./screenSearch";

/**
 * How a SCREEN lookup ended. Only signed-in users may make one, and only where the app has
 * SCREEN's key; without it, lookups are `unavailable`, as the toolbar search falls back to
 * coordinates.
 */
export type ScreenReply<Data> =
  | { status: "loaded"; data: Data }
  | { status: "signed-out" }
  | { status: "unavailable" }
  | { status: "failed" };

/** Where a SCREEN lookup stands: loading, or how it ended. */
export type ScreenQueryState<Data> = { status: "loading" } | ScreenReply<Data>;

/**
 * Looks `query` up in SCREEN's gateway through the app's relay, which only runs the lookups it
 * knows by their operation names. A dropped lookup ends `failed`.
 */
export async function fetchScreen<Data>(
  query: string,
  variables: Record<string, unknown>,
  signal: AbortSignal,
): Promise<ScreenReply<Data>> {
  try {
    const reply = await fetch(screenSearchUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ query, variables }),
      signal,
    });
    if (reply.status === 401) return { status: "signed-out" };
    // The relay answers 503 when the app has no key for SCREEN.
    if (reply.status === 503) return { status: "unavailable" };
    const body = reply.ok ? ((await reply.json()) as { data?: Data; errors?: unknown }) : {};
    return body.data && !body.errors ? { status: "loaded", data: body.data } : { status: "failed" };
  } catch {
    return { status: "failed" };
  }
}

type Variables = Record<string, string>;

/**
 * Looks `query` up as `fetchScreen` does, from a component. It loads again whenever the query or
 * a variable changes, and an earlier lookup's answer is never shown for later variables.
 */
export function useScreenQuery<Data>(query: string, variables: Variables): ScreenQueryState<Data> {
  const key = JSON.stringify([query, variables]);
  const [answer, setAnswer] = useState<{ key: string; state: ScreenQueryState<Data> }>();
  useEffect(() => {
    const controller = new AbortController();
    const [sentQuery, sentVariables] = JSON.parse(key) as [string, Variables];
    const settle = (state: ScreenQueryState<Data>) => {
      if (!controller.signal.aborted) setAnswer({ key, state });
    };
    fetchScreen<Data>(sentQuery, sentVariables, controller.signal).then(settle, () =>
      settle({ status: "failed" }),
    );
    return () => controller.abort();
  }, [key]);
  return answer?.key === key ? answer.state : { status: "loading" };
}
