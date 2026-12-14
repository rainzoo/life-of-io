#!/usr/bin/env node
/* global URL, console, process */
// Validates frozen diagram content + journeys without bundling the app.
// Usage: npm run content:check   (diagram plan §2; old step model retired in Phase 1)
import { readFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { extractDiagram } from "./extract-diagram.mjs";

const root = new URL("..", import.meta.url).pathname;
const contentDir = join(root, "content");
const errors = [];

// Diagram freeze (Phase 0): vendored sources, frozen graph, snippets.
// Regeneration must reproduce committed JSON byte-for-byte, source hashes
// must match, inventory must match the verified v6.18 counts (plan §1).
{
	const diagramDir = join(contentDir, "diagram");
	const loadJson = (name) => {
		const p = join(diagramDir, name);
		if (!existsSync(p)) { errors.push(`content/diagram/${name} missing`); return null; }
		try { return JSON.parse(readFileSync(p, "utf8")); }
		catch { errors.push(`content/diagram/${name}: invalid JSON`); return null; }
	};
	const sources = loadJson("sources.json");
	const nodesDoc = loadJson("nodes.json");
	const edgesDoc = loadJson("edges.json");
	const snippetsDoc = loadJson("snippets.json");
	if (sources && nodesDoc && edgesDoc) {
		const src = sources.sources?.[0];
		const EXPECTED = { mxCells: 360, edgeCells: 128, userObjects: 78, linkedUserObjects: 77, uniqueUrls: 74, uniqueLabelsRaw: 134 };
		for (const [k, v] of Object.entries(EXPECTED)) {
			if (src?.inventory?.[k] !== v) errors.push(`diagram inventory ${k}: expected ${v}, got ${src?.inventory?.[k]}`);
		}
		for (const kind of ["drawio", "svg"]) {
			const f = src?.files?.[kind];
			const p = f ? join(root, f.path) : null;
			if (!p || !existsSync(p)) { errors.push(`diagram source ${kind} missing`); continue; }
			const hash = createHash("sha256").update(readFileSync(p)).digest("hex");
			if (hash !== f.sha256) errors.push(`diagram source ${kind} sha256 mismatch`);
		}
		// regeneration equality (graph freeze)
		try {
			const regen = extractDiagram();
			const pairs = [["sources.json", regen.sourcesText], ["nodes.json", regen.nodesText], ["edges.json", regen.edgesText]];
			for (const [name, expectedText] of pairs) {
				const actual = readFileSync(join(diagramDir, name), "utf8");
				if (actual !== expectedText) errors.push(`content/diagram/${name} drifted from source (run npm run diagram:extract)`);
			}
		} catch (e) {
			errors.push(`diagram extraction failed: ${e.message}`);
		}
		// node integrity
		const nodeIds = new Set();
		for (const n of nodesDoc.nodes || []) {
			if (!n.id?.startsWith("stack:")) errors.push(`node ${n.id}: id must be namespaced stack:<slug>`);
			if (nodeIds.has(n.id)) errors.push(`duplicate node id ${n.id}`);
			nodeIds.add(n.id);
			if (n.href !== (n.hrefs?.[0] ?? null)) errors.push(`node ${n.id}: href != hrefs[0]`);
			if (!n.occurrences?.length) errors.push(`node ${n.id}: no occurrences`);
		}
		const EDGE_TYPES = new Set(["flows-to", "contains", "portal", "bypass"]);
		for (const e of edgesDoc.edges || []) {
			if (!nodeIds.has(e.from) || !nodeIds.has(e.to)) errors.push(`edge ${e.from} -> ${e.to}: unknown endpoint`);
			if (!EDGE_TYPES.has(e.type)) errors.push(`edge ${e.from} -> ${e.to}: unknown type ${e.type}`);
		}
		// snippets: one per hreffed node, hash + budget integrity
		if (snippetsDoc) {
			const byId = new Map((nodesDoc.nodes || []).map((n) => [n.id, n]));
			const seen = new Set();
			for (const s of snippetsDoc.snippets || []) {
				const node = byId.get(s.nodeId);
				if (!node) { errors.push(`snippet ${s.nodeId}: unknown node`); continue; }
				if (seen.has(s.nodeId)) errors.push(`snippet ${s.nodeId}: duplicate`);
				seen.add(s.nodeId);
				if (s.sourceUrl !== node.href) errors.push(`snippet ${s.nodeId}: sourceUrl != node href`);
				if (s.text) {
					if (s.text.length > 600) errors.push(`snippet ${s.nodeId}: text exceeds 600 chars`);
					if (s.text.length < 80) errors.push(`snippet ${s.nodeId}: text too short (${s.text.length}) — degrade to link-only instead`);
					if (createHash("sha256").update(s.text).digest("hex") !== s.sha256) errors.push(`snippet ${s.nodeId}: sha256 mismatch`);
					if (s.httpStatus !== 200) errors.push(`snippet ${s.nodeId}: text present but httpStatus ${s.httpStatus}`);
				} else if (!s.error) {
					errors.push(`snippet ${s.nodeId}: neither text nor error`);
				}
			}
			for (const n of nodesDoc.nodes || []) {
				if (n.href && !seen.has(n.id)) errors.push(`snippet missing for ${n.id}`);
			}
		}
	}
}


// Journeys: every step resolves to frozen nodes; EXTENSION flagged in data.
{
	const p = join(contentDir, "journeys.json");
	if (!existsSync(p)) errors.push("content/journeys.json missing");
	else {
		const doc = JSON.parse(readFileSync(p, "utf8"));
		const nodeIds = new Set((JSON.parse(readFileSync(join(contentDir, "diagram", "nodes.json"), "utf8")).nodes || []).map((n) => n.id));
		const ids = new Set();
		for (const j of doc.journeys || []) {
			if (ids.has(j.id)) errors.push(`duplicate journey ${j.id}`);
			ids.add(j.id);
			if (!j.steps?.length) errors.push(`journey ${j.id}: no steps`);
			for (const s of j.steps || []) {
				if (!s.title || !s.text) errors.push(`journey ${j.id}: step missing title/text`);
				for (const nid of s.nodeIds || []) {
					if (!nodeIds.has(nid)) errors.push(`journey ${j.id} step "${s.title}": unknown node ${nid}`);
				}
				if (!s.nodeIds?.length) errors.push(`journey ${j.id} step "${s.title}": no nodeIds`);
			}
		}
		for (const required of ["write", "read", "touch", "mmap", "direct"]) {
			if (!ids.has(required)) errors.push(`missing journey ${required}`);
		}
	}
}

if (errors.length > 0) {
	console.error("content:check failed:");
	for (const e of errors) console.error(`  - ${e}`);
	process.exit(1);
}
console.log("content:check ok — diagram freeze + journeys valid");
