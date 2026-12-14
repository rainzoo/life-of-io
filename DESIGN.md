# Design — Life of I/O (storage-stack rebuild)

<!-- Design contract, written before code (fix all design issues first),
confirmed as-built at Phase 4 and kept in sync with post-Phase-4 changes
(Focus Mode naming, View Full Stack button, journey connectors/packet,
First/Last scrubber buttons, six-group filters, touch pan): tokens/layout
below match the Astro island. -->

**Mode:** Operate (explore tool) + Read (inspector/learning). Persuade only
on the landing page. **Physical scene:** a developer at a desk in daylight,
large display, kernel docs open nearby; occasionally the same person on a
phone, one-handed, interrupted. Light theme is forced by that scene and by
the technical-drawing register; dark mode is out of scope for v1 (no
half-shipped theme states).

## Direction contract

- **THESIS:** Follow one byte through the real stack. Refuses the category
  default of the collapsed left-to-right pipeline timeline.
- **OWN-WORLD:** Kernel technical drawing — hairline connectors on cool
  paper, rectilinear node blocks, one tracer-amber path. Recognizable with
  all copy removed: a wiring diagram, not a dashboard.
- **STORY:** I type `echo "Hello" > file.txt`; the write journey lights its
  path from shell to PCIe NVMe; each step's node evidence sits beside the
  step; I can leave, share the URL, and resume mid-path.
- **FIRST VIEWPORT:** The map, already in Focus Mode (write path
  lit, rest dimmed), inspector showing step 1 + its node. Primary action
  (▶ step / scrub) is at the bottom edge, thumb- and keyboard-reachable.
- **FORM:** Schematic redraw (screen-first re-layout of the frozen graph),
  list position 1 of 1 — direction pinned by user ("diagram is a reference,
  not following it exactly"). `seed: none (pinned)`.
- **FINISH:** "unreviewed and undocumented is unfinished; this build ends
  with the finish review, the verdict, DESIGN.md, and every shipping
  raster carrying its provenance".

## Color (Restrained strategy)

Accent carries state only (active path, selection), never decoration.

| Token | Hex | Role |
|---|---|---|
| `paper` | `#F6F7F8` | App ground (cool neutral, not cream) |
| `panel` | `#FFFFFF` | Inspector, rails, node blocks |
| `panel-alt` | `#ECEFF2` | Second neutral layer: journey rail, scrubber bed |
| `ink` | `#17202A` | Primary text, node labels |
| `muted` | `#5A6572` | Secondary text, dimmed (non-path) nodes |
| `line` | `#D4DAE0` | Hairline connectors, borders |
| `trace` | `#A85B00` | THE accent: active journey path (≥3:1 graphic), current step |
| `focus` | `#0B5FFF` | Focus ring only — always distinct from `trace` |
| `success` | `#177245` | Durable/complete state only (e.g. fsync point) |
| category hues (4, muted) | `#5B7A99` `#6E7F5C` `#8A6D5A` `#6C6A8A` | Legend/filter chips ONLY; never the path |
| band tints (6, pale) | `#E9EEF3` `#EAF0E3` `#F3ECE4` `#ECEAF3` `#E3EEF1` `#F0ECE6` | Map band grounds + node top strip + band label hue; layer identity only, never journey state |

Semantic states standardized: `hover` (ink 60%→100% + `line` darkens),
`focus-visible` (2px `focus` ring, offset 2px), `active/selected` (`trace`),
`disabled` (`muted` at 45%, no pointer), `dimmed` (non-path map nodes,
`muted` 55% — still legible, never hidden).

## Type

One family: system sans stack (`-apple-system, "Segoe UI", Roboto, …`) —
Operate surfaces earn familiarity; no display face anywhere. Fixed rem
scale, ratio 1.125: `12 / 14 / 16 / 18 / 20 / 24`. Mono (`ui-monospace`
stack) **only** for true identifiers — syscalls, `/dev/*` paths, node ids —
which is subject-true, not decoration. `tabular-nums` for step counts and
tallies. Sentence case everywhere in UI labels. Prose measure 65–75ch in
the inspector; data-dense panels may run tighter.

## Layout

```
┌ Header: Life of I/O · Diagram 6.18 · attribution · [List] [Search ⌘K] ┐
├───────────┬─────────────────────────────────────────┬─────────────────┤
│ Journeys  │  SCHEMATIC MAP (redrawn, §plan-12)      │ INSPECTOR       │
│ rail:     │  vertical strata, branches preserved,   │ step n/N (mono, │
│ 5 commands│  pan/zoom + minimap,                    │ tabular) + step │
│ filters:  │  journey path lit, rest dimmed          │ text ABOVE node │
│ 6 groups  │  chip: journey · step · mode            │ evidence: label,│
│           │                                         │ tier badge,     │
│           │                                         │ snippet, ↑ ↓    │
├───────────┴─────────────────────────────────────────┴─────────────────┤
│ Scrubber: ⏮⏪ ▶/⏸ ⏩⏭ · slider · 4/20 · speed · reduced-motion aware  │
└────────────────────────────────────────────────────────────────────────┘
```

- Desktop ≥1024px: rail 240px, inspector 360px, map fluid. Inspector is a
  **panel, never a modal**.
- <1024px: rail collapses to journey chips row; inspector becomes a
  collapsible bottom sheet (header-row toggle, `aria-expanded`; expanded
  by default, collapsed it leaves the map reachable).
- Touch targets ≥44×44px for transport and node controls; pan/zoom always
  has − / % / + and reset-view buttons. The map surface sets
  `touch-action: none` so the browser does not claim touch pans (pointer
  pan then works); zoom buttons and List view remain the non-gesture
  alternatives.
- Map nodes are real `<button>`s (DOM buttons positioned over the
  schematic SVG layer). ←/→ step through the journey rather than moving
  focus along edges; there is no roving tabindex — location is
  the on-map chip (`journey · step n/N · Focus Mode / Full Stack`).

## Components & states

Every interactive element ships all states: default, hover, focus-visible,
active, disabled, (where async) loading-skeleton. Standard vocabulary:
native elements with explicit ARIA semantics inside the React island
(no Radix/shadcn runtime dependency); same button shape and
icon set (lucide, labelled or `aria-hidden`) everywhere.

- **Journey rail:** radio-group semantics (one active journey), command in
  mono + plain label. Switching journey resets step to 1 explicitly.
- **Scrubber:** native `<input type=range>`, labelled, with First /
  Previous / Play-Pause / Next / Last buttons and a speed select; the
  slider's `aria-valuetext` reads "Step 4 of 7: <step title>" and the
  `n/N` counter is `aria-live=polite`. Autoplay >5s ⇒ pause control always
  visible; interruptible — any manual scrub/seek stops playback immediately.
  The travelling packet appears only during Play in the journey (map)
  view, and only with no active filter and no reduced-motion preference.
- **Inspector:** plain-language provenance badge (e.g. "Preview from linked
  documentation", "Beyond the diagram · extra detail"), snippet blockquote
  with source link (when no preview exists, the panel says so and points to
  the documentation link below — never fake text), Previous/Next neighbour
  buttons (focus moves to that component), "Read the full documentation" as
  a real `<a>` (Cmd/Ctrl-click works). In Full Stack the inspector is a
  floating overlay (hidden on entry for a map-first fit-to-width view,
  opened by selecting a component, dismissible via its close button or a
  “Details” button on the map) so the reference map keeps the full width;
  the journey view keeps it docked.
- **Search:** command palette (`⌘K`), autocomplete over labels + `/dev/*` +
  aliases; empty state teaches ("Try `/dev/nvme`, `blk_mq`, `dm-crypt`…")
  with recovery, never bare "No results".
- **Filters:** six curated diagram container groups as chips (desktop
  only): VFS, Block-based FS, Network FS, device mapper
  (dm), SCSI low level drivers, Physical Devices; “Clear filter” sits in
  the heading row. The other 14 of the diagram's 20 container groups stay
  deep-linkable via `?filter=` and visible in List view's “Part of”
  column. An unknown `?filter=` value applies no filter and shows a
  notice. Connectors, diagram edges, and the Play packet never draw over
  filtered-out components.
- **Invalid deep link** (`?node=nope`): notice (with a search hint) and
  fallback to the journey's first component; map unaffected. Invalid
  `?filter=` values recover the same way, with no filter applied.
- **List view:** full DOM table equivalent (180 rows), same
  selection/inspector behaviour, with an “Area” (band) and “Part of”
  (container groups) column per component. This is the accessibility
  surface, not a fallback.
- **Motion:** 150–250ms, `transform`/`opacity` only, explicit property
  lists (never `transition: all`), `transform-origin` set per element.
  Journey token travels real edge paths; under `prefers-reduced-motion`
  it snaps. No page-load choreography, no scroll-triggered reveals.
  Step changes reveal nodes in path order (staggered delay; badges carry
  each component's stable position in the whole journey — never a per-step
  counter — with travelled components keeping theirs). Amber journey
  connectors carry the marching flow along the current step's sequence
  (previous node into this step's nodes in badge order) so every step
  transition has an arrow, since frozen diagram edges rarely join
  consecutive journey components; diagram edges themselves stay static,
  drawn in Focus Mode only once the journey has reached both endpoints,
  and suppressed where a connector already arrives at the same target.
  Neighbour dimming covers direct neighbours only (tested against the
  journey snapshot, never the growing visible set).
  All arrows anchor on the node boundaries they point into; earlier
  steps stay tinted as the travelled trace, and
  the camera pans the minimum amount that brings the active bounding
  box into view, clamped against blank paper (a deep-linked `?node=`
  lands centred). During
  Play a packet travels the step sequence; the final step shows a
  `success` completion state. `trace` remains the sole path accent;
  band tints encode layer only.

## Copy rules (authored text only)

Active voice, sentence case, numerals for counts ("Step 4 of 20"), specific
labels ("Read the full documentation" not "Learn more"). Curly quotes,
`…` (never `...`), non-breaking spaces in `⌘ K`. Technical identifiers get
`translate="no"`. Upstream snippets and frozen labels are exempt — verbatim
is the point (Vale scope, plan §10).

## Issue register — critique findings, resolved pre-code

| # | Finding (impeccable critique / web guidelines) | Resolution in this design | Enforced by |
|---|---|---|---|
| 1 | Wall of options: 180 components + journeys + filters at once | Journey view always Focus Mode (no toggle); toolbar “View Full Stack” is the opt-in static reference view; six curated filter groups (desktop), other groups deep-link-only | Design review, Phase 1 exit; filter list and Full Stack button settled in the post-Phase-4 bug scrub |
| 2 | Visual noise floor: poster gives every node equal weight | Schematic redraw; path+direct neighbours full weight, rest dimmed; one accent | Phase 1 screenshot check |
| 3 | Memory bridge: step text vs node evidence in separate places | Single inspector: step text above its node's evidence | Phase 2 exit |
| 4 | Hidden navigation after zoom/pan | On-map location chip (`journey · step n/N · Focus Mode / Full Stack`) always visible; reset-view button; minimap with viewport rectangle (click/arrow-key pan). No breadcrumb ships | Phase 1 exit |
| 5 | Jargon barrier | Mono identifiers defined by their linked-documentation snippet in-pane; first-use expansions in beyond-the-diagram narration (Vale) | Vale + Phase 0 freeze |
| 6 | Embed-SVG plan: unresponsive, inaccessible, unextensible | Superseded (§12): redrawn DOM schematic, graph-equality verification | `content:check` graph diff |
| 7 | Gesture-only zoom (pinch) | Buttons + keyboard zoom alternatives; pan via drag AND List view | Web-guidelines gate, Phase 3 |
| 8 | Deep-link state incomplete | URL mirrors source/node/journey/step/filters; invalid values recover gracefully | Phase 2/3 exit |
| 9 | Icon-only controls unlabeled | Every icon button `aria-label`; decorative icons `aria-hidden` | Lint + review |
| 10 | Motion that can't be interrupted / reduced-motion | Scrub/seek interrupts autoplay; token snaps under reduced motion; 150–250ms state-only motion | Phase 2 exit |
| 11 | Mobile: inspector modal traps, thumb-unreachable actions | Bottom sheet (not modal), primary transport at bottom edge, safe-area insets, ≥44px targets | Phase 1/3 |
| 12 | Edge semantics invented by extraction | Typed edges curated in Phase 0 (`flows-to`/`contains`/`portal`/`bypass`) recorded in ERRATA | Freeze protocol |

## Deferred (explicit, not forgotten)

Dark mode (needs its own token pass — shipping half a theme is worse than
none); per-node indexable pages (only if SEO/sharing scope appears);
device-breakout UI (plan §11 — schema hooks only until that source exists).
