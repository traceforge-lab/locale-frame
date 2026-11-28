import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { flatten, keyFinder, lint, placeholders, pseudo, unflatten } from "../src/messages.mjs";
import { loadPlaywright } from "../src/playwright.mjs";
import { runCheck } from "../src/scan.mjs";

const example = new URL("../examples/shop/locale-frame.json", import.meta.url).pathname;
const hasBrowser = await loadPlaywright().then((pw) => Boolean(pw.chromium), () => false);

test("placeholders cover common i18n syntaxes", () => {
  assert.deepEqual(placeholders("Hi {name}, {{ count }} %s %1$d ${x} <b>"), ["%1$d", "%s", "<b>", "${x}", "{name}", "{{count}}"].sort());
  assert.deepEqual(placeholders("{count, plural, one {# item} other {# items}}"), ["{count, plural, one {# item} other {# items}}".replace(/\s+/g, "")]);
});

test("pseudo-localization expands text and keeps placeholders intact", () => {
  const out = pseudo("Hello {name}, <b>now</b>", 0.5);
  assert.ok(out.startsWith("⟦") && out.endsWith("⟧"));
  assert.ok(out.includes("{name}") && out.includes("<b>") && out.includes("</b>"));
  assert.ok(out.length > "Hello {name}, <b>now</b>".length * 1.3);
  assert.deepEqual(placeholders(out), placeholders("Hello {name}, <b>now</b>"));
});

test("flatten and unflatten round-trip nested catalogs", () => {
  const nested = { a: { b: "x", c: { d: "y" } }, e: "z" };
  assert.deepEqual(flatten(nested), { "a.b": "x", "a.c.d": "y", e: "z" });
  assert.deepEqual(unflatten(flatten(nested)), nested);
});

test("lint finds renamed placeholders and missing keys", () => {
  const issues = lint({ a: "{name} has {count}", b: "x" }, { pt: { a: "{nome} tem {count}", c: "y" } });
  assert.deepEqual(issues.map((issue) => issue.kind), ["placeholder_mismatch", "missing_key", "extra_key"]);
  assert.deepEqual(issues[0].missing, ["{name}"]);
  assert.deepEqual(issues[0].extra, ["{nome}"]);
});

test("rendered text maps back to keys through placeholders", () => {
  const find = keyFinder({ "cart.summary": "{name}, tem {count} artigos", "cart.title": "Carrinho", "nav.cart": "Carrinho" });
  assert.equal(find("Rita, tem 3 artigos")[0].key, "cart.summary");
  assert.deepEqual(find("Carrinho").map((match) => match.key).sort(), ["cart.title", "nav.cart"]);
  assert.deepEqual(find("Carrinho (3)").map((match) => match.match), ["contained", "contained"]);
  assert.deepEqual(find("Sem correspondência"), []);
});

test("the shop example reports clipped text by key", { skip: !hasBrowser && "Playwright is not installed" }, async () => {
  const report = await runCheck(example, { outDir: await mkdtemp(join(tmpdir(), "lf-")) });
  assert.equal(report.status, "fail");
  assert.equal(report.summary.errors, 0);
  assert.deepEqual(report.byKey["settings.save"].map((hit) => hit.problems[0]), ["clipped", "clipped"]);
  assert.ok(report.byKey["cart.summary"].every((hit) => hit.problems.includes("raw_placeholder")));
  assert.ok(report.byKey["login.password"].some((hit) => hit.locale === "pt"));
  assert.ok(!Object.values(report.byKey).flat().some((hit) => hit.locale === "en"), "English fits everywhere");
  assert.equal(report.lint[0].key, "cart.summary");
});
