import { vi } from "vitest";

// `vi.waitFor` gives up after one second, whatever the test's own limit, and Vitest has no setting
// for it. On a busy CI machine, the first load of a lazily imported file can take longer than that.
// Waits still end as soon as they pass, and four seconds stays under the default test limit, so a
// wait that fails still reports its own assertion.
const waitFor = vi.waitFor;

vi.waitFor = (callback, options) =>
  waitFor(
    callback,
    typeof options === "number" ? options : { ...options, timeout: options?.timeout ?? 4000 },
  );
