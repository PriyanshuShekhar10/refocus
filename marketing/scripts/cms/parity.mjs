#!/usr/bin/env node
/**
 * Compares two builds of the site and reports every difference a visitor or
 * a crawler could notice:
 *
 *   node scripts/cms/parity.mjs <baseline dist> <new dist> [--max 5]
 *
 * HTML is compared as a document tree (tags, attributes, text, inline
 * scripts/styles, JSON-LD as data). Ignored: hashed asset names under
 * /_astro/, island uids, HTML comments and whitespace amounts (runs of
 * whitespace count as one space). sitemap.xml ignores lastmod values that
 * are the build time; _redirects compares the set of rules.
 * Exit code 1 if anything differs.
 */
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { parse } from "parse5";

const [A, B] = process.argv.slice(2).filter((x) => !x.startsWith("--"));
const MAX = Number(process.argv[process.argv.indexOf("--max") + 1]) || 5;
if (!A || !B) {
  console.error("usage: parity.mjs <baseline dist> <new dist>");
  process.exit(2);
}

async function walk(dir, rel = "") {
  const out = [];
  for (const e of await readdir(path.join(dir, rel), { withFileTypes: true })) {
    const r = path.join(rel, e.name);
    if (e.isDirectory()) {
      if (r !== "_astro") out.push(...(await walk(dir, r)));
    } else out.push(r);
  }
  return out;
}

const ASTRO = /\/_astro\/[^"'\s,)}\]]+/g;
const norm = (s) => s.replace(ASTRO, "/_astro/*");

// Stylesheets are compared by content: /_astro/x.css → css#<hash of its file>.
const cssHash = new Map();
async function hashCss(root) {
  const dir = path.join(root, "_astro");
  for (const f of await readdir(dir)) {
    if (f.endsWith(".css")) {
      cssHash.set(`${root}|/_astro/${f}`, createHash("sha1").update(await readFile(path.join(dir, f))).digest("hex").slice(0, 10));
    }
  }
}
let currentRoot = "";
const cssRef = (href) => (cssHash.has(`${currentRoot}|${href}`) ? `css#${cssHash.get(`${currentRoot}|${href}`)}` : norm(href));
const ws = (s) => s.replace(/\s+/g, " ");

/** Flattens a parsed document into comparable lines. */
function lines(node, out = [], depth = 0, inRaw = null) {
  const pad = "  ".repeat(depth);
  const children = (node.content ?? node).childNodes ?? [];
  let textBuf = "";
  const flush = () => {
    if (textBuf) {
      const t = ws(textBuf);
      if (t !== " " || out.length) out.push(`${pad}"${t}"`);
      textBuf = "";
    }
  };
  for (const c of children) {
    if (c.nodeName === "#comment") continue;
    if (c.nodeName === "#text") {
      textBuf += c.value;
      continue;
    }
    if (c.nodeName === "#documentType") continue;
    flush();
    const tag = c.tagName;
    let attrs = (c.attrs ?? [])
      .filter((a) => !(tag === "astro-island" && (a.name === "uid" || a.name === "component-url" || a.name === "renderer-url" || a.name === "before-hydration-url")))
      .map((a) => `${a.name}=${JSON.stringify(tag === "link" && a.name === "href" && a.value.endsWith(".css") ? cssRef(a.value) : norm(ws(a.value)))}`)
      .sort();
    out.push(`${pad}<${tag}${attrs.length ? " " + attrs.join(" ") : ""}>`);
    if (tag === "script" || tag === "style") {
      const raw = (c.childNodes ?? []).map((x) => x.value ?? "").join("");
      const type = c.attrs?.find((a) => a.name === "type")?.value;
      let body;
      if (type === "application/ld+json") {
        try {
          body = JSON.stringify(JSON.parse(raw));
        } catch {
          body = raw;
        }
      } else body = norm(ws(raw)).trim();
      if (body) out.push(`${pad}  ${tag === "style" ? "css" : "js"}:${body.length > 400 ? createHash("sha1").update(body).digest("hex") + ` (${body.length} chars)` : body}`);
    } else {
      lines(c, out, depth + 1);
    }
  }
  flush();
  return out;
}

function firstDiff(a, b) {
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return i;
  return -1;
}

function sitemapEntries(xml) {
  const today = new Date().toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  const map = new Map();
  for (const m of xml.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
    const loc = m[1].match(/<loc>(.*?)<\/loc>/)[1];
    let body = m[1].replace(/<lastmod>(.*?)<\/lastmod>/, (all, v) =>
      v.startsWith(today) || v.startsWith(yesterday) ? "<lastmod>BUILD</lastmod>" : all,
    );
    map.set(loc, ws(body).trim());
  }
  return map;
}

await hashCss(A);
await hashCss(B);
const filesA = new Set(await walk(A));
const filesB = new Set(await walk(B));
let problems = 0;
const report = (msg) => {
  problems++;
  console.log(msg);
};

for (const f of filesA) if (!filesB.has(f)) report(`MISSING in new build: ${f}`);
// Static assets the CMS adds (loaded only by pages that use new block types).
const ALLOWED_EXTRA = new Set(["cms-blocks.css"]);
for (const f of filesB) if (!filesA.has(f) && !ALLOWED_EXTRA.has(f)) report(`EXTRA in new build: ${f}`);

let same = 0;
const htmlDiffs = [];
for (const f of [...filesA].filter((x) => filesB.has(x)).sort()) {
  const [a, b] = await Promise.all([readFile(path.join(A, f)), readFile(path.join(B, f))]);
  if (a.equals(b)) {
    same++;
    continue;
  }
  if (f.endsWith(".html")) {
    currentRoot = A;
    const la = lines(parse(a.toString("utf8")));
    currentRoot = B;
    const lb = lines(parse(b.toString("utf8")));
    const i = firstDiff(la, lb);
    if (i === -1) {
      same++;
      continue;
    }
    htmlDiffs.push({ f, i, la, lb });
  } else if (f === "sitemap.xml") {
    const ea = sitemapEntries(a.toString("utf8"));
    const eb = sitemapEntries(b.toString("utf8"));
    let bad = 0;
    for (const [loc, v] of ea) if (eb.get(loc) !== v) bad++ || report(`sitemap.xml: ${loc}\n  old: ${v}\n  new: ${eb.get(loc) ?? "(missing)"}`);
    for (const loc of eb.keys()) if (!ea.has(loc)) report(`sitemap.xml: extra ${loc}`);
    if (!bad) same++;
  } else if (f === "_redirects") {
    const rules = (s) => new Set(s.toString("utf8").split("\n").map((l) => ws(l).trim()).filter((l) => l && !l.startsWith("#")));
    const ra = rules(a);
    const rb = rules(b);
    const missing = [...ra].filter((x) => !rb.has(x));
    const extra = [...rb].filter((x) => !ra.has(x));
    if (missing.length || extra.length) report(`_redirects: missing ${JSON.stringify(missing)} extra ${JSON.stringify(extra)}`);
    else same++;
  } else {
    report(`DIFFERENT: ${f} (${a.length} → ${b.length} bytes)`);
  }
}

for (const d of htmlDiffs.slice(0, MAX)) {
  report(`\n── ${d.f} (line ${d.i})`);
  for (let k = Math.max(0, d.i - 3); k < d.i + 4; k++) {
    if (d.la[k] === d.lb[k]) console.log(`    ${(d.la[k] ?? "").slice(0, 300)}`);
    else {
      console.log(`  - ${(d.la[k] ?? "(end)").slice(0, 300)}`);
      console.log(`  + ${(d.lb[k] ?? "(end)").slice(0, 300)}`);
    }
  }
}
if (htmlDiffs.length > MAX) {
  problems += htmlDiffs.length - MAX;
  console.log(`\n…and ${htmlDiffs.length - MAX} more HTML files differ:`);
  console.log(htmlDiffs.slice(MAX).map((d) => `  ${d.f}`).join("\n"));
}

console.log(`\n${same} of ${filesA.size} files equivalent; ${problems} problem(s).`);
process.exit(problems ? 1 : 0);
