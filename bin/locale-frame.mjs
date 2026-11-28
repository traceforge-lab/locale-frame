#!/usr/bin/env node
import { writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { lint, pseudoCatalog, readCatalog, unflatten } from "../src/messages.mjs";
import { runCheck } from "../src/scan.mjs";

const usage = `Usage:
  locale-frame run CONFIG.json [--out DIR]       render screens and report clipped text by key
  locale-frame pseudo SOURCE.json [-o OUT.json] [--expand 0.4]
  locale-frame lint SOURCE.json TARGET.json...   compare keys and placeholders

Exit codes: 0 clean, 1 findings, 2 the command could not run.`;

const print = (value) => console.log(JSON.stringify(value, null, 2));

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      out: { type: "string" },
      output: { type: "string", short: "o" },
      expand: { type: "string" },
      help: { type: "boolean", short: "h" },
    },
  });
  const [command, ...files] = positionals;
  if (values.help) return console.log(usage), 0;
  if (command === "run" && files.length === 1) {
    const report = await runCheck(files[0], { outDir: values.out });
    const { runs, ...summary } = report;
    print({ ...summary, runs: runs.map((run) => ({ ...run, findings: run.findings?.map(({ rect, ...finding }) => finding) })) });
    return report.status === "pass" ? 0 : report.status === "fail" ? 1 : 2;
  }
  if (command === "pseudo" && files.length === 1) {
    const expand = values.expand === undefined ? 0.4 : Number(values.expand);
    if (!Number.isFinite(expand) || expand < 0) throw new Error("--expand must be a number of 0 or more");
    const text = JSON.stringify(unflatten(pseudoCatalog(await readCatalog(files[0]), expand)), null, 2) + "\n";
    if (values.output) await writeFile(values.output, text);
    else process.stdout.write(text);
    return 0;
  }
  if (command === "lint" && files.length >= 2) {
    const [source, ...targets] = files;
    const catalogs = Object.fromEntries(await Promise.all(targets.map(async (path) => [path, await readCatalog(path)])));
    const issues = lint(await readCatalog(source), catalogs);
    print({ status: issues.length ? "fail" : "pass", issues });
    return issues.length ? 1 : 0;
  }
  console.error(usage);
  return 2;
}

main().then(
  (code) => process.exit(code),
  (error) => {
    print({ status: "error", error: error.message });
    process.exit(2);
  },
);
