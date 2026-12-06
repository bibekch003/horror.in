# Design system

Tokens live in `tailwind.config.ts`; components in `src/components/ui`. Change values there, never
inline.

## Colour

| Token | Value | Use |
| --- | --- | --- |
| `ink` | `#0A0B0D` | Page background |
| `ink-soft` | `#0E1013` | Sidebar, alternating sections |
| `panel` | `#121417` | Cards |
| `panel-raised` | `#171A1E` | Inputs, hover surfaces |
| `panel-sunken` | `#0D0F12` | Text areas, code |
| `line` | `#24272C` | Default border |
| `line-strong` | `#33373E` | Hover border |
| `content` | `#E9E7E4` | Primary text |
| `content-muted` | `#9CA0A6` | Secondary text |
| `content-faint` | `#6B7078` | Meta text |
| `ember` | `#C2453D` | Primary action, active state |
| `ember-bright` | `#E05B4F` | Hover / focus ring |
| `forest` / `forest-bright` | `#1E3A31` / `#2C5A4A` | Secondary accent, "working" states |
| `signal.success/warning/danger` | `#4C9A72` / `#C9A227` / `#C2453D` | Status only |

Contrast: `content` on `ink` is ~15:1; `content-muted` on `panel` ~7:1; `content-faint` is used only for
non-essential meta text.

## Type

System font stack (no webfont download, so no layout shift and no external request). Display headings
use tight tracking; body is 13–15 px with 1.5–1.75 line height. `label` is an uppercase 11 px token used
for section eyebrows.

## Spacing and radius

4 px base scale. Cards `rounded-xl` (14 px), buttons `rounded-lg`, badges `rounded-md`. One shadow token
(`shadow-panel`) for all raised surfaces.

## Components

`Button` (primary/secondary/ghost/danger/outline, four sizes, built-in loading), `Card` +
`CardHeader`/`CardBody`, `Badge` (six tones), `Field`/`Input`/`Textarea`/`Select`, `Progress`,
`EmptyState`, `Skeleton`, `Stat`, `SectionTitle`, `Toast` provider.

## States

Every list has an empty state with a next action; every async action has a loading state on the button
that triggered it; failed requests raise a toast with the server's message; pages have `loading.tsx`
skeletons and a global `error.tsx` with a retry.

## Accessibility

- Visible focus ring on every interactive element (`:focus-visible`, ember outline).
- Skip-to-content link in the app shell.
- Navigation uses `aria-current="page"`; tabs use `aria-current` and a labelled panel.
- Progress bars expose `role="progressbar"` with values; toasts live in an `aria-live` region.
- Form fields are labelled, errors use `role="alert"`.
- Motion respects `prefers-reduced-motion` (all animation collapses to ~0 ms).

## Light theme

Prepared, not shipped. `globals.css` defines a `[data-theme="light"]` hook and every surface uses tokens,
so enabling it is a token swap rather than a component rewrite.
