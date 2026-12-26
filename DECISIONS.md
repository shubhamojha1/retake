# Decisions

Newest at the bottom. Each entry: what, why, what it costs us.

## D1. Start a fresh repo instead of extending Timbre
Retake's core is a timeline spec, assets and render jobs; Timbre's is recordings
in SQLite. Specific Timbre pieces (provider behaviour, DSP, WAV encoder,
recorder, session mixer) are copied in when a phase needs them.
**Cost:** some re-setup work (Nix, CI, project skeleton).

## D2. Stack: Elixir/Phoenix + Rust + React, Postgres
Elixir orchestrates slow, failing, paid provider calls and pushes progress live.
Rust does rendering and media work. Postgres instead of SQLite because render
workers and the API will be separate processes later.
**Cost:** two toolchains plus a database to run locally.

## D3. Spec first
The video is a JSON document (`spec/video.schema.json`). The pipeline writes
it, the renderer reads it, the edit agent (Phase 3) changes it. Intent is
stored separately from resolved assets so edits can invalidate precisely.
**Cost:** format changes need version bumps and migrations.

## D4. Renderer is a Rust binary called from Elixir as a Port
Spec in, MP4 out, progress lines on stdout. Crashes in the renderer can't take
down the BEAM, and it can later run on separate machines unchanged.
**Cost:** process startup per render; streaming progress needs a small line protocol.

## D5. Providers by capability, bring your own key
Capabilities (llm, tts, stt, stock, music) map to providers through
`config/providers.toml`, with profiles (`free`, `dev`, `test`). One
OpenAI-compatible adapter covers most LLM/TTS/STT services. Keys come only
from environment variables.
**Cost:** lowest-common-denominator API surface; provider-specific features need their own adapter.

## D6. Every generated asset is cached by request hash
`request_hash = sha256(provider, model, normalised request)`. Same request,
same asset, no provider call. Protects free-tier quotas from day one and is the
base for Phase 2's scoped regeneration.
**Cost:** cache invalidation rules must be explicit; non-deterministic providers return the cached result, not a fresh one, unless forced.

## D7. Storage behind a behaviour
`Retake.Storage` with a local-disk implementation now, S3-compatible later.
**Cost:** none meaningful.

## D8. Tests never touch the network
The `test` profile replays recorded provider responses and fails on any
unrecorded call.
**Cost:** recordings must be refreshed when adapters change.

## D9. Dev environment: WSL2 Ubuntu + Nix flake
The toolchain (Elixir 1.18/OTP 27, Node 22, Rust stable, FFmpeg, Postgres 17,
just) is pinned in `flake.nix` + `flake.lock`, same shape as the Timbre
scaffold; CI uses the same flake. The repo lives on the WSL Linux filesystem.
All commands are Linux/bash; the justfile uses bash.
**Cost:** Nix install in WSL; native Windows is unsupported; large first download.

## D10. Renderer: Rust composites, FFmpeg decodes and encodes
FFmpeg decodes inputs to raw frames; Rust draws each output frame (scale,
motion, text, fades) with a 2D library (tiny-skia); raw frames are piped to
FFmpeg to encode. The compositor is written behind a small interface so a GPU
(wgpu) or WASM backend can follow in a later phase.
**Cost:** real Rust work in F03/F04; piping raw 1080x1920 frames costs throughput.

## D11. Postgres, not SQLite
Follows D2. Unlike the Timbre assignment, which used SQLite. Local dev uses a
Postgres cluster in `.pg/` (`just pg-start`), CI uses the Nix-provided one.
**Cost:** a running database for dev and tests.

## D12. Determinism scope
Byte-identical output (rule 3, F06) is guaranteed only for the same renderer
version and the same pinned FFmpeg build (via `flake.lock`) on the same CPU
architecture. FFmpeg is run single-threaded with bitexact flags.
**Cost:** slower encode; output may differ across FFmpeg versions or architectures.

## D13. A video clip shorter than its scene freezes on its last frame
The renderer holds the final decoded frame until the scene ends. Chosen over
looping (can show a visible jump, more code) and rejecting (real stock clips are
often shorter than the narration). Documented in `spec/SPEC.md`.
**Cost:** a long freeze looks like a pause. The stock step (F11) should prefer
clips at least as long as the scene.

## D14. The renderer warns and skips spec features whose feature is not built yet
Until each lands, the renderer prints `warning:` lines on stderr and renders
without: voice-over and music audio (F05), captions, overlays and non-cut
transitions (F04). A crossfade becomes a cut. Each warning goes away with the
feature that implements it.
**Cost:** a render can silently differ from the spec's intent. Elixir (F07) must
surface the warnings, and the checks in each feature's tests must fail if a
warning remains.

## D15. Validation is split: Elixir is the gate, Rust parses strictly
`Retake.Spec` (F01) enforces ranges, patterns and semantic rules. The renderer
parses the spec into strict typed structs (unknown fields and wrong types are
rejected, enums are checked) plus sanity checks (spec_version, 1080x1920, fps),
and fails clearly on anything it cannot proceed without (missing asset file).
No JSON Schema crate in Rust.
**Cost:** two parsers for one format; numeric ranges are unchecked in Rust, so a
spec can pass Rust and fail F01. A cross-check test uses the shared examples.

## D16. Provider usage counters live in memory, behind one module
Rate-limit windows (minute, hour, day, month) and budget spend are kept by
`Retake.Providers.Usage`, a GenServer. Reservations are atomic: the check and the
count happen in one call, so parallel scenes cannot both slip under a limit. The
day budget and the day/month rate windows are rolling (24 h, 30 days), not calendar.
**Cost:** counters reset when the app restarts, so a restart forgets today's usage.
A `provider_calls` table (also the audit log the Phase 1 criteria want) replaces
the module's internals later; callers do not change.

## D17. `toml_elixir` parses `config/providers.toml`
Elixir has no built-in TOML parser. `toml_elixir` is maintained (TOML 1.0) but
less widely used than `toml`, which has not been updated since 2022.
**Cost:** a small dependency on a less popular package; swap it if it goes stale.

## D18. `request_hash` is sha256 of Python-style canonical JSON of `[provider, model, request]`
Keys sorted, separators `", "` and `": "`, non-ASCII escaped as `\uXXXX`. This is
exactly how every `request_hash` in `spec/examples/explainer.json` was made, so
those examples are the golden tests and existing hashes stay valid.
**Cost:** floats must print the way Python prints them for typical values (`1.0`,
`0.5`); exotic floats (`1e-5`) may hash differently, so requests should avoid them.
A change to the scheme invalidates every cache entry.

## D19. The request cache is one JSON file per request hash
`<cache root>/<hex>.json` holds the provenance (provider, model, request,
request_hash, created_at, cost) and the result (a JSON value, or a pointer to a
stored asset). Plain files: inspectable and no migration. A missing asset or a
corrupt entry counts as a miss and is repaired. Failures are never cached.
**Cost:** no single-flight: two identical concurrent requests can both call the
provider. Postgres can replace the files when workers become separate processes.

## D20. Assets are stored as `store://assets/<sha256 hex>.<ext>`
Content-addressed, so the same bytes are stored once and the uri is its own
integrity check (`Storage.verify`). The extension is kept because some readers
(the renderer's image decoder) pick the format from it; it is validated
(`[a-z0-9]{1,8}`) and uris are parsed strictly, so no path can escape the root.
Writes go to a temp file and are renamed into place.
**Cost:** the same bytes with a different extension are two entries.

## D21. Pipeline steps call providers only through `Retake.Providers.Client`, and a reply is validated before it is cached
`Client.call/4` resolves the providers, looks in the request cache for each in turn,
calls them with fallbacks, rate limits and the budget, and stores the answer with its
provenance. Its `:validate` option runs on every fresh answer before storing: a reply
that fails counts as that provider failing and is never cached. Otherwise a malformed
LLM reply would be served from the cache on every retry. The script step retries a
rejected reply with the errors spelled out, up to 3 attempts; a retry is a different
request, so it has its own cache entry.
**Cost:** a brief whose first reply is always invalid pays for a failed call each run
(the good retry is cached under the retry's request, not the original); an invalid
answer is not charged to the budget even though it cost tokens.

## D22. Stock footage is two cached provider calls: search, then download
A stock search returns JSON candidates; the chosen candidate's file is a second call
that returns bytes into `Retake.Storage`. Both go through `Retake.Providers.Client`,
so both are cached and rate-limited, and pipeline code never makes an HTTP request.
The download request carries the query and rank, so the stored asset's provenance
says how it was found. The adapter only downloads from the stock service's own
hosts (https, an allowlist), because the URL comes from an API response.
**Cost:** a download counts against the provider's rate limit like a search does;
the same file found by two queries is downloaded twice (storage keeps one copy).

## D23. A video job is one database row, run by one background process, and is not resumed after a restart
`Retake.Videos.Runner` runs `Retake.Pipeline` under `Retake.TaskSupervisor`, and its events
come back to the runner process, which alone writes the row (progress as a JSON column, kept by
the pure `Retake.Videos.Progress`) and broadcasts on PubSub `video:<id>`. A crash in the pipeline
becomes a failed job. Every event is broadcast; the row is written on each event except render
progress, which is written every 5%. When the app starts, jobs left queued or running are marked
failed ("the app stopped"): the user asks again, and the request cache makes the repeat cheap.
`progress` leaves out server file paths: a finished video is reached by its `video_url`.
**Cost:** no job queue, no limit on jobs at once (each job already runs 3 scenes at a time, and the
providers' rate limits and budget are shared through `Retake.Providers.Usage`), and a restart loses
the render in progress.

## D24. The web app is plain React with hash routes and a Phoenix channel that pushes whole state
No UI library, no router, no state library: Tailwind v4 with the design tokens in `index.css`, three pages
chosen by `#/`, `#/projects`, `#/videos/:id`, and Geist loaded from Google Fonts (the mockups' choice).
`RetakeWeb.VideoChannel` (`video:<id>`) pushes the whole job after joining and when its status changes
(`"video"`), and the whole progress map each time the runner writes it (`"progress"`); the page replaces
what it has and keeps no copy of `Videos.Progress.record/2`. The channel is joined after `join/3` returns,
so the first snapshot is read in `:after_join` (an event may arrive twice, never be lost). Render progress
reaches the page only every 5%, like the row. The socket has no authentication: v1 is a single-user,
self-hosted app, and `/api` has none either. The page shows only what the API can say: no spend bar or
cost (no cost in the job JSON), no voice, captions or music options (the API takes none), no Cancel
(there is none), no Providers page (no endpoint).
**Cost:** the fonts need the network (self-host them to run fully offline); a render bar moves in 5% steps;
anyone who can reach the server can watch any job; a hash route needs no server setup but is not a
pretty address.

## D25. The `image` capability is optional in a profile, and its presence means "generated first, stock as the fallback"
A profile with an `image` slot makes an image for every scene that has an `image_prompt`; any
failure (refusal, rate limit, spent budget, bad reply) falls back to stock for that scene with a
warning, and a missing key or a missing slot falls back silently. A profile without the slot is
stock only, so existing `providers.toml` files keep loading. There is no separate `visuals`
setting.
**Cost:** no per-video choice between generated and stock (the UI has none to offer yet); a
video whose images keep failing quietly becomes a stock video, visible only in its warnings; an
existing `config/providers.toml` does not get the new provider until its owner adds it.

## D26. Spec 0.2: `scenes[].intent.image_prompt`, with a 0.1 migration
Generation needs a longer, richer sentence than a stock search phrase, and rule 4 keeps intent
apart from assets, so the prompt is a new optional intent field, not provenance only. A 0.1 spec
is valid as 0.2 once its version string changes; `Retake.Spec.migrate/1` does that on load. The
Rust renderer reads only 0.2.
**Cost:** a format bump across the schema, SPEC.md, examples, fixtures, Elixir and Rust; stored
jobs keep their 0.1 spec until something loads them.

## D27. Cloudflare Workers AI (FLUX.1 schnell) is the first image provider, with its own adapter
The only hosted free tier checked against primary docs (10,000 Neurons a day, no card). It speaks
its own API (token plus account id in the URL), so it gets a provider-specific adapter (D5); the
account id is read from an environment variable named in the config. Gemini's image models have
no free tier on Google's pricing page.
**Cost:** the free allowance and the model list are Cloudflare's to change. The model returns
1024x1024 images (measured), so `cover` fit on a 1080x1920 video shows about 56% of a picture's
width and upsamples it about 1.9x; the script asks for the subject in the middle half and the
step warns. One more account and two environment variables for the user.

## D28. The scene engine draws shots in a sandboxed headless Chromium, frame by frame
`engine/` calls `seek(t)` on a shot and captures each frame, so a slow frame changes the render
time and not the video. Shot code can come from a model, so the page is treated as hostile: the
Chromium sandbox must start or the engine stops; the process gets no provider keys; and the
network is closed by a dead proxy, the WebRTC policy, a content security policy and request
blocking together, because request blocking alone let WebSocket and WebRTC out (measured).
WebGL runs on SwiftShader, so the picture does not depend on the computer's GPU.
**Cost:** Chromium in the Nix shell (about 320 MB); no root, and on Ubuntu 24.04 a sysctl for user
namespaces (CI sets it); software WebGL is slow for large scenes (see PROGRESS.md).

## D29. Two frame sizes, chosen in the brief; the MP4 is BT.709
`Retake.Format` is the one place that maps `vertical` and `horizontal` to a frame size and a
picture orientation. The spec stores only the size, so the renderer does not know the names. The
schema permits each side separately; the rule that the pair is one of the two sizes is a semantic
rule, because JSON Schema would report it as an unreadable `oneOf`. Image requests say
`orientation` only for a horizontal video, so cached vertical pictures stay valid. The renderer
now converts to BT.709 and writes the tags; before, FFmpeg used BT.601 without saying so, and
#22C55E was shown as #15AE5B. A clip that does not name its matrix is read as BT.709 from 720 lines
(its short side) and as BT.601 below.
**Cost:** every video rendered again differs in colour from the old one. One more `ffprobe` per
clip. An untagged clip that breaks the usual rule is shown slightly wrong. FLUX.1 schnell makes only
square pictures, so a horizontal video crops their top and bottom.

## D30. Animated scenes: templates that a model fills in, drawn by the engine as a provider
After the script, one LLM call (the storyboard) selects a template and its values for each scene.
It sees the full script, so names stay the same between scenes. `engine/templates/catalog.json` is
the one place for the use, the JSON Schema and an example of each template; Elixir validates with it
and makes the model's reference text from it. It is JSON Schema and not zod (the plan said zod),
because Elixir reads it directly and there is no export step. A scene whose values stay wrong
after three attempts shows its words as a `statement`.

The engine is the `motion` capability with the adapter `scene_engine`, so the cache, the provenance
and the fallback rules are the same as for other assets. The cache key has a hash of the engine's
source and of `config/look.json`: a change to the engine draws all scenes again. An animated scene has
its voice first. Its clip is as long as the voice, and the parts appear when the voice says one
of their words. Two diagrams in sequence that share two or more parts are drawn as one picture that
changes.
**Cost:** one more LLM call. A scene is not drawn in parallel with its voice. A word match can
select the wrong word. A small change in the engine draws every scene of an old video again. A number
that is not in the topic gives a warning, not an error.

## D31. A command-line program can be the LLM
The adapter `command` starts a program such as `claude -p` or `codex exec`, sends the prompt to its
stdin and reads the reply from its stdout. The full command is in `config/providers.toml`, so a new
program needs no code. The program uses its own login, runs in an empty folder and sees no keys of
other providers. The command is a part of the cache key.
**Cost:** the JSON schemas are not sent, because each program has different options and rules for
them; the prompt describes the JSON, and the pipeline validates the reply and asks again. The roles
of the messages become one text. Tokens and cost are not recorded. A new version of a program can
change its options.

## D32. The graphics card is an option, not the default
`--gpu` (or `gpu = true` for the scene engine in `config/providers.toml`) draws with the graphics card.
Under WSL it uses Mesa's `d3d12` driver from the pinned Nix packages. The engine stops if it finds only
software drawing. `--jobs N` draws N frames at the same time in N browsers, with the same result.
**Cost:** pictures from a graphics card can differ a little between computers and drivers, so D12 holds
only without `--gpu`. Chromium's GPU process has no sandbox in this mode, because the sandbox blocks the
GPU of WSL; the page that runs the shot keeps its sandbox. Do not use `--gpu` for shot code that a model
wrote and nobody read. The Nix shell becomes larger by the size of Mesa.

## D33. The speech provider can give the times of the words
ElevenLabs returns the time of each character. The adapter makes words from them, as `details` of the
cache entry, and the voice step uses them in place of a transcription. The words are then the words of
the script: "14:00" stays "14:00". Without times, the step transcribes the audio as before.
**Cost:** a cache entry has one more field, which is not in the provenance of the asset. The character
times come from the service and are not checked against the audio. The profile `studio` has no fallback
for the voice, so a failure of ElevenLabs stops the video.
