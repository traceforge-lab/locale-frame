// Translation catalogs: flattening, placeholders, pseudo-localization, linting, and key lookup.
import { readFile } from "node:fs/promises";

// {name}, {{name}}, ${name}, %s, %1$s, %d, :name and HTML tags are kept verbatim.
const PLACEHOLDER = /\{\{\s*[\w.]+\s*\}\}|\$\{[\w.]+\}|\{[\w.]+(?:,[^{}]*(?:\{[^{}]*\}[^{}]*)*)?\}|%(?:\d+\$)?[sdif@]|<\/?[a-zA-Z][^>]*>/g;

export async function readCatalog(path) {
  const data = JSON.parse(await readFile(path, "utf8"));
  return flatten(data);
}

export function flatten(value, prefix = "", out = {}) {
  if (typeof value === "string") {
    out[prefix] = value;
  } else if (value && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) flatten(child, prefix ? `${prefix}.${key}` : key, out);
  }
  return out;
}

export function unflatten(flat) {
  const out = {};
  for (const [path, value] of Object.entries(flat)) {
    const parts = path.split(".");
    let node = out;
    parts.slice(0, -1).forEach((part) => (node = node[part] ??= {}));
    node[parts.at(-1)] = value;
  }
  return out;
}

export function placeholders(text) {
  return (text.match(PLACEHOLDER) ?? []).map((token) => token.replace(/\s+/g, "")).sort();
}

const ACCENTS = {
  a: "á", b: "ƀ", c: "ç", d: "ð", e: "é", f: "ƒ", g: "ĝ", h: "ĥ", i: "í", j: "ĵ", k: "ķ", l: "ľ", m: "ɱ",
  n: "ñ", o: "ó", p: "þ", q: "ǫ", r: "ŕ", s: "š", t: "ţ", u: "ú", v: "ṽ", w: "ŵ", x: "ẋ", y: "ý", z: "ž",
  A: "Á", B: "Ɓ", C: "Ç", D: "Ð", E: "É", F: "Ƒ", G: "Ĝ", H: "Ĥ", I: "Í", J: "Ĵ", K: "Ķ", L: "Ľ", M: "Ṁ",
  N: "Ñ", O: "Ó", P: "Þ", Q: "Ǫ", R: "Ŕ", S: "Š", T: "Ţ", U: "Ú", V: "Ṽ", W: "Ŵ", X: "Ẋ", Y: "Ý", Z: "Ž",
};
const FILLER = "·ļõŕéɱ ïþšũɱ ðõļõŕ šíţ áɱéţ";

// Accent letters, pad the text by `expand` (0.4 = 40% longer), and bracket it so clipping is visible.
export function pseudo(text, expand = 0.4) {
  const parts = text.split(PLACEHOLDER);
  const tokens = text.match(PLACEHOLDER) ?? [];
  let visible = 0;
  const body = parts
    .map((part, index) => {
      visible += part.length;
      const accented = [...part].map((char) => ACCENTS[char] ?? char).join("");
      return accented + (tokens[index] ?? "");
    })
    .join("");
  const extra = Math.max(1, Math.round(visible * expand));
  let padding = "";
  while (padding.length < extra) padding += FILLER;
  return `⟦${body}${padding.slice(0, extra)}⟧`;
}

export function pseudoCatalog(flat, expand) {
  return Object.fromEntries(Object.entries(flat).map(([key, value]) => [key, pseudo(value, expand)]));
}

// Compare each target catalog with the source: missing keys, extra keys, and placeholder mismatches.
export function lint(source, targets) {
  const issues = [];
  for (const [locale, target] of Object.entries(targets)) {
    for (const [key, text] of Object.entries(source)) {
      if (!(key in target)) {
        issues.push({ locale, key, kind: "missing_key" });
        continue;
      }
      const expected = placeholders(text);
      const actual = placeholders(target[key]);
      const missing = difference(expected, actual);
      const extra = difference(actual, expected);
      if (missing.length || extra.length) {
        issues.push({ locale, key, kind: "placeholder_mismatch", missing, extra, source: text, translation: target[key] });
      }
    }
    for (const key of Object.keys(target)) {
      if (!(key in source)) issues.push({ locale, key, kind: "extra_key" });
    }
  }
  return issues;
}

function difference(left, right) {
  const pool = [...right];
  return left.filter((item) => {
    const index = pool.indexOf(item);
    if (index === -1) return true;
    pool.splice(index, 1);
    return false;
  });
}

const normalize = (text) => text.replace(/\s+/g, " ").trim();

// Build a lookup from rendered text back to catalog keys. Placeholders match any text.
export function keyFinder(flat) {
  const entries = Object.entries(flat).map(([key, value]) => {
    const parts = normalize(value).replace(/<[^>]+>/g, "").split(PLACEHOLDER);
    const source = parts.map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("(.+?)");
    return { key, value, literal: parts.join("").length, pattern: new RegExp(`^${source}$`, "s") };
  });
  return (text) => {
    const target = normalize(text);
    if (!target) return [];
    const exact = entries.filter((entry) => entry.pattern.test(target));
    if (exact.length) return exact.sort((a, b) => b.literal - a.literal).map(({ key, value }) => ({ key, value, match: "exact" }));
    return entries
      .filter((entry) => entry.literal >= 4 && target.includes(normalize(entry.value)))
      .sort((a, b) => b.literal - a.literal)
      .slice(0, 3)
      .map(({ key, value }) => ({ key, value, match: "contained" }));
  };
}
