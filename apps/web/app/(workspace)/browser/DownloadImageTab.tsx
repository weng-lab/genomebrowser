"use client";

import { createTheme, ThemeProvider, type ThemeOptions } from "@mui/material/styles";
import { DownloadImageForm, type DownloadImageChoices } from "@weng-lab/genomebrowser-ui";
import { z } from "zod";
import { theme } from "../../../shared/ui/theme";
import { baseButtonSx } from "../../../shared/ui/tokens";
import { useTabMemory } from "../../../shared/workspace/panels/tabMemory";
import { useBrowserSvgRef } from "../../../features/browser/BrowserSvg";
import { BrowserToolTab } from "./BrowserToolTab";

// Match the app's compact primary action only inside this host of the package form.
const downloadTheme = createTheme(theme, {
  components: {
    MuiButton: {
      defaultProps: { size: "small", disableElevation: true },
      styleOverrides: { root: ({ theme }) => theme.unstable_sx(baseButtonSx) },
    },
  },
} satisfies ThemeOptions);

/** The choices made last, as the tab remembers them. */
const choicesSchema = z
  .object({
    format: z.enum(["svg", "png"]),
    scale: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    includeTitles: z.boolean(),
    includeRuler: z.boolean(),
  })
  .optional() satisfies z.ZodType<DownloadImageChoices | undefined>;

/**
 * The right panel tab that downloads the open session's browser as an image. It stays open
 * after a download, so the user can download the view again in another format, and reopening
 * it keeps the format, resolution, and contents chosen last.
 */
export function DownloadImageTab() {
  const svgRef = useBrowserSvgRef();
  const [choices, setChoices] = useTabMemory<DownloadImageChoices | undefined>(
    undefined,
    choicesSchema,
  );
  return (
    <BrowserToolTab>
      {(stores) => (
        <ThemeProvider theme={downloadTheme}>
          <DownloadImageForm
            browserStore={stores.useBrowserStore}
            svgRef={svgRef}
            defaultChoices={choices}
            onChoicesChange={setChoices}
          />
        </ThemeProvider>
      )}
    </BrowserToolTab>
  );
}
