import Box from "@mui/material/Box";
// oxlint-disable-next-line web/use-ui-primitives -- CheckboxField has no indeterminate state, which the real dialog would add.
import Checkbox from "@mui/material/Checkbox";
import FormControlLabel from "@mui/material/FormControlLabel";
import Typography from "@mui/material/Typography";
import { useState } from "react";
import { CheckboxField } from "../../shared/ui/CheckboxField";
import { DialogForm } from "../../shared/ui/DialogForm";
import { ModalDialog } from "../../shared/ui/ModalDialog";
import { SelectField } from "../../shared/ui/SelectField";
import { k562, type MockSet, type MockTrack } from "./data";
import { blocksOf, BracketPiece, counted } from "./parts";

// MOCKUP ONLY: the Save session tracks dialog, listing the session's sets.

export function SetSaveDialog() {
  const [unchecked, setUnchecked] = useState<ReadonlySet<string>>(new Set(["ctcf", "ctcf-peaks"]));
  const chosen = k562.tracks.filter(({ id }) => !unchecked.has(id));
  const check = (tracks: readonly MockTrack[], checked: boolean) => {
    const next = new Set(unchecked);
    for (const { id } of tracks) {
      if (checked) next.delete(id);
      else next.add(id);
    }
    setUnchecked(next);
  };
  const savedSets = blocksOf(chosen, k562.sets).filter(
    ({ set, tracks }) => set && tracks.length > 1,
  );
  return (
    <ModalDialog open onClose={() => undefined}>
      <DialogForm
        title="Save session tracks"
        description="Copies of the tracks go to the collection, with their settings and track sets. Later changes to either stay separate."
        submitLabel={`Save ${counted(chosen.length, "track")}${savedSets.length > 0 ? `, ${counted(savedSets.length, "set")}` : ""}`}
        submitDisabled={chosen.length === 0}
        onSubmit={() => undefined}
        onCancel={() => undefined}
      >
        <SelectField
          label="Collection"
          value="custom"
          options={[{ value: "custom", label: "Custom tracks" }]}
          onChange={() => undefined}
        />
        <Box>
          {blocksOf(k562.tracks, k562.sets).map(({ set, tracks }) =>
            set ? (
              <SetChoice
                key={set.id}
                set={set}
                tracks={tracks}
                unchecked={unchecked}
                onCheck={check}
              />
            ) : (
              <Box key={tracks[0].id}>
                <CheckboxField
                  label={tracks[0].title}
                  checked={!unchecked.has(tracks[0].id)}
                  onChange={(checked) => check(tracks, checked)}
                />
              </Box>
            ),
          )}
        </Box>
      </DialogForm>
    </ModalDialog>
  );
}

/** A set's checkbox, which takes all of its tracks, with theirs beside its bracket. */
function SetChoice({
  set,
  tracks,
  unchecked,
  onCheck,
}: {
  set: MockSet;
  tracks: readonly MockTrack[];
  unchecked: ReadonlySet<string>;
  onCheck: (tracks: readonly MockTrack[], checked: boolean) => void;
}) {
  const count = tracks.filter(({ id }) => !unchecked.has(id)).length;
  const detail =
    count === 1
      ? "1 track, not as a set"
      : count > 0 && count < tracks.length
        ? `set of ${count} of its ${tracks.length} tracks`
        : `set of ${counted(tracks.length, "track")}`;
  return (
    <Box>
      <FormControlLabel
        control={
          <Checkbox
            size="small"
            checked={count === tracks.length}
            indeterminate={count > 0 && count < tracks.length}
            onChange={() => onCheck(tracks, count < tracks.length)}
          />
        }
        label={
          <>
            <Box component="span" sx={{ fontWeight: 600 }}>
              {set.title}
            </Box>
            <Typography component="span" variant="body2" color="text.secondary" sx={{ ml: 1 }}>
              {detail}
            </Typography>
          </>
        }
      />
      <Box sx={{ pl: 1 }}>
        {tracks.map((track, index) => (
          <Box key={track.id} sx={{ position: "relative", pl: 2.5 }}>
            <BracketPiece first={index === 0} last={index === tracks.length - 1} />
            <CheckboxField
              label={track.title}
              checked={!unchecked.has(track.id)}
              onChange={(checked) => onCheck([track], checked)}
            />
          </Box>
        ))}
      </Box>
    </Box>
  );
}
