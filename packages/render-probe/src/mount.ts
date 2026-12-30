import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";

/** Flush React updates from an action, ignoring store return values. */
export async function interact(action: () => unknown) {
  await act(async () => {
    await action();
  });
}

/** A plain React root for behavior tests. No DevTools hook or render tracking. */
export async function mountView(ui: ReactNode) {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  const unmount = () => {
    act(() => root.unmount());
    container.remove();
  };
  const rerender = (next: ReactNode) => interact(() => root.render(next));
  try {
    await rerender(ui);
    return { unmount, rerender };
  } catch (error) {
    unmount();
    throw error;
  }
}

export type MountedView = Awaited<ReturnType<typeof mountView>>;
