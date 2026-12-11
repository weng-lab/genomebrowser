import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { useTheme } from "@mui/material/styles";
import type { PaletteColor } from "@mui/material/styles";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { primarySurfaceSx } from "./theme";
import { tokens } from "./tokens";

/** Semantic palette, corner radii, surfaces, and typography scale from `tokens.ts` and `theme.ts`. */
function Foundations() {
  const { palette } = useTheme();
  const tones = ({ main, dark, light, contrastText }: PaletteColor) => ({
    main,
    dark,
    light,
    contrastText,
  });
  const groups: [string, Record<string, string>][] = [
    ["Brand (primary)", tones(palette.primary)],
    ["Accent (secondary)", tones(palette.secondary)],
    ["Text", { ...palette.text }],
    ["Surfaces & Divider", { ...palette.background, divider: palette.divider }],
    [
      "Semantic status",
      {
        success: palette.success.main,
        warning: palette.warning.main,
        error: palette.error.main,
        info: palette.info.main,
      },
    ],
  ];

  return (
    <Stack spacing={4} sx={{ maxWidth: 960 }}>
      <Stack spacing={2.5}>
        <Typography variant="h6" component="h2">
          Palette
        </Typography>
        {groups.map(([name, colors]) => (
          <Box key={name}>
            <Typography variant="subtitle2" sx={{ mb: 1.5 }}>
              {name}
            </Typography>
            <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1.5 }}>
              {Object.entries(colors).map(([key, color]) => (
                <Box key={key} sx={{ width: 132 }}>
                  <Box
                    sx={{
                      height: 52,
                      bgcolor: color,
                      border: 1,
                      borderColor: "divider",
                      borderRadius: tokens.radius.control,
                    }}
                  />
                  <Typography variant="body2" sx={{ mt: 1 }}>
                    {key}
                  </Typography>
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{ display: "block", mt: 0.75 }}
                  >
                    {color}
                  </Typography>
                </Box>
              ))}
            </Box>
          </Box>
        ))}
      </Stack>

      <Stack spacing={1.5}>
        <Typography variant="h6" component="h2">
          Radii
        </Typography>
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 2 }}>
          {Object.entries(tokens.radius).map(([name, value]) => (
            <Box key={name} sx={{ width: 140 }}>
              <Box
                sx={{
                  height: 52,
                  border: 1,
                  borderColor: "divider",
                  bgcolor: "background.subtle",
                  borderRadius: value,
                }}
              />
              <Typography variant="body2" sx={{ mt: 1 }}>
                {name} ({value === 999 ? "999px" : `${value * 4}px`})
              </Typography>
            </Box>
          ))}
        </Box>
      </Stack>

      <Stack spacing={1.5}>
        <Typography variant="h6" component="h2">
          Navy surface (primarySurfaceSx)
        </Typography>
        <Box sx={{ ...primarySurfaceSx, p: 2, borderRadius: tokens.radius.button }}>
          <Typography variant="subtitle1">Panel title row</Typography>
          <Typography variant="body2" sx={{ mt: 1 }}>
            Text and icons inside primarySurfaceSx inherit primary.contrastText automatically.
          </Typography>
        </Box>
      </Stack>
    </Stack>
  );
}

const meta = {
  title: "Foundations/Tokens",
  component: Foundations,
} satisfies Meta<typeof Foundations>;

export default meta;

export const PaletteAndScale: StoryObj<typeof meta> = {};
