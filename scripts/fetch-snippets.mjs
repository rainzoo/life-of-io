#!/usr/bin/env node
/* global console, process, fetch, AbortSignal */
// Build-time snippet extraction from each node's frozen upstream link.
// Deterministic rule, verbatim text, no summarisation. Failures degrade to
// link-only (text: null), never invented text.
// Usage: node scripts/fetch-snippets.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const nodesPath = join(root, "content", "diagram", "nodes.json");
const outPath = join(root, "content", "diagram", "snippets.json");
const MAX_CHARS = 600;
const TIMEOUT_MS = 20000;
const CONCURRENCY = 4;

const sha256 = (s) => createHash("sha256").update(s).digest("hex");

function decodeEntities(s) {
	return s
		.replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
		.replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
		.replace(/&lt;/g, "<")
		.replace(/&gt;/g, ">")
		.replace(/&quot;/g, '"')
		.replace(/&apos;/g, "'")
		.replace(/&nbsp;/g, " ")
		.replace(/&amp;/g, "&");
}

function stripTags(html) {
	return decodeEntities(html.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

function extractTitle(html) {
	const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
	return m ? stripTags(m[1]).slice(0, 200) : null;
}

function paragraphsIn(html) {
	const paras = [];
	for (const m of html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)) {
		const text = stripTags(m[1]);
		if (text) paras.push(text);
	}
	return paras;
}

function truncate(text) {
	if (text.length <= MAX_CHARS) return text;
	const cut = text.lastIndexOf(" ", MAX_CHARS);
	return text.slice(0, cut > 0 ? cut : MAX_CHARS);
}

function isSubstantial(p) {
	return p.length >= 80 && p.split(/\s+/).length >= 10 && !p.includes("@") && !/^[\d.]+/.test(p);
}

function extractSnippet(html, anchor, label) {
	const cleaned = html
		.replace(/<script\b[\s\S]*?<\/script>/gi, " ")
		.replace(/<style\b[\s\S]*?<\/style>/gi, " ");
	if (anchor) {
		const idx = cleaned.search(new RegExp(`(?:id|name)=["']${anchor.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["']`, "i"));
		if (idx >= 0) {
			const window = cleaned.slice(idx, idx + 12000);
			const para = paragraphsIn(window).find(isSubstantial);
			// Anchored text must mention the anchor's subject, else degrade:
			// a wrong-section snippet is worse than link-only (plan §3).
			const tokens = anchor.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length >= 4 && !["what", "files", "are", "the"].includes(t));
			if (para && tokens.every((t) => para.toLowerCase().includes(t) || tokens.length === 0)) {
				return truncate(para);
			}
			if (para && tokens.length === 0) return truncate(para);
			return null;
		}
	}
	// First substantial paragraph after the first heading. Prefer a longer
	// definitional paragraph among the first few candidates over a short
	// header/footer line (author credits, version strings) that precedes it.
	const heading = cleaned.search(/<h[12]\b/i);
	const scope = heading >= 0 ? cleaned.slice(heading) : cleaned;
	const candidates = paragraphsIn(scope).filter(isSubstantial).slice(0, 5);
	if (!candidates.length) return null;
	// Prefer a paragraph that actually mentions the subject (label tokens)
	const labelTokens = (label || "")
		.toLowerCase()
		.replace(/^\/dev\//, "")
		.split(/[^a-z0-9]+/)
		.filter((t) => t.length >= 3);
	const mentioning = candidates.filter((p) => labelTokens.some((t) => p.toLowerCase().includes(t)));
	const pool = mentioning.length ? mentioning : candidates;
	const para = pool.find((p) => p.length >= 120) || pool[0];
	return truncate(para);
}

async function fetchOne(node) {
	const sourceUrl = node.href;
	const anchor = (() => {
		try {
			return new URL(sourceUrl).hash.replace(/^#/, "") || null;
		} catch {
			return null;
		}
	})();
	const base = {
		nodeId: node.id,
		sourceUrl,
		resolvedUrl: sourceUrl,
		anchor,
		fetchedAt: new Date().toISOString(),
		httpStatus: null,
		title: null,
		text: null,
		error: null,
		sha256: null,
	};
	try {
		const res = await fetch(sourceUrl, {
			headers: { "user-agent": "life-of-io-snippet-fetcher (build-time; links from Linux Storage Stack Diagram v6.18)" },
			redirect: "follow",
			signal: AbortSignal.timeout(TIMEOUT_MS),
		});
		base.httpStatus = res.status;
		base.resolvedUrl = res.url;
		if (!res.ok) {
			base.error = `http ${res.status}`;
			return base;
		}
		const html = await res.text();
		base.title = extractTitle(html);
		const text = extractSnippet(html, anchor, node.label);
		if (!text) {
			base.error = "no extractable paragraph";
			return base;
		}
		base.text = text;
		base.sha256 = sha256(text);
		return base;
	} catch (err) {
		base.error = String(err?.message || err).slice(0, 200);
		return base;
	}
}

async function main() {
	const { nodes } = JSON.parse(readFileSync(nodesPath, "utf8"));
	const linked = nodes.filter((n) => n.href);
	console.log(`fetching ${linked.length} unique node links (${new Set(linked.map((n) => n.href)).size} unique URLs)...`);
	const byUrl = new Map();
	const queue = [...new Set(linked.map((n) => n.href))];
	let cursor = 0;
	async function worker() {
		while (cursor < queue.length) {
			const url = queue[cursor++];
			const node = linked.find((n) => n.href === url);
			byUrl.set(url, await fetchOne(node));
		}
	}
	await Promise.all(Array.from({ length: CONCURRENCY }, worker));

	const snippets = linked
		.map((node) => {
			const fetched = byUrl.get(node.href);
			return { ...fetched, nodeId: node.id, sourceUrl: node.href };
		})
		.sort((a, b) => a.nodeId.localeCompare(b.nodeId));

	writeFileSync(outPath, JSON.stringify({ snippets }, null, 2) + "\n");
	const ok = snippets.filter((s) => s.text).length;
	console.log(`wrote ${snippets.length} snippets (${ok} with text, ${snippets.length - ok} link-only) -> content/diagram/snippets.json`);
	for (const s of snippets.filter((x) => !x.text)) {
		console.log(`  link-only ${s.nodeId} (${s.error})`);
	}
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
	await main();
}
