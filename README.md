# LocaleFrame

Translations can pass every file check and still cut a button label, swap a variable, or break a form. LocaleFrame renders your screens in each locale and viewport, finds text that is clipped, overflows its control, runs off screen, or still shows a raw placeholder, and tells you which translation key produced it. Every finding has a cropped screenshot, and the report groups findings by key.

It also generates pseudo-locales and compares catalogs for missing keys and renamed placeholders.

## Results on the example

![Matrix of locales by screen and viewport: English fits everywhere; Portuguese and the pseudo-locale have defects on every render, each labelled with its key](docs/findings.svg)

English fits on every screen, so a review in the source language passes. The Portuguese catalog also passes a file check except for one renamed placeholder. On screen, LocaleFrame finds the label that spills out of its column, the clipped save button, the raw `{nome}`, and, with the pseudo-locale, the tab label that will break for the next longer language.

| Key | Problem | Where |
| --- | --- | --- |
| `settings.save` | clipped | pt, mobile and desktop |
| `login.password` | overflow | pt and pseudo, mobile and desktop |
| `cart.summary` | raw placeholder `{nome}` | pt (also caught by lint) |
| `nav.settings` | clipped | pseudo, every screen |

## How it works

```mermaid
flowchart LR
    C[Catalogs<br/>en.json, pt.json] --> P[pseudo: accented,<br/>+40% text]
    C --> L[lint: missing keys,<br/>renamed placeholders]
    C & P --> R[Render each screen<br/>per locale × viewport]
    R --> D[In-page scan: text box vs element,<br/>clipping ancestors, viewport, raw placeholders]
    D --> K[Map rendered text back to keys<br/>placeholders match any value]
    K --> O[report.json · report.html<br/>full screenshot + crop per finding]
    L --> O
```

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

`python docs/make_charts.py` reruns the example and rebuilds the figure in `docs/`. Run `npm test`. Browser tests are skipped when Playwright is not installed. Use `claude plugin validate .` to check the marketplace metadata.

MIT licensed.
