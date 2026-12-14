# Diagram extraction — ERRATA & curation notes

Curated judgments made by `scripts/extract-diagram.mjs` (Phase 0). Changing
any of these is a content change: update this file and regenerate the
frozen JSON in the same PR (plan §2.5).

## Counting

- Plan §1's "134 unique labels" counts distinct `mxCell @value` strings.
  Including `UserObject @label` (the small linked chips: dm targets,
  filesystems, drivers) the diagram yields **180 concept nodes**. Both
  numbers are recorded in `sources.json` inventory and gate-checked.
- Raw inventory (gate-checked): 360 `mxCell`s (230 vertex, 128 edge, 2 root),
  78 `UserObject`s, 77 linked (incl. the attribution/title cell), 74 unique URLs.

## Exclusions (not nodes)

- Title heading cell (“The Linux Storage Stack Diagram (Linux Kernel 6.18) …”)
  and the attribution `UserObject` (thomas-krenn link): recorded as
  `sources[0].attribution`, never as nodes.
- 24 edge-label cells (`stackable`, `network`, `malloc`, transports …):
  they label edges, they are not components.
- 7 ellipsis cells (`...`): placeholders, skipped.
- Root cells `id=0/1`: structural, unlabelled.

## Merging

- Concept nodes merge occurrences by slugified label. Duplicates in the
  poster (e.g. `tcm_loop` ×2, `nvme-rdma` ×2, `nvmet` ×2, `MTD` ×2, `UBI` ×3)
  become one node with multiple `occurrences`. Consequence: an edge between
  two occurrences of the same concept (e.g. `tcm_loop` LIO↔SCSI-low-level)
  collapses to a self-loop — retained as-is, typed `bypass` if dashed.
- `/dev/*` nodes are **not** merged into their drivers (`/dev/nvme*n*` ≠
  `nvme (pci)`), per plan §2/§9.

## Edges

- 128 edge cells → 71 extracted concept edges after dropping 53 without
  endpoints (routed by geometry points only) and 2 with unlabelled endpoints.
- Type defaults: `flows-to` (directed source→target); `bypass` when the
  drawio style is `dashed=1` (3 edges). Geometry `points` are preserved.
- `contains` edges (180) are **derived** geometrically (container bbox ⊃
  occurrence bbox) and flagged `derived: true`. Containment is structural,
  not flow — never render it as data flow.
- Edge semantics beyond direction/dashedness are **not** encoded upstream;
  journey paths (plan §4) define the authoritative flow sequences.

## Portals

- `portal: true` = any occurrence at y ≥ 1460 (Physical Devices band in
  v6.18), except the band container itself. 16 portal nodes,
  `targetSource: null` until a device-breakout source registers (plan §6).

## Links

- Node `href` = first `UserObject` link for that concept (verified: no
  concept has conflicting hrefs). Original hrefs preserved verbatim,
  including mixed hosts, `/next/` docs, Ceph `quincy`, and `http://` MTD.
- `dm-error` is the only linked-chip concept without an upstream link
  (`href: null`) — as drawn.
