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
- **Pictures and footage** (without the `motion` slot, or if the engine fails): a
  generated image per scene (Cloudflare Workers AI / FLUX) when keys are set, otherwise, or
  on any failure, stock video/photo from Pexels or Pixabay.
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

`just --list` shows every command.

## Test each step

Run these in the Nix shell, from the top folder of the repository. Results that
come from a provider are cached: the same request again is free.

| Step | Command | Needs |
|---|---|---|
| Script | `just script --seconds 30 "how a cache works"` | `GROQ_API_KEY` |
| Script and scene plan of an animated video | `just storyboard --profile claude "how a cache works"` | Claude Code, with a login |
| Voice and word times | `just voice "Tea calms the mind."` | `just kokoro`, `GROQ_API_KEY` |
| Animated scene | `just shot diagram --format horizontal --preview` | Nothing |
| Stock footage | `just stock "steaming tea cup"` | `PEXELS_API_KEY` or `PIXABAY_API_KEY` |
| Generated image | `just image "a calm sea at sunrise"` | `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` |
| Render a spec | `just render fixtures/specs/cuts.json` | Nothing |
| Check the rendered file | `just probe-check fixtures/specs/cuts.json` | `just render` first |
| Full video | `just video --format horizontal --seconds 24 "how a cache works"` | `just kokoro`, `GROQ_API_KEY` |
| Web app | `just dev`, then open http://localhost:5173 | As for the full video |

`just script` uses the script prompt for footage and pictures. `just storyboard` and
`just video` use the one for animated scenes.

### Select the LLM

| Profile | Script and scene plan by | Needs |
|---|---|---|
| `free` (default) | Groq, then Ollama | `GROQ_API_KEY` |
| `claude` | Claude Code (`claude -p`) | `claude`, with a login |
| `codex` | Codex (`codex exec`) | `codex`, with a login |
| `studio` | Claude Code, with the ElevenLabs voice | `claude`, `ELEVENLABS_API_KEY` |
| `dev` | Ollama | Ollama |

Add `--profile claude` to `script`, `storyboard` or `video`. To set the model, or to use a
different program, change `[providers.claude-code]` or `[providers.codex]` in
`config/providers.toml`. The calls count toward the limits of your plan. Voice and word times
do not come from the LLM: a full video still needs Kokoro and Whisper.

### Options

| Command | Options (default) |
|---|---|
| `script` | `--seconds N` (45), `--language CODE` (en), `--tone TEXT`, `--audience TEXT`, `--json` |
| `storyboard` | `--format vertical\|horizontal` (vertical), `--seconds N` (45), `--language`, `--tone`, `--audience`, `--save DIR` (one file for each scene, and the `just shot` command to draw it), `--json` |
| `voice` | `--offset MS` (300), `--padding MS` (500), `--json` |
| `shot` | `--format vertical\|horizontal` (vertical), `--quality draft\|standard\|high` (standard), `--fps 24\|25\|30` (30), `--preview` (plays in all players), `--stills N` (one picture of N moments), `--input FILE`, `-o FILE` |
| `stock` | `--narration TEXT`, `--min-width N` (1080), `--json` |
| `image` | `--width N --height N` (FLUX.2), `--steps N` (FLUX.1), `--force` (do not use the cache) |
| `video` | `--format vertical\|horizontal` (vertical), `--seconds N` (45), `--language`, `--tone`, `--audience`, `--output FILE`, `--concurrency N` (3), `--json` |

`script`, `storyboard`, `voice`, `stock`, `image` and `video` also have `--profile NAME` and
`--config FILE`. For them, relative paths start from `api/`.

`just` removes quotes. If a text has an apostrophe or other special characters, or an
option has more than one word, use `mix`:

```sh
cd api && mix retake.video --tone "calm and clear" "why DNS doesn't always fail over"
```

### Animated scenes

- Templates: `statement`, `big-number`, `list`, `bars`, `compare`, `timeline`, `diagram`.
- Shots in free code: `gpu-turn`, `gpu-rack`, `data-pipeline`, `time-breakdown`, `randomness`.
  Add `/v1` for the first version.

Draw all templates:

```sh
for t in statement big-number list bars compare timeline diagram; do
  just shot $t --format horizontal --preview
done
```

Use your own values. Paths start from `engine/`, and the fields of each template are in
`engine/templates/catalog.json`:

```sh
echo '{"durationMs": 5000, "props": {"text": "The second request is fast.", "emphasis": "fast."}}' > .retake/scene.json
just shot statement --input ../.retake/scene.json --format horizontal --preview
```

Draw the scenes that an LLM planned, without voice:

```sh
just storyboard --profile claude --format horizontal --save ../.retake/plan "how a cache works"
# then run the `just shot` commands that it prints
```

### A shot with a voice

```sh
just voice --profile studio --file ../script.txt --save ../.retake/voice.json
just shot azure-dns/short --input ../.retake/voice.json --preview
```

ElevenLabs gives the times of the words, so Whisper is not necessary. The voice, the model and
`stability` are in `[providers.elevenlabs]`. The same text and settings come from the cache, free.

### Draw with the graphics card

```sh
just gpu-check                                          # prints the name of the card
just shot cache-look/solid --format horizontal --preview --gpu --jobs 4
```

- With two cards: `export MESA_D3D12_DEFAULT_ADAPTER_NAME=NVIDIA`.
- For `just video`: set `gpu = true` and `jobs = 4` at the scene engine in `config/providers.toml`.
- `--jobs` alone also works, without a graphics card.

### Where the results are

| Result | Folder |
|---|---|
| Clips and pictures from `shot` | `.retake/shots/` |
| Voice, footage and images | `.retake/store/` (the command prints the path) |
| Videos, and the spec of each video | `.retake/out/` |

`just render` accepts only specs with `file://` assets, such as the ones in `fixtures/specs/`.
It does not accept the `.spec.json` files in `.retake/out/`.

To open a folder from WSL: `explorer.exe "$(wslpath -w .retake/shots)"`.

## Repository map

- `api/`: Phoenix app: pipeline, providers, storage, cache, render Port, API, Channels.
- `crates/retake_render/`: the renderer (library + CLI).
- `engine/`: the scene engine: templates and shots in code, drawn into clips.
- `web/`: the UI.
- `spec/`: the video format: JSON Schema, `SPEC.md`, examples.
- `fixtures/`: small CC0 media and specs used by tests.
- `docs/`: roadmap, v1 plan, UI mockups. `DECISIONS.md` records design
  choices and their cost; `PROGRESS.md` is the build log; `features.json` the
  work queue.
