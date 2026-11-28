# LocaleFrame

Translations can pass every file check and still cut a button label, swap a variable, or break a form. LocaleFrame renders your screens in each locale and viewport, finds text that is clipped, overflows its control, runs off screen, or still shows a raw placeholder, and tells you which translation key produced it. Every finding has a cropped screenshot, and the report groups findings by key.

It also generates pseudo-locales and compares catalogs for missing keys and renamed placeholders.

## Install

Use Node.js 20 or newer and Playwright with Chromium.

```sh
git clone https://github.com/traceforge-lab/locale-frame.git
cd locale-frame
npm install --no-save playwright
npx playwright install chromium
npm link
```

In Claude Code:

```text
/plugin marketplace add traceforge-lab/locale-frame
/plugin install locale-frame@traceforge-locale-frame
/reload-plugins
```

Run `/locale-frame:check path/to/locale-frame.json`, or `/locale-frame:check` to set it up for your app.

## Example

`examples/shop` has three screens in English, Portuguese, and a pseudo-locale generated from English.

```sh
locale-frame run examples/shop/locale-frame.json
```

```text
settings.save   pt mobile, pt desktop          clipped           "Guardar alterações" in a fixed-width button
login.password  pt + pseudo, mobile + desktop  overflow          "Palavra-passe" spills out of its label column
cart.summary    pt mobile, pt desktop          raw_placeholder   "{nome}, tem 3 artigos"
nav.settings    pseudo, every screen           clipped           tab label cut at 88px
lint            pt cart.summary                placeholder_mismatch: missing {name}, extra {nome}
```

English fits everywhere, so a check that only looks at the source locale would pass.

## Commands

```sh
locale-frame run CONFIG.json [--out DIR]
locale-frame pseudo SOURCE.json [-o OUT.json] [--expand 0.4]
locale-frame lint SOURCE.json TARGET.json...
```

`run` writes `report.json`, `report.html`, one full-page screenshot per render with findings outlined, and one crop per finding. `pseudo` accents letters, pads text by `--expand`, and keeps `{name}`, `{{name}}`, `${name}`, `%s`, `%1$s`, ICU arguments, and HTML tags untouched. `lint` reports `missing_key`, `extra_key`, and `placeholder_mismatch`.

Each command returns 0 when clean, 1 with findings, and 2 when it cannot run.

## Config

| Field | Meaning |
| --- | --- |
| `server` | Optional. `command` (argument list), `cwd`, `env`, `readyURL`, `timeoutMs`. The command gets a free port in `PORT`; `{port}` is replaced in URLs. |
| `baseURL` | Where screen paths resolve. |
| `locales` | `code`, `messages` (JSON catalog, nested or flat), optional `browserLocale`, and `"pseudo": true` for generated locales (excluded from lint). |
| `sourceLocale` | Catalog the others are linted against. Defaults to the first locale. `"lint": false` turns linting off. |
| `viewports` | `name`, `width`, `height`. Defaults to a 360 × 740 mobile viewport. |
| `screens` | `name`, `path` (with `{locale}`), optional `steps` (`click`, `fill` + `value`, `press`, `wait`), and `waitFor`. |
| `waitFor` | Selector to wait for on every screen, such as a marker set once translations load. |
| `localStorage` | Keys to set before each page loads, with `{locale}` replaced. |
| `keyAttribute` | Attribute that carries the key on the element or an ancestor, for example `data-i18n`. Without it, keys are found by matching rendered text, with placeholders matching any value. |
| `ignore` | Selectors to skip. |
| `tolerancePx` | Overflow tolerance in pixels (1). |

A finding is `clipped` when text extends past an element or ancestor that hides overflow (including ellipsis), `overflow` when it spills visibly past its element or an enclosing control, `offscreen` when it passes the viewport edge, and `raw_placeholder` when `{name}`, `{{name}}`, or `%s` is still visible.

## Contribute

Run `npm test`. Browser tests are skipped when Playwright is not installed. Use `claude plugin validate .` to check the marketplace metadata.

MIT licensed.
