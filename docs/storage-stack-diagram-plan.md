# Linux Storage Stack — Interactive & Accurate Visualization

> **Status:** FINAL v1 (confirmed design brief in `DESIGN.md`; product truth
> in `PRODUCT.md`). This file is the durable plan — iterate here.
> **Phases 0–4 implemented** (2026-12-14): freeze/extractor/snippets (P0),
> Astro scaffold + schematic map + inspector (P1), journeys + scrubber +
> deep links (P2), search palette + filters + list view + keyboard (P3),
> CI mirror green + impeccable detect clean (P4). Post-Phase-4 refinements
> since synced into this plan and `DESIGN.md`: journey animation made
> followable (stable badges, amber step-sequence connectors, travelling
> packet on Play, completion state), Focus Mode toggle replaced by a
> “View Full Stack” button, First/Last scrubber buttons, an audit of all
> journey steps, and a bug scrub (six curated filter groups, invalid
> `?filter=` recovery, filtered connectors/packet, touch pan, always-
> visible mobile credit). Verification:
> `content:check` · `diagram:check` · `astro check` · `astro build` ·
> `eslint` · `knip` all pass; preview serves `/` and `/explore` (200).
> Original diagram: https://www.thomas-krenn.com/en/wiki/Linux_Storage_Stack_Diagram
> **Stack:** Astro static + React islands, from scratch (§8).
> **Source of truth:** `Linux-storage-stack-diagram v6.18` (.drawio/.svg/.pdf/.png),
> version **6.18, 2026-01-22**, Werner Fischer et al., CC-BY-SA 4.0.
> **Diagram's role:** semantic reference — topology, labels, categories, and
> links are frozen truth; the poster layout is **not** copied (§3, `DESIGN.md`).
> **Supersedes:** the ext4-timeline design in `docs/viz.md` (§5 discard list).

## 1. Verified inventory of the source diagram

Extracted programmatically from the `.drawio` (identical link set in `.svg`);
do not re-derive by eye.

- **134** unique `mxCell @value` labels (**180** concept nodes incl.
  `UserObject @label` chips — see `ERRATA.md`); **360** `mxCell`s; **128** edges.
- **77 linked nodes**, **74 unique URLs**; `dm-error` is deliberately unlinked.
  Mostly `docs.kernel.org` / `kernel.org/doc/html/latest`, plus linux-mtd,
  Ceph, LWN.
- Bands (top→bottom): Applications → syscalls (`read/write/open/stat/…(2)`) →
  VFS → {Block-based, Network, Pseudo, Special-purpose, Stackable FS} + Page
  cache / Direct I/O → `struct bio` → optional devices-on-top {device-mapper
  production/debugging, md(RAID), bcache, drbd} → Block Layer (`blk_mq`;
  `kyber`/`bfq`/`mq_deadline`) → request-based drivers + `/dev/*` nodes →
  NVMe Layer/transports, SCSI stack, MTD/UBI, virtio/loop/null_blk/zram/nbd/
  rbd/ublk/brd/pmem/n64cart → Physical Devices. Side channels: LIO/target
  (left), nvmet (right), Raw-flash→UBI/MTD bypass, userspace/network/memory.
- Link smells preserved verbatim (never silently fixed): mixed hosts,
  `/next/` docs (tmpfs, USB), Ceph `quincy`, plain-`http` MTD, shared URL
  for node + its `/dev/*` node.

## 2. Guardrails — content cannot drift during iteration

Old app content is disposable input; the diagram + its links become the
frozen baseline at Phase 0. After that, text changes only via this protocol.

1. **Freeze (Phase 0):** vendor source `.drawio`+`.svg` into the repo;
   `scripts/extract-diagram.mjs` emits committed `content/diagram/
   {sources,nodes,edges}.json` with SHA-256 per source file, diagram
   version, namespaced node ids (`stack:<slug>`), typed edges
   (`flows-to|contains|portal|bypass` — curated, see 3), and each node's
   original `href` **verbatim**. Generated files are thereafter read-only.
2. **Provenance tiers, labelled in UI:** `IN-DIAGRAM` (frozen labels/edges/
   categories) · `LINKED-DOC` (verbatim, hashed, cited snippets; never
   paraphrased) · `EXTENSION` (below-diagram narration, e.g. FTL/NAND —
   flagged, editable only in `content/`, never hardcoded in TSX).
3. **Edge semantics are curated, not extracted:** `.drawio` geometry does
   not carry meaning. Phase 0 records typed edges + ambiguities in
   `content/diagram/ERRATA.md`; the graph-equality check (rendered graph ==
   frozen graph) replaces any pixel comparison.
4. **CI gate:** extended `scripts/content-check.mjs` fails on node rename/
   removal, `href` drift, snippet-hash mismatch, journey step → unknown node
   (or unflagged EXTENSION), duplicate ids, merged/dropped `/dev/*` nodes,
   graph mismatch. Mirrored in pre-commit.
5. **Change protocol:** frozen-text changes require a new diagram version
   or an `ERRATA.md` correction record (label, proposed text, proving
   upstream link) + regeneration in the same PR with node-level diff.
   Design PRs touching `content/diagram/**` fail review checklist.
6. **Version pin:** “Diagram 6.18 (2026-01-22)” shown wherever the map
   appears. Diagram bump = plan version bump + re-freeze.

**Guardrail layers** (detail in `PRODUCT.md` constraints):

| Layer | Mechanism | Catches |
|---|---|---|
| 1 Freeze/hash | Extractor + `content:check` re-derivation diff | Any silent text/URL/node drift |
| 2 Schema | `scripts/content-check.mjs` enums/uniqueness (no Astro content collections in the shipped app) | Unknown ids, broken journey refs, duplicates |
| 3 Spelling | codespell (existing pre-commit) | Typos |
| 4 Prose | Vale (`.vale.ini`, vendored styles, `--minAlertLevel=error`, scoped to authored MD only — never snippets/frozen JSON) | Banned framing (“you/simply/beginners”), capitalization (`NVMe`, `blk-mq`), first-use expansions |

## 3. UI — schematic redraw, learner-first (supersedes embed-SVG)

The diagram is a spatial map of a layered graph with bypasses, not a pipeline
(the old app's sin: one ext4→NVMe timeline that deleted most territory).
We redraw a topology-faithful schematic from the frozen graph: layout is
authored design data (free to change per iteration, per source); topology is
frozen content (CI-verified). Full visual contract: `DESIGN.md`.

- **Journey view = Focus Mode (no toggle):** one journey path lit, direct
  neighbours visible, rest dimmed; animations live here. The toolbar's
  “View Full Stack” button switches to a static, un-dimmed,
  everything-clickable reference view (“Back to Journey” returns; Full
  Stack is not deep-linked). An on-map chip (`journey · step n/N · mode`)
  always shows location; pan/zoom has buttons + reset + minimap
  (viewport rectangle, click/arrow-key pan; hidden below `sm`).
- **Inspector (never a modal):** step text co-located above node evidence —
  frozen label, plain-language provenance badge, verbatim snippet (+
  upstream `<a>`), Previous/Next neighbour navigation.
- **Patterns:** command-palette search (label/`/dev/*`/alias, autocomplete);
  path-diff (buffered vs Direct I/O, via `pathDiffWith`); amber journey
  connectors along each step's sequence plus a travelling packet during
  Play (150–250ms; snaps under `prefers-reduced-motion`; any seek
  interrupts; packet suppressed in Full Stack/list/filter/reduced-motion);
  diagram edges stay static and appear in Focus Mode only once the journey
  has reached both endpoints; deep links for journey state
  (`/explore?journey=&step=&node=&view=&filter=`) with graceful
  invalid-value recovery for both `node` and `filter`;
  List view as full accessible equivalent (180 rows, same selection
  behaviour, “Area”/“Part of” columns).
- **Filters only in the diagram's own taxonomy:** six curated container
  groups as desktop chips — VFS, Block-based FS, Network FS, device
  mapper (dm), SCSI low level drivers, Physical Devices — with “Clear
  filter” in the heading row. The other 14 of the diagram's 20 container
  groups remain deep-linkable via `?filter=` and visible in List view;
  an unknown filter value applies no filter and shows a notice.
- **Must NOT:** clone the poster, collapse to lanes/timeline, rename or
  merge nodes (incl. `/dev/*`), animate unflagged sequences, invent taxonomy.

**Value over the static poster:** search, journey traces, edge-following,
verbatim evidence in place, lookup by device path, deep links, accessible
equivalent, path comparisons. Attribution + CC-BY-SA 4.0 notice travels
with the map; a redrawn schematic is still a derivative — record the
ShareAlike decision in Phase 1 PR (attribution at minimum).

### Snippets from the diagram's links

Build-time only (no runtime fetch: CORS/CSP/offline/reproducibility/rates).
`scripts/fetch-snippets.mjs` → committed `content/diagram/snippets.json`
`{nodeId, sourceUrl, resolvedUrl, fetchedAt, sha256, anchor?, text}`.
Deterministic rule, no summarisation: anchor section if present, else first
definitional paragraph under first heading; ≤600 chars verbatim
(whitespace-normalised); failure ⇒ link-only, never invented text.
Idempotent re-runs; changed hash = visible PR diff = human review
(drift detector, by design). Sample-verified: VFS, ext4, f2fs, tmpfs,
squashfs, MTD, Ceph RBD, LWN mpi3mr.

## 4. Journeys — shell commands as paths over the map

| Journey | Command | Path (start → end) |
|---|---|---|
| write (7 steps) | `echo "Hello" > file.txt` | Applications → VFS/ext4 → Page cache → bio → Block Layer → NVMe Layer → PCIe NVMe |
| read (4) | `cat file.txt` | Applications → VFS/ext4 → Page cache (hit/miss) → copy-out |
| touch (3) | `touch file.txt` | Applications → VFS → ext4 timestamps/journal |
| mmap (3) | `grep "Hello" file.txt` | Applications `mmap` → VFS → Page-cache fault-in |
| direct (3) | `dd if=file.txt of=/dev/null iflag=direct` | Applications → Direct I/O → Block Layer (path-diff vs write via `pathDiffWith`) |

Each step references ≥1 namespaced node id; steps below the diagram's edge
(FTL/NAND/TRIM/JBD2 detail) are `EXTENSION`, flagged in UI. Playback/keyboard
behaviour as shipped: First/Previous/Play-Pause/Next/Last + speed select,
←/→ stepping, Space play/pause, `⌘K` search; any manual navigation stops
playback. (The old `VizApp` survives only as this behaviour spec, not code.)

## 5. Discard list (explicit)

All of: `src/components/viz/scenes/hero/*`, `PipelineCanvas`,
`LatencyWaterfall`, `PhaseRail`, `theme.ts` lane system, `LandingPage`
design, the `_layers/_phases/latency_ns`/Kernel-Device-card content model
and its copy budgets. Existing prose survives only if re-authored as
`EXTENSION` narration under §4 (reviewed, not ported wholesale).
Keep concepts only: content-as-source-of-truth, `content:check` gate
pattern, `/explore` route shape, playback behaviour spec. (The Vite SPA
shell itself is discarded — §8.)

## 6. Extensibility — future storage-device breakout

Core is future-ready; these Phase-0 schema choices (near-zero cost now,
rewrites later) keep it so. No device UI until a device source exists.

1. **Multi-source registry** (`sources.json`): `{id:"stack", version:"6.18",
   sha256, files}` today; `{id:"device-nvme", …}` later. Per-source freeze/
   hash/version; adding a source is additive, existing files untouched.
2. **Namespaced ids + typed edges** (`${source}:${slug}`;
   `contains|flows-to|portal|bypass`) from day one — containment anticipates
   controller→FTL→channel/die/page hierarchy.
3. **Portal nodes:** Physical Devices (`PCIe NVMe`, `Raw Flash`, …) flagged
   `portal:true, targetSource:null`; EXTENSION steps below them migrate to
   `IN-DIAGRAM` for the new source per node, never silently.
4. **View-stack UI hook:** breadcrumb + “Enter device →” per source
   (schema now, UI when registered; hidden until then).
5. **Device-phase value mandate:** not a second poster — e.g. interactive
   LBA→PBA translation/GC state anchored to frozen device nodes, flagged
   `EXTENSION` where the diagram is silent. Accuracy bar rises (internals
   vary by model): reference-vs-specific labelling, kernel/driver docs over
   vendor marketing, link-only degrade for PDFs.

## 7. Phased build (each phase independently shippable & verifiable)

- **Phase 0 — Freeze — DONE**.** Vendor sources; extractor (+curated typed edges/
  ERRATA); snippet fetcher; extended `content:check` (+graph-equality);
  Vale config. Exit: gate green; counts match §1; zero hand-typed labels.
- **Phase 1 — Map + inspector — DONE**.** Astro scaffold (§8); schematic map from
  frozen graph (focus mode, location chip, zoom alternatives); inspector with
  snippets; attribution/licence note; mobile bottom sheet. Exit: every
  linked node → correct snippet + upstream link; graph-equality passes;
  keyboard-only node lookup works (`DESIGN.md` issue register #1–4, #7, #11).
- **Phase 2 — Journeys — DONE**.** Five paths, step-sequence connectors + Play
  packet, scrubber, deep links,
  buffered-vs-direct diff. Exit: every step resolves to frozen nodes;
  EXTENSION flagged; seek interrupts playback; reduced-motion snaps (#3, #8, #10).
- **Phase 3 — Find & access — DONE**.** Command palette, category filters, List view,
  full keyboard path. Exit: keyboard-only “find `/dev/mmcblk*p*`, trace
  write to it, open its doc” (#7–9).
- **Phase 4 — Verify & iterate — DONE**.** New CI mirror green (below); impeccable
  finish review against `DESIGN.md`; plan v2 from accuracy/usage review.

## 8. Stack — Astro + React islands, from scratch (decided)

Retrofit rejected: `src/` is ~2,570 LOC and §5 discards most of it;
salvageable code (57-line router) is cheaper to recreate than to untangle
from `load.ts`/schema/theme coupling.

```
Astro (static output -> Cloudflare Pages, NO SSR adapter)
  src/pages/        index (landing, Persuade, zero JS) · explore (Operate app)
  src/islands/
    StorageStackApp.tsx   THE explore island (client:load)
        schematic map · inspector · scrubber · search (shared state: one island)
  src/styles.css    Tailwind 4 @theme tokens + keyframes (no components/ dir ships)
  content/diagram/  frozen JSON (framework-agnostic scripts, run pre-build)
  scripts/          extract-diagram · fetch-snippets · content-check
```

- `@astrojs/react`; Tailwind via the Vite plugin; `lucide-react` inside the
  island. No Radix/shadcn/`motion` runtime dependency ships — ARIA
  semantics and animation are hand-rolled native elements + CSS
  (`DESIGN.md` motion rules).
- **Web Components: not the primary unit** (no second consumer; shadow DOM
  fights Tailwind/shadcn; string-only attributes tax coupled state).
  Revisit for an embeddable leaf (`<diagram-snippet>`) only if a real
  second consumer appears.
- Fetch/freeze scripts stay standalone, pre-`astro build` (CI/pre-commit
  identical). `content:check` is the build validation (no Zod content
  collections ship).
- **CI mirror:** `content:check` → `diagram:check` → `astro check` →
  `astro build` → `eslint` → `knip` (Node 24). No SPA `_redirects` and no
  Pages `functions/` ship (real `/explore` route; `functions/` is empty).
- Pan/zoom: hand-rolled (pointer drag with `touch-action: none` on the map
  surface + buttons) inside the island — one fixed schematic doesn't
  justify a library. Initial island state matches the SSR render; URL
  deep-link params are applied by a mount sync effect (no hydration
  mismatch).

## 9. Risks / accuracy traps

- Diagram ≠ pipeline: LIO/nvmet side stacks + Raw-flash bypass break pure
  vertical layouts — design for branches from day one (schematic strata
  keep side channels as side columns, not exceptions).
- `/dev/*` nodes are first-class (lookup intent), not decoration.
- “Below the diagram” honesty: PCIe NVMe ≠ FTL ≠ NAND. Label the boundary.
- Snippet extraction on non-kerneldocs hosts (MTD/Ceph/LWN): per-host
  fallbacks + link-only degrade; never fabricated text.
- CC-BY-SA 4.0: attribution + ShareAlike decision recorded before Phase 1 ships.
- Edge-semantics curation is human work in Phase 0 — budget it; geometry
  extraction alone will mislabel bypass/containment edges.

## 10. Decisions log & remaining defaults

Decided: stack (§8) · schematic redraw over embed (§3) · learner-first
focus-mode default (`DESIGN.md`) · Operate+Read modes · real `/explore`
page · EXTENSION steps kept **and flagged** (not cut) · hand-rolled pan/zoom.
Post-Phase-4 additions (no re-litigation needed): the Focus Mode toggle
was replaced by a “View Full Stack” reference view, journey connectors +
Play packet were added, and filters were cut to six curated groups.

Defaults assumed until changed in a Phase-0 PR: snippet cap ≤600 chars +
anchor-section rule (§3); per-host extraction fallbacks link-only on failure.
Nothing else is open: do not re-litigate decided items without a new
plan version.
