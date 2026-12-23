<!-- Synced from Google Stitch project "Palabrista — Current App" (10353286467584063301 / DESIGN.md) -->
# Palabrista Design System

## 1. Visual Theme & Atmosphere
Palabrista is a calm, airy, personal language-learning hub built around a daylight sky backdrop (`#A8D5E2` fading into `#E6F2F5`), soft cumulus clouds pinned to the bottom corners, crisp white cards with tight subtle shadows, translucent frosted-glass navigation chrome, and restrained coral/rose highlights.

- **Brand mark**: A coral speech-bubble cloud (`#EE9786`) paired with the lowercase `palabrista` wordmark in `Onest` (`750`, `-0.03em`). On mobile, the brand mark is hidden in the top header so coral never sits directly on bare sky.
- **Tactile clarity**: Content lives on solid `#FFFFFF` surfaces (`16px` radius) floating above the sky gradient, while floating chrome (top bar, mobile bottom tab bar, chips, footers) uses frosted glass (`rgba(255, 255, 255, 0.82)` + `blur(16px) saturate(140%)`).

## 2. Color Palette & Roles

### Sky & Surfaces
- **Sky gradient (body)**: `linear-gradient(180deg, #A8D5E2 0%, #C9E5EE 340px, #DCEEF3 75vh, #E6F2F5 100%)`
- **Sky primary (`--sky1`)**: `#5FAFBF` — progress bars, active highlights, Spanish band
- **Sky mid (`--sky2`)**: `#96D4E4` — Recognize stage, secondary accents
- **Sky tint (`--sky3`)**: `#E4F3F7` — active rows, Seen token fill, AI helper callouts, soft tinted cards
- **Card surface**: `#FFFFFF` with `1px solid rgba(24, 34, 38, 0.08)` border
- **Soft surface (`--soft`)**: `#F5F6F4` — inputs, subtle buttons, context quotes, secondary pills
- **Glass (`--glass`)**: `rgba(255, 255, 255, 0.82)` with `1px solid rgba(24, 34, 38, 0.12)` (`--glass-edge`)
- **Hairline divider (`--line`)**: `#E2E4E0`

### Ink & Text
- **Primary ink (`--ink`)**: `#182226`
- **Slate (`--slate`)**: `#384B54` — icons, secondary emphasis, active toggles, borders
- **Muted on white (`--muted`)**: `#64747A`
- **Muted on sky**: `#4A5A60` — one step darker for contrast directly over the sky gradient

### Brand & Semantic Accents
- **Coral mark / Primary CTA (`--coral`, `--coral-hover`, `--coral-ink`)**: `#EE9786` (hover `#E88B79`) with `#3D160E` text — flat (no glow), for primary daily/start actions and the brand speech-bubble cloud. Never black buttons.
- **Rose accent (`--rose`)**: `#E37D72` — focus hairline, secondary warm highlights
- **Rose ink (`--rose-ink`)**: `#3D160E` — text on coral, rose, and rose-soft fills
- **Rose soft (`--rose-soft`)**: `#FBE4DC` — highlighted target word spans (`.hl`), inbox banner, active word chips
- **Sky active fill (`--active-bg`, `--active-bd`, `--active-ink`)**: `#E4F3F7` with `1px solid #5FAFBF` border and `#182226` text — active filter chips, selected toggles, and secondary start CTAs. Provisional: always use the `--active-*` tokens so it can be swapped in one place.
- **Cyan focus (`--cyan`)**: `#4DBDE8` — input focus rings, current stage ladder bar
- **Undo bar**: `#22313A` background with `#FFFFFF` text and `#F6C9C1` / `#3A1712` Undo button

### Word Mastery Stages
- **New (Stage 0)**: transparent fill, `#C9D3D6` border (in text: `650` weight + dotted `--slate` underline)
- **Seen (Stage 1)**: `#D6EEF4` fill, `#BFDDE6` border (in text: `#E4F3F7` background pill)
- **Recognize (Stage 2)**: `#96D4E4` fill & border (in text: solid `#96D4E4` underline)
- **Recall (Stage 3)**: `#5FAFBF` fill & border
- **Use (Stage 4)**: `#4A5F69` fill & border
- **Known (Stage 5)**: `#B9C6CB` fill, `#9FB0B6` border

### Everyday Words Liquid Map
- **Use & Known**: `#2F6F7E`
- **Recall**: `#7CC3D1`
- **Recognize**: `#E8806E`
- **Seen**: `#F8C9BC`
- **Not yet**: `#EAF5F8`

## 3. Typography Rules
- **Display & Headings (`--title`)**: `'Onest', 'Helvetica Neue', Arial, sans-serif` (weights 400–800)
  - Page title (`.title`): `42px` / `1.06` line-height, weight `750`, tracking `-0.035em`
  - Medium title (`.title.m`): `32px`
  - Section heading (`h2`): `20px` / `26px`, weight `650`
  - Big numerals (`.big-num`): `36px` / `36px`, weight `300`, tracking `-0.04em`
  - Huge numerals (`.huge-num`): `56px` / `52px`, weight `300`, tracking `-0.04em`
- **Body & UI (`--font`)**: `'Mulish', 'Helvetica Neue', Arial, sans-serif` (weights 300–800)
  - Default body: `15px` / `1.45` line-height
  - Strong / bold: weight `650`
  - Small (`.small`): `13px` / `18px`
  - Tiny (`.tiny`): `12px` / `16px`
  - Reader body (`.rtext`): `18px` mobile / `20px` desktop, `1.75–1.8` line-height
  - Timestamps & timers: `font-variant-numeric: tabular-nums`

## 4. Spacing, Radii & Elevation
- **Spacing scale**: `--s1: 4px`, `--s2: 8px`, `--s3: 12px`, `--s4: 16px`, `--s5: 24px`, `--s6: 32px`
- **Card padding**: `.pad` `20px`, `.pad-s` `14px`
- **Corner radii**:
  - Cards: `16px` (Library source rows `20px`, Video player `24px`, Bottom sheets `20px 20px 0 0`)
  - Buttons, inputs, header pills, nav items: `12px`
  - Small pills, chips, stage bars, round icon buttons: `999px`
- **Shadows (crisp & tight)**:
  - `--shadow`: `0 1px 2px rgba(24, 34, 38, .06), 0 8px 24px rgba(24, 34, 38, .06)`
  - `--shadow-s`: `0 1px 2px rgba(24, 34, 38, .05), 0 3px 10px rgba(24, 34, 38, .04)`
  - `--shadow-glass`: `0 4px 14px rgba(30, 80, 96, .10)`
  - `--shadow-chip`: `0 1px 4px rgba(30, 80, 96, .10)`
  - `--shadow-pop`: `0 16px 40px rgba(30, 80, 96, .18)`

## 5. Layout & Responsive Architecture
- **Spanish only for now (2026-12-23)**: no language switcher, picker or language settings on any screen, until Isabel asks for them back. Boards that still show the switcher are older. Why: `src/model/features.js`.
- **Primary breakpoint**: `900px` (secondary wide grid breakpoint at `1100px`–`1180px`)
- **Desktop (`>= 900px`)**:
  - Centered glass header (`.apphead`, `max-width: 1360px`) containing brand mark, 6 inline navigation tabs (`Today`, `Words`, `Study`, `Diario`, `Library`, `Goals`), `+ Add ▾` button, `?` help button, and gear Settings button.
  - Wide screens (`.screen.wide .col`) expand up to `1440px` (`40px` horizontal padding) with multi-column layouts: 2-column Today grid, master-detail Words split view, 3-column Diario (calendar/past entries, writing page, hints), 3-column Book Reader (contents/saved/timer, white reading page, learning words), 2-column Goals layout, and 3-column Common Words deck.
  - Narrow utility/form views remain centered in a `560px` column.
- **Mobile (`< 900px`)**:
  - Top bar simplifies to a frosted-glass `Goals` pill (`.goals-quick`, target icon + "Goals") plus `?` + Settings circular buttons, all on the right; the left stays empty.
  - Floating bottom frosted-glass `.navbar` with 5 equal tabs (`Today`, `Words`, `Study`, `Diario`, `Library`) plus a detached `62px` circular `+` button. `Goals` is reached from the top-bar `Goals` pill (no Goals banner on Today).
  - Single-column `.col` (`22px` horizontal padding) with generous bottom safe-area clearance above the tab bar.

## 6. Core Component Patterns
- **Stage Bar & Ladder**: Segmented horizontal progress pill (`.stagebar`) colored by mastery stages; 4-segment `.ladder` on word detail pages showing `Seen → Recognize → Recall → Use`.
- **Interactive Text Tokens**: Tappable `.tok` buttons inside video transcripts and book chapters styled by stage (`.s0` dotted underline, `.s1` soft sky pill, `.s2` solid sky underline) with stars marking words currently being learned.
- **Review Flashcard**: Centered `.rcard` pairing prompt and revealed answer (side-by-side on desktop, stacked on mobile), with optional typed input, stage track, contextual sentence highlight (`.hl`), and 4 FSRS grade buttons (`Again`, `Hard`, `Good`, `Easy`) showing next interval previews.
- **Buttons**: `.btn-coral` (`46px`, `12px` radius, flat Coral primary CTA), `.btn-sky` (`44px` pill, Sky active fill, secondary start), `.btn-rose` (`54px` full-width frosted-glass action), `.btn-ghost` (`50px` translucent outline), `.btn-small` (`36px` rounded pill, `.solid` with `1.5px` slate ring). Coral/Sky primaries carry a subtle bottom lip that compresses flat on press.
- **Bottom Sheets**: Centered `.sheet` (`max-width: 560px`) with drag-to-close `.grip`, header with circular `40px` close button (`.x`), and dimmed scrim.

## 7. Motion & Tactile Feel
- **Motion tokens**: `--ease-spring` (`cubic-bezier(.22, 1.4, .36, 1)`) and `--ease-out` (`cubic-bezier(.2, .85, .3, 1)`).
- **Press physics**: buttons, chips, segmented pills, nav items and clickable cards compress on `:active` (`translateY` + `scale`) and spring back; clickable cards lift slightly on hover.
- **Review stack**: `.rcard` sits in `.rcard-stack` with 0–2 `.rcard-plate` depth cards; grading exits the card by direction (`exit-good`, `exit-easy`, `exit-hard`, `exit-again` tuck-under), the next card rises in, and `.grade` buttons are keycaps with subtle semantic tints.
- **Reduced motion**: every transition and keyframe has a matching `@media (prefers-reduced-motion: reduce)` rule.
