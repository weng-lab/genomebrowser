// @vitest-environment jsdom

import { act, useEffect, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TrackSettingsScope } from "@weng-lab/genomebrowser";
import {
  TrackSettingsNumberField,
  TrackSettingsRangeFields,
  TrackSettingsTextField,
  TrackSettingsUrlField,
  type TrackSettingsUrlCheck,
} from "@weng-lab/genomebrowser-tracks/shared";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

let container: HTMLDivElement | undefined;
let root: Root | undefined;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  container = undefined;
  root = undefined;
  vi.useRealTimers();
});

describe("track settings fields", () => {
  it("retains cleared and partial numeric drafts before committing a completed value", () => {
    vi.useFakeTimers();
    const onCommit = vi.fn(() => ({ ok: true }) as const);
    mount(
      <TrackSettingsNumberField
        label="Threshold"
        value={12}
        validate={() => undefined}
        onCommit={onCommit}
      />,
    );
    const input = getInput("Threshold");

    updateInput(input, "");
    expect(input.value).toBe("");
    expect(container?.textContent).toContain("Enter a number.");

    updateInput(input, "-");
    expect(input.value).toBe("-");
    updateInput(input, ".");
    expect(input.value).toBe(".");
    updateInput(input, "1.");
    expect(input.value).toBe("1.");
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(onCommit).not.toHaveBeenCalled();

    updateInput(input, "1.5");
    act(() => {
      vi.advanceTimersByTime(299);
    });
    expect(onCommit).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(onCommit).toHaveBeenCalledWith(1.5);
  });

  it("flushes on blur and Enter, then restores the external value on Escape", () => {
    vi.useFakeTimers();
    const onCommit = vi.fn(() => ({ ok: true }) as const);
    mount(
      <TrackSettingsTextField
        label="Title"
        value="Saved title"
        validate={() => undefined}
        onCommit={onCommit}
      />,
    );
    const input = getInput("Title");

    updateInput(input, "First title");
    keyDown(input, "Enter");
    expect(onCommit).toHaveBeenCalledWith("First title");

    updateInput(input, "Second title");
    blur(input);
    expect(onCommit).toHaveBeenLastCalledWith("Second title");

    updateInput(input, "Discarded title");
    keyDown(input, "Escape");
    expect(input.value).toBe("Second title");
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(onCommit).toHaveBeenCalledTimes(2);
  });

  it("keeps rejected drafts and synchronizes a clean field from external updates", () => {
    vi.useFakeTimers();
    const onCommit = vi.fn(
      () => ({ ok: false, code: "INVALID_TRACK", error: "Core rejected this title." }) as const,
    );
    mount(
      <TrackSettingsTextField
        label="Title"
        value="Saved title"
        validate={() => undefined}
        onCommit={onCommit}
      />,
    );
    const input = getInput("Title");

    updateInput(input, "Rejected title");
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(input.value).toBe("Rejected title");
    expect(container?.textContent).toContain("Core rejected this title.");

    rerender(
      <TrackSettingsTextField
        label="Title"
        value="External title"
        validate={() => undefined}
        onCommit={onCommit}
      />,
    );
    expect(input.value).toBe("Rejected title");

    keyDown(input, "Escape");
    expect(input.value).toBe("External title");

    rerender(
      <TrackSettingsTextField
        label="Title"
        value="Latest external title"
        validate={() => undefined}
        onCommit={onCommit}
      />,
    );
    expect(input.value).toBe("Latest external title");
  });

  it("follows a value that goes back to what it was before a commit, as an undo does", () => {
    vi.useFakeTimers();
    let setHeight: (height: number) => void = () => {};
    let setRange: (range: { min?: number; max?: number } | undefined) => void = () => {};
    function Fields() {
      const [height, changeHeight] = useState(80);
      const [range, changeRange] = useState<{ min?: number; max?: number }>();
      useEffect(() => {
        setHeight = changeHeight;
        setRange = changeRange;
      }, []);
      return (
        <>
          <TrackSettingsNumberField
            label="Height"
            value={height}
            validate={() => undefined}
            onCommit={(next) => {
              changeHeight(next);
              return { ok: true };
            }}
          />
          <TrackSettingsRangeFields
            mode="independent"
            range={range}
            onCommit={(next) => {
              changeRange(next);
              return { ok: true };
            }}
          />
        </>
      );
    }
    mount(<Fields />);
    const height = getInput("Height");
    const maximum = getInput("Maximum");

    updateInput(height, "120");
    updateInput(maximum, "20");
    act(() => {
      vi.advanceTimersByTime(300);
    });
    act(() => {
      setHeight(80);
      setRange(undefined);
    });
    expect([height.value, maximum.value]).toEqual(["80", ""]);

    // The same change can be made again.
    updateInput(height, "120");
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(height.value).toBe("120");
    act(() => setHeight(90));
    expect(height.value).toBe("90");
  });

  it("retries an unchanged draft after a rejected commit", () => {
    vi.useFakeTimers();
    const onCommit = vi
      .fn()
      .mockReturnValueOnce({ ok: false, code: "INVALID_TRACK", error: "Core rejected this title." })
      .mockReturnValueOnce({ ok: true });
    mount(
      <TrackSettingsTextField
        label="Title"
        value="Saved title"
        validate={() => undefined}
        onCommit={onCommit}
      />,
    );
    const input = getInput("Title");

    updateInput(input, "Retry title");
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(container?.textContent).toContain("Core rejected this title.");

    keyDown(input, "Enter");

    expect(onCommit).toHaveBeenCalledTimes(2);
    expect(onCommit).toHaveBeenLastCalledWith("Retry title");
    expect(input.value).toBe("Retry title");
    expect(container?.textContent).not.toContain("Core rejected this title.");
  });

  it("uses the latest callback and cancels unmounted delayed commits", () => {
    vi.useFakeTimers();
    const staleCommit = vi.fn(() => ({ ok: true }) as const);
    const latestCommit = vi.fn(() => ({ ok: true }) as const);
    mount(
      <TrackSettingsTextField
        label="Assembly"
        value="GRCh38"
        validate={() => undefined}
        onCommit={staleCommit}
      />,
    );
    const input = getInput("Assembly");

    updateInput(input, "GRCh37");
    updateInput(input, "T2T-CHM13");
    rerender(
      <TrackSettingsTextField
        label="Assembly"
        value="GRCh38"
        validate={() => undefined}
        onCommit={latestCommit}
      />,
    );
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(staleCommit).not.toHaveBeenCalled();
    expect(latestCommit).toHaveBeenCalledWith("T2T-CHM13");

    updateInput(input, "hg19");
    act(() => root?.unmount());
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(latestCommit).toHaveBeenCalledTimes(1);
  });

  it("uses the shared URL field without accepting a required blank value", () => {
    vi.useFakeTimers();
    const onCommit = vi.fn(() => ({ ok: true }) as const);
    mount(
      <TrackSettingsUrlField
        label="Signal URL"
        required
        value="YOUR_URL_HERE"
        onCommit={onCommit}
      />,
    );
    const input = getInput("Signal URL");

    expect(input.type).toBe("url");
    expect(input.autocomplete).toBe("url");
    expect(input.inputMode).toBe("url");

    updateInput(input, "");
    expect(input.value).toBe("");
    expect(container?.textContent).toContain("Enter a URL.");
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(onCommit).not.toHaveBeenCalled();

    updateInput(input, "YOUR_OTHER_URL_HERE");
    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    blur(input);
    keyDown(input, "Enter");
    expect(onCommit).not.toHaveBeenCalled();
    act(() =>
      container?.querySelector<HTMLButtonElement>('button[aria-label="Set Signal URL"]')?.click(),
    );
    expect(onCommit).toHaveBeenCalledWith("YOUR_OTHER_URL_HERE");
  });

  it("retains a rejected URL for retry and cancels a later draft with Escape", () => {
    const onCommit = vi
      .fn()
      .mockReturnValueOnce({ ok: false, code: "INVALID_TRACK", error: "Source rejected" })
      .mockReturnValue({ ok: true });
    mount(<TrackSettingsUrlField value="YOUR_URL_HERE" onCommit={onCommit} />);
    const input = getInput("URL");
    const button = container!.querySelector<HTMLButtonElement>('button[aria-label="Set URL"]')!;
    updateInput(input, "YOUR_OTHER_URL_HERE");
    act(() => button.click());
    expect(input.value).toBe("YOUR_OTHER_URL_HERE");
    expect(container?.textContent).toContain("Source rejected");
    act(() => button.click());
    expect(onCommit).toHaveBeenCalledTimes(2);
    expect(container?.textContent).not.toContain("Source rejected");
    updateInput(input, "unfinished");
    keyDown(input, "Escape");
    expect(input.value).toBe("YOUR_OTHER_URL_HERE");
    expect(onCommit).toHaveBeenCalledTimes(2);
  });
});

describe("a URL field that checks its file", () => {
  /** A track whose URL changes only through the field, or through `set`, as Undo does. */
  function mountChecked({ required, late }: { required?: boolean; late?: boolean } = {}) {
    vi.useFakeTimers();
    const checks: { url: string; signal: AbortSignal; settle: (error?: Error) => Promise<void> }[] =
      [];
    const check = vi.fn<TrackSettingsUrlCheck<string>>(
      (url, { signal }) =>
        new Promise((resolve, reject) => {
          checks.push({
            url,
            signal,
            settle: (error) => act(async () => (error ? reject(error) : resolve(`checked ${url}`))),
          });
        }),
    );
    const commits = vi.fn<(url: string, checked?: string) => void>();
    let set: (url: string) => void = () => {};
    let show: (open: boolean) => void = () => {};
    const pending = new Map<string, unknown>();
    const onFailure = vi.fn<(message: string) => void>();
    function Track() {
      const [url, setUrl] = useState("https://a.test/old");
      const [open, setOpen] = useState(true);
      useEffect(() => {
        set = (next) => {
          act(() => setUrl(next));
        };
        show = (next) => {
          act(() => setOpen(next));
        };
      }, []);
      return (
        <TrackSettingsScope trackId="track" pending={pending} onFailure={onFailure}>
          <output>{url}</output>
          {open && (
            <TrackSettingsUrlField
              required={required}
              value={url}
              check={check}
              onCommit={(next, checked) => {
                commits(next, checked);
                if (!late) setUrl(next);
                return { ok: true };
              }}
            />
          )}
        </TrackSettingsScope>
      );
    }
    mount(<Track />);
    return {
      input: getInput("URL"),
      checks,
      commits,
      onFailure,
      set: (url: string) => set(url),
      close: () => show(false),
      /** Opens the settings again, returning their new input. */
      reopen: () => {
        show(true);
        return getInput("URL");
      },
      trackUrl: () => container!.querySelector("output")!.textContent,
      pause: (ms = 500) => {
        act(() => {
          vi.advanceTimersByTime(ms);
        });
      },
      button: (label: string) =>
        container!.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`),
    };
  }

  it("applies a URL once typing pauses and its file passes, leaving the text as typed", async () => {
    // This track shows its new URL a moment after it takes it, as a table row can.
    const { input, checks, commits, trackUrl, pause, button, set } = mountChecked({ late: true });
    expect(button("Set URL")).toBeNull();
    updateInput(input, "https://a.test/n");
    pause(499);
    updateInput(input, "https://a.test/new");
    pause(499);
    expect(checks).toHaveLength(0);
    pause(1);
    expect(checks.map(({ url }) => url)).toEqual(["https://a.test/new"]);
    expect(container?.textContent).toContain("Checking the file");
    expect(trackUrl()).toBe("https://a.test/old");

    // Writing the value again would lose what the browser can undo.
    const writes = vi.spyOn(input, "value", "set");
    await checks[0].settle();
    expect(commits).toHaveBeenCalledExactlyOnceWith(
      "https://a.test/new",
      "checked https://a.test/new",
    );
    expect(trackUrl()).toBe("https://a.test/old");
    expect(input.value).toBe("https://a.test/new");
    set("https://a.test/new");
    expect(input.value).toBe("https://a.test/new");
    expect(writes).not.toHaveBeenCalled();
    expect(container?.textContent).not.toContain("Checking the file");
  });

  it("keeps the track's URL while a file fails, to check again or revert", async () => {
    const { input, checks, commits, trackUrl, button } = mountChecked();
    updateInput(input, "https://a.test/down");
    keyDown(input, "Enter");
    await checks[0].settle(new Error("The host is down."));
    expect(container?.textContent).toContain("The host is down.");
    expect(trackUrl()).toBe("https://a.test/old");
    expect(input.value).toBe("https://a.test/down");

    act(() => button("Check URL again")!.click());
    expect(container?.textContent).not.toContain("The host is down.");
    await checks[1].settle(new Error("Still down."));
    act(() => button("Revert URL")!.click());
    expect(input.value).toBe("https://a.test/old");
    expect(document.activeElement).toBe(input);
    expect(container?.textContent).not.toContain("Still down.");
    expect(commits).not.toHaveBeenCalled();
  });

  it("fails a URL whose host doesn't answer in 30 seconds, to check again", async () => {
    const { input, checks, commits, pause, button } = mountChecked();
    updateInput(input, "https://a.test/silent");
    keyDown(input, "Enter");
    pause(29_999);
    expect(container?.textContent).toContain("Checking the file");
    pause(1);
    expect(container?.textContent).toContain("The file took longer than 30 seconds to check");
    expect(checks[0].signal.aborted).toBe(true);
    expect(input.value).toBe("https://a.test/silent");
    // An answer that comes after all is too late.
    await checks[0].settle();
    expect(commits).not.toHaveBeenCalled();

    act(() => button("Check URL again")!.click());
    await checks[1].settle(new Error("The host is down."));
    pause(30_000);
    expect(container?.textContent).toContain("The host is down.");
  });

  it("gives each URL typed its own 30 seconds", () => {
    const { input, checks, pause } = mountChecked();
    updateInput(input, "https://a.test/first");
    keyDown(input, "Enter");
    pause(20_000);
    updateInput(input, "https://a.test/second");
    keyDown(input, "Enter");
    pause(29_999);
    expect(container?.textContent).toContain("Checking the file");
    expect(checks[1].signal.aborted).toBe(false);
    pause(1);
    expect(container?.textContent).toContain("30 seconds");
  });

  it("applies only the last URL typed", async () => {
    const { input, checks, commits } = mountChecked();
    updateInput(input, "https://a.test/first");
    keyDown(input, "Enter");
    updateInput(input, "https://a.test/second");
    expect(checks[0].signal.aborted).toBe(true);
    blur(input);
    await checks[0].settle();
    expect(commits).not.toHaveBeenCalled();
    await checks[1].settle();
    expect(commits.mock.calls.map(([url]) => url)).toEqual(["https://a.test/second"]);
  });

  it("shows a URL the track gets another way, dropping what was typed", async () => {
    const { input, checks, commits, set, pause } = mountChecked();
    updateInput(input, "https://a.test/typed");
    keyDown(input, "Enter");
    set("https://a.test/restored");
    expect(input.value).toBe("https://a.test/restored");
    await checks[0].settle();
    pause();
    expect(commits).not.toHaveBeenCalled();

    // Undoing the field's own edit is one of those ways.
    updateInput(input, "https://a.test/typed");
    keyDown(input, "Enter");
    await checks[1].settle();
    set("https://a.test/restored");
    expect(input.value).toBe("https://a.test/restored");
  });

  it("still applies a URL being checked when its pane closes", async () => {
    const { input, checks, commits } = mountChecked();
    updateInput(input, "https://a.test/new");
    keyDown(input, "Enter");
    act(() => root?.render(null));
    await checks[0].settle();
    expect(commits).toHaveBeenCalledOnce();
  });

  it("applies only a URL typed after its settings close and open again, not the one checked before", async () => {
    const { input, checks, commits, trackUrl, close, reopen } = mountChecked();
    updateInput(input, "https://a.test/first");
    keyDown(input, "Enter");
    close();
    const reopened = reopen();
    expect(reopened.value).toBe("https://a.test/first");
    expect(container?.textContent).toContain("Checking the file");
    updateInput(reopened, "https://a.test/second");
    keyDown(reopened, "Enter");
    expect(checks[0].signal.aborted).toBe(true);

    // The older check passes while the newer one runs, which must not end it.
    await checks[0].settle();
    expect(trackUrl()).toBe("https://a.test/old");
    await checks[1].settle();
    expect(commits.mock.calls.map(([url]) => url)).toEqual(["https://a.test/second"]);
  });

  it("says why a URL failed in settings opened again while it was checked", async () => {
    const { input, checks, onFailure, close, reopen } = mountChecked();
    updateInput(input, "https://a.test/down");
    keyDown(input, "Enter");
    close();
    const reopened = reopen();
    await checks[0].settle(new Error("The host is down."));
    expect(container?.textContent).toContain("The host is down.");
    expect(reopened.value).toBe("https://a.test/down");
    expect(onFailure).not.toHaveBeenCalled();
  });

  it("reports a URL that fails with its settings closed, and keeps it to check again or revert", async () => {
    const { input, checks, commits, onFailure, trackUrl, close, reopen, button } = mountChecked();
    updateInput(input, "https://a.test/down");
    keyDown(input, "Enter");
    close();
    await checks[0].settle(new Error("The host is down."));
    expect(onFailure.mock.calls).toEqual([["The host is down."]]);

    let reopened = reopen();
    expect(reopened.value).toBe("https://a.test/down");
    expect(container?.textContent).toContain("The host is down.");
    keyDown(reopened, "Enter");
    expect(checks[1].url).toBe("https://a.test/down");
    await checks[1].settle(new Error("Still down."));
    close();
    reopened = reopen();
    expect(container?.textContent).toContain("Still down.");

    // Once reverted, it's gone for good.
    act(() => button("Revert URL")!.click());
    close();
    expect(reopen().value).toBe("https://a.test/old");
    expect(trackUrl()).toBe("https://a.test/old");
    expect(commits).not.toHaveBeenCalled();
    expect(onFailure).toHaveBeenCalledOnce();
  });

  it("drops a URL that failed once the track's URL changes another way", async () => {
    const { input, checks, set, close, reopen } = mountChecked();
    updateInput(input, "https://a.test/down");
    keyDown(input, "Enter");
    await checks[0].settle(new Error("The host is down."));
    close();
    set("https://a.test/restored");
    expect(reopen().value).toBe("https://a.test/restored");
    expect(container?.textContent).not.toContain("The host is down.");
  });

  it("drops a URL being checked when settings open again on a track whose URL changed", async () => {
    const { input, checks, commits, set, close, reopen } = mountChecked();
    updateInput(input, "https://a.test/typed");
    keyDown(input, "Enter");
    close();
    set("https://a.test/restored");
    expect(reopen().value).toBe("https://a.test/restored");
    await checks[0].settle();
    expect(commits).not.toHaveBeenCalled();
  });

  it("clears an optional URL without a check, and refuses to clear a required one", () => {
    const optional = mountChecked();
    updateInput(optional.input, "");
    optional.pause();
    expect(optional.commits).toHaveBeenCalledExactlyOnceWith("", undefined);
    expect(optional.checks).toHaveLength(0);
    act(() => root?.unmount());
    container?.remove();

    const required = mountChecked({ required: true });
    updateInput(required.input, "");
    required.pause();
    expect(container?.textContent).toContain("Enter a URL.");
    expect(required.commits).not.toHaveBeenCalled();
    keyDown(required.input, "Escape");
    expect(required.input.value).toBe("https://a.test/old");
  });
});

function mount(node: React.ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root?.render(node));
}

function rerender(node: React.ReactNode) {
  act(() => root?.render(node));
}

function getInput(label: string) {
  const input = Array.from(container?.querySelectorAll<HTMLInputElement>("input") ?? []).find(
    (candidate) =>
      Array.from(candidate.labels ?? []).some(
        (element) => element.textContent?.replace("*", "").trim() === label,
      ),
  );
  if (!input) throw new Error(`Could not find input labeled ${label}`);
  return input;
}

function updateInput(input: HTMLInputElement, value: string) {
  const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  if (!valueSetter) throw new Error("Input value setter is unavailable");
  act(() => {
    valueSetter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function blur(input: HTMLInputElement) {
  act(() => {
    input.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
  });
}

function keyDown(input: HTMLInputElement, key: string) {
  act(() => {
    input.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key }));
  });
}
