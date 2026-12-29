import type { ComponentProps } from "react";
import { vi } from "vitest";

// Keep direct location reads and the Next hooks on the same URL.
const route = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  const go = (method: "pushState" | "replaceState") => (href: string) => {
    window.history[method](null, "", href);
    listeners.forEach((notify) => notify());
  };
  return {
    router: { push: go("pushState"), replace: go("replaceState") },
    pathname: () => window.location.pathname,
    subscribe(notify: () => void) {
      listeners.add(notify);
      return () => void listeners.delete(notify);
    },
  };
});

export const setTestPathname = route.router.replace;

vi.mock("next/navigation", async () => {
  const { useSyncExternalStore } = await import("react");
  const usePathname = () => useSyncExternalStore(route.subscribe, route.pathname, route.pathname);
  return {
    usePathname,
    useParams: () => ({ sessionId: /^\/browser\/([^/]+)$/.exec(usePathname())?.[1] }),
    useRouter: () => route.router,
  };
});

vi.mock("next/link", () => ({
  default: ({ href, onClick, children, ...props }: ComponentProps<"a">) => (
    <a
      {...props}
      href={href}
      onClick={(event) => {
        onClick?.(event);
        if (!href || event.defaultPrevented) return;
        event.preventDefault();
        route.router.push(href);
      }}
    >
      {children}
    </a>
  ),
}));
