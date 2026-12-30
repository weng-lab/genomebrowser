# @weng-lab/render-probe

Run `pnpm renders` from the repository root to build dependencies and inspect committed React renders. Use `pnpm renders --filter=./packages/tracks -- panCommit` to focus one scenario. These private diagnostics run on demand. Changes to counts never fail CI.

Place scenarios in `debug/*.renders.tsx` in core, tracks or web with `// @vitest-environment jsdom`. Only the `renders` mode loads the DevTools hook before React DOM. For ordinary behavior tests, the `@weng-lab/render-probe/mount` entry point provides a plain React root and `act` without instrumentation.

## Usage

```tsx
import { renderWithProbe, type Probe } from "@weng-lab/render-probe";

let probe: Probe | undefined;
afterEach(() => probe?.unmount());

it("measures a region change", async () => {
  probe = await renderWithProbe(
    <GenomeBrowser sizing="fixed" browserStore={browserStore} trackStore={trackStore} />,
  );

  const report = await probe.measure(() => browserStore.getState().setRegion(next));

  console.log(report.pick("TrackRow", "TrackControls"));
});
```

- `renderWithProbe(ui)` mounts `ui` into a new jsdom container with `createRoot`, waits for the mount to settle, and resolves to a probe. It does not wrap the tree in `StrictMode`, which would double renders. Only one probe may be mounted at a time.
- `probe.mounted` reports the initial mount.
- `probe.measure(action)` runs a synchronous or asynchronous `action` inside `act` and reports every commit until effects and immediately resolving promises settle. The probe does not advance fake timers. Advance them inside `action`.
- `probe.rerender(ui)` renders new root props. Call it inside `measure`.
- `probe.unmount()` unmounts the tree and removes its container. Call it in `afterEach`.

A `RenderReport` exposes:

- `counts`: renders per component name, sorted by name.
- `pick(...names)`: `counts` limited to the named components, for a focused report. It throws for a name that neither rendered nor is mounted.
- `why(name)`: one entry per rendered instance, such as `{ instance: "Item#a", renders: 1, because: ["props.label"] }`.
- `String(report)`: a table of counts and reasons for debugging.

## What counts

Only committed renders of function, class, `memo`, and `forwardRef` components under the probe count. Host elements, discarded render attempts, bailed-out components, and commits in other React roots do not. Several instances of one component add to the same count.

Names come from `displayName`, then the function or class name. `memo` and `forwardRef` are unwrapped, so a memoized `TrackContent` reports as `TrackContent`. Anonymous components report as `Anonymous`.

`counts` includes every component mounted when the measurement ends, with `0` for components that did not render, plus components that rendered and then unmounted during the measurement.

An instance name is the component name plus the React key path to it, or its index among its siblings when no ancestor is keyed. Its `because` list combines the reasons for all of its renders in the measurement:

| Reason         | Meaning                                                                                                                |
| -------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `mount`        | The instance mounted.                                                                                                  |
| `props.<name>` | The prop's value changed identity (`!Object.is`). One entry per changed prop.                                          |
| `state`        | Hook or class state changed, including an external store read with `useSyncExternalStore`, such as a Zustand selector. |
| `context`      | A consumed context value changed.                                                                                      |
| `parent`       | Nothing above changed identity. The parent rendered and this component is not memoized.                                |

## Measuring a hook

There is no hook-specific API. Render a small component that calls the hook, then measure that component:

```tsx
// useHookUnderTest stands for the hook being measured.
function HookHost() {
  useHookUnderTest();
  return null;
}

probe = await renderWithProbe(<HookHost />);
const report = await probe.measure(() => browserStore.getState().setRegion(next));
console.log(report.why("HookHost"));
```
