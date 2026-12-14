import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
	ArrowDown,
	ArrowUp,
	ChevronDown,
	ChevronsLeft,
	ChevronsRight,
	Expand,
	ExternalLink,
	Layers,
	List,
	Map as MapIcon,
	MoveHorizontal,
	PanelRight,
	Pause,
	Play,
	RotateCcw,
	Search,
	SkipBack,
	SkipForward,
	X,
	ZoomIn,
	ZoomOut,
} from "lucide-react";

export interface DiagramNode {
	id: string;
	slug: string;
	label: string;
	href: string | null;
	containers: string[];
	portal: boolean;
	targetSource: string | null;
	occurrences: { x: number | null; y: number | null; width: number | null; height: number | null }[];
}
export interface DiagramEdge {
	from: string;
	to: string;
	type: string;
	derived?: boolean;
}
export interface Snippet {
	nodeId: string;
	sourceUrl: string;
	text: string | null;
	error: string | null;
	title: string | null;
}
export interface JourneyStep {
	title: string;
	nodeIds: string[];
	text: string;
	extension?: boolean;
}
export interface Journey {
	id: string;
	label: string;
	command: string;
	blurb: string;
	pathDiffWith?: string;
	steps: JourneyStep[];
}

const BANDS = [
	{ id: "apps", label: "Applications & syscalls", maxY: 140, tint: "#E9EEF3", hue: "#5B7A99" },
	{ id: "vfs", label: "VFS & filesystems", maxY: 560, tint: "#EAF0E3", hue: "#6E7F5C" },
	{ id: "optional", label: "Devices on top of block devices (optional)", maxY: 750, tint: "#F3ECE4", hue: "#8A6D5A" },
	{ id: "block", label: "Block layer", maxY: 930, tint: "#ECEAF3", hue: "#6C6A8A" },
	{ id: "drivers", label: "Drivers, transports & devices", maxY: 1460, tint: "#E3EEF1", hue: "#4E7A86" },
	{ id: "physical", label: "Physical devices", maxY: Infinity, tint: "#F0ECE6", hue: "#7A7264" },
];
// Short curated filter list: six diagram container groups (the boxed
// groups components belong to in the frozen data) spanning the stack —
// the three filesystem groups, device mapper, SCSI low-level, physical
// devices. (Previously: first 14 of 20 groups alphabetically, which
// arbitrarily excluded VFS, the largest group.) Any other group remains
// usable via deep link (?filter=) and visible in List view's "Part of".
const FILTER_GROUPS = ["vfs", "block-based-fs", "network-fs", "device-mapper-dm", "scsi-low-level-drivers", "physical-devices"];
const VIEW_W = 1240;
const NODE_W = 148;
const NODE_H = 34;
const COLS = 8;

interface Pt {
	x: number;
	y: number;
	band: string;
}
function layout(nodes: DiagramNode[]): { pos: Map<string, Pt>; height: number; bands: { id: string; label: string; y: number; height: number }[] } {
	const pos = new Map<string, Pt>();
	const bandOf = (n: DiagramNode) => {
		const y = n.occurrences.find((o) => o.y != null)?.y ?? 0;
		return BANDS.find((b) => y < b.maxY) ?? BANDS[BANDS.length - 1];
	};
	// Top inset clears the on-map location chip so it never covers the
	// first band's label.
	let cursor = 38;
	const bands: { id: string; label: string; y: number; height: number }[] = [];
	for (const band of BANDS) {
		const members = nodes
			.filter((n) => bandOf(n).id === band.id)
			.sort((a, b) => {
				const ax = a.occurrences.find((o) => o.x != null)?.x ?? 0;
				const bx = b.occurrences.find((o) => o.x != null)?.x ?? 0;
				return ax - bx || a.label.localeCompare(b.label);
			});
		const rows = Math.max(1, Math.ceil(members.length / COLS));
		const height = rows * (NODE_H + 8) + 30;
		bands.push({ id: band.id, label: band.label, y: cursor, height });
		members.forEach((n, i) => {
			const col = i % COLS;
			const row = Math.floor(i / COLS);
			pos.set(n.id, {
				x: 16 + col * (NODE_W + 8),
				y: cursor + 26 + row * (NODE_H + 8),
				band: band.id,
			});
		});
		cursor += height + 10;
	}
	return { pos, height: cursor, bands };
}

export default function StorageStackApp({
	nodes,
	edges,
	snippets,
	journeys,
}: {
	nodes: DiagramNode[];
	edges: DiagramEdge[];
	snippets: Snippet[];
	journeys: Journey[];
}) {
	const snippetById = useMemo(() => new Map(snippets.map((s) => [s.nodeId, s])), [snippets]);
	const nodeById = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
	const flowEdges = useMemo(() => edges.filter((e) => !e.derived && e.from !== e.to), [edges]);
	const { pos, height, bands } = useMemo(() => layout(nodes), [nodes]);

	// Initial state matches the SSR render exactly (no window reads during
	// hydration); deep-link params are applied by the mount sync effect below.
	const [journeyId, setJourneyId] = useState("write");
	const journey = journeys.find((j) => j.id === journeyId) ?? journeys[0];
	const [stepIdx, setStepIdx] = useState(0);
	// Start with step 1's first component selected so the inspector shows
	// step + node evidence on first load (same as goStep/journey switch);
	// derived only from props, so SSR and hydration agree.
	const [selectedId, setSelectedId] = useState<string | null>(() => journey.steps[0]?.nodeIds[0] ?? null);
	const [playing, setPlaying] = useState(false);
	const [speed, setSpeed] = useState(1);
	// Journey view (Focus Mode) is the only animated mode. fullStack is a
	// static, un-dimmed, everything-clickable reference view (toolbar button).
	const [fullStack, setFullStack] = useState(false);
	const [view, setView] = useState<"map" | "list">("map");
	const [filter, setFilter] = useState<string | null>(null);
	const [query, setQuery] = useState("");
	const [paletteOpen, setPaletteOpen] = useState(false);
	const [paletteIdx, setPaletteIdx] = useState(0);
	const [scale, setScale] = useState(1);
	const [pan, setPan] = useState({ x: 0, y: 0 });
	const [notices, setNotices] = useState<string[]>([]);
	const dragRef = useRef<{ sx: number; sy: number; ox: number; oy: number } | null>(null);
	const searchRef = useRef<HTMLInputElement>(null);
	const mapRef = useRef<HTMLDivElement>(null);
	const [camAnim, setCamAnim] = useState(false);
	const [packet, setPacket] = useState<{ x: number; y: number } | null>(null);
	// Mobile inspector is a bottom sheet; allow collapsing it to the header
	// row so the map underneath stays reachable (desktop always expanded).
	const [sheetOpen, setSheetOpen] = useState(true);
	const [mapSize, setMapSize] = useState({ w: 0, h: 0 });
	const camTimerRef = useRef<number | null>(null);
	// Node explicitly requested via ?node= deep link (vs the initial
	// step-1 selection): only this gets camera priority over the step fit.
	const linkSelRef = useRef<string | null>(null);
	const followedKeyRef = useRef<string | null>(null);

	const step = journey.steps[stepIdx];
	const stepNodeSet = useMemo(() => new Set(journey.steps.flatMap((s) => s.nodeIds)), [journey]);
	const activeNodeSet = useMemo(() => new Set(step?.nodeIds ?? []), [step]);
	// Order of nodes within the current step (path order in journey data) drives the staggered reveal.
	const activeOrder = useMemo(() => new Map((step?.nodeIds ?? []).map((id, i) => [id, i])), [step]);
	// Stable position in the whole journey (first appearance across steps).
	// Badges show this number — never a per-step counter that resets to 1 —
	// so a component keeps the same number whenever it appears in the journey.
	const journeyOrder = useMemo(() => {
		const m = new Map<string, number>();
		for (const s of journey.steps) for (const id of s.nodeIds) if (!m.has(id)) m.set(id, m.size);
		return m;
	}, [journey]);
	// Nodes from earlier steps stay tinted: the trace you have already travelled.
	const visitedSet = useMemo(() => new Set(journey.steps.slice(0, stepIdx).flatMap((s) => s.nodeIds)), [journey, stepIdx]);
	// First step index at which each journey component appears — a journey
	// arrow appears only once the journey has reached BOTH of its endpoints
	// (no pointing at Page Cache while the step is still at VFS).
	const firstStepOf = useMemo(() => {
		const m = new Map<string, number>();
		journey.steps.forEach((s, i) => s.nodeIds.forEach((id) => { if (!m.has(id)) m.set(id, i); }));
		return m;
	}, [journey]);
	// Real diagram edges joining two components of this journey — the only
	// diagram arrows the journey view shows. (Edges to neighbours outside
	// the journey are context on the nodes, not the path.) These stay static;
	// animation runs on journey connectors (below), never on diagram edges.
	const journeyEdgeSet = useMemo(
		() => new Set(flowEdges.filter((e) => stepNodeSet.has(e.from) && stepNodeSet.has(e.to)).map((e) => `${e.from}\0${e.to}`)),
		[flowEdges, stepNodeSet],
	);

	// Journey sequence for the current step: previous step's last node, then
	// this step's nodes in path (badge) order, consecutive duplicates removed.
	// Amber connectors join these pairs so an arrow follows every step
	// transition (e.g. Applications -> VFS -> ext4), which frozen diagram
	// edges mostly do not connect. Connectors show journey order only —
	// they are not diagram edges and never imply topology.
	const stepPathIds = useMemo(() => {
		const ids = [stepIdx > 0 ? journey.steps[stepIdx - 1]?.nodeIds.at(-1) : undefined, ...(step?.nodeIds ?? [])];
		const out: string[] = [];
		for (const id of ids) if (id && out[out.length - 1] !== id) out.push(id);
		return out;
	}, [journey, stepIdx, step]);
	const stepPathPairs = useMemo(() => stepPathIds.slice(1).map((to, i) => [stepPathIds[i], to] as const), [stepPathIds]);
	const connectorTargets = useMemo(() => new Set(stepPathPairs.map((p) => p[1])), [stepPathPairs]);

	// Packet route during Play follows the same step sequence.
	const packetPoints = useMemo(() => {
		const pts: { x: number; y: number }[] = [];
		for (const id of stepPathIds) {
			if (!id) continue;
			const p = pos.get(id);
			if (!p) continue;
			const pt = { x: p.x + NODE_W / 2, y: p.y + NODE_H / 2 };
			const last = pts[pts.length - 1];
			if (!last || last.x !== pt.x || last.y !== pt.y) pts.push(pt);
		}
		return pts;
	}, [stepPathIds, pos]);

	useEffect(() => {
		if (!playing || fullStack || filter || view !== "map" || packetPoints.length < 2) return;
		if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
		const scaled = packetPoints.slice(1).map((pt, i) => {
			const a = packetPoints[i];
			const d = Math.hypot(pt.x - a.x, pt.y - a.y);
			return Math.min(900, Math.max(350, d * 1.4)) / speed;
		});
		const total = scaled.reduce((a, b) => a + b, 0);
		let raf = 0;
		const t0 = performance.now();
		const tick = (t: number) => {
			let elapsed = t - t0;
			if (elapsed >= total) {
				const last = packetPoints[packetPoints.length - 1];
				setPacket({ x: last.x, y: last.y });
				return;
			}
			let i = 0;
			while (i < scaled.length && elapsed > scaled[i]) {
				elapsed -= scaled[i];
				i++;
			}
			const a = packetPoints[i];
			const b = packetPoints[i + 1];
			const local = Math.min(1, elapsed / scaled[i]);
			setPacket({ x: a.x + (b.x - a.x) * local, y: a.y + (b.y - a.y) * local });
			raf = requestAnimationFrame(tick);
		};
		raf = requestAnimationFrame(tick);
		// Clear on cleanup so a stale packet never renders on a step/journey
		// whose route has fewer than two points (effect early-returns there).
		return () => { cancelAnimationFrame(raf); setPacket(null); };
	}, [playing, fullStack, filter, view, packetPoints, speed]);

	// neighbours of a node via extracted edges
	const neighbours = useCallback(
		(id: string) => {
			const up: string[] = [];
			const down: string[] = [];
			for (const e of flowEdges) {
				if (e.to === id) up.push(e.from);
				if (e.from === id) down.push(e.to);
			}
			return { up: [...new Set(up)], down: [...new Set(down)] };
		},
		[flowEdges],
	);
	// Journey nodes plus their DIRECT neighbours only. Membership must be
	// tested against the journey snapshot — testing the growing set lets
	// neighbours-of-neighbours cascade in (57 nodes instead of 34 on Write).
	const visibleSet = useMemo(() => {
		const s = new Set<string>(stepNodeSet);
		for (const e of flowEdges) {
			if (stepNodeSet.has(e.from)) s.add(e.to);
			if (stepNodeSet.has(e.to)) s.add(e.from);
		}
		return s;
	}, [flowEdges, stepNodeSet]);

	const nodeOpacity = (id: string) => {
		const n = nodeById.get(id);
		if (filter && !(n?.containers.includes(filter) || n?.slug === filter)) return 0.42;
		if (fullStack) return 1;
		if (activeNodeSet.has(id)) return 1;
		if (stepNodeSet.has(id)) return 0.9;
		if (visibleSet.has(id)) return 0.6;
		return 0.42;
	};

	// Anchor a line on the node boundaries facing each other (dominant axis
	// decides the side), so arrowheads land visibly on the node they point
	// into from any direction — never forced into the top centre.
	const anchors = (a: Pt, b: Pt) => {
		const dx = b.x - a.x; const dy = b.y - a.y;
		const vertical = Math.abs(dy) >= Math.abs(dx);
		return [
			vertical ? a.x + NODE_W / 2 : dx > 0 ? a.x + NODE_W : a.x,
			vertical ? (dy > 0 ? a.y + NODE_H : a.y) : a.y + NODE_H / 2,
			vertical ? b.x + NODE_W / 2 : dx > 0 ? b.x : b.x + NODE_W,
			vertical ? (dy > 0 ? b.y : b.y + NODE_H) : b.y + NODE_H / 2,
		] as const;
	};

	// Pan that centres a node, clamped so the map never floats into blank
	// paper — shared by search/neighbour focus and deep-link node arrival.
	const panForNode = useCallback(
		(id: string) => {
			const el = mapRef.current;
			const p = pos.get(id);
			if (!el || !p) return null;
			const clamp = (v: number, lo: number, hi: number) => (lo > hi ? 0 : Math.min(hi, Math.max(lo, v)));
			return {
				x: clamp(el.clientWidth / 2 - (p.x + NODE_W / 2) * scale, el.clientWidth - VIEW_W * scale - 64, 32),
				y: clamp(el.clientHeight / 2 - (p.y + NODE_H / 2) * scale, el.clientHeight - height * scale - 64, 32),
			};
		},
		[pos, scale, height],
	);

	const selectNode = useCallback(
		(id: string, focus = false) => {
			setSelectedId(id);
			// In Full Stack the inspector is an overlay: selecting a component opens it.
			if (fullStack) setSheetOpen(true);
			if (focus) {
				const t = panForNode(id);
				if (t) setPan(t);
			}
		},
		[panForNode, fullStack],
	);

	// Fit-width / fit-all camera moves (animated unless reduced motion).
	const animateCamera = useCallback((nextScale: number, nextPan: { x: number; y: number }) => {
		const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
		setCamAnim(!reduced);
		setScale(nextScale);
		setPan(nextPan);
		if (camTimerRef.current) window.clearTimeout(camTimerRef.current);
		if (!reduced) camTimerRef.current = window.setTimeout(() => setCamAnim(false), 320);
	}, []);

	const fitView = useCallback(
		(mode: "width" | "all") => {
			const el = mapRef.current;
			if (!el) return;
			const s = mode === "width" ? el.clientWidth / VIEW_W : Math.min(el.clientWidth / VIEW_W, el.clientHeight / height);
			if (mode === "width") animateCamera(s, { x: (el.clientWidth - VIEW_W * s) / 2, y: 8 });
			else animateCamera(s, { x: (el.clientWidth - VIEW_W * s) / 2, y: (el.clientHeight - height * s) / 2 });
		},
		[animateCamera, height],
	);

	// Centre the map on a minimap pointer position (shared down/drag path).
	const panToMinimapPoint = useCallback(
		(clientX: number, clientY: number, rect: DOMRect) => {
			const cx = ((clientX - rect.left) / rect.width) * VIEW_W;
			const cy = ((clientY - rect.top) / rect.height) * height;
			const clamp = (v: number, lo: number, hi: number) => (lo > hi ? 0 : Math.min(hi, Math.max(lo, v)));
			setPan({
				x: clamp(mapSize.w / 2 - cx * scale, mapSize.w - VIEW_W * scale - 64, 32),
				y: clamp(mapSize.h / 2 - cy * scale, mapSize.h - height * scale - 64, 32),
			});
		},
		[mapSize, scale, height],
	);

	// Track map viewport size for the minimap's viewport rectangle.
	useEffect(() => {
		const el = mapRef.current;
		if (!el) return;
		const ro = new ResizeObserver(() => setMapSize({ w: el.clientWidth, h: el.clientHeight }));
		ro.observe(el);
		setMapSize({ w: el.clientWidth, h: el.clientHeight });
		return () => ro.disconnect();
	}, [view]);

	// Deep-link sync (mount only): apply ?journey=&step=&node=&view=&filter=
	// after hydration so the first client render matches SSR (no #418 mismatch).
	const syncedRef = useRef(false);
	useEffect(() => {
		if (syncedRef.current) return;
		syncedRef.current = true;
		// Capture synchronously: the URL-mirror effect below rewrites the
		// query from (default) state later in this same commit.
		const p = new URLSearchParams(window.location.search);
		const raf = requestAnimationFrame(() => {
			const jid = p.get("journey");
			const target = journeys.find((j) => j.id === jid) ?? journeys[0];
			if (jid && target && target.id === jid) setJourneyId(jid);
			const s = Number(p.get("step") ?? 0);
			const stepValid = Number.isInteger(s) && s >= 0 && s < target.steps.length;
			if (stepValid) setStepIdx(s);
			// Without an explicit ?node=, select the deep-linked step's first
			// component (mirrors goStep) so inspector, selection, and camera
			// all agree on arrival instead of showing step 1's node.
			const stepFirst = target.steps[stepValid ? s : 0]?.nodeIds[0];
			const node = p.get("node");
			if (node) {
				if (nodes.some((n) => n.id === node)) {
					linkSelRef.current = node;
					setSelectedId(node);
					// Defer one frame: the camera-follow effect's rAF (queued
					// on mount with the default step) must land first, or it
					// would overwrite this pan with the default step's fit.
					requestAnimationFrame(() => {
						const t = panForNode(node);
						if (t) setPan(t);
					});
				}
				else {
					setNotices([`“${node}” isn’t a component in this diagram. Showing the ${target.label} journey instead — press ⌘K to search for a component.`]);
					if (stepFirst) setSelectedId(stepFirst);
				}
			} else if (stepFirst) setSelectedId(stepFirst);
			if (p.get("view") === "list") setView("list");
			const f = p.get("filter");
			if (f) {
				// Unknown filter values must not dim the whole map with no way
				// to clear it (the filter chips are desktop-only).
				if (nodes.some((n) => n.slug === f || n.containers.includes(f))) setFilter(f);
				else setNotices([`“${f}” isn’t a diagram group. Showing all components — pick a group from Filter by diagram group.`]);
			}
		});
		return () => cancelAnimationFrame(raf);
	}, [journeys, nodes, panForNode]);

	// Camera follow: on step/journey change, pan the minimum amount that
	// brings the active nodes' bounding box inside the viewport (with a
	// margin that also clears the location chip) — never fight a deliberate
	// pan, and never centre extremes into clipped badges.
	useEffect(() => {
		const key = `${journeyId}:${stepIdx}`;
		if (followedKeyRef.current === key) return;
		const isFirst = followedKeyRef.current === null;
		followedKeyRef.current = key;
		if (fullStack || view !== "map") return;
		const raf = requestAnimationFrame(() => {
			const el = mapRef.current;
			if (!el) return;
			// A selected node outside the current step (deep-linked ?node=)
			// takes priority so it lands centred, not clipped at the edge of
			// an oversized union box. Step changes reset the selection to an
			// active node, so scrubbing is unaffected.
			const fitIds = selectedId && linkSelRef.current === selectedId && !activeNodeSet.has(selectedId) ? new Set([selectedId]) : new Set(activeNodeSet);
			const pts = [...fitIds].flatMap((id) => {
				const p = pos.get(id);
				return p ? [p] : [];
			});
			if (!pts.length) return;
			const M = 56;
			const minX = Math.min(...pts.map((p) => p.x));
			const maxX = Math.max(...pts.map((p) => p.x)) + NODE_W;
			const minY = Math.min(...pts.map((p) => p.y));
			const maxY = Math.max(...pts.map((p) => p.y)) + NODE_H;
			let nx = pan.x;
			let ny = pan.y;
			// Minimal shift per axis; oversized boxes centre (both endpoint
			// labels stay visible even though neither fits fully).
			if ((maxX - minX) * scale > el.clientWidth - M * 2) nx = el.clientWidth / 2 - ((minX + maxX) / 2) * scale;
			else if (pan.x + minX * scale < M) nx = pan.x + (M - (pan.x + minX * scale));
			else if (pan.x + maxX * scale > el.clientWidth - M) nx = pan.x - (pan.x + maxX * scale - (el.clientWidth - M));
			if ((maxY - minY) * scale > el.clientHeight - M * 2) ny = el.clientHeight / 2 - ((minY + maxY) / 2) * scale;
			else if (pan.y + minY * scale < M) ny = pan.y + (M - (pan.y + minY * scale));
			else if (pan.y + maxY * scale > el.clientHeight - M) ny = pan.y - (pan.y + maxY * scale - (el.clientHeight - M));
			if (nx === pan.x && ny === pan.y) return;
			const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
			// First load snaps (no page-load choreography); later follows slide.
			setCamAnim(!reduced && !isFirst);
			// Clamp so following near an edge never floats the map into blank
			// paper or loses the far edge.
			const clamp = (v: number, lo: number, hi: number) => (lo > hi ? 0 : Math.min(hi, Math.max(lo, v)));
			setPan({
				x: clamp(nx, el.clientWidth - VIEW_W * scale - 64, 32),
				y: clamp(ny, el.clientHeight - height * scale - 64, 32),
			});
			if (camTimerRef.current) window.clearTimeout(camTimerRef.current);
			if (!reduced) camTimerRef.current = window.setTimeout(() => setCamAnim(false), 320);
		});
		return () => cancelAnimationFrame(raf);
	}, [journeyId, stepIdx, fullStack, view, activeNodeSet, selectedId, pos, pan, scale, height]);

	// URL mirrors all state
	useEffect(() => {
		const p = new URLSearchParams();
		p.set("journey", journeyId);
		p.set("step", String(stepIdx));
		if (selectedId) p.set("node", selectedId);
		if (view !== "map") p.set("view", view);
		if (filter) p.set("filter", filter);
		window.history.replaceState({}, "", `${window.location.pathname}?${p.toString()}`);
	}, [journeyId, stepIdx, selectedId, view, filter]);

	// autoplay (interruptible: any manual nav sets playing false in handlers)
	useEffect(() => {
		if (!playing) return;
		if (stepIdx >= journey.steps.length - 1) return;
		const t = setTimeout(() => {
			const next = Math.min(stepIdx + 1, journey.steps.length - 1);
			linkSelRef.current = null; // playback follows the journey, not a deep-linked node
			setStepIdx(next);
			if (next >= journey.steps.length - 1) setPlaying(false);
		}, 3400 / speed);
		return () => clearTimeout(t);
	}, [playing, stepIdx, journey, speed]);

	const goStep = (i: number) => {
		setPlaying(false);
		const c = Math.max(0, Math.min(i, journey.steps.length - 1));
		setStepIdx(c);
		const first = journey.steps[c]?.nodeIds[0];
		if (first) setSelectedId(first);
	};

	const searchResults = useMemo(() => {
		const q = query.trim().toLowerCase();
		if (!q) return [];
		return nodes
			.filter((n) => n.label.toLowerCase().includes(q) || n.id.includes(q))
			.slice(0, 12);
	}, [query, nodes]);

	// keyboard
	useEffect(() => {
		const onKey = (ev: KeyboardEvent) => {
			const target = ev.target as HTMLElement | null;
			const typing = target?.closest("input, textarea, select, [contenteditable]");
			if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === "k") {
				ev.preventDefault();
				setPaletteOpen(true);
				setTimeout(() => searchRef.current?.focus(), 30);
				return;
			}
			if (paletteOpen) {
				if (ev.key === "Escape") setPaletteOpen(false);
				if (ev.key === "ArrowDown" && searchResults.length) { ev.preventDefault(); setPaletteIdx((i) => Math.min(i + 1, searchResults.length - 1)); }
				if (ev.key === "ArrowUp") { ev.preventDefault(); setPaletteIdx((i) => Math.max(i - 1, 0)); }
				if (ev.key === "Enter" && searchResults[paletteIdx]) {
					selectNode(searchResults[paletteIdx].id, true);
					setPaletteOpen(false);
					setQuery("");
				}
				return;
			}
			if (typing) return;
			if (ev.key === "ArrowRight") goStep(stepIdx + 1);
			else if (ev.key === "ArrowLeft") goStep(stepIdx - 1);
			else if (ev.key === " ") {
				if (target?.closest("button, a")) return;
				ev.preventDefault();
				setPlaying((p) => !p);
			}
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	});

	const selected = selectedId ? nodeById.get(selectedId) : undefined;
	const selSnippet = selectedId ? snippetById.get(selectedId) : undefined;
	const selNeighbours = selectedId ? neighbours(selectedId) : { up: [], down: [] };
	const containerFilters = useMemo(
		() => FILTER_GROUPS.filter((slug) => nodes.some((n) => n.slug === slug)),
		[nodes],
	);

	return (
		<div className="flex min-h-0 flex-1 flex-col">
			{/* Toolbar */}
			<div className="flex flex-wrap items-center gap-2 border-b border-line bg-panel px-3 py-2" role="toolbar" aria-label="Explore toolbar">
				<button
					type="button"
					className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-line bg-paper px-3 text-sm hover:border-ink"
					onClick={() => { setPaletteOpen(true); setTimeout(() => searchRef.current?.focus(), 30); }}
				>
					<Search size={16} aria-hidden /> Search components
					<kbd className="rounded border border-line bg-panel px-1 font-mono text-xs">⌘K</kbd>
				</button>
				<button type="button" aria-pressed={view === "list"} className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-line bg-paper px-3 text-sm hover:border-ink" onClick={() => setView(view === "map" ? "list" : "map")}>
					{view === "map" ? <List size={16} aria-hidden /> : <MapIcon size={16} aria-hidden />}
					{view === "map" ? "List view" : "Map view"}
				</button>
				<button
					type="button"
					aria-pressed={fullStack}
					className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-line bg-paper px-3 text-sm hover:border-ink"
					onClick={() => {
						setFullStack((v) => !v);
						setPlaying(false);
						if (!fullStack) {
							setView("map");
							// Map-first reference view: inspector becomes an on-demand
							// overlay, and the camera fits the full width once the
							// layout has settled (next frame reads the widened map).
							setSheetOpen(false);
							requestAnimationFrame(() => fitView("width"));
						}
					}}
				>
					<Layers size={16} aria-hidden /> {fullStack ? "Back to Journey" : "View Full Stack"}
				</button>
				{view === "map" && (
					<span className="ml-auto inline-flex items-center gap-1" aria-label="Zoom controls">
						<button type="button" aria-label="Zoom out" className="inline-flex size-11 items-center justify-center rounded-md border border-line bg-paper hover:border-ink" onClick={() => setScale((s) => Math.max(0.35, s / 1.25))}><ZoomOut size={16} aria-hidden /></button>
						<span className="tabular w-12 text-center text-sm" aria-live="off">{Math.round(scale * 100)}%</span>
						<button type="button" aria-label="Zoom in" className="inline-flex size-11 items-center justify-center rounded-md border border-line bg-paper hover:border-ink" onClick={() => setScale((s) => Math.min(3, s * 1.25))}><ZoomIn size={16} aria-hidden /></button>
						<button type="button" aria-label="Reset view" className="inline-flex size-11 items-center justify-center rounded-md border border-line bg-paper hover:border-ink" onClick={() => { setScale(1); setPan({ x: 0, y: 0 }); }}><RotateCcw size={16} aria-hidden /></button>
						<button type="button" aria-label="Fit map width" title="Fit map width" className="inline-flex size-11 items-center justify-center rounded-md border border-line bg-paper hover:border-ink" onClick={() => fitView("width")}><MoveHorizontal size={16} aria-hidden /></button>
						<button type="button" aria-label="Fit entire diagram" title="Fit entire diagram" className="inline-flex size-11 items-center justify-center rounded-md border border-line bg-paper hover:border-ink" onClick={() => fitView("all")}><Expand size={16} aria-hidden /></button>
					</span>
				)}
			</div>

			{paletteOpen && (
				<div className="relative z-30 border-b border-line bg-panel px-3 py-2" role="search">
					<div className="flex items-center gap-2">
						<Search size={16} aria-hidden className="shrink-0 text-muted" />
						<input
							ref={searchRef}
							value={query}
							onChange={(e) => { setQuery(e.target.value); setPaletteIdx(0); }}
							placeholder="Search components — try “page cache”, “blk_mq”, or “/dev/nvme”"
							aria-label="Search components"
							className="min-h-11 w-full rounded-md border border-line bg-paper px-3 text-sm"
						/>
						<button type="button" aria-label="Close search" className="inline-flex size-11 items-center justify-center rounded-md hover:bg-panel-alt" onClick={() => setPaletteOpen(false)}><X size={16} aria-hidden /></button>
					</div>
					{query.trim() && (
						searchResults.length ? (
							<ul className="mt-1 max-h-64 overflow-auto" role="listbox" aria-label="Component search results">
								{searchResults.map((n, i) => (
									<li key={n.id}>
										<button
											type="button"
											role="option"
											aria-selected={i === paletteIdx}
											className={`flex min-h-11 w-full items-center justify-between gap-3 rounded-md px-3 text-left text-sm ${i === paletteIdx ? "bg-panel-alt" : "hover:bg-panel-alt"}`}
											onMouseEnter={() => setPaletteIdx(i)}
											onClick={() => { selectNode(n.id, true); setPaletteOpen(false); setQuery(""); }}
										>
											<span className="truncate">{n.label}</span>
											<span className="max-w-44 shrink-0 truncate text-xs text-muted">{BANDS.find((b) => b.id === pos.get(n.id)?.band)?.label}</span>
										</button>
									</li>
								))}
							</ul>
						) : (
							<p className="px-3 py-2 text-sm text-muted">No components match “{query}”. Try <span className="font-mono">/dev/nvme</span>, <span className="font-mono">blk_mq</span>, or <span className="font-mono">dm-crypt</span>.</p>
						)
					)}
				</div>
			)}

			{notices.map((msg) => (
				<p key={msg} role="status" className="border-b border-line bg-panel-alt px-3 py-2 text-sm text-ink">{msg}</p>
			))}

			<div className="relative flex min-h-0 flex-1 flex-col lg:flex-row">
				{/* Journey rail */}
				<nav aria-label="Journeys" className="shrink-0 border-b border-line bg-panel-alt p-3 lg:w-60 lg:border-b-0 lg:border-r">
					<h2 className="text-sm font-semibold">Journeys</h2>
					<ul className="mt-2 flex gap-2 overflow-x-auto lg:flex-col lg:overflow-visible" role="radiogroup" aria-label="Shell command journeys">
						{journeys.map((j) => (
							<li key={j.id} className="shrink-0 lg:shrink">
								<button
									type="button"
									role="radio"
									aria-checked={j.id === journeyId}
									onClick={() => { setJourneyId(j.id); setStepIdx(0); setPlaying(false); const f = j.steps[0]?.nodeIds[0]; if (f) setSelectedId(f); }}
									className={`min-h-11 w-full rounded-md border px-3 py-2 text-left ${j.id === journeyId ? "border-trace bg-panel" : "border-transparent hover:bg-panel"}`}
								>
									<span className="block text-sm font-medium">{j.label}</span>
									<span className="block font-mono text-xs text-muted" translate="no">{j.command}</span>
								</button>
							</li>
						))}
					</ul>
					<p className="mt-3 hidden text-sm text-muted lg:block">{journey.blurb}</p>
					{journey.pathDiffWith && (
						<p className="mt-2 hidden rounded-md bg-panel p-2 text-xs text-muted lg:block">
							Compare routes: open the <button type="button" className="font-medium text-ink underline" onClick={() => { const j2 = journeys.find((x) => x.id === journey.pathDiffWith); if (j2) { setJourneyId(j2.id); setStepIdx(0); } }}>{journeys.find((x) => x.id === journey.pathDiffWith)?.label ?? journey.pathDiffWith}</button> journey instead — its page-cache routing differs.
						</p>
					)}
					<div className="mt-4 hidden lg:block">
						<div className="flex items-center justify-between gap-2">
							<h3 className="text-sm font-semibold">Filter by diagram group</h3>
							{filter && <button type="button" className="shrink-0 text-xs font-medium underline" onClick={() => setFilter(null)}>Clear filter</button>}
						</div>
						<div className="mt-2 flex flex-wrap gap-1.5">
							{containerFilters.map((c) => (
								<button key={c} type="button" aria-pressed={filter === c} onClick={() => setFilter(filter === c ? null : c)} className={`min-h-8 rounded-full border px-2.5 text-xs ${filter === c ? "border-trace bg-panel font-semibold text-trace" : "border-line bg-panel hover:border-ink"}`}>
									{nodeById.get(`stack:${c}`)?.label ?? c}
								</button>
							))}
						</div>
					</div>
				</nav>

				{/* Map / list */}
				<div className="min-h-0 min-w-0 flex-1 overflow-hidden bg-paper" aria-label="Storage stack map">
					{view === "list" ? (
						<div className="h-full overflow-auto p-3">
							<table className="w-full text-left text-sm">
								<thead><tr className="border-b border-line text-muted"><th className="py-2 pr-3 font-medium">Component</th><th className="py-2 pr-3 font-medium">Area</th><th className="py-2 pr-3 font-medium">Part of</th><th className="py-2 font-medium">Documentation</th></tr></thead>
								<tbody>
									{nodes.map((n) => (
										<tr key={n.id} className={`border-b border-line/60 ${selectedId === n.id ? "bg-panel-alt" : ""}`}>
											<td className="py-1.5 pr-3"><button type="button" className="min-h-11 font-medium underline-offset-2 hover:underline" onClick={() => selectNode(n.id)}>{n.label}</button></td>
											<td className="py-1.5 pr-3 text-muted">{BANDS.find((b) => b.id === pos.get(n.id)?.band)?.label}</td>
											<td className="py-1.5 pr-3 text-muted">{n.containers.length ? n.containers.map((c) => nodeById.get(`stack:${c}`)?.label ?? c).join(" · ") : <span className="text-muted">None</span>}</td>
											<td className="py-1.5">{n.href ? <a className="underline" href={n.href} target="_blank" rel="noreferrer">View documentation</a> : <span className="text-muted">No link</span>}</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					) : (
						<div
							ref={mapRef}
							className="relative h-full cursor-grab overflow-hidden active:cursor-grabbing"
							style={{ touchAction: "none" }}
							onPointerDown={(e) => { setCamAnim(false); dragRef.current = { sx: e.clientX, sy: e.clientY, ox: pan.x, oy: pan.y }; }}
							onPointerMove={(e) => { const d = dragRef.current; if (d) setPan({ x: d.ox + e.clientX - d.sx, y: d.oy + e.clientY - d.sy }); }}
							onPointerUp={() => { dragRef.current = null; }}
							onPointerLeave={() => { dragRef.current = null; }}
							role="application"
							aria-label="Map of the storage stack. Use list view for a table version. Arrow keys step through the journey."
						>
							<p className="pointer-events-none absolute left-3 top-2 z-10 rounded bg-panel/85 px-2 py-1 text-xs text-muted" aria-hidden>
								{journey.label} · step <span className="tabular">{stepIdx + 1}/{journey.steps.length}</span> · {fullStack ? "Full Stack" : "Focus Mode"}
							</p>
							<div
								className={`absolute left-0 top-0 origin-top-left ${camAnim ? "cam-anim" : ""}`}
								style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})`, width: VIEW_W, height }}
							>
								<svg width={VIEW_W} height={height} className="absolute inset-0" aria-hidden>
									<defs>
										<marker id="arrow-active" markerWidth="10" markerHeight="10" refX="8" refY="4" orient="auto" markerUnits="userSpaceOnUse">
											<path d="M0,0 L8,4 L0,8 Z" fill="#a85b00" />
										</marker>
										<marker id="arrow-idle" markerWidth="10" markerHeight="10" refX="8" refY="4" orient="auto" markerUnits="userSpaceOnUse">
											<path d="M0,0 L8,4 L0,8 Z" fill="#b9c2cb" />
										</marker>
										<marker id="arrow-bypass" markerWidth="10" markerHeight="10" refX="8" refY="4" orient="auto" markerUnits="userSpaceOnUse">
											<path d="M0,0 L8,4 L0,8 Z" fill="#8a6d5a" />
										</marker>
									</defs>
									{bands.map((b) => {
										const band = BANDS.find((x) => x.id === b.id);
										return (
											<g key={b.id}>
												<rect x={4} y={b.y} width={VIEW_W - 8} height={b.height} rx={8} fill={band?.tint ?? "none"} fillOpacity={0.6} stroke="#d4dae0" strokeDasharray="5 4" />
												<text x={14} y={b.y + 17} fontSize={12} fontWeight={600} fill={band?.hue ?? "#5a6572"}>{b.label}</text>
											</g>
										);
									})}
									{flowEdges.map((e, i) => {
										const a = pos.get(e.from); const b = pos.get(e.to);
										if (!a || !b) return null;
										// Journey view shows only arrows on the journey itself — edges to
										// off-journey neighbours render nothing (no faint ghost web).
										// Full Stack shows every edge, statically.
										const toActive = activeNodeSet.has(e.to);
										const isJourneyEdge = journeyEdgeSet.has(`${e.from}\0${e.to}`);
										const revealed = (firstStepOf.get(e.from) ?? Infinity) <= stepIdx && (firstStepOf.get(e.to) ?? Infinity) <= stepIdx;
										if (!fullStack && !(isJourneyEdge && revealed)) return null;
										// Diagram arrows stay static and faint. Suppress one when
										// a journey connector already arrives at its target this
										// step (no double arrows into one node), or when its
										// target is an already-visited current-step node (it
										// would point against steps like read copy-out).
										if (!fullStack && connectorTargets.has(e.to)) return null;
										if (!fullStack && toActive && firstStepOf.get(e.to) !== stepIdx) return null;
										if (filter && (nodeOpacity(e.from) < 0.5 || nodeOpacity(e.to) < 0.5)) return null;
										const [x1, y1, x2, y2] = anchors(a, b);
										return (
											<line key={i} x1={x1} y1={y1} x2={x2} y2={y2}
												className="edge-line"
												markerEnd={e.type === "bypass" ? "url(#arrow-bypass)" : "url(#arrow-idle)"}
												stroke={e.type === "bypass" ? "#8a6d5a" : "#b9c2cb"}
												strokeWidth={1.1}
												strokeDasharray={e.type === "bypass" ? "5 3" : undefined}
												opacity={0.55} />
										);
									})}
									{/* Journey connectors: amber animated arrows along this step's
									    sequence (previous node -> step nodes in badge order).
									    They show journey order, distinct from static diagram edges. */}
									{!fullStack && stepPathPairs.map(([fromId, toId], i) => {
										const a = pos.get(fromId); const b = pos.get(toId);
										if (!a || !b) return null;
										if (filter && (nodeOpacity(fromId) < 0.5 || nodeOpacity(toId) < 0.5)) return null;
										const [x1, y1, x2, y2] = anchors(a, b);
										return (
											<line key={`${fromId}->${toId}`} x1={x1} y1={y1} x2={x2} y2={y2}
												className="edge-line edge-flow edge-journey"
												style={{ transitionDelay: `${i * 130 + 120}ms`, animationDelay: `${i * 130 + 120}ms` }}
												markerEnd="url(#arrow-active)"
												stroke="#a85b00" strokeWidth={2.5} strokeDasharray="6 5" opacity={0.95} />
										);
									})}
									{playing && !fullStack && packet && (
										<g aria-hidden>
											<circle cx={packet.x} cy={packet.y} r={10} fill="#a85b00" opacity={0.22} />
											<circle cx={packet.x} cy={packet.y} r={4.5} fill="#a85b00" stroke="#ffffff" strokeWidth={1.5} />
										</g>
									)}
								</svg>
								{nodes.map((n) => {
									const p = pos.get(n.id);
									if (!p) return null;
									const isActive = activeNodeSet.has(n.id);
									const isSelected = selectedId === n.id;
									const inPath = stepNodeSet.has(n.id);
									const order = activeOrder.get(n.id);
									const journeyIdx = journeyOrder.get(n.id);
									const showBadge = journeyIdx !== undefined && (isActive || visitedSet.has(n.id));
									const bandHue = BANDS.find((b) => b.id === p.band)?.hue;
									return (
										<button
											key={n.id}
											type="button"
											aria-label={showBadge && journeyIdx !== undefined ? `${n.label} — ${journeyIdx + 1} of ${journeyOrder.size} in this journey` : n.label}
											aria-pressed={isSelected}
											onClick={() => selectNode(n.id)}
											className={`map-node group absolute flex items-center justify-center rounded border bg-panel px-1.5 text-center text-[11px] leading-tight ${isActive ? "node-pulse" : ""}`}
											style={{
												left: p.x, top: p.y, width: NODE_W, height: NODE_H,
												opacity: nodeOpacity(n.id),
												transitionDelay: order !== undefined ? `${order * 130}ms` : undefined,
												animationDelay: order !== undefined ? `${order * 130}ms` : undefined,
												backgroundColor: isActive ? "#FFF7E8" : visitedSet.has(n.id) ? "#F6EDD9" : undefined,
												boxShadow: bandHue ? `inset 0 3px 0 ${bandHue}` : undefined,
												borderColor: isActive ? "#a85b00" : isSelected ? "#0b5fff" : inPath ? "#a85b00" : "#d4dae0",
												borderWidth: isActive || isSelected ? 2 : 1,
												color: "#17202a",
												fontWeight: isActive ? 700 : 500,
											}}
										>
											<span className="line-clamp-2" translate={n.label.startsWith("/") ? "no" : undefined}>{n.label}</span>
											{showBadge && journeyIdx !== undefined && (
												<span aria-hidden className={`tabular absolute -left-2 -top-2 z-10 flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[10px] font-bold leading-none shadow-sm ${isActive ? "bg-trace text-white" : "border border-[#cbb27a] bg-[#f6edd9] text-[#7a4d00]"}`}>{journeyIdx + 1}</span>
											)}
											{n.href && <ExternalLink aria-hidden size={9} strokeWidth={2.5} className={`absolute right-1 top-1 text-[#5a6572] transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 ${isActive || isSelected ? "opacity-100" : "opacity-0"}`} />}
										</button>
									);
								})}
							</div>
							{fullStack && !sheetOpen && (
								<button type="button" onPointerDown={(e) => e.stopPropagation()} onClick={() => setSheetOpen(true)} className="absolute right-2 top-2 z-20 hidden min-h-11 items-center gap-1.5 rounded-md border border-line bg-panel px-3 text-sm shadow-sm hover:border-ink lg:inline-flex">
									<PanelRight size={16} aria-hidden /> Details
								</button>
							)}
							<div
								role="button"
								tabIndex={0}
								aria-label="Minimap. Click or use arrow keys to pan the map."
								className="absolute bottom-3 left-3 z-20 hidden w-[168px] cursor-pointer touch-none rounded-md border border-line bg-panel/90 p-1 shadow-sm focus-visible:outline-focus sm:block"
								onPointerDown={(e) => {
									e.stopPropagation();
									e.currentTarget.setPointerCapture(e.pointerId);
									panToMinimapPoint(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect());
								}}
								onPointerMove={(e) => {
									if (e.buttons & 1) panToMinimapPoint(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect());
								}}
								onKeyDown={(e) => {
									// stopPropagation: the global handler would otherwise also step the journey.
									const d = 80;
									if (e.key === "ArrowLeft") { e.preventDefault(); e.stopPropagation(); setPan((p) => ({ ...p, x: p.x + d })); }
									else if (e.key === "ArrowRight") { e.preventDefault(); e.stopPropagation(); setPan((p) => ({ ...p, x: p.x - d })); }
									else if (e.key === "ArrowUp") { e.preventDefault(); e.stopPropagation(); setPan((p) => ({ ...p, y: p.y + d })); }
									else if (e.key === "ArrowDown") { e.preventDefault(); e.stopPropagation(); setPan((p) => ({ ...p, y: p.y - d })); }
								}}
							>
								<svg viewBox={`0 0 ${VIEW_W} ${height}`} className="block h-auto w-full" aria-hidden>
									{bands.map((b) => (
										<rect key={b.id} x={4} y={b.y} width={VIEW_W - 8} height={b.height} rx={24} fill={BANDS.find((x) => x.id === b.id)?.tint ?? "#eceff2"} stroke="#d4dae0" />
									))}
									{[...stepNodeSet].flatMap((id) => {
										const p = pos.get(id);
										return p ? [<circle key={id} cx={p.x + NODE_W / 2} cy={p.y + NODE_H / 2} r={16} fill="#a85b00" opacity={activeNodeSet.has(id) ? 0.95 : 0.45} />] : [];
									})}
									{selectedId && pos.get(selectedId) && (
										<circle cx={pos.get(selectedId)!.x + NODE_W / 2} cy={pos.get(selectedId)!.y + NODE_H / 2} r={24} fill="none" stroke="#0b5fff" strokeWidth={10} />
									)}
									{mapSize.w > 0 && <rect x={-pan.x / scale} y={-pan.y / scale} width={mapSize.w / scale} height={mapSize.h / scale} fill="none" stroke="#17202a" strokeWidth={8} opacity={0.7} />}
								</svg>
							</div>
						</div>
					)}
				</div>

				{/* Inspector */}
				<aside
					aria-label="Component and step details"
					className={`shrink-0 overflow-y-auto border-t border-line bg-panel p-4 max-lg:fixed max-lg:inset-x-0 max-lg:bottom-16 max-lg:z-20 max-lg:max-h-[42vh] max-lg:shadow-lg lg:w-[360px] lg:border-l lg:border-t-0 ${fullStack ? `lg:absolute lg:inset-y-0 lg:right-0 lg:z-30 lg:shadow-xl ${sheetOpen ? "" : "lg:hidden"}` : ""}`}
				>
					<div className="flex items-start justify-between gap-2">
						<p className="text-xs uppercase tracking-wide text-muted">Step <span className="tabular">{stepIdx + 1} of {journey.steps.length}</span> · {journey.label}</p>
						<button type="button" aria-expanded={sheetOpen} aria-label={sheetOpen ? "Collapse details panel" : "Expand details panel"} onClick={() => setSheetOpen((o) => !o)} className="-mr-2 -mt-2 inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-md hover:bg-panel-alt lg:hidden">
							<ChevronDown size={18} aria-hidden className={sheetOpen ? "" : "rotate-180"} />
						</button>
						{fullStack && (
							<button type="button" aria-label="Hide details panel" onClick={() => setSheetOpen(false)} className="-mr-2 -mt-2 hidden min-h-11 min-w-11 shrink-0 items-center justify-center rounded-md hover:bg-panel-alt lg:inline-flex">
								<X size={18} aria-hidden />
							</button>
						)}
					</div>
					<div className={sheetOpen ? undefined : "max-lg:hidden"}>
					<div key={`${journeyId}:${stepIdx}`} className="step-enter">
						<h2 className="mt-1 text-lg font-semibold leading-snug" style={{ textWrap: "balance" }}>{step?.title}</h2>
						{step?.extension && <p className="mt-1 inline-block rounded bg-panel-alt px-1.5 py-0.5 text-xs font-medium text-trace">Beyond the diagram · extra detail</p>}
						<p className="mt-2 text-sm leading-relaxed">{step?.text}</p>
					</div>
					{stepIdx === journey.steps.length - 1 && (
						<p className="step-enter mt-3 rounded-md bg-[#E6F2EC] p-2.5 text-sm font-medium text-[#177245]">
							Journey complete — {journey.steps.length} steps, {stepNodeSet.size} components traced. Step back through the journey, or pick another command.
						</p>
					)}

					<hr className="my-4 border-line" />
					{selected ? (
						<div>
							<p className="text-xs uppercase tracking-wide text-muted">Selected component</p>
							<h3 className="mt-1 text-base font-semibold">{selected.label}</h3>
							<p className="mt-2">
								{selected.portal ? (
									<span className="rounded bg-panel-alt px-1.5 py-0.5 text-xs font-medium text-trace">Physical device</span>
								) : selSnippet?.text ? (
									<span className="rounded bg-panel-alt px-1.5 py-0.5 text-xs font-medium">Preview from linked documentation</span>
								) : selected.href ? (
									<span className="rounded bg-panel-alt px-1.5 py-0.5 text-xs font-medium">Links to documentation</span>
								) : (
									<span className="rounded bg-panel-alt px-1.5 py-0.5 text-xs font-medium">No documentation link</span>
								)}
							</p>
							{selected.containers.length > 0 && (
								<p className="mt-2 text-xs text-muted">Part of: {selected.containers.map((c) => nodeById.get(`stack:${c}`)?.label ?? c).join(" · ")}</p>
							)}
							{selSnippet?.text ? (
								<figure className="mt-3 rounded-md bg-panel-alt p-3">
									<blockquote className="text-sm leading-relaxed">“{selSnippet.text}”</blockquote>
									<figcaption className="mt-2 text-xs text-muted">Exact wording from the linked documentation.</figcaption>
								</figure>
							) : (
								<p className="mt-3 rounded-md bg-panel-alt p-3 text-sm text-muted">
									{selected.href ? "No preview is available for this document. Use the link below to read it." : "The diagram doesn’t link to documentation for this component."}
								</p>
							)}
							{selected.href && (
								<a className="mt-3 inline-flex min-h-11 items-center gap-1.5 font-medium text-focus underline" href={selected.href} target="_blank" rel="noreferrer">
									Read the full documentation <ExternalLink size={14} aria-hidden />
								</a>
							)}
							{selected.portal && (
								<p className="mt-2 text-sm text-muted">This physical device has no detailed diagram yet — there’s nothing further to open.</p>
							)}
							<div className="mt-4 grid grid-cols-2 gap-3 text-sm">
								<div>
									<h4 className="flex items-center gap-1 font-medium"><ArrowUp size={14} aria-hidden /> Previous</h4>
									{selNeighbours.up.length ? selNeighbours.up.map((id) => (
										<button key={id} type="button" className="mt-1 block min-h-8 text-left underline-offset-2 hover:underline" onClick={() => selectNode(id, true)}>{nodeById.get(id)?.label ?? id}</button>
									)) : <p className="mt-1 text-muted">None</p>}
								</div>
								<div>
									<h4 className="flex items-center gap-1 font-medium"><ArrowDown size={14} aria-hidden /> Next</h4>
									{selNeighbours.down.length ? selNeighbours.down.map((id) => (
										<button key={id} type="button" className="mt-1 block min-h-8 text-left underline-offset-2 hover:underline" onClick={() => selectNode(id, true)}>{nodeById.get(id)?.label ?? id}</button>
									)) : <p className="mt-1 text-muted">None</p>}
								</div>
							</div>
						</div>
					) : (
						<p className="text-sm text-muted">Select a component on the map — or press ⌘K to search — to see its details and documentation here.</p>
					)}
					</div>
				</aside>
			</div>

			{/* Scrubber */}
			<div className="sticky bottom-0 z-30 flex min-h-16 items-center gap-1.5 border-t border-line bg-panel px-2 pb-[env(safe-area-inset-bottom)] sm:gap-2 sm:px-3" role="group" aria-label="Journey controls">
				<button type="button" aria-label="First step" className="inline-flex size-11 items-center justify-center rounded-md border border-line hover:border-ink disabled:opacity-40" disabled={stepIdx === 0} onClick={() => goStep(0)}><ChevronsLeft size={16} aria-hidden /></button>
				<button type="button" aria-label="Previous step" className="inline-flex size-11 items-center justify-center rounded-md border border-line hover:border-ink disabled:opacity-40" disabled={stepIdx === 0} onClick={() => goStep(stepIdx - 1)}><SkipBack size={16} aria-hidden /></button>
				<button type="button" aria-label={playing ? "Pause" : "Play"} className="inline-flex size-11 items-center justify-center rounded-md bg-trace text-white hover:opacity-90" onClick={() => { if (stepIdx >= journey.steps.length - 1) setStepIdx(0); setPlaying((p) => !p); }}>
					{playing ? <Pause size={16} aria-hidden /> : <Play size={16} aria-hidden />}
				</button>
				<button type="button" aria-label="Next step" className="inline-flex size-11 items-center justify-center rounded-md border border-line hover:border-ink disabled:opacity-40" disabled={stepIdx === journey.steps.length - 1} onClick={() => goStep(stepIdx + 1)}><SkipForward size={16} aria-hidden /></button>
				<button type="button" aria-label="Last step" className="inline-flex size-11 items-center justify-center rounded-md border border-line hover:border-ink disabled:opacity-40" disabled={stepIdx === journey.steps.length - 1} onClick={() => goStep(journey.steps.length - 1)}><ChevronsRight size={16} aria-hidden /></button>
				<label className="sr-only" htmlFor="step-slider">Journey step</label>
				<input
					id="step-slider"
					type="range"
					min={0}
					max={journey.steps.length - 1}
					value={stepIdx}
					onChange={(e) => goStep(Number(e.target.value))}
					className="min-w-0 flex-1 accent-[#a85b00]"
					aria-valuetext={`Step ${stepIdx + 1} of ${journey.steps.length}: ${step?.title ?? ""}`}
				/>
				<span className="tabular shrink-0 text-sm" aria-live="polite">{stepIdx + 1}/{journey.steps.length}</span>
				<label className="hidden shrink-0 items-center gap-1 text-sm sm:inline-flex">
					<span className="text-muted">Speed</span>
					<select aria-label="Playback speed" value={speed} onChange={(e) => setSpeed(Number(e.target.value))} className="min-h-11 rounded-md border border-line bg-paper px-1.5">
						<option value={1}>1×</option>
						<option value={1.5}>1.5×</option>
						<option value={2}>2×</option>
					</select>
				</label>
				<span className="hidden max-w-56 truncate text-sm text-muted md:block" aria-hidden>{step?.title}</span>
			</div>
		</div>
	);
}
