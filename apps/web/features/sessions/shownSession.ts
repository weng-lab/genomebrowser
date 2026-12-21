/**
 * A one-time handoff in `sessionStorage` for the session this tab shows, written only as the page
 * hides and removed as soon as the next load reads it. Keeping storage empty while the tab is open
 * ensures a duplicated or opener-opened tab—which copies live `sessionStorage`—starts with no
 * session, while reloading a page without a session in its URL, such as Collections, still opens
 * it again. Storage can be missing or full, as in a private window, so a read falls back to
 * nothing and a write may silently do nothing.
 */
const KEY = "sessions:shown";

/** Read and remove the session handed off by the previous load of this tab, if any. */
export function takeShownSession(): string | undefined {
  try {
    const id = globalThis.sessionStorage?.getItem(KEY) ?? undefined;
    globalThis.sessionStorage?.removeItem(KEY);
    return id;
  } catch {
    return undefined;
  }
}

/**
 * Record `id` as the session to hand off when the page hides, or clear any recorded handoff
 * (such as when returning from the back-forward cache).
 */
export function rememberShownSession(id: string | undefined) {
  try {
    if (id) globalThis.sessionStorage?.setItem(KEY, id);
    else globalThis.sessionStorage?.removeItem(KEY);
  } catch {
    // Storage is unavailable or full; a reload then opens no session.
  }
}

/**
 * Whether the page at `pathname` names its session in its URL, as the browser does. Other pages,
 * such as Collections, keep their URL while the session changes.
 */
export const showsSessionInUrl = (pathname: string) =>
  pathname === "/browser" || pathname.startsWith("/browser/");
