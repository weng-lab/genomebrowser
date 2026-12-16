/**
 * The session this tab shows, kept in `sessionStorage` so that reloading a page without a session
 * in its URL, such as Collections, opens it again. A new tab starts without one: a second tab is
 * likely for another session. Storage can be missing or full, as in a private window, so a read
 * falls back to nothing and a write may silently do nothing.
 */
const KEY = "sessions:shown";

/** The session this tab showed last, if any. */
export function readShownSession(): string | undefined {
  try {
    return globalThis.sessionStorage?.getItem(KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

/** Keep `id` as the session this tab shows, or forget it when the tab shows none. */
export function rememberShownSession(id: string | undefined) {
  try {
    if (id) {
      globalThis.sessionStorage?.setItem(KEY, id);
    } else {
      globalThis.sessionStorage?.removeItem(KEY);
    }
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
