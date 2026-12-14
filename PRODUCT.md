# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Astro (static output) + React islands, built from scratch. Decided by user
over retrofitting the existing Vite SPA (see
`docs/storage-stack-diagram-plan.md` §9).

## Users

- **Primary (confirmed):** a learner who knows a shell command (`echo "Hello" > file.txt`,
  `cat`, `touch`, `grep`, `dd iflag=direct`) and wants to follow what the
  kernel and device do with it, step by step, through the real storage stack.
- **Secondary (confirmed):** developers/engineers looking up one component —
  a filesystem, a dm target, an I/O scheduler, a `/dev/*` node — and wanting
  its upstream documentation snippet without leaving the page.

## Product Purpose

Turn the Linux Storage Stack Diagram (kernel 6.18) from a static poster into
an interactive, accurate map: five shell-command journeys traced over the
real stack topology, every node inspectable, every claim traceable to the
diagram or to the node's own linked upstream documentation. Success: a
learner can narrate a write or a read end-to-end and say where each byte
went; an engineer can find any of the 180 components (134 unique labels,
expanded to concept nodes — see the plan §1) — including
`/dev/*` nodes — in seconds, by search or by following the stack.

## Positioning

The poster shows *what connects to what*; this product adds what the poster
cannot do: journey traces that light a path through the stack (Focus Mode,
with “View Full Stack” as the static un-dimmed reference view),
path-diff (buffered vs Direct I/O), lookup by device path, verbatim upstream
evidence per node, deep links to any node/step, and an accessible list
equivalent. Content accuracy is machine-enforced (frozen graph + hashes),
not asserted by prose.

## Operating Context

- Arrives from a shell/kernel context: user types a familiar command, picks
  its journey, steps through it. Keyboard-first flow is expected (play/pause,
  scrub, search), mouse/touch second.
- Used at a desk (daylight, large display) and on mobile (interrupted,
  one-handed, slow connection) — state must survive interruption via URL.
- Reference material lives upstream: kernel.org documentation per node.

## Capabilities and Constraints

- Source of truth: `Linux-storage-stack-diagram v6.18` (2026-01-22,
  CC-BY-SA 4.0). Topology/labels/categories/links are frozen at Phase 0 and
  hash-verified in CI; the screen layout is design, not content.
- Provenance is always labelled in plain language: shown in the diagram,
  linked documentation (verbatim snippet, hashed, cited), or extra detail
  beyond the diagram (e.g. FTL/NAND — editable only in `content/`).
- No runtime fetching: snippets are fetched at build time and committed.
- No hardcoded user-visible copy in components; content lives in `content/`.
- Technical mechanism only in authored narration: no audience framing
  (second-person/tutorial phrasing) — enforced by Vale, not by convention.
- A future storage-device breakout diagram is anticipated: multi-source
  registry, namespaced node ids, portal nodes at Physical Devices
  (plan §11). No device UI until that source exists.

## Brand Commitments

- Existing name: "Life of I/O" (current app title). Diagram attribution to
  Werner Fischer et al. and CC-BY-SA 4.0 travels with the map everywhere.
- Diagram version pin "6.18 (2026-01-22)" displayed wherever the map appears.

## Evidence on Hand

- Vendored source diagram (`.drawio`/`.svg` only) — programmatically
  inventoried: 134 unique labels / 180 concept nodes, 360 mxCells, 128 edge
  cells, 77 linked nodes / 74 URLs. Original:
  https://www.thomas-krenn.com/en/wiki/Linux_Storage_Stack_Diagram
- Five journeys as authored in `content/journeys.json` (20 steps total:
  write 7, read 4, touch 3, mmap 3, direct 3). Earlier journey prose was
  disposable input, not source of truth.
- Sampled upstream links (VFS, ext4, f2fs, tmpfs, squashfs, MTD, Ceph RBD,
  LWN mpi3mr) fetch successfully with extractable definitional text.
- No testimonials, usage data, or benchmarks — none to fabricate.

## Product Principles

1. Accuracy is enforced by machines (hashes, schema, lint), not by intentions.
2. The map is the territory; journeys are paths over it — never redraw the
   territory to fit a story.
3. Evidence over narration: show the upstream doc's own words, labelled.
4. Findable beats browsable for the expert; guided beats searchable for the learner.
5. Content changes are deliberate, diff-able events — never drive-bys.

## Accessibility & Inclusion

- WCAG-minded Operate surface: full keyboard path, visible focus, list-view
  equivalent of the map, reduced-motion support, text scaling to 200%.
  (Detailed requirements in `DESIGN.md`.)
