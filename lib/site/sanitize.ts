import sanitizeHtml from "sanitize-html";

/**
 * HTML sanitising for API-supplied rich text. Only an allowlist of tags and
 * attributes survives; scripts, styles, iframes, forms, event handlers and
 * javascript:/data: URLs are removed. Inline `style` is kept only when it has
 * no parentheses (so no url() or expression()).
 */

const SAFE_SCHEMES = ["http", "https", "mailto", "tel"];

const BLOCK_TAGS = [
  "p", "br", "hr", "h1", "h2", "h3", "h4", "h5", "h6",
  "strong", "b", "em", "i", "u", "s", "del", "ins", "mark", "small", "sub", "sup",
  "code", "pre", "kbd", "samp", "var", "blockquote", "q", "cite", "abbr", "dfn",
  "a", "ul", "ol", "li", "dl", "dt", "dd",
  "table", "thead", "tbody", "tfoot", "tr", "th", "td", "caption", "colgroup", "col",
  "div", "span", "section", "article", "aside", "header", "footer", "nav", "main",
  "figure", "figcaption", "img", "picture", "source", "details", "summary", "time",
  "svg", "path", "circle", "rect", "line", "polyline", "polygon", "g", "title",
];

const INLINE_TAGS = [
  "a", "strong", "b", "em", "i", "u", "s", "del", "ins", "mark", "small", "sub", "sup",
  "code", "kbd", "abbr", "br", "span", "time",
];

const GLOBAL_ATTRS = [
  "class", "id", "title", "lang", "dir", "role", "style", "hidden",
  "aria-*", "data-*",
];

const SVG_ATTRS = [
  "viewBox", "width", "height", "fill", "stroke", "stroke-width", "stroke-linecap",
  "stroke-linejoin", "stroke-dasharray", "stroke-opacity", "fill-opacity", "fill-rule",
  "clip-rule", "opacity", "xmlns", "d", "cx", "cy", "r", "rx", "ry", "x", "y", "x1",
  "y1", "x2", "y2", "points", "transform", "focusable",
];

const ATTRS: sanitizeHtml.IOptions["allowedAttributes"] = {
  "*": GLOBAL_ATTRS,
  a: ["href", "rel", "target", "name", "hreflang", "type", "download"],
  img: ["src", "srcset", "sizes", "alt", "width", "height", "loading", "decoding", "fetchpriority"],
  source: ["srcset", "sizes", "type", "media", "width", "height"],
  time: ["datetime"],
  th: ["colspan", "rowspan", "scope", "abbr"],
  td: ["colspan", "rowspan", "headers"],
  col: ["span"],
  colgroup: ["span"],
  ol: ["start", "reversed", "type"],
  li: ["value"],
  details: ["open"],
  blockquote: ["cite"],
  q: ["cite"],
  del: ["cite", "datetime"],
  ins: ["cite", "datetime"],
  abbr: ["title"],
  svg: SVG_ATTRS,
  path: SVG_ATTRS,
  circle: SVG_ATTRS,
  rect: SVG_ATTRS,
  line: SVG_ATTRS,
  polyline: SVG_ATTRS,
  polygon: SVG_ATTRS,
  g: SVG_ATTRS,
};

/** `prop: value` pairs with no parentheses, braces or angle brackets. */
const SAFE_STYLE_VALUE = /^[^(){}<>\\]*$/;

function filterStyle(style: string): string | null {
  const kept = style
    .split(";")
    .map((decl) => decl.trim())
    .filter(Boolean)
    .filter((decl) => {
      const idx = decl.indexOf(":");
      if (idx <= 0) return false;
      const prop = decl.slice(0, idx).trim().toLowerCase();
      const value = decl.slice(idx + 1).trim();
      return /^-?[a-z][a-z-]*$/.test(prop) && SAFE_STYLE_VALUE.test(value) && !/behavior|binding/i.test(prop);
    });
  return kept.length ? kept.join("; ") : null;
}

function withSafeStyle(attribs: sanitizeHtml.Attributes): sanitizeHtml.Attributes {
  if (attribs.style === undefined) return { ...attribs };
  const out = { ...attribs };
  const style = filterStyle(out.style);
  if (style === null) delete out.style;
  else out.style = style;
  return out;
}

function baseOptions(allowedTags: string[]): sanitizeHtml.IOptions {
  return {
    allowedTags,
    allowedAttributes: ATTRS,
    allowedSchemes: SAFE_SCHEMES,
    allowedSchemesByTag: { img: ["https"], source: ["https"] },
    allowedSchemesAppliedToAttributes: ["href", "src", "cite", "srcset"],
    allowProtocolRelative: false,
    disallowedTagsMode: "discard",
    // Keep style values as written; filterStyle() already removed anything unsafe.
    parseStyleAttributes: false,
    // Keep SVG attribute case (viewBox) and leave entities as written.
    parser: { lowerCaseAttributeNames: false, lowerCaseTags: true },
    transformTags: {
      a: (tagName, attribs) => {
        const out = withSafeStyle(attribs);
        if (out.target === "_blank") {
          const rel = new Set((out.rel ?? "").split(/\s+/).filter(Boolean));
          rel.add("noopener");
          out.rel = [...rel].join(" ");
        }
        return { tagName, attribs: out };
      },
      "*": (tagName, attribs) => ({ tagName, attribs: withSafeStyle(attribs) }),
    },
    exclusiveFilter: (frame) =>
      frame.tag === "img" && (!frame.attribs.src || !/^(https:\/\/|\/(?!\/))/.test(frame.attribs.src)),
  };
}

const RICH = baseOptions(BLOCK_TAGS);
const INLINE = baseOptions(INLINE_TAGS);

/** Sanitise block-level rich text (sections, prose, tables, figures). */
export function sanitizeRichHtml(html: string): string {
  // Not trimmed: whitespace between blocks is part of the page's text flow.
  return sanitizeHtml(html, RICH);
}

/** Sanitise a short inline fragment (a caption, a card's text, a table cell). */
export function sanitizeInlineHtml(html: string): string {
  return sanitizeHtml(html, INLINE);
}

const STRIP_ALL: sanitizeHtml.IOptions = { allowedTags: [], allowedAttributes: {} };

/** Plain text with every tag removed (entities kept as text). */
export function stripTags(html: string): string {
  return sanitizeHtml(html, STRIP_ALL);
}

// ── Markdown ───────────────────────────────────────────────────────────────

const MARKDOWN_SCHEMES = new Set(["http", "https", "mailto", "tel"]);
const NAMED_ENTITIES: Record<string, string> = { colon: ":", tab: "\t", newline: "\n", amp: "&", sol: "/", lpar: "(", rpar: ")" };

function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);?/gi, (m, e: string) => {
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : "";
    }
    return NAMED_ENTITIES[e.toLowerCase()] ?? m;
  });
}

/** True when a link target uses a scheme other than http(s), mailto or tel. */
function unsafeTarget(dest: string): boolean {
  // Browsers ignore whitespace and control characters inside a scheme.
  const v = decodeEntities(dest.replace(/^<|>$/g, "")).replace(/[\u0000- \u007f]/g, "");
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(v)?.[1];
  return scheme !== undefined && !MARKDOWN_SCHEMES.has(scheme.toLowerCase());
}

/** Markdown without fenced code blocks and inline code spans. */
function proseOnly(md: string): string {
  const out: string[] = [];
  let fence: { ch: string; len: number } | null = null;
  for (const line of md.split(/\r\n?|\n/)) {
    const m = /^ {0,3}(`{3,}|~{3,})/.exec(line);
    if (fence) {
      if (m && m[1][0] === fence.ch && m[1].length >= fence.len && /^ {0,3}[`~]+\s*$/.test(line)) fence = null;
      continue;
    }
    if (m) {
      fence = { ch: m[1][0], len: m[1].length };
      continue;
    }
    out.push(line);
  }
  return out.join("\n").replace(/(`+)[\s\S]*?\1/g, "");
}

/**
 * Markdown is rendered by the site build as-is, so it may not carry raw HTML
 * (use a richText block for HTML, which is sanitised) or links with unsafe
 * schemes (javascript:, data:, …). Code blocks and inline code are exempt.
 * Returns the problems found; empty means the markdown is fine.
 */
export function markdownProblems(md: string): string[] {
  const prose = proseOnly(md);
  const problems: string[] = [];
  const tag = /<\/?([A-Za-z][A-Za-z0-9-]*)(?:\s[^<>]*)?\/?>/.exec(prose);
  if (tag) {
    problems.push(`raw HTML (<${tag[1]}>) isn't allowed in markdown; use a richText block, or put it in \`code\``);
  }
  const targets = [
    ...[...prose.matchAll(/\]\(\s*(<[^>]*>|[^\s)]+)/g)].map((m) => m[1]),
    ...[...prose.matchAll(/^ {0,3}\[[^\]]+\]:\s*(<[^>]*>|\S+)/gm)].map((m) => m[1]),
    ...[...prose.matchAll(/<([a-z][a-z0-9+.-]{1,31}:[^\s<>]*)>/gi)].map((m) => m[1]),
  ];
  const bad = targets.find(unsafeTarget);
  if (bad) problems.push(`link target "${bad.slice(0, 60)}" isn't allowed; use a relative path or an http(s), mailto: or tel: URL`);
  return problems;
}
