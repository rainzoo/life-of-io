#!/usr/bin/env node
/* global console, process */
// Extracts the frozen diagram graph (sources/nodes/edges) from the vendored
// .drawio. Deterministic, dependency-free. See docs/storage-stack-diagram-plan.md §2/§6.
// Usage: node scripts/extract-diagram.mjs [--check]
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
export const DIAGRAM_DIR = join(root, "content", "diagram");
const SOURCE_DIR = join(DIAGRAM_DIR, "source");
const DRAWIO = join(SOURCE_DIR, "linux-storage-stack-v6.18.drawio");
const SVG = join(SOURCE_DIR, "linux-storage-stack-v6.18.svg");

const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

function decodeEntities(s) {
	return s
		.replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
		.replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
		.replace(/&lt;/g, "<")
		.replace(/&gt;/g, ">")
		.replace(/&quot;/g, '"')
		.replace(/&apos;/g, "'")
		.replace(/&amp;/g, "&")
		.replace(/&nbsp;/g, " ");
}

function cleanLabel(raw) {
	if (!raw) return "";
	return decodeEntities(raw)
		.replace(/<[^>]*>/g, " ")
		.replace(/\s+/g, " ")
		.trim();
}

function parseAttrs(s) {
	const out = {};
	for (const m of s.matchAll(/([A-Za-z_:][\w:.-]*)\s*=\s*"([^"]*)"/g)) {
		out[m[1]] = decodeEntities(m[2]);
	}
	return out;
}

// Tag-level extraction (drawio attributes never contain a literal ">").
function extractCells(text) {
	const cells = [];
	// UserObject blocks first (they wrap an mxCell)
	const uoRe = /<UserObject\b((?:[^>"']|"[^"]*")*)>([\s\S]*?)<\/UserObject>/g;
	let m;
	const uoRanges = [];
	while ((m = uoRe.exec(text)) !== null) {
		const attrs = parseAttrs(m[1]);
		const cellMatch = m[2].match(/<mxCell\b((?:[^>"']|"[^"]*")*)>([\s\S]*?)<\/mxCell>/);
		const cellAttrs = cellMatch ? parseAttrs(cellMatch[1]) : {};
		const inner = cellMatch ? cellMatch[2] : "";
		cells.push({
			...cellAttrs,
			id: cellAttrs.id || attrs.id || null,
			_userObject: attrs,
			_geometry: parseGeometry(inner),
			_points: parsePoints(inner),
		});
		uoRanges.push([m.index, m.index + m[0].length]);
	}
	const inUO = (idx) => uoRanges.some(([a, b]) => idx >= a && idx < b);
	const cellRe = /<mxCell\b((?:[^>"']|"[^"]*")*?)\/>|<mxCell\b((?:[^>"']|"[^"]*")*)>([\s\S]*?)<\/mxCell>/g;
	while ((m = cellRe.exec(text)) !== null) {
		if (inUO(m.index)) continue;
		const attrs = parseAttrs(m[1] || m[2] || "");
		const inner = m[3] || "";
		cells.push({ ...attrs, _userObject: null, _geometry: parseGeometry(inner), _points: parsePoints(inner) });
	}
	return cells;
}

function parseGeometry(inner) {
	const g = inner.match(/<mxGeometry\b((?:[^>"']|"[^"]*")*)/);
	if (!g) return null;
	const a = parseAttrs(g[1]);
	const num = (v) => (v === undefined ? null : Number(v));
	return { x: num(a.x), y: num(a.y), width: num(a.width), height: num(a.height), relative: a.relative === "1" };
}

function parsePoints(inner) {
	const pts = [];
	for (const m of inner.matchAll(/<mxPoint\b((?:[^>"']|"[^"]*")*)/g)) {
		const a = parseAttrs(m[1]);
		pts.push({ x: Number(a.x ?? 0), y: Number(a.y ?? 0) });
	}
	return pts;
}

function slugify(label) {
	return label
		.toLowerCase()
		.replace(/&/g, " and ")
		.replace(/\*/g, "")
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.replace(/-{2,}/g, "-");
}

export function extractDiagram() {
	const drawioBuf = readFileSync(DRAWIO);
	const svgBuf = readFileSync(SVG);
	const text = drawioBuf.toString("utf8");
	const cells = extractCells(text);

	const uoRe = /<UserObject\b((?:[^>"']|"[^"]*")*)/g;
	const userObjects = [...text.matchAll(uoRe)].map((mm) => parseAttrs(mm[1]));

	// inventory (matches plan §1 counting method: mxCell @value labels)
	const mxCellValues = [...text.matchAll(/<mxCell\b(?:[^>"']|"[^"]*")*?\bvalue="([^"]*)"/g)].map((mm) => cleanLabel(mm[1]));
	const uniqueLabelsRaw = new Set(mxCellValues.filter(Boolean)).size;
	const vertexCells = cells.filter((c) => c.vertex === "1");
	const edgeCells = cells.filter((c) => c.edge === "1");
	const isEdgeLabel = (c) => (c.style || "").includes("edgeLabel");

	// title/attribution UserObject: huge label containing the diagram credits
	const isAttribution = (uo) => (uo.link || "").includes("thomas-krenn");
	const attributionUO = userObjects.find(isAttribution) || null;

	// --- concept nodes: merge labelled vertex cells by slug ---
	const bySlug = new Map();
	const cellToSlug = new Map();
	let skippedEdgeLabels = 0;
	let skippedEllipsis = 0;
	const sorted = [...vertexCells].sort((a, b) => {
		const ga = a._geometry || {}, gb = b._geometry || {};
		return (ga.y ?? 1e9) - (gb.y ?? 1e9) || (ga.x ?? 1e9) - (gb.x ?? 1e9);
	});
	for (const c of sorted) {
		const label = cleanLabel(c.value || (c._userObject ? c._userObject.label : ""));
		if (!label) continue;
		if (isEdgeLabel(c)) { skippedEdgeLabels++; continue; }
		if (label === "...") { skippedEllipsis++; continue; }
		if (c._userObject && isAttribution(c._userObject)) continue;
		// Document title heading cell (plain mxCell, top of poster) is not a node
		if (label.startsWith("The Linux Storage Stack Diagram (Linux Kernel")) continue;
		const slug = slugify(label);
		if (!slug) { skippedEllipsis++; continue; }
		const id = `stack:${slug}`;
		if (c.id) cellToSlug.set(c.id, slug);
		if (!bySlug.has(slug)) {
			bySlug.set(slug, {
				id,
				slug,
				label,
				labelsSeen: [],
				hrefs: [],
				occurrences: [],
				containers: [],
				portal: false,
				targetSource: null,
			});
		}
		const node = bySlug.get(slug);
		if (!node.labelsSeen.includes(label)) node.labelsSeen.push(label);
		const link = c._userObject?.link;
		if (link && !node.hrefs.includes(link)) node.hrefs.push(link);
		const g = c._geometry || {};
		node.occurrences.push({
			cellId: c.id || null,
			x: g.x, y: g.y, width: g.width, height: g.height,
			parent: c.parent || null,
			viaUserObject: Boolean(c._userObject),
		});
	}

	// containers: labelled cells geometrically containing an occurrence
	const containerCells = sorted.filter((c) => {
		const l = cleanLabel(c.value || (c._userObject ? c._userObject.label : ""));
		return l && l !== "..." && !isEdgeLabel(c) && c._geometry?.width && c._geometry?.height;
	});
	for (const node of bySlug.values()) {
		const found = new Set();
		for (const occ of node.occurrences) {
			if (occ.x == null || occ.width == null) continue;
			for (const cc of containerCells) {
				const cl = cleanLabel(cc.value || (cc._userObject ? cc._userObject.label : ""));
				const cslug = slugify(cl);
				if (!cslug || cslug === node.slug) continue;
				const g = cc._geometry;
				const tol = 2;
				if (occ.x >= g.x - tol && occ.y >= g.y - tol &&
					occ.x + (occ.width || 0) <= g.x + g.width + tol &&
					occ.y + (occ.height || 0) <= g.y + g.height + tol &&
					g.width * g.height > (occ.width || 0) * (occ.height || 0)) {
					found.add(cslug);
				}
			}
		}
		node.containers = [...found].sort();
		// portal: any occurrence in the Physical Devices band (y >= 1460 in v6.18),
		// except the band container itself
		node.portal = node.slug !== "physical-devices" && node.occurrences.some((o) => (o.y ?? -1) >= 1460);
		node.href = node.hrefs[0] || null;
	}

	const nodes = [...bySlug.values()].sort((a, b) => a.id.localeCompare(b.id));

	// --- edges ---
	const edgeMap = new Map();
	let droppedNoEndpoints = 0;
	let droppedUnlabelled = 0;
	for (const e of edgeCells) {
		if (!e.source || !e.target) { droppedNoEndpoints++; continue; }
		const from = cellToSlug.get(e.source);
		const to = cellToSlug.get(e.target);
		if (!from || !to) { droppedUnlabelled++; continue; }
		const type = (e.style || "").includes("dashed=1") ? "bypass" : "flows-to";
		const key = `${from}|${to}|${type}`;
		if (!edgeMap.has(key)) {
			edgeMap.set(key, {
				from: `stack:${from}`,
				to: `stack:${to}`,
				type,
				count: 0,
				points: e._points || [],
			});
		}
		edgeMap.get(key).count++;
	}
	// derived containment edges (container -> node)
	let derivedContains = 0;
	for (const node of nodes) {
		for (const cslug of node.containers) {
			const key = `${cslug}|${node.slug}|contains`;
			if (!edgeMap.has(key)) {
				edgeMap.set(key, { from: `stack:${cslug}`, to: node.id, type: "contains", count: 0, points: [], derived: true });
				derivedContains++;
			}
		}
	}
	const edges = [...edgeMap.values()].sort((a, b) =>
		`${a.from}|${a.to}|${a.type}`.localeCompare(`${b.from}|${b.to}|${b.type}`));

	const linkedUOs = userObjects.filter((u) => u.link);
	const sources = {
		sources: [
			{
				id: "stack",
				version: "6.18",
				released: "2026-01-22",
				designer: "Werner Fischer et al.",
				license: "CC-BY-SA 4.0",
				licenseUrl: "http://creativecommons.org/licenses/by-sa/4.0/",
				upstream: "https://www.thomas-krenn.com/en/wiki/Linux_Storage_Stack_Diagram",
				files: {
					drawio: {
						path: "content/diagram/source/linux-storage-stack-v6.18.drawio",
						bytes: drawioBuf.length,
						sha256: sha256(drawioBuf),
					},
					svg: {
						path: "content/diagram/source/linux-storage-stack-v6.18.svg",
						bytes: svgBuf.length,
						sha256: sha256(svgBuf),
					},
				},
				attribution: attributionUO
					? { label: cleanLabel(attributionUO.label), link: attributionUO.link }
					: null,
				inventory: {
					mxCells: cells.length,
					vertexCells: vertexCells.length,
					edgeCells: edgeCells.length,
					userObjects: userObjects.length,
					linkedUserObjects: linkedUOs.length,
					uniqueUrls: new Set(linkedUOs.map((u) => u.link)).size,
					rawMxCellValueMatches: mxCellValues.length,
					uniqueLabelsRaw: uniqueLabelsRaw,
					conceptNodes: nodes.length,
					extractedEdges: edges.filter((e) => !e.derived).length,
					derivedContainsEdges: derivedContains,
					droppedEdges: { noEndpoints: droppedNoEndpoints, unlabelledEndpoint: droppedUnlabelled },
					skipped: { edgeLabelCells: skippedEdgeLabels, ellipsisCells: skippedEllipsis },
				},
			},
		],
	};

	return {
		sourcesText: JSON.stringify(sources, null, 2) + "\n",
		nodesText: JSON.stringify({ nodes }, null, 2) + "\n",
		edgesText: JSON.stringify({ edges }, null, 2) + "\n",
		sources, nodes, edges,
	};
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
	const check = process.argv.includes("--check");
	const out = extractDiagram();
	const files = {
		"sources.json": out.sourcesText,
		"nodes.json": out.nodesText,
		"edges.json": out.edgesText,
	};
	let failed = false;
	for (const [name, content] of Object.entries(files)) {
		const path = join(DIAGRAM_DIR, name);
		if (check) {
			const current = existsSync(path) ? readFileSync(path, "utf8") : null;
			if (current !== content) {
				console.error(`diagram drift: ${name} does not match regenerated extraction (run: npm run diagram:extract)`);
				failed = true;
			}
		} else {
			writeFileSync(path, content);
		}
	}
	if (failed) process.exit(1);
	const inv = out.sources.sources[0].inventory;
	console.log(
		check
			? `diagram:check ok — ${inv.conceptNodes} nodes, ${inv.extractedEdges} extracted edges (${inv.derivedContainsEdges} derived contains), ${inv.linkedUserObjects} linked objects`
			: `extracted ${inv.conceptNodes} nodes, ${inv.extractedEdges} edges -> content/diagram/{sources,nodes,edges}.json`,
	);
}
