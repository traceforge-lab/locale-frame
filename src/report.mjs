// Self-contained HTML report grouped by translation key.
const escape = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);

export function renderHtml(report) {
  const cards = report.runs
    .flatMap((run) => (run.findings ?? []).map((finding) => ({ run, finding })))
    .map(({ run, finding }) => `<article>
  ${finding.screenshot ? `<img src="${escape(finding.screenshot)}" alt="${escape(finding.text)}">` : ""}
  <div><strong>${escape(finding.keys[0]?.key ?? "no matching key")}</strong>
  <span class="tag">${finding.problems.map(escape).join(", ")}</span></div>
  <div class="meta">${escape(run.locale)} · ${escape(run.viewport)} · ${escape(run.screen)} · <code>${escape(finding.element)}</code>${finding.clippedBy ? ` in <code>${escape(finding.clippedBy)}</code>` : ""}</div>
  <q>${escape(finding.text)}</q>
  ${finding.keys.length > 1 ? `<div class="meta">Other candidates: ${finding.keys.slice(1).map((key) => escape(key.key)).join(", ")}</div>` : ""}
</article>`)
    .join("\n");
  const lint = report.lint
    .map((issue) => `<tr><td>${escape(issue.locale)}</td><td><code>${escape(issue.key)}</code></td><td>${escape(issue.kind)}</td><td>${escape([...(issue.missing ?? []).map((p) => `missing ${p}`), ...(issue.extra ?? []).map((p) => `extra ${p}`)].join(", "))}</td></tr>`)
    .join("\n");
  const errors = report.runs.filter((run) => run.error).map((run) => `<li>${escape(run.locale)} ${escape(run.viewport)} ${escape(run.screen)}: ${escape(run.error)}</li>`).join("");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>LocaleFrame report</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
:root { color-scheme: light dark; }
body { font: 14px/1.4 system-ui, sans-serif; margin: 16px; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 12px; }
article { border: 1px solid #8885; border-radius: 6px; padding: 8px; }
article img { max-width: 100%; display: block; margin-bottom: 6px; border: 1px solid #8884; }
.tag { color: #c62828; margin-left: 6px; }
.meta { color: #888; font-size: 12px; }
q { display: block; margin-top: 4px; }
table { border-collapse: collapse; } td { border-bottom: 1px solid #8884; padding: 4px 8px; }
</style></head><body>
<h1>LocaleFrame: ${escape(report.status)}</h1>
<p>${report.summary.findings} findings across ${report.summary.keys} keys in ${report.summary.runs} renders · ${report.summary.lint} catalog issues</p>
${errors ? `<h2>Errors</h2><ul>${errors}</ul>` : ""}
<h2>On screen</h2><div class="grid">${cards || "<p>No clipped or overflowing text.</p>"}</div>
<h2>Catalogs</h2>${lint ? `<table>${lint}</table>` : "<p>No catalog issues.</p>"}
</body></html>
`;
}
