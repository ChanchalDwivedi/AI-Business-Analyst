# Website design system

The global palettes are defined in [theme.css](../apps/web/src/app/theme.css). The main background is used for the navigation area, the content background for the main pane, and card colors for panels and controls. Dashboard-specific themes can define their own separate tokens.

| Purpose | Token |
| --- | --- |
| Main background, content pane, surfaces | `--background`, `--content`, `--card`, `--card-secondary` |
| Brand accent and active fill | `--primary`, `--primary-hover` |
| Palette text | `--foreground`, `--secondary-foreground`, `--muted-foreground` |
| Readable text and control edges | `--supporting-text`, `--primary-text`, `--control-border`, `--ring` |
| Dividers | `--border` |
| Success and error | `--success`, `--success-background`, `--error`, `--error-background` |

Use the supplied secondary and muted shades as palette values. Use `--supporting-text` for readable body copy and placeholders, the status text tokens on their corresponding fills, and the paired foreground token when an action changes between its default and hover fill. Keep labels visible in status and validation messages. Icons inherit their adjacent text color.

## Controls and charts

- Use `.primary-action` and `.icon-button` for actions. Icon-only buttons need an accessible name.
- Use `.form-label` and `.form-control` for labeled inputs, selects and text areas. Pair `aria-invalid` with a text explanation associated to the field.
- Wrap `.data-table` in `.table-scroll` for narrow layouts. Use a caption and scoped column headings where applicable.
- Apply `.app-dialog` to a native `dialog` opened with `showModal()`. Label it and provide a dismiss control.
- For charts outside dashboard-specific styling, use `--chart-surface`, `--chart-axis`, `--chart-grid`, `--chart-series-primary`, `--chart-success`, and `--chart-error`. Pass CSS variables directly to SVG styles. For ECharts or another canvas renderer, resolve the variables from the chart element with `getComputedStyle` and reapply its options when the appearance changes.

## Layout and navigation

Page headings share a content gutter and max width. Keep page actions beside the section they affect, with form actions after the fields that affect the submission. Use full-width groups on phones when adjacent fields or actions need more room.

The desktop sidebar shows full navigation labels. The compact tablet sidebar stacks labels beneath their icons. Phones use a labeled Menu button to reveal every destination, and the menu closes when a destination is selected or Escape is pressed.

Contain wide tables in their own scroll regions so the rest of the page reflows. Give keyboard-focusable scroll regions an accessible name. Use disclosures for secondary settings and the underlying data for charts.

## Preference

The header and Settings both update the browser preference. Before an explicit choice, guests follow the operating system theme, with light as the default when no dark preference is reported. The document applies the resolved theme before React hydration. Explicit browser choices stay synchronized across tabs. The theme respects reduced-motion preferences.

Sign in from Settings to sync the website theme. The authenticated account preference takes precedence over the browser choice after the session loads. Guest preferences remain in the browser and provide the fallback for accounts without a saved choice. Signing out restores the guest preference.
