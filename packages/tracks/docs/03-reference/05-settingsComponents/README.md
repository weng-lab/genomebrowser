# Settings components

Import components and their supporting types from `@weng-lab/genomebrowser-tracks/shared`.

- [TrackBaseSettings](TrackBaseSettings.md)
- [TrackHeightSettings](TrackHeightSettings.md)
- [TrackRowHeightSettings](TrackRowHeightSettings.md)
- [TrackRowLayoutSettings](TrackRowLayoutSettings.md)
- [formLayout](formLayout.md)
- [TrackSettingsTextField](TrackSettingsTextField.md)
- [TrackSettingsNumberField](TrackSettingsNumberField.md)
- [TrackSettingsUrlField](TrackSettingsUrlField.md)
- [TrackSettingsRangeFields](TrackSettingsRangeFields.md)
- [TrackSettingsColorField](TrackSettingsColorField.md) (deprecated)

## Fields

Choose a text, number, URL, or range field for the value being edited. For a color, use core's [`ColorField`](https://github.com/weng-lab/genomebrowser/blob/main/packages/core/docs/03-reference/03-trackDefinition/ColorField.md), which every module form here uses. Return core mutation results from a field's commit callback so it can accept the edit or show an error.

## Accessibility

Fields provide visible labels and validation feedback. See each component's reference for keyboard and focus behavior. Layout components preserve the controls' source order.

See [Settings form layout](formLayout.md) for layout components and an example.

Return to [Tracks API reference](../README.md).
