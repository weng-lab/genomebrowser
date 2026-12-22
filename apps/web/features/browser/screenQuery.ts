import { useEffect, useState } from "react";
import { screenSearchUrl } from "./screenSearch";

/**
 * Where a SCREEN lookup stands. Only signed-in users may make one, and only where the app has
 * SCREEN's key; without it, lookups are `unavailable`, as the toolbar search falls back to
 * coordinates.
 */
export type ScreenQueryState<Data> =
  | { status: "loading" }
  | { status: "loaded"; data: Data }
  | { status: "signed-out" }
  | { status: "unavailable" }
  | { status: "failed" };

type Variables = Record<string, string>;

/**
 * Looks `query` up in SCREEN's gateway through the app's relay, which only runs the lookups it
 * knows by their operation names. It loads again whenever the query or a variable changes, and
 * an earlier lookup's answer is never shown for later variables.
 */
export function useScreenQuery<Data>(query: string, variables: Variables): ScreenQueryState<Data> {
  const key = JSON.stringify([query, variables]);
  const [answer, setAnswer] = useState<{ key: string; state: ScreenQueryState<Data> }>();
  useEffect(() => {
    const controller = new AbortController();
    const settle = (state: ScreenQueryState<Data>) => {
      if (!controller.signal.aborted) setAnswer({ key, state });
    };
    const [sentQuery, sentVariables] = JSON.parse(key) as [string, Variables];
    fetch(screenSearchUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ query: sentQuery, variables: sentVariables }),
      signal: controller.signal,
    })
      .then(async (reply) => {
        if (reply.status === 401) return settle({ status: "signed-out" });
        // The relay answers 503 when the app has no key for SCREEN.
        if (reply.status === 503) return settle({ status: "unavailable" });
        const body = reply.ok ? ((await reply.json()) as { data?: Data; errors?: unknown }) : {};
        settle(
          body.data && !body.errors ? { status: "loaded", data: body.data } : { status: "failed" },
        );
      })
      .catch(() => settle({ status: "failed" }));
    return () => controller.abort();
  }, [key]);
  return answer?.key === key ? answer.state : { status: "loading" };
}
