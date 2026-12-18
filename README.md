# vtesItaly.Draft

Interactive web gallery for a VTES Draft Cube: 120 crypt + 262 library cards (382 total) with search, filters, card detail, OCR-detected DRAFT clause and mobile-friendly layout.

## Gallery (GitHub Pages)

`index.html` is a single static page that displays all cards in one grid.

**Filters & search**

- search by name, text, discipline, type, clan
- Crypt / Library kind toggles (segmented)
- searchable combobox for clan, library type, and sort — with typeahead
- sort: name A→Z / Z→A, copies, capacity (crypt), rarity (library)
- Common / Uncommon / Rare rarity toggles
- active-filter chips above the grid (one click to remove)
- filter state persisted in the URL query string (shareable views)
- Reset button appears only when filters are active

**Card detail (modal)**

- image with click / double-tap to zoom
- tags, KRCG card text, DRAFT: clause when present
- navigation: arrows, keyboard (← →), touch swipe left/right, prev/next preload
- swipe down or tap outside to close
- Web Share button (Web Share API with clipboard fallback and toast)
- deep-link to a single card via URL hash (`#CardName`); the parser (`decodeHashName` in `assets/core.mjs`) distinguishes "no hash" from "malformed hash" and surfaces the latter as a console warning so testers spot broken share links instead of hitting a silent no-op
- browser back button closes the modal (`pushState` / `popstate`)
- focus trap (Tab stays inside the dialog)
- styled discipline badges (`[aus]`, `[PRE]`, ...) rendered as colored pills

**Mobile & accessibility**

- bottom-sheet filter drawer on phones (tap "Filters" to open) with backdrop
- 44×44px minimum touch targets, iOS-safe font-size on inputs (no zoom)
- `env(safe-area-inset-*)` respected for notch / home-indicator devices
- `@media (hover: hover)` guards prevent sticky hover on touch devices
- card-name overlay always visible on touch, hover-revealed on desktop
- landscape-mobile modal layout keeps image + text side-by-side
- sticky topbar, dark theme, fully responsive (desktop / tablet / mobile / small phones)
- `prefers-reduced-motion` respected

**Installable (PWA)**

- `manifest.webmanifest` allows install to home screen / desktop
- `sw.js` service worker: network-first for HTML, `app.js`, `styles.css` and `cards.json`; cache-first for images/icons/manifest — works offline after first visit
- Strict Content-Security-Policy meta in `index.html` (`script-src 'self'`, `style-src 'self'` — no inline JS, no inline styles, `object-src 'none'`; `frame-ancestors` is omitted because browsers ignore it in a `<meta>` CSP and GitHub Pages cannot send the header)

Data comes from `data/cards.json` (text + metadata) and `images/**/*.webp`.

### Publish on GitHub Pages

Deploy runs via `.github/workflows/deploy.yml` on every push to `main` (or manual `workflow_dispatch`). The workflow has three jobs sharing a single `_site/` artifact (`lighthouse` and `deploy` run in parallel after `ci`):

1. **`ci`** — installs dev tooling (`npm ci`, `pip install -r requirements-dev.txt` with ruff pinned, both cached) and runs `npm audit --audit-level=high` → `lint` → `format:check` → `ruff check` → `ruff format --check` → `npm run test:coverage` (JS via `node --test` wrapped by c8 + DOM smoke + axe-core a11y + Python unittest, with c8 thresholds gated at 65/60/70/65 in `.c8rc.json`) as a gate. Then `scripts/stamp-sw.mjs` rewrites `VERSION` in `sw.js` to a UTC timestamp so cache-first assets (images, icons, manifest) are invalidated on each release; `scripts/stage-site.mjs` copies only the runtime files under `_site/` (HTML, `robots.txt`, `manifest.webmanifest`, `sw.js`, `assets/`, `data/cards.json`, `images/{crypt,library-*}` — originals + `*-thumb.webp`). Build scripts, Python sources, `docs/`, `requirements.txt`, `data/krcg_vtes.json`, `data/draft_ocr.json`, `data/draft_overrides.json` and `images/scan/` are **not** published. Finally `npm run minify` shrinks `app.js` / `core.mjs` / `styles.css` / `sw.js` in the staged copy (esbuild), a 60 MB size guard runs, and `_site/` is uploaded once as the Pages artifact (`upload-pages-artifact`), shared by the next two jobs.
2. **`lighthouse`** — depends on `ci`. Unpacks the Pages artifact into `_site/` and runs Lighthouse CI from `.lighthouserc.json` against it (single run). Accessibility threshold fails the job; perf/SEO/best-practices warn. It is a report, not a deploy gate: a11y regressions are blocked earlier by axe-core in `ci`, and only color contrast (not checkable in jsdom) is left to Lighthouse, to fix forward.
3. **`deploy`** — depends on `ci` only, and runs only on `main`. Publishes the Pages artifact from `ci` with `deploy-pages`: no download, re-pack or re-build.

Concurrency is per job: `ci` and `lighthouse` cancel an older in-flight run on the same ref, `deploy` (group `pages-deploy`) is never cancelled and a newer one waits. Actions are pinned to a commit SHA with the version in a trailing comment; update both by hand. `audit.yml` runs `npm audit --audit-level=high` every Monday on the whole tree: no Dependabot, dependencies are updated by hand. `permissions: contents: read` scopes the default token to the minimum (the `deploy` job elevates to `pages: write` + `id-token: write` only for itself). Single workflow per push: one CI gate, one Lighthouse audit, one deploy — never duplicated.

One-time repo setup: **Settings → Pages → Build and deployment → Source: GitHub Actions**. The site is served at `https://<user>.github.io/<repo>/`.

### Node and Python tooling

No Node or Python to install on Windows. `prepara-strumenti.ps1` downloads the Node of `.nvmrc` (only the major is written there) into `C:\src\.strumenti\node-<major>`, the folder shared by all projects in `C:\src`: no admin rights, SHA-256 checked, native ARM64 on the Surface. Deleting `.strumenti` removes everything.

Python works the same way: the version is in `.python-version` (major.minor), `prepara-strumenti.ps1` fetches [uv](https://docs.astral.sh/uv/) into `C:\src\.strumenti\uv` (SHA-256 checked), lets it download that Python into `C:\src\.strumenti\python` (never the system one) and creates `.venv` in the repo with `requirements-dev.txt` (ruff). Dot-sourced, it also puts `.venv\Scripts` first in PATH, so `python -m ruff` and the Python half of `npm test` use it (`scripts/run-tests.mjs` picks `.venv` even without PATH). The OCR pipeline packages of `requirements.txt` (easyocr pulls PyTorch, several GB) stay on demand: `.strumenti\uv\uv.exe pip install --python .venv\Scripts\python.exe -r requirements.txt`.

```powershell
.\prepara-strumenti.ps1          # once, and after a .nvmrc bump (-Aggiorna also fetches newer patches)
. .\prepara-strumenti.ps1        # same, and puts that Node and .venv first in PATH of the current shell
npm ci
npm run dev                      # http://localhost:8765
```

`-NodeArch x64` installs an x64 Node in `node-<major>-x64`, only for a native module that has no ARM64 build.

In VS Code (`.vscode/`) the integrated terminal, the dev launch configuration and the tasks (`strumenti: prepara`, `test`, ...) already use `../.strumenti/node-<major>`.

The Python version lives only in `.python-version`: CI reads it with `setup-python` (`python-version-file`) and `ruff.toml` repeats it as `target-version`, both checked by the same test.

The Node version lives only in `.nvmrc`: CI reads it with `setup-node` (`node-version-file`), and the copies that have to repeat it (`engines` in `package.json`, the paths in `.vscode/`, the workflows) are checked by `tests/versions.test.mjs`, so a bump forgotten halfway fails the tests.

### Run locally

```
npm run dev        # @web/dev-server on http://localhost:8765 (watch + live-reload + opens the browser)
                   # No gate covers the dev server, so smoke-test it by hand after each bump.
```

Saving a file live-reloads the page. In the shared `vtesItaly.code-workspace`
the **Tutti i siti (dev)** profile (F5) launches Draft + Site + Judge together,
each quiet in its own Debug Console.

Rebuilding `data/cards.json` stays a separate step (`python scripts/build_site_data.py`).

### JS tooling (lint / format / test)

The site itself ships no JS dependencies. The `package.json` is dev-only — it
provides the tooling that CI and `npm run ci:verify` run.

```
npm install                            # one-time (JS dev tooling)
npm test                               # node --test (core.mjs) + jsdom DOM smoke + axe-core a11y + python unittest
npm run test:coverage                  # same suite under c8 with thresholds gated (65/60/70/65)
npm run lint                           # ESLint over assets/, sw.js, scripts/*.mjs, tests/
npm run format                         # Prettier write
npm run format:check                   # Prettier check
npm run minify                         # esbuild over _site/ (use only against a staged copy)
python -m ruff check scripts/ tests/   # Python lint
python -m ruff format scripts/ tests/  # Python format
```

⚠️ **The c8 config lives in `.c8rc.json`, not in `package.json#c8` — and moving it was mandatory, not cosmetic.** On 2026-08-15 c8 was bumped 11 → 12, and **c8 12 silently ignores the `c8` key in `package.json`**. Nothing errors out: the thresholds simply stop being enforced. Proof, run on this repo with a deliberately impossible threshold of 99%:

|                           | threshold 99%                                                                         | verdict       |
| ------------------------- | ------------------------------------------------------------------------------------- | ------------- |
| c8 11 + `package.json#c8` | exit **1**, `ERROR: Coverage for lines (68.61%) does not meet global threshold (99%)` | gate alive    |
| c8 12 + `package.json#c8` | exit **0**, no message                                                                | **gate dead** |
| c8 12 + `.c8rc.json`      | exit **1**, same explicit error                                                       | gate alive    |

⚠️ The tell-tale was **not** the exit code but the report itself: c8 12 printed a table instead of the configured `text-summary`, and listed `scripts/run-tests.mjs` even though `exclude` drops it. A config that isn't read doesn't announce itself — the output shape is what gives it away. With `.c8rc.json` the numbers match the c8 11 baseline exactly (68.61% statements, 798/1163), which is how you know the `include`/`exclude` are being honoured again.

`npm run ci:verify` runs the same gates as CI (audit, eslint, prettier, ruff,
tests with coverage). The global pre-push hook runs it before every push; bypass
with `SKIP_VERIFY=1 git push` only in emergencies.

## Layout

```
/
├── index.html, .nojekyll, requirements.txt
├── manifest.webmanifest                # PWA manifest (installable)
├── sw.js                               # service worker (offline cache)
├── .github/workflows/deploy.yml        # CI: bump sw.js VERSION + deploy Pages
├── assets/
│   ├── app.js, styles.css              # gallery logic & styles (extracted from HTML)
│   └── favicon.ico, apple-touch-icon.png, vtes.svg, icon-{192,512}.png, icon-maskable-512.png (PWA icons rendered from vtes.svg)
├── data/
│   ├── cards.json                      # gallery data (consumed by index.html)
│   ├── krcg_vtes.json                  # cached KRCG dataset (build input, gitignored; shared by every script via _utils.load_krcg)
│   ├── draft_ocr.json                  # raw easyocr output per image (build input)
│   └── draft_overrides.json            # manual DRAFT-clause corrections (build input)
├── docs/
│   └── DRAFT_OPTION.md                 # report: cards with/without DRAFT clause
├── images/
│   ├── crypt/                          # 120 crypt images (.webp)
│   ├── library-common/                 # 102
│   ├── library-uncommon/               # 80
│   ├── library-rare/                   # 80
│   └── scan/                           # original user photos (legacy source, gitignored)
└── scripts/                            # Python pipeline
```

Cards with the DRAFT: clause use scans from the draft-era sets (KMW, LoB, LotN, 3E, SoC, NoR, TR, KoT, EK, HttB). Cards without a DRAFT-era reprint use the most recent KRCG scan available (Fifth Edition, New Blood, etc.).

## Scripts (`scripts/`)

- **`detect_draft_ocr.py`** - run easyocr on every `images/library-*/*.webp` to detect the **DRAFT:** clause; writes `data/draft_ocr.json`. Idempotent; pass `--force` to redo.
- **`build_draft_report.py`** - generate `docs/DRAFT_OPTION.md` from `data/cards.json`.
- **`build_site_data.py`** - rebuild `data/cards.json` from the source xlsx (not in repo) joined with KRCG data + DRAFT OCR + manual overrides. Requires the original `data/Draft Cube.xlsx`; restore it locally if you need to regenerate. Pass `--refresh-krcg` to force re-download the KRCG cache.
- **`refresh_non_draft_images.py`** - for cards without DRAFT clause, replace the local image with the most recent KRCG printing.
- **`convert_to_webp.py`** - convert all JPGs in `images/{crypt,library-*}` to WebP and update `cards.json` paths.
- **`build_og_image.py`** - regenerate `assets/og-image.png` (1200×630 Open Graph preview). Run when branding changes.
- **`build_thumbnails.py`** - emit `<name>-thumb.webp` (320 px wide) next to every card image, consumed by the grid `srcset`. Idempotent — skips thumbs newer than their source.
- **`ocr_cleanup.py`** - pure `clean_draft_snippet()` module shared by `build_site_data.py` and `tests/test_ocr_cleanup.py`. Do not import openpyxl/PIL from here.
- **`minify.mjs`** (Node) - minify `app.js` / `core.mjs` / `styles.css` / `sw.js` in the staged `_site/` copy via esbuild. CI runs it after staging; do not point it at the source `assets/` directory.
- **`stamp-sw.mjs`** (Node) - rewrite `const VERSION` in `sw.js` to a UTC timestamp (`YYYYMMDD-HHMMSS`). CI runs it before staging so each release invalidates cache-first assets. Fails loud if the `VERSION` line can't be matched.
- **`stage-site.mjs`** (Node) - build the `_site/` deploy tree (mkdir + recursive copy of runtime files only) and print the staged size. Replaces the previous inline bash in the workflow; use it locally to reproduce the exact deploy layout.
- **`run-tests.mjs`** (Node) - cross-platform discovery wrapper: runs all `tests/*.test.mjs` via `node --test` and then `tests/test_*.py` via `python -m unittest`.
- **`download_*.py`, `crop_*.py`** - original image-download / scan-cropping pipeline; depend on the xlsx.

All scripts use paths relative to the repo root (via `__file__`) and can be launched from any working directory.

## Notes

- **DRAFT: clause** detected on 83/262 library cards (47 Common, 17 Uncommon, 19 Rare). KRCG does not expose this clause as data, so detection relies on OCR + manual review. Full breakdown in [docs/DRAFT_OPTION.md](docs/DRAFT_OPTION.md).
- Some images recovered from user scans have lower quality than the KRCG ones because of the source resolution; the enhancement applied makes them readable but not perfect.

## License

[MIT](LICENSE) — © 2026 VTES Italy.
