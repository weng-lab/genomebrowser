"use client";

import UploadFile from "@mui/icons-material/UploadFile";
import Box from "@mui/material/Box";
import Link from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Button } from "../../../shared/ui/Button";
import { InlineAlert } from "../../../shared/ui/InlineAlert";
import { ModalDialog, ModalDialogLayout, useDialogBusy } from "../../../shared/ui/ModalDialog";
import { SelectField } from "../../../shared/ui/SelectField";
import { assemblyIds, assemblyOptions } from "../../browser/assemblyDefinitions";
import { TextField } from "../../../shared/ui/TextField";
import { sortByPriority, type LineError } from "../../browser/customTracks";
import { hasBareTrackUrls, readTrackFile, readTracks } from "../../browser/trackInput";
import { checkRequestFiles, requestFiles } from "../../browser/urlTracks";
import { useCollections } from "../CollectionsProvider";
import { createCheckQueue, type CheckQueue } from "../checkQueue";
import { findLibraryOnlyTrack } from "../libraryOnlyTracks";
import { maxTracksPerRequest } from "../schema";
import type { OpenSession } from "../sessionTracks";
import { fieldNameProblem, tableFields, type TableField } from "../tableRows";
import { updateForOther, type RowEdit, type SettingsUpdate } from "../trackEdits";
import {
  editRow,
  filesKey,
  keyRequest,
  readyTracks,
  renameRowField,
  rowEntry,
  rowStatus,
  setFields,
  updateRow,
  uploadRows,
  uploadTableRow,
  type UploadRow,
} from "../uploadRows";
import { AddTracksDestination, type AddTracksTarget } from "./AddTracksDestination";
import { ReviewTable } from "./ReviewTable";
import { UploadRowPanel } from "./UploadRowPanel";

export type { AddTracksTarget } from "./AddTracksDestination";

type AddTracksDialogProps = {
  open: boolean;
  onClose: () => void;
  target: AddTracksTarget;
  /** The open session, which tracks can also go to, or undefined while none is open. */
  session: OpenSession | undefined;
  /** Whether the notice after adding to the session offers Open, as away from the browser. */
  offerOpen?: boolean;
};

/**
 * Adds tracks from pasted or uploaded file URLs, UCSC track lines, or a table of tracks: the text
 * becomes one row per track, each checked at once, then edited in a table; the tracks ready go to
 * the session, a collection, or both.
 */
export function AddTracksDialog({
  open,
  onClose,
  target,
  session,
  offerOpen = true,
}: AddTracksDialogProps) {
  return (
    <ModalDialog open={open} onClose={onClose} fullWidth maxWidth="xl">
      {/* The dialog unmounts its content once closed, so each opening starts empty. */}
      <AddTracksForm target={target} session={session} offerOpen={offerOpen} onClose={onClose} />
    </ModalDialog>
  );
}

// The spreadsheet template and example, from `public/templates`. `pnpm web templates` writes
// them with `scripts/trackTemplates.py`.
const templateUrl = "/templates/genome-browser-tracks-template.xlsx";
const exampleUrl = "/templates/genome-browser-tracks-example.xlsx";

type Step = "paste" | "review" | "confirm";

function AddTracksForm({
  target,
  session,
  offerOpen,
  onClose,
}: Omit<AddTracksDialogProps, "open">) {
  const assembly = useCollections((state) => state.assembly);
  const [chosenAssembly, setUrlAssembly] = useState<string>();
  const urlAssembly = chosenAssembly ?? assembly;
  const [step, setStep] = useState<Step>("paste");
  const [text, setText] = useState("");
  // The lines or table rows that can't be tracks, which stop the review.
  const [failedLines, setFailedLines] = useState<{ unit: "Line" | "Row"; errors: LineError[] }>();
  const [rows, setRows] = useState<UploadRow[]>([]);
  // How each field's typed values are read, for fields added here, which keep their columns
  // while no track has a value for them yet.
  const [added, setAdded] = useState<TableField[]>([]);
  const [selected, setSelected] = useState<readonly string[]>([]);
  const [error, setError] = useState<string>();
  const fileInput = useRef<HTMLInputElement>(null);
  const [queue] = useState(createCheckQueue);
  // A check's result stands only while the row's files are the ones it checked.
  const checked = useCallback((id: string, check: UploadRow["check"]) => {
    setRows((current) =>
      current.map((row) =>
        row.id === id && filesKey(row.request) === check.key ? { ...row, check } : row,
      ),
    );
  }, []);

  const hasUrls = step === "paste" && hasBareTrackUrls(text);
  const imported = useMemo(() => (step === "confirm" ? readyTracks(rows) : []), [step, rows]);

  function review(reading: ReturnType<typeof readTracks>) {
    setFailedLines(undefined);
    setError(undefined);
    if (!reading.ok) {
      setError(reading.error);
      return;
    }
    const { tracks, errors, unit } = reading;
    const count = tracks.length + errors.length;
    if (count > maxTracksPerRequest) {
      setError(
        `At most ${maxTracksPerRequest} tracks can be reviewed at once, and this has ${count.toLocaleString("en-US")}. Add them in smaller batches.`,
      );
      return;
    }
    if (errors.length > 0) {
      setFailedLines({ unit, errors });
      return;
    }
    if (tracks.length === 0) {
      setError(
        unit === "Row"
          ? "Add a row for each track below the table's first row, which names its columns."
          : "Paste at least one file URL or track line.",
      );
      return;
    }
    setRows(uploadRows(sortByPriority(tracks), urlAssembly));
    setAdded([]);
    setSelected([]);
    setStep("review");
  }

  // Reads the chosen file into the paste box, as if its text or cells were pasted, then reviews it.
  async function upload(input: HTMLInputElement) {
    const file = input.files?.[0];
    // Choosing the same file again, after editing it, reads it again.
    input.value = "";
    if (!file) return;
    const read = await readTrackFile(file);
    if (!read.ok) {
      setFailedLines(undefined);
      setError(read.error);
      return;
    }
    setText(read.text);
    const reading = readTracks(read.text);
    // A URL list needs the same assembly choice as pasted URLs.
    if (!reading.ok || !reading.tracks.some(({ assembly }) => !assembly)) review(reading);
  }

  const edit = useCallback((ids: readonly string[], change: RowEdit) => {
    const editing = new Set(ids);
    setRows((current) => current.map((row) => (editing.has(row.id) ? editRow(row, change) : row)));
  }, []);
  const remove = useCallback((ids: readonly string[]) => {
    const removing = new Set(ids);
    setRows((current) => current.filter((row) => !removing.has(row.id)));
    setSelected((current) => current.filter((id) => !removing.has(id)));
  }, []);
  const retry = (id: string) =>
    setRows((current) =>
      current.map((row) =>
        row.id === id ? { ...row, check: { key: filesKey(row.request), state: "checking" } } : row,
      ),
    );

  // The other selected rows of a row's type, once their files are checked, which its settings form
  // can change with it.
  const othersOf = (id: string) => {
    const row = rows.find((each) => each.id === id);
    const entry = row && selected.includes(id) ? rowEntry(row) : undefined;
    if (!entry) return [];
    const chosen = new Set(selected);
    return rows.filter(
      (each) => each.id !== id && chosen.has(each.id) && rowEntry(each)?.type === entry.type,
    );
  };
  const update = (id: string, change: SettingsUpdate, all: boolean) => {
    const row = rows.find((each) => each.id === id)!;
    const { result } = updateRow(row, change);
    if (!result.ok) return result;
    const edited = rowEntry(row)!;
    const others = new Set(all ? othersOf(id).map((other) => other.id) : []);
    setRows((current) =>
      current.map((each) => {
        if (each.id === id) return updateRow(each, change).row;
        const entry = others.has(each.id) ? rowEntry(each) : undefined;
        const own = entry && updateForOther(edited, change, entry);
        return own ? updateRow(each, own).row : each;
      }),
    );
    return result;
  };

  const fields = tableFields(
    rows.map(({ request }) => request),
    added,
  );
  const statuses = new Map(rows.map((row) => [row.id, rowStatus(row)]));
  const failed = rows.filter((row) => statuses.get(row.id)?.kind === "error");
  const ready = rows.filter((row) => statuses.get(row.id)?.kind === "ready");
  const checking = rows.length - failed.length - ready.length;

  const content =
    step === "paste" ? (
      <PasteStep
        text={text}
        urlAssembly={hasUrls ? urlAssembly : undefined}
        onAssembly={setUrlAssembly}
        failedLines={failedLines}
        fileInput={fileInput}
        onText={setText}
        onUpload={(input) => void upload(input)}
      />
    ) : (
      <ReviewTable
        rows={rows.map((row) => uploadTableRow(row, statuses.get(row.id)!))}
        fields={fields}
        selected={selected}
        onSelect={setSelected}
        onRemove={remove}
        editing={{
          onEdit: edit,
          onAddField(name, kind) {
            const problem = fieldNameProblem(name, fields);
            if (!problem) setAdded((current) => [...current, { name, kind }]);
            return problem;
          },
          onRenameField(from, to) {
            if (from === to) return undefined;
            const problem = fieldNameProblem(to, fields);
            if (problem) return problem;
            setRows((current) => current.map((row) => renameRowField(row, from, to)));
            setAdded((current) =>
              current.map((field) => (field.name === from ? { ...field, name: to } : field)),
            );
            return undefined;
          },
          onRemoveField(name) {
            edit(
              rows.map(({ id }) => id),
              { metadata: { [name]: undefined } },
            );
            setAdded((current) => current.filter((field) => field.name !== name));
          },
          renderDetails(id) {
            const row = rows.find((each) => each.id === id);
            return (
              row && (
                <UploadRowPanel
                  row={row}
                  others={othersOf(id).length}
                  onEdit={(change) => edit([id], change)}
                  onUpdate={(change, all) => update(id, change, all)}
                  onFields={(edited) =>
                    setRows((current) =>
                      current.map((each) => (each.id === id ? setFields(each, edited) : each)),
                    )
                  }
                  onRetry={() => retry(id)}
                />
              )
            );
          },
        }}
      />
    );

  // A table of tracks, which a stray Escape or click outside would throw away, closes only from
  // Cancel; the last step disables Cancel while it adds.
  useDialogBusy(step !== "paste");

  const checks = rows.map((row) => (
    <RowCheck key={row.id} row={row} queue={queue} onChecked={checked} />
  ));

  if (step === "confirm")
    return (
      <AddTracksDestination
        tracks={imported}
        left={failed.length + checking}
        target={target}
        session={session}
        offerOpen={offerOpen ?? true}
        onBack={() => setStep("review")}
        onClose={onClose}
      />
    );

  return (
    <ModalDialogLayout
      title="Add custom tracks"
      actions={
        step === "paste" ? (
          <>
            <Button
              startIcon={<UploadFile />}
              onClick={() => fileInput.current?.click()}
              sx={{ mr: "auto" }}
            >
              Upload a file
            </Button>
            <Button variant="neutral" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={() => review(readTracks(text))}
              disabled={text.trim() === ""}
            >
              Review
            </Button>
          </>
        ) : (
          <>
            <Button onClick={() => setStep("paste")} sx={{ mr: "auto" }}>
              Back to text
            </Button>
            {failed.length > 0 && (
              <Button variant="danger-ghost" onClick={() => remove(failed.map(({ id }) => id))}>
                Remove {failed.length} that {failed.length === 1 ? "needs" : "need"} attention
              </Button>
            )}
            <Button variant="neutral" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={ready.length === 0 || checking > 0}
              onClick={() => setStep("confirm")}
            >
              {checking > 0
                ? "Checking files…"
                : `Continue with ${ready.length} ${ready.length === 1 ? "track" : "tracks"}`}
            </Button>
          </>
        )
      }
    >
      {step === "review" && (
        <Typography variant="body2" color="text.secondary">
          Each track's files are checked as you go. Edit a cell from its pencil or dropdown, or
          paste a column copied from a spreadsheet. Open a row from its arrow, status, or files for
          its other settings, and select rows to change them together.
        </Typography>
      )}
      {content}
      {checks}
      {error && <InlineAlert severity="error">{error}</InlineAlert>}
    </ModalDialogLayout>
  );
}

/**
 * Checks one row's files as soon as the queue has a place for it, and again once typing in them
 * pauses, reporting a result only while they're the row's files. Removing the row, or closing the
 * dialog, stops the check. Renders nothing.
 */
function RowCheck({
  row,
  queue,
  onChecked,
}: {
  row: UploadRow;
  queue: CheckQueue;
  onChecked: (id: string, check: UploadRow["check"]) => void;
}) {
  const { id, request, check, assembly } = row;
  const key = filesKey(request);
  const done = check.key === key && check.state !== "checking";
  // What can be told without reading the files shows as the row's status instead.
  const needed = !done && requestFiles(request, assembly).ok;
  // A new row, or one checked again, is checked at once; an edited one once typing pauses.
  const delay = check.key === key ? 0 : 400;
  useEffect(() => {
    if (!needed) return;
    const controller = new AbortController();
    const settle = (result: UploadRow["check"]) => {
      if (!controller.signal.aborted) onChecked(id, result);
    };
    const timer = setTimeout(() => {
      const context = { assembly, findTrack: findLibraryOnlyTrack };
      queue(
        (signal) => checkRequestFiles(keyRequest(key), { ...context, signal }),
        controller.signal,
      ).then(
        (result) =>
          settle(
            result.ok
              ? { key, state: "ready", files: result.files }
              : { key, state: "failed", failure: result },
          ),
        (reason: unknown) =>
          settle({
            key,
            state: "failed",
            failure: {
              ok: false,
              code: "CHECK_FAILED",
              error: `The files could not be checked: ${String(reason)}`,
            },
          }),
      );
    }, delay);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [id, key, needed, delay, assembly, queue, onChecked]);
  return null;
}

function PasteStep({
  text,
  urlAssembly,
  onAssembly,
  failedLines,
  fileInput,
  onText,
  onUpload,
}: {
  text: string;
  urlAssembly: string | undefined;
  onAssembly: (assembly: string) => void;
  failedLines: { unit: "Line" | "Row"; errors: LineError[] } | undefined;
  fileInput: RefObject<HTMLInputElement | null>;
  onText: (text: string) => void;
  onUpload: (input: HTMLInputElement) => void;
}) {
  return (
    <>
      <Typography variant="body2" color="text.secondary">
        Paste hosted URLs or UCSC track lines, one per line, or copy cells from a spreadsheet. Each
        track line needs <code>db=</code> and each spreadsheet needs an Assembly column. Use{" "}
        {assemblyIds}. You can also upload a .txt, .tsv, .csv, or .xlsx file.
      </Typography>
      <Typography variant="body2" color="text.secondary">
        In a track line or a spreadsheet&apos;s URL cell, a track that reads several files names the
        others beside its main file&apos;s URL, as in <code>index=URL</code> for a BAM index or{" "}
        <code>twoBit=URL</code> for a dynseq reference. MethylC names each of its files, such as{" "}
        <code>cpgPlus=URL cpgMinus=URL</code>. Start a spreadsheet from the{" "}
        <Link href={templateUrl} download>
          template
        </Link>
        , or see an{" "}
        <Link href={exampleUrl} download>
          example with tracks filled in
        </Link>
        . Each has a sheet that explains the columns.
      </Typography>
      {urlAssembly && (
        <SelectField
          label="Assembly for file URLs"
          options={assemblyOptions}
          value={urlAssembly}
          onChange={onAssembly}
        />
      )}
      <TextField
        // oxlint-disable-next-line jsx-a11y/no-autofocus -- The dialog opens to paste.
        autoFocus
        multiline
        minRows={6}
        label="URLs, track lines, or spreadsheet cells"
        value={text}
        onChange={(event) => onText(event.target.value)}
        slotProps={{
          htmlInput: { spellCheck: false, sx: { fontFamily: "monospace", fontSize: 13 } },
        }}
      />
      <input
        ref={fileInput}
        type="file"
        hidden
        aria-label="File of URLs, track lines, or a table of tracks"
        accept=".txt,.tsv,.csv,.xlsx,text/plain,text/tab-separated-values,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        onChange={(event) => onUpload(event.target)}
      />
      {failedLines && (
        <Box
          component="ul"
          aria-label={`${failedLines.unit}s that can't be added`}
          sx={{ m: 0, pl: 3 }}
        >
          {failedLines.errors.map(({ line, message }) => (
            <Typography key={line} component="li" variant="body2" color="error">
              {failedLines.unit} {line}: {message}
            </Typography>
          ))}
        </Box>
      )}
    </>
  );
}
