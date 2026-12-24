# Retake

A self-hostable AI video generator: type a prompt, get a short vertical
(1080×1920) or horizontal (1920×1080) MP4 with narration, using your own provider API keys.

**Status: early prototype.** Prompt to MP4 works end to end. The renderer
draws hard cuts only, with no captions, text overlays or music yet. Editing a
video after it is made (the long-term goal: change one scene, regenerate only
that scene) is not built.

## Architecture

```
 web/ (React)            api/ (Elixir / Phoenix)                       crates/retake_render (Rust)
┌──────────────┐  HTTP  ┌──────────────────────────────────────────┐   ┌─────────────────────────┐
│ Create       │──────▶ │ POST /api/videos → Videos.Runner (Task)  │   │ spec.json → frames      │
│ Generating   │◀────── │   Pipeline:                              │   │  timeline: ms → frames  │
│ Result       │ socket │    script (LLM)                          │   │  compose: fit + pan/zoom│
│ Projects     │progress│    per scene, in parallel:               │   │  (tiny-skia)            │
└──────────────┘        │      visual (image gen | stock) + voice  │   │ FFmpeg in:  decode clips│
                        │        (TTS → WAV → STT word timings)    │   │ FFmpeg out: H.264 + AAC │
                        │    assemble → validated JSON spec ───────┼──▶│ stdout: progress, done  │
                        │    render (Port, separate OS process) ◀──┼───│                         │
                        │ Providers.Client: request cache, rate    │   └─────────────────────────┘
                        │   limits, fallbacks, budget              │
                        │ Storage: content-addressed asset files   │
                        │ Postgres: videos table                   │
                        └──────────────────────────────────────────┘
```

The JSON video spec (`spec/`) is the contract between the two halves: Elixir
writes and validates it against a JSON Schema, Rust parses it into typed
structs and renders it.

| Component | Stack |
|---|---|
| `api/` | Elixir 1.18 / OTP 27, Phoenix 1.8 (JSON API + Channels), Ecto + Postgres 17, Req, jsv (JSON Schema) |
| `crates/retake_render/` | Rust (stable), tiny-skia for compositing, `image` for decoding stills, FFmpeg as child processes for video decode and H.264/AAC encode |
| `web/` | React 19, Vite 7, TypeScript, Tailwind 4, `phoenix` JS client |
| Tooling | Nix flake (pinned toolchain incl. FFmpeg), `just`, GitHub Actions CI |

## What works

- **Prompt → MP4**, from the web UI (`just dev`) or the CLI (`just video "topic"`).
- **Script step**: an LLM writes the title and scenes (narration, stock search
  phrase, image prompt) as structured output, validated, retried up to 3 times.
- **Animated scenes**: an LLM storyboard selects a template for each scene (large text, number,
  list, bars, comparison, timeline, system diagram), and the scene engine in `engine/` draws it
  to the length and the words of the voice-over. This is the default profile.
- **Pictures and footage** (without the `motion` slot, or if the engine fails): a generated image per scene (Cloudflare Workers AI / FLUX) when
  keys are set, otherwise, or on any failure, stock video/photo from Pexels or
  Pixabay.
- **Voice**: TTS (Kokoro, local) to WAV, then speech-to-text (Groq Whisper)
  for word timings; scene length is set from the audio length.
- **Renderer**: still images with slow pan/zoom, video clips (trimmed,
  resampled, last frame held), cover/contain fit, voice-overs mixed at their
  offsets into one AAC track.
- **Provider layer**: every call goes through one client with a
  content-hash request cache (a repeated request is free), per-provider rate
  limits, fallbacks and a budget. Profiles in `config/providers.toml` choose
  the providers.
- **Web UI**: create a video, watch each step live over a websocket, play and
  download the result, list past videos.
- **Tests**: Rust, Elixir and web suites run offline (recorded/scripted
  provider responses, small CC0 fixture media) in CI.

## Known gaps

- Renderer: transitions are rendered as hard cuts; captions, text overlays and
  music are ignored (the renderer prints a warning for each).
- Output is not yet byte-for-byte deterministic: FFmpeg runs with default
  threading and no bitexact flags, although the spec format is designed for it.
- No editing. The spec keeps each scene's intent apart from its generated
  assets so that "regenerate only what changed" is possible, but nothing uses
  that yet. The web UI is create-and-watch only.
- Generated video clips are not started.
- Word timings come from Whisper's transcript, not aligned to the script text.
- Quality is rough: stock footage often matches the narration loosely and
  landscape clips are cropped to portrait.
- No auth, no multi-user, no cancel button, no cost display in the UI.
- Linux (or WSL2) only; the toolchain comes from Nix.

## Run locally

Needs Linux or WSL2, [Nix](https://nixos.org/download) with flakes, and Docker
(for the local TTS server). Run as a normal user, not root (Postgres's
`initdb` refuses root).

```sh
git clone https://github.com/shubhamojha1/retake && cd retake
nix develop --impure          # or: direnv allow. First run downloads the toolchain.
just setup                    # npm ci, cargo fetch, mix deps + database, config/providers.toml
just test                     # offline: web, Rust and Elixir suites
```

To make a real video you need provider keys in the environment (never in
files; see `config/providers.example.toml`):

```sh
export GROQ_API_KEY=...       # script (LLM) and transcription, free tier
export PEXELS_API_KEY=...     # stock footage (and/or PIXABAY_API_KEY)
# optional, generated images: CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID

just kokoro                   # local TTS on :8880 (Docker); wait until it answers
just dev                      # API on :4010, web on http://localhost:5173
# or, without the UI:
just video "why tea is good for you"   # writes .retake/out/<id>.mp4
```

`just --list` shows every command (render a spec directly with
`just render fixtures/specs/cuts.json`, run single pipeline steps, etc.).

## Repository map

- `api/`: Phoenix app: pipeline, providers, storage, cache, render Port, API, Channels.
- `crates/retake_render/`: the renderer (library + CLI).
- `web/`: the UI.
- `spec/`: the video format: JSON Schema, `SPEC.md`, examples.
- `fixtures/`: small CC0 media and specs used by tests.
- `docs/`: roadmap, v1 plan, UI mockups. `DECISIONS.md` records design
  choices and their cost; `PROGRESS.md` is the build log; `features.json` the
  work queue.
