// Render each screen per locale and viewport, find clipped or overflowing text, and map it to keys.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { keyFinder, lint, readCatalog } from "./messages.mjs";
import { loadPlaywright } from "./playwright.mjs";
import { renderHtml } from "./report.mjs";
import { ConfigError, startServer } from "./server.mjs";

export { ConfigError };

export async function loadConfig(path) {
  let config;
  try {
    config = JSON.parse(await readFile(path, "utf8"));
  } catch (error) {
    throw new ConfigError(`${path}: ${error.message}`);
  }
  for (const field of ["locales", "screens"]) {
    if (!Array.isArray(config[field]) || config[field].length === 0) {
      throw new ConfigError(`${path}: '${field}' must be a nonempty list`);
    }
  }
  if (!config.baseURL && !config.server) throw new ConfigError(`${path}: set 'baseURL' or a 'server' to start`);
  config.viewports ??= [{ name: "mobile", width: 360, height: 740 }];
  return config;
}

// Runs inside the page. Marks offending elements with data-locale-frame and returns their geometry.
function scanPage({ ignore, keyAttribute, tolerance }) {
  const RAW = /\{\{\s*[\w.]+\s*\}\}|\{[A-Za-z_][\w.]*\}|%(?:\d+\$)?[sd]\b/;
  const CLIPS = new Set(["hidden", "clip", "auto", "scroll"]);
  const CONTROL = "button, a, label, select, summary, th, td, [role=button], [role=tab], [role=menuitem]";
  const findings = [];
  const viewport = document.documentElement.clientWidth;
  const rect = (r) => ({ x: Math.round(r.left), y: Math.round(r.top + scrollY), width: Math.round(r.width), height: Math.round(r.height) });
  const inner = (el) => {
    const box = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    return {
      left: box.left + parseFloat(style.borderLeftWidth),
      right: box.right - parseFloat(style.borderRightWidth),
      top: box.top + parseFloat(style.borderTopWidth),
      bottom: box.bottom - parseFloat(style.borderBottomWidth),
      box,
    };
  };
  const exceeds = (text, frame) =>
    text.right > frame.right + tolerance || text.left < frame.left - tolerance || text.bottom > frame.bottom + tolerance;
  const describe = (el) => {
    let label = el.tagName.toLowerCase();
    if (el.id) label += `#${el.id}`;
    else if (el.classList.length) label += `.${[...el.classList].slice(0, 2).join(".")}`;
    return label;
  };
  let next = 0;
  for (const el of document.body.querySelectorAll("*")) {
    if (ignore.some((selector) => el.closest(selector))) continue;
    if (["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE"].includes(el.tagName)) continue;
    const style = getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden" || el.closest("[hidden],[aria-hidden=true]")) continue;
    const nodes = [...el.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim());
    const fieldText = el.matches("input[type=submit], input[type=button]") ? el.value : el.matches("input, textarea") ? el.placeholder : "";
    if (!nodes.length && !fieldText) continue;
    const own = inner(el);
    if (own.box.width === 0 && own.box.height === 0) continue;
    const text = (nodes.length ? el.textContent : fieldText).replace(/\s+/g, " ").trim();
    const problems = [];
    let frameEl = el;
    if (nodes.length) {
      const range = document.createRange();
      range.setStartBefore(nodes[0]);
      range.setEndAfter(nodes.at(-1));
      const textBox = range.getBoundingClientRect();
      if (exceeds(textBox, own)) {
        problems.push(CLIPS.has(style.overflowX) || CLIPS.has(style.overflowY) ? "clipped" : "overflow");
      } else {
        for (let ancestor = el.parentElement, depth = 0; ancestor && ancestor !== document.body && depth < 4; ancestor = ancestor.parentElement, depth += 1) {
          const ancestorStyle = getComputedStyle(ancestor);
          const clips = CLIPS.has(ancestorStyle.overflowX) || CLIPS.has(ancestorStyle.overflowY);
          if ((clips || ancestor.matches(CONTROL)) && exceeds(textBox, inner(ancestor))) {
            problems.push(clips ? "clipped" : "overflow");
            frameEl = ancestor;
            break;
          }
        }
      }
      if (textBox.right > viewport + tolerance || textBox.left < -tolerance) problems.push("offscreen");
      if (style.textOverflow === "ellipsis" && el.scrollWidth > el.clientWidth + tolerance && !problems.includes("clipped")) {
        problems.push("clipped");
      }
    } else if (el.scrollWidth > el.clientWidth + tolerance) {
      problems.push("clipped");
    }
    if (RAW.test(text)) problems.push("raw_placeholder");
    if (!problems.length) continue;
    const id = String(next++);
    el.setAttribute("data-locale-frame", id);
    findings.push({
      id,
      problems: [...new Set(problems)],
      text,
      element: describe(el),
      frame: frameEl === el ? null : describe(frameEl),
      keyAttribute: keyAttribute ? el.closest(`[${keyAttribute}]`)?.getAttribute(keyAttribute) ?? null : null,
      rect: rect(frameEl.getBoundingClientRect()),
    });
  }
  return findings;
}

// Chromium accepts only real language tags, so a code such as "pseudo" keeps the browser default.
function browserLocale(locale) {
  if (locale.browserLocale) return locale.browserLocale;
  return /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/i.test(locale.code) ? locale.code : null;
}

function fillTemplate(text, values) {
  return String(text).replace(/\{(\w+)\}/g, (whole, name) => (name in values ? values[name] : whole));
}

export async function runCheck(configPath, options = {}) {
  const configFile = resolve(configPath);
  const config = await loadConfig(configFile);
  const baseDir = dirname(configFile);
  const outDir = resolve(options.outDir ?? join(process.cwd(), "locale-frame-report"));
  await mkdir(outDir, { recursive: true });

  const catalogs = {};
  for (const locale of config.locales) {
    if (!locale.code) throw new ConfigError("every locale needs a 'code'");
    catalogs[locale.code] = locale.messages ? await readCatalog(resolve(baseDir, locale.messages)) : {};
  }
  const sourceCode = config.sourceLocale ?? config.locales[0].code;
  const lintIssues = config.lint === false ? [] : lint(catalogs[sourceCode], Object.fromEntries(
    Object.entries(catalogs).filter(([code]) => code !== sourceCode && !config.locales.find((l) => l.code === code)?.pseudo),
  ));

  const server = config.server ? await startServer(config.server, baseDir) : null;
  const baseURL = server ? server.fill(config.baseURL ?? "http://127.0.0.1:{port}") : config.baseURL;
  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch();
  const runs = [];
  try {
    for (const locale of config.locales) {
      const find = keyFinder(catalogs[locale.code]);
      for (const viewport of config.viewports) {
        const context = await browser.newContext({
          baseURL,
          viewport: { width: viewport.width, height: viewport.height },
          ...(browserLocale(locale) ? { locale: browserLocale(locale) } : {}),
        });
        if (config.localStorage) {
          const entries = Object.fromEntries(Object.entries(config.localStorage).map(([key, value]) => [key, fillTemplate(value, { locale: locale.code })]));
          await context.addInitScript((pairs) => Object.entries(pairs).forEach(([key, value]) => localStorage.setItem(key, value)), entries);
        }
        const page = await context.newPage();
        for (const screen of config.screens) {
          const run = { locale: locale.code, viewport: viewport.name ?? `${viewport.width}x${viewport.height}`, screen: screen.name ?? screen.path };
          run.url = fillTemplate(screen.path, { locale: locale.code });
          try {
            await page.goto(run.url, { waitUntil: "load" });
            for (const step of screen.steps ?? []) {
              if (step.click) await page.click(step.click);
              else if (step.fill) await page.fill(step.fill, String(step.value ?? ""));
              else if (step.press) await page.press(step.selector ?? "body", step.press);
              else if (step.wait) await page.waitForTimeout(step.wait);
            }
            if (screen.waitFor ?? config.waitFor) await page.waitForSelector(screen.waitFor ?? config.waitFor);
            await page.evaluate(() => document.fonts.ready);
            const found = await page.evaluate(scanPage, {
              ignore: config.ignore ?? [],
              keyAttribute: config.keyAttribute ?? null,
              tolerance: config.tolerancePx ?? 1,
            });
            const base = `${locale.code}-${run.viewport}-${run.screen}`.replace(/[^\w.-]+/g, "_");
            run.findings = [];
            if (found.length) {
              await page.addStyleTag({ content: "[data-locale-frame]{outline:2px solid #e53935 !important;outline-offset:1px}" });
              run.screenshot = `${base}.png`;
              await page.screenshot({ path: join(outDir, run.screenshot), fullPage: true });
            }
            const size = await page.evaluate(() => ({ width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight }));
            for (const finding of found) {
              const keys = finding.keyAttribute ? [{ key: finding.keyAttribute, value: catalogs[locale.code][finding.keyAttribute] ?? null, match: "attribute" }] : find(finding.text);
              const pad = 24;
              const x = Math.max(0, finding.rect.x - pad);
              const y = Math.max(0, finding.rect.y - pad);
              const clip = { x, y, width: Math.max(1, Math.min(size.width - x, finding.rect.width + pad * 2)), height: Math.max(1, Math.min(size.height - y, finding.rect.height + pad * 2)) };
              const crop = `${base}-${finding.id}.png`;
              const saved = await page.screenshot({ path: join(outDir, crop), clip, fullPage: true }).then(() => true, () => false);
              run.findings.push({
                problems: finding.problems,
                text: finding.text,
                keys,
                element: finding.element,
                ...(finding.frame ? { clippedBy: finding.frame } : {}),
                rect: finding.rect,
                ...(saved ? { screenshot: crop } : {}),
              });
            }
          } catch (error) {
            run.error = error.message.split("\n")[0];
          }
          runs.push(run);
        }
        await context.close();
      }
    }
  } finally {
    await browser.close();
    server?.stop();
  }

  const byKey = {};
  for (const run of runs) {
    for (const finding of run.findings ?? []) {
      const key = finding.keys[0]?.key ?? "(no matching key)";
      (byKey[key] ??= []).push({ locale: run.locale, viewport: run.viewport, screen: run.screen, problems: finding.problems, text: finding.text });
    }
  }
  const findings = runs.reduce((total, run) => total + (run.findings?.length ?? 0), 0);
  const errors = runs.filter((run) => run.error).length;
  const report = {
    status: errors ? "error" : findings || lintIssues.length ? "fail" : "pass",
    summary: { runs: runs.length, findings, keys: Object.keys(byKey).length, lint: lintIssues.length, errors },
    byKey,
    lint: lintIssues,
    runs,
    reportDir: outDir,
  };
  await writeFile(join(outDir, "report.json"), JSON.stringify(report, null, 2));
  await writeFile(join(outDir, "report.html"), renderHtml(report));
  return report;
}
