import Box from "@mui/material/Box";
import Divider from "@mui/material/Divider";
import ListItemText from "@mui/material/ListItemText";
import MenuItem from "@mui/material/MenuItem";
import MenuList from "@mui/material/MenuList";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useEffect, useState } from "react";
import { fn } from "storybook/test";
import { ActionMenu, MenuAction } from "./ActionMenu";
import { ActionsPopover } from "./ActionsPopover";
import { Button } from "./Button";
import { swatchColors } from "./color";
import { ConfirmDialog } from "./ConfirmDialog";
import { DeleteAllButton } from "./DeleteAllButton";
import { NameAndColor } from "./NameAndColor";
import { OverlayDismissalBoundary } from "./OverlayDismissalBoundary";
import { SelectField } from "./SelectField";
import { SwatchPicker } from "./SwatchPicker";
import { SwitchField } from "./SwitchField";

const assemblyOptions = [
  { value: "hg38", label: "Human (GRCh38 / hg38)" },
  { value: "mm10", label: "Mouse (GRCm38 / mm10)" },
];

function OverlayDismissalShowcase() {
  const [dismiss, setDismiss] = useState(false);
  const [pendingTimer, setPendingTimer] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [regionName, setRegionName] = useState("HS2 enhancer");
  const [regionColor, setRegionColor] = useState<string | null>(swatchColors[1].color);
  const [swatchColor, setSwatchColor] = useState<string | null>(swatchColors[0].color);
  const [assembly, setAssembly] = useState("hg38");

  useEffect(() => {
    if (!pendingTimer) return;
    const id = window.setTimeout(() => {
      setDismiss(true);
      setPendingTimer(false);
    }, 2000);
    return () => window.clearTimeout(id);
  }, [pendingTimer]);

  return (
    <Stack spacing={2} sx={{ maxWidth: 420 }}>
      <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between">
        <SwitchField
          label="Dismiss overlays (inert)"
          checked={dismiss}
          onChange={(next) => {
            setPendingTimer(false);
            setDismiss(next);
          }}
        />
        <Button
          size="small"
          variant="secondary"
          disabled={dismiss || pendingTimer}
          onClick={() => setPendingTimer(true)}
        >
          {pendingTimer ? "Dismissing in 2s…" : "Dismiss in 2s"}
        </Button>
      </Stack>
      <Typography variant="caption" color="text.secondary">
        Click “Dismiss in 2s”, open any overlay below, and watch it close without remounting the
        panel or reopening when unlocked.
      </Typography>
      <Box
        inert={dismiss}
        sx={{
          p: 2,
          border: 1,
          borderColor: "divider",
          borderRadius: 2,
          opacity: dismiss ? 0.6 : 1,
          transition: "opacity 150ms",
        }}
      >
        <OverlayDismissalBoundary dismiss={dismiss}>
          <Stack spacing={2}>
            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
              <ActionsPopover label={`Actions for region ${regionName}`}>
                {(close) => (
                  <>
                    <NameAndColor
                      nameLabel="Region name"
                      initialName={regionName}
                      onRename={setRegionName}
                      onDone={close}
                      color={{
                        label: "Region color",
                        colors: swatchColors,
                        value: regionColor,
                        onChange: setRegionColor,
                        allowNone: true,
                        noneLabel: "Hidden",
                      }}
                    />
                    <Divider />
                    <MenuList dense aria-label={`Actions for region ${regionName}`}>
                      <MenuItem
                        onClick={() => {
                          close();
                          fn()();
                        }}
                        sx={{ color: "error.main" }}
                      >
                        <ListItemText primary="Delete" />
                      </MenuItem>
                    </MenuList>
                  </>
                )}
              </ActionsPopover>
              <ActionMenu label="Actions for session Alpha">
                <MenuAction label="Save a copy" onClick={fn()} />
                <MenuAction label="Delete" tone="danger" onClick={fn()} />
              </ActionMenu>
              <Button size="small" variant="secondary" onClick={() => setConfirmOpen(true)}>
                Open ConfirmDialog
              </Button>
            </Stack>
            <SwatchPicker
              label="Group color"
              colors={swatchColors}
              value={swatchColor}
              onChange={setSwatchColor}
              allowNone
              allowCustom
            />
            <SelectField
              label="Assembly"
              value={assembly}
              options={assemblyOptions}
              onChange={setAssembly}
            />
            <DeleteAllButton
              label="Delete all regions"
              confirmTitle="Delete all regions?"
              confirmText="Every saved region and group will be removed."
              confirmLabel="Delete all"
              onDelete={fn()}
            />
            <ConfirmDialog
              open={confirmOpen}
              title="Delete group?"
              text="The group and its regions will be removed."
              confirmLabel="Delete"
              tone="danger"
              onConfirm={fn()}
              onClose={() => setConfirmOpen(false)}
            />
          </Stack>
        </OverlayDismissalBoundary>
      </Box>
    </Stack>
  );
}

const meta = {
  title: "Overlays/OverlayDismissalBoundary",
  component: OverlayDismissalShowcase,
} satisfies Meta<typeof OverlayDismissalShowcase>;

export default meta;

export const Default: StoryObj<typeof meta> = {};
