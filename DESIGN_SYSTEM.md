# Design system

Tokens live in `src/index.css` as CSS variables and are mapped into Tailwind. Dark mode is the `.dark` class on the document element. The theme can follow the system, and the choice is applied before the first paint.

## Color

Light primary is `#0066FF`, with hover `#0052D6`, active `#0047B8`, and a soft fill `#EAF2FF`. Surfaces are white on a `#F5F7FA` canvas. Text is `#101828`, `#667085`, and `#98A2B3`. Borders are `#E4E7EC`.

Dark canvas is `#0B1018`, surfaces `#151B26` and `#1C2431`, and primary `#438CFF`.

Status colors are green, amber, and red, each with a soft background. Category colors stay pale behind an icon. A status is also written in text.

## Type and space

Inter is the UI font, with the system font as fallback. Page titles are 30px, financial figures use tabular numerals, and body text is 14px. Spacing follows an 8px scale. Radii are 8px for small controls, 12px for inputs and buttons, 16px for cards, and 24px for dialogs. Interactive targets are at least 44px. Motion is 150–220ms and is removed when the user prefers reduced motion.

## Shell

The desktop sidebar is 232px, or 76px when collapsed. Primary navigation is Acasă, Apartamente, Calendar, Finanțe, Mentenanță, and Documente. Setări and the profile sit at the bottom. On small screens those destinations move to a bottom bar, with Mentenanță, Documente, and Setări behind Mai multe.

## Shared components

`src/components/shell.tsx` is the application frame. `src/components/shared.tsx` holds the property selector, money display, financial cards, status badges, category icons, empty and error states, search, and confirmation. `src/components/ui/primitives.tsx` holds buttons, fields, dialogs, drawers, and switches. Screens use these instead of one-off styles.
