import { act, useSyncExternalStore, type MouseEventHandler, type ReactNode } from "react";
import { beforeEach, expect, vi } from "vitest";
import { WorkspaceAccountControls } from "../app/(workspace)/WorkspaceAccountControls";
import { WorkspaceProviders } from "../app/(workspace)/WorkspaceProviders";
import { WorkspaceSessionSwitcher } from "../app/(workspace)/WorkspaceSessionSwitcher";
import { BrowserPage } from "../app/(workspace)/browser/BrowserPage";
import { BrowserSessionView } from "../app/(workspace)/browser/BrowserSessionView";
import BrowserIndexPage from "../app/(workspace)/browser/page";
import { SessionCollectionsPage } from "../app/(workspace)/collections/SessionCollectionsPage";
import { navigation } from "../app/(workspace)/navigation";
import SettingsPage from "../app/(workspace)/settings/page";
import { SaveStatus } from "../features/sessions/components/SaveStatus";
import { Workspace } from "../shared/workspace/Workspace";

const history = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  let entries = ["/browser"];
  let index = 0;
  function go(next: string[], at: number) {
    entries = next;
    index = at;
    window.history.replaceState(null, "", entries[index]);
    listeners.forEach((listener) => listener());
  }
  return {
    // An entry is a path, with a query after `?` when it has one.
    pathname: () => entries[index].split("?")[0],
    search: () => entries[index].split("?")[1] ?? "",
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    reset: (pathname: string) => go([pathname], 0),
    push: (href: string) => go([...entries.slice(0, index + 1), href], index + 1),
    replace: (href: string) => go(entries.with(index, href), index),
    back: () => go(entries, index - 1),
  };
});

/** Browser history for the Next.js router mocks, mirrored into `window.location`. */
export const route = {
  pathname: () => history.pathname(),
  search: () => history.search(),
  reset: (pathname: string) => history.reset(pathname),
  push: (href: string) => history.push(href),
  back: () => history.back(),
};

vi.mock("next/navigation", async () => {
  const { useSyncExternalStore } = await import("react");
  const usePathname = () => useSyncExternalStore(history.subscribe, history.pathname);
  const router = { push: history.push, replace: history.replace, back: history.back };
  return {
    usePathname,
    useSearchParams: () =>
      new URLSearchParams(useSyncExternalStore(history.subscribe, history.search)),
    useRouter: () => router,
    useParams: () => {
      const sessionId = /^\/browser\/([^/]+)$/.exec(usePathname())?.[1];
      return sessionId ? { sessionId } : {};
    },
    // Next interrupts rendering to redirect; here the page renders once more first.
    redirect: (href: string) => queueMicrotask(() => history.replace(href)),
  };
});
vi.mock("next/link", () => ({
  // Like Next's, it calls the link's own `onClick` before navigating, unless that prevents it.
  default: ({
    href,
    children,
    onClick,
    ...props
  }: {
    href: string;
    children: ReactNode;
    onClick?: MouseEventHandler<HTMLAnchorElement>;
  }) => (
    <a
      {...props}
      href={href}
      onClick={(event) => {
        onClick?.(event);
        if (event.defaultPrevented) return;
        event.preventDefault();
        history.push(href);
      }}
    >
      {children}
    </a>
  ),
}));

const fakeClerk = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  let userId: string | null = "user_alice";
  /** Change the signed-in user, as Clerk does after a change in this or another tab. */
  function signIn(next: string | null) {
    userId = next;
    listeners.forEach((listener) => listener());
  }
  return {
    userId: () => userId,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    signIn,
    signOut: vi.fn<() => Promise<void>>(async () => signIn(null)),
    openUserProfile: vi.fn<() => void>(),
  };
});
/**
 * Clerk's React hooks for one tab, as Clerk reports them: tests sign a user in or
 * out, and the account menu's sign-out signs this tab out. Each test starts as
 * `user_alice`.
 */
export const clerk = fakeClerk;
vi.mock("@clerk/nextjs", async () => {
  const { useSyncExternalStore } = await import("react");
  return {
    useAuth: () => {
      const userId = useSyncExternalStore(fakeClerk.subscribe, fakeClerk.userId);
      return { isLoaded: true, isSignedIn: userId !== null, userId };
    },
    useClerk: () => fakeClerk,
    UserAvatar: () => null,
  };
});
beforeEach(() => {
  // Each test is a new tab, which remembers no session.
  sessionStorage.clear();
  clerk.signIn("user_alice");
  clerk.signOut.mockClear();
  clerk.openUserProfile.mockClear();
});

function Page() {
  const pathname = useSyncExternalStore(history.subscribe, history.pathname);
  const sessionId = /^\/browser\/([^/]+)$/.exec(pathname)?.[1];
  // Like Next, the browser layout persists across browser URLs, and another session ID
  // renders a new page inside it.
  if (sessionId)
    return (
      <BrowserPage>
        <BrowserSessionView key={sessionId} sessionId={sessionId} />
      </BrowserPage>
    );
  if (pathname === "/browser")
    return (
      <BrowserPage>
        <BrowserIndexPage />
      </BrowserPage>
    );
  if (pathname === "/settings") return <SettingsPage />;
  // As the Collections layout does, for every Collections URL.
  return <SessionCollectionsPage />;
}

/**
 * The workspace layout's composition for the `clerk` user, with the page for the
 * current route. `children` render beside the workspace, inside its providers.
 */
export function WorkspaceApp({ children }: { children?: ReactNode }) {
  return (
    <WorkspaceProviders>
      <Workspace
        navigation={navigation}
        footer={<WorkspaceAccountControls />}
        heading={<WorkspaceSessionSwitcher />}
        actions={<SaveStatus />}
      >
        <Page />
      </Workspace>
      {children}
    </WorkspaceProviders>
  );
}

/** Expands a collapsed row of a grouped Collections grid. */
export async function expandTrackGridGroup(name: string) {
  const toggle = await vi.waitFor(() => {
    const row = [...document.querySelectorAll('[role="row"]')].find((row) =>
      row.textContent?.startsWith(name),
    );
    const button = row?.querySelector<HTMLButtonElement>(
      ".MuiDataGrid-groupingCriteriaCellToggle button",
    );
    expect(button).toBeTruthy();
    return button;
  });
  await act(async () => toggle?.click());
}

/** Browser APIs jsdom lacks that the genome browser measures. */
export function stubLayout() {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1000);
  // As wide outside as inside, so MUI's data grid measures no scrollbar. With jsdom's 0 here, it
  // measures one -1000px wide, and its viewport can flip between two sizes on every remeasure
  // until React gives up, as happened on slower machines.
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(1000);
  // The Collections page's tree scrolls what it shows into view.
  Element.prototype.scrollIntoView = () => {};
}
