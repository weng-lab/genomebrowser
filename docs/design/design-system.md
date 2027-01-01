# Web design system (`apps/web/shared/ui/`)

The web app builds every screen from a shared design system in `apps/web/shared/ui/` and previews it in Storybook (`pnpm web storybook`, port 6006).

## Common web tasks

| Task | Composition | Example |
| --- | --- | --- |
| Suggest an optional name | Keep the field name in the `TextField` label and the suggestion in the placeholder. `slotProps={{ inputLabel: { shrink: true } }}` keeps the suggestion visible before focus. On submit, use the suggestion if the trimmed name is empty. | [NewSessionForm](../../apps/web/features/sessions/components/NewSessionForm.tsx) |
| Submit or cancel an inline form | Pair `FormCard` with `FormCardActions`. Share one cancel handler so Escape and Cancel do the same thing. The actions component handles button order and alignment. | [NewGroupForm](../../apps/web/features/browser/regions/components/NewGroupForm.tsx) |
| Offer commands only | Use `ActionMenu` with a `MenuAction` for each command. Its `trigger` prop lets a dedicated button open the menu. | [SessionRow](../../apps/web/features/sessions/components/SessionRow.tsx) for more actions and [TrackEditControls](../../apps/web/features/collections/components/TrackEditControls.tsx) for Display |
| Mix fields and commands behind a row’s more-actions button | Use `ActionsPopover` for a dialog with editable controls alongside actions. | [RegionMenu](../../apps/web/features/browser/regions/components/RegionMenu.tsx) combines name and color edits with region actions |
| Open an editor from a dedicated control | Keep the existing trigger and anchor the editor’s `Popover` to it. `ActionsPopover` supplies its own more-actions button. | [TrackEditControls](../../apps/web/features/collections/components/TrackEditControls.tsx) anchors the Set field form to its toolbar button |

## Layers

1. **Tokens (`shared/ui/tokens.ts`, `shared/ui/theme.ts`)** — Raw palette values feed semantic tokens for brand, surfaces, text, borders, the workspace top bar (`titleBar`, `titleBarBorder`, applied through `titleBarSurfaceSx`), corner radii (`control`, `button`, `overlay`, `pill`), and shared insets (`listInsetX`). Pull values from tokens or the MUI theme instead of inventing one-off hex colors, radii, or padding numbers. Reserve semantic status hues (`success`, `warning`, `error`, `info`) for real status, never decoration.
2. **Primitives (`shared/ui/*.tsx`)** — Basic building blocks (`Button`, `IconButton`, `MoreActionsButton`, `TextField`, `SearchField`, `SelectField`, `CheckboxField`, `SwitchField`, `ModalDialog`, `DialogForm`, `ConfirmDialog`, `ActionMenu`, `ActionsPopover`, `InlineAlert`, `StatusMessage`, `StatusTag`, `EmptyState`, `useNotifications`, `Notification`, `UndoSnackbar`). They wrap MUI so app screens share one consistent look without altering `@weng-lab/genomebrowser-ui`'s embedded host-themed widgets.
3. **Compositions (`shared/ui/*.tsx`)** — Reusable product-shaped blocks (`FormCard`, `SectionHeader`, `SectionLabel`, `DeleteAllButton`, `ColorDot`, `SwatchPicker`, `ColorPicker`, `NameAndColor`, `NavRail`) extracted from real screens rather than speculative templates.
4. **Screens & features (`features/*/components/`, `shared/workspace/`, `app/`)** — Connect domain state to `shared/ui/` primitives and compositions.

## Rules

- **Compose from `shared/ui/`, never raw MUI controls.** Oxlint (`web/use-ui-primitives`) rejects direct imports of MUI buttons, icon buttons, text fields, checkboxes, switches, alerts, menus, and dialogs outside `shared/ui/` so screens cannot drift apart.
- **Add new basic primitives to `shared/ui/` from their first use** (with a `.stories.tsx` file beside the component showing every state screens use), because other screens will need them. Keep larger domain pieces in their feature until a second screen needs them.
- **Keep `shared/ui/` pure presentation.** Components take plain props and never import features, routes, stores, server code, or `@weng-lab` packages (enforced by `web/import-boundaries`). Stories that need `@weng-lab` packages live in `apps/web/design/`.
- **Describe each component in its doc comment, not a separate list.** List `apps/web/shared/ui/`, read the JSDoc (which notes when to choose sibling components such as `EmptyState` vs `StatusMessage` or `ActionMenu` vs `ActionsPopover`), and inspect every state in Storybook. Only document variants that actually exist.

## Previewing in Storybook

```sh
pnpm web storybook        # http://localhost:6006 (no sign-in, DB, or Redis required)
pnpm web storybook:build  # Static build into apps/web/storybook-static/ (gitignored)
```
