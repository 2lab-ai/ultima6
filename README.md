# ultima6 — Ultima VI (Amiga) reverse-engineered and ported to Rust

Play: **https://ultima6.2lab.ai** — bring your own copy of the game. The page asks for the
user-owned `ultima-vi.zip` (Amiga flux dump), the three ADFs, or the extracted files; they are
decoded in your browser, kept in its IndexedDB for the next visit, and never uploaded
(`connect-src 'self'`, no third-party requests from the page). Visits are counted, on
https://ultima6.2lab.ai alone, with Google Analytics in a sandboxed frame of its own
(`site/analytics/`), which cannot reach the page, its files or its storage. Original disks and
executables are not hosted; optional derivative packs are described below and in
`.prd/01-spec.md`.

Ultima VI is © Origin Systems / Electronic Arts. This project is not affiliated with or endorsed
by EA. See `.prd/01-spec.md` "Rights boundary" for what this repository does and does not contain.

## Status (milestone 2, 2026-10-15)

Works: the launcher as on the Amiga — the opening, the menu, character creation, the
introduction, the transfer of an Ultima IV/V character, Journey Onward — and the game: the full
screen, walking by keys or mouse, NPCs on their schedules, conversations, combat, all spells,
Look/Get/Drop/Move/Use, inventory with Ready/Unready, Rest, Save/Restore (the savegame is the
original's format), music and sound effects. The port map (`re/notes/port-map.md`) lists the
few routines still stubbed or planned.

Fidelity checks against the original running in an Amiga emulator (vAmigaWeb + AROS,
`tools/oracle`): the start screen agrees on 98.8% by palette index, the menu and the inventory
panel on 100%; timing is taken from traces of the original — a fight turn in the start scene
takes 301 PAL frames against the original's 277, a quiet step in the castle 31 against 33.
Open items are in `.prd/browser-port/loop.md`.

### Current controls

The browser engine includes saved grey sight memory, turn playback choices, the ending
program, and the following controls.

- Conversations start with Exit, Name and Job in a three-column choice panel. Discovered
  keywords are added; arrows page through them. Used choices turn grey and follow unused
  choices, remain clickable, and reset with each conversation. Yes/no prompts offer clickable
  answers only while the game is waiting for that response.
- Hold Ctrl over the world to preview and click its primary action: Use a door, Talk to a
  person, Go here on reachable ground, or Attack an actual hostile target. The existing
  right-click menu remains available, and actions use the normal game rules.
- The ending uses the player's original `end`, `end.new` and `u6.set` files. Missing or invalid
  ending resources leave the triggering game item and normal play intact.

Held-walk continuity follows each mover's actual recent step intervals and starts each new
track at its current drawn position. English and Korean movement/state regressions pass in
both layouts. Native-window coverage and a natural full-quest ending remain distinct from
the automated browser and runtime-fixture checks; the issue-by-issue record is in
`.prd/objects-menu-fog-motion/loop.md`.

The web launcher keeps file preparation separate from play. Use the in-game Settings entry
or **F10** to change display, playback, audio and stored-file preferences; **Escape** returns
to the game. Settings pause gameplay and release held input. Changes that need another
engine build or language restart are marked for the next start so unsaved progress is kept.
Game text always uses pixel glyphs, including the Korean bitmap font. HD art is a separate
setting and remains available. See [the settings contract](.prd/24-ingame-settings.md).

To move a saved journey between browsers, use **Settings → Files → Export saved game**.
The ZIP contains only the last normal game save, including its remembered sight; it does not
save current unsaved play or include original game files, artwork packs or voice models.
**Import saved game** checks the ZIP before asking to back up the browser's current save and
start a new session. Cancel keeps the current game unchanged. You can select and export an
immutable pre-import backup in the same Files menu. A save can be imported before the original
files are opened; those original files are still required to play. See [save transfer](.prd/25-save-transfer.md).
New pages guard normal saves with the storage epoch read at startup. Import, deletion and
legacy full replacement advance it, so a stale page must reload before saving. Close other
game tabs before import: an already open older version does not implement this guard.

## How it was built

1. **Disk intake** — flux dump → HFE → Amiga MFM → ADF → AmigaDOS OFS → PowerPacker (`crates/u6-intake`).
2. **Reverse engineering** — the 68000 executable `game` (35 hunks) flattened with
   `tools/hunk2raw.py` and analysed with [REA](https://github.com/morluto/rea) + Ghidra 12.1.4, using
   an `m68k` raw-binary architecture added to REA for this project. All 1,383 procedures were
   decompiled locally (`tools/rea/dump-all.mjs`) and classified (`tools/rea/classify.py`,
   `re/notes/functions*.md`, `re/notes/subsystems.md`). Data formats: `re/notes/formats.md`,
   `re/notes/graphics.md`. Decompiler output is never committed.
3. **Port** — `crates/u6-core`: one Rust function per original function, each citing its address
   (`/// Original: 0x…`); `re/notes/port-map.md` tracks every address (ported / replaced / stubbed).
   Game tables, strings and the palette are read at run time from the user's own files.
4. **Platforms** — `crates/u6-native` (window, headless PNG runner), `crates/u6-web` + `site/`
   (wasm, Cloudflare Pages).

## Build

```sh
scripts/cargo.sh test --workspace --profile gate  # release + overflow and debug-assertion checks; the wrapper pins rustup stable
scripts/cargo.sh run -p u6-native --release -- --zip ultima-vi.zip  # the window: - / = (or numpad -/+) slower / faster, 1x to 8x and Max, shown in the title
bash scripts/build-web.sh && node tools/web/test-web.mjs
tools/speech/fetch-models.sh                        # the voice model into site/models/ (gitignored), before a deploy
scripts/deploy-web.sh main                          # Cloudflare Pages project ultima6
```

Turn playback has its own choice in the in-game Play settings: Original (default), Quick (2×), Fast (4×), or Instant. It changes drawing waits and held-pointer walking only; the game rules, music and opening keep their timing. Space or Escape during a world turn skips the rest of its playback. The native runner accepts `--turns original|quick|fast|instant`.

## Packs from your own copy

`scripts/make-packs.sh --game PATH --out DIR [--only hd,ko,voices] [--send | --dry-run] [--rebuild]`
makes the three packs the page loads from your own game files (`--game` takes what the page
takes):

- `ko.u6lp`, the Korean pack (spec 08): `tools/i18n/translate.mjs` over every conversation script
  and the game strings.
- `voices.u6vp`, the NPC personality voices (spec 09): `tools/speech/profile.mjs` over the NPC
  bundles.
- `hd.zip`, the HD pack (spec 07): `u6-hd` (`tools/hd`) inventory, atlas, run, ingest and pack
  (`--exclude FILE` goes to ingest).

It needs Rust (built through `scripts/cargo.sh`), Node 22 or later, for `ko` and `voices` a model
the tools reach through llmux on your machine (`--llmux URL`, `--model NAME`, passed to both; the
tools' defaults otherwise), and for `hd` Codex signed in, with its built-in image tool (`U6_CODEX`
names another codex). It first exports the game strings and the NPC bundles with `u6-export`
(`tools/export`), the exports the page once offered, run natively, into `DIR/work/`. The game's text and art
go to that model service only with your yes: before each such step the script prints where; the
two node tools ask for a typed `yes`, `u6-hd` sends only with `--send` (`--send` answers all
three), and `--dry-run` sends nothing (the node tools write their first request for you to read,
`u6-hd` counts its sheets). A pack already in `DIR/packs/` is skipped unless `--rebuild`; the
script stops at the first failing step, naming it.

The packs are made from your files and are yours alone: never commit or share them (`DIR` lies
outside every git work tree, and the repository's guard tests refuse a pack, a string export or a
bundle in git). Drop each pack on the page, or host `DIR/packs/` (with its `index.json`, the
site's listing) as the site does, under `/packs/`.

## Layout

| Path | What |
|---|---|
| `.prd/` | spec (01), architecture (02), core port contract (03), P3 refactor plan (04), HD/4K output design (05), fixed tick and speed (06), HD art (07), Korean i18n (08), NPC voices (09), loops |
| `crates/u6-intake` · `u6-formats` · `u6-core` · `u6-render` · `u6-audio` · `u6-native` · `u6-web` · `u6-testkit` | Rust workspace (`u6-audio`: the emulated Amiga audio machine; `u6-testkit`: content-free comparisons for the real-data tests) |
| `re/notes/` | reverse-engineering notes (formats, graphics, functions, subsystems, oracle, port map) |
| `crates/u6-hdpack` | the HD pack format `u6-hdpack/1` (spec 07 HD1): writer, strict reader, the drop classifier, the content hash of a classic image; no game data. The page loads a dropped pack (H2), keeps it in IndexedDB and draws its pictures in front of MMPX |
| `tools/` | PP20, hunk flattener, REA drivers, Amiga emulator oracle, web test harness |
| `tools/hd` | `u6-hd`, the local imagegen HD tool (spec 07 HD2): run by the owner on the owner's files; its sheets, outputs and packs stay in `~/Games/ultima6/hd/`, outside the repo. It moves each generated image out of `~/.codex/generated_images/`; codex's own session log (`~/.codex/sessions/`) still keeps every sheet that was sent. The example `scaler_pack` writes a full-size pack of MMPX ×4 of the owner's images there, for timing the page |
| `tools/export` | `u6-export strings` and `u6-export bundles`: the page's Game strings and NPC bundles downloads made from the user's files (`--game`, through the page's intake) by the same u6-core functions, byte for byte, into a 0600 file outside any git work tree and apart from the game files it reads; `scripts/make-packs.sh` runs it |
| `tools/i18n` | `translate.mjs` (spec 08, slices K1 to K4): run by the owner on the NPC bundles the page downloads, for one script (`--item a:N`, or `--name <NPC name>`) or the first N (its lines and its table strings), and on the page's Game strings download (`--strings ultima6-strings.json`: the game's own messages, the names Look gives things, the books and signs, and the opening, story, gypsy, character creation and transfer lines of `u`; `--only strings,look,books,u` picks the parts); it sends them through his llmux (gpt-6-astra by default) after a preview and a typed `yes`, checks each answer with the mechanical gates and merges them into `~/Games/ultima6/i18n/ko/ko.u6lp` (what an earlier run put stays; dropped on the page, used in 한글) beside a count-only coverage receipt; `style-ko.md` is the 사극체 register guide it sends. `speakers.mjs` (spec 12) makes the local speaker file that `translate.mjs --speakers` reads (each script's age and class, from the NPC bundles and the voice notes), kept in `~/Games/ultima6/i18n/speakers/`, never in git |
| `tools/speech` | `fetch-models.sh` (spec 09 V2): the pinned Supertonic-3 revision and onnxruntime-web 1.30.0, checked against their sha256 pins and hosted in parts of at most 24 MiB under `site/models/` with their licences and notices; `--check` checks them as hosted |
| `site/` | the static page; `site/voice/` its on-device voices (spec 09 V3: the worker, the player, the model's terms) |

## Local verification inputs

Real-data tests read the owner's files locally. `U6_DATA_ROOT` selects their directory;
by default it is `~/Games/ultima6`. `U6_ARCHIVE` selects an archive directly (default
`$U6_DATA_ROOT/original/ultima-vi.zip`). Rust tests and the web/oracle tools share this
layout. Optional overrides are `U6_ORIGINAL_DIR` (web HFE directory), `U6_DATA_DIR`
(unpacked files), `U6_GAME_BIN` (local flattened executable), and `U6_ORACLE_HOME`.
Set `U6_REQUIRE_ARCHIVE=1` for a real-data gate: missing archive, disks or unpacked inputs
then fail instead of silently passing a skipped test. Comparisons requiring local flattened
images or oracle references also require those inputs. Leave it unset for content-free CI.
The optional tile contact-sheet export uses `U6_SHEET_DIR`; keep it outside git.

Optional Korean date-preview and held-walk receipts use `U6_LOCALE=/absolute/path/to/ko.u6lp`.
An explicitly selected missing file fails; without this variable, an available local default
is used and a missing default is reported as skipped, including under `U6_REQUIRE_ARCHIVE=1`.
An English real-data gate needs no locale pack or model service. Existing popup/dialogue
receipts use the separate `U6_KO_PACK` override; set both variables to the same owned pack
when checking all Korean paths. Neither variable uploads or generates a pack.

Held-walk presentation uses each mover's last two raw step intervals, buffering their maximum
to cover ordinary short/long turn alternation. The old interval expires after one shorter leg;
taps retain their base timing and authoritative movement is unchanged. See spec 20 for actual
world-position, state-equality, resource and live-play acceptance checks.

Portable live checks are in `tools/web/live/`. They require an explicit site URL and a
private screenshot output outside every git worktree. They never upload the local game
archive or print its content. See [live-check instructions](tools/web/live/README.md).
