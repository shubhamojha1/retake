# Native video generation: specification and plan

Status: draft for approval. No code is changed yet.
Writing style: this document follows ASD-STE100 writing rules.

This document is a plan. The video format is in `spec/SPEC.md`.

## 1. Purpose

Retake will make its own visuals with code. An LLM writes the content of a
scene. A local engine draws the scene as animation, 2D graphics or 3D graphics.
Stock footage becomes a fallback.

The work has two parts:

- **Part A:** the standalone pipeline. A prompt goes in. An MP4 comes out.
- **Part B:** the agentic video editor in the browser. Part B starts after
  Part A passes its exit test (section 11).

## 2. Scope

### In scope for Part A

1. Scenes that code draws: text, shapes, charts, diagrams, SVG and three.js.
2. Two formats: vertical (1080x1920) and horizontal (1920x1080).
3. Voice-over from ElevenLabs or from an open-source model.
4. Captions that follow the words of the voice-over.
5. A free choice of model for each job, through `config/providers.toml`.

### Not in scope for Part A

- Output larger than 1080p.
- Videos longer than 3 minutes. This is the current limit.
- Avatars and lip-sync.
- A video diffusion model. F17 stays in the queue as an option.

### Limit of this method

Code makes good explainers, charts, diagrams, titles and stylised 3D.
Code does not make realistic footage of people or places. For those scenes, use
an image model, a video model or stock footage. An open-source image or video
model can run locally, but it usually needs a GPU.

"Native" does not mean "no models". The pipeline always needs an LLM and a
text-to-speech model. Both can run locally.

## 3. Current state

| Item | Now | Effect on this plan |
|---|---|---|
| Visuals | Generated image, then stock | Add a `motion` source before these two |
| Format | 1080x1920 is fixed in the schema, in Rust and in Elixir | Make it a choice of two |
| Step order | Visual and voice run at the same time | Voice must run first. The animation needs its length and word times |
| Voice | Any OpenAI-compatible server. Default is Kokoro | Add an ElevenLabs adapter |
| Word times | Whisper reads the audio again | ElevenLabs returns times directly. No Whisper call is necessary |
| Captions, overlays | In the spec, but not drawn (F04) | Section 7 |
| Renderer | Rust joins images and video clips | Almost no change. A motion scene arrives as a video clip |
| Cache, budget, provenance | Works for all providers | Use it again without a new design |

## 4. Design

```
prompt + format
      |
   script (LLM)            title, style, scenes, visual type for each scene
      |
   voice (TTS)             audio, length, word times          [each scene]
      |
   visuals                 motion -> image -> stock           [each scene]
      |      \
      |       motion: code model writes the scene
      |               scene engine draws it (headless Chromium)
      |               result: a video clip in storage
      |
   assemble                JSON spec 0.3
      |
   Rust renderer           scenes + captions + audio -> MP4
```

### Main decision

The scene engine makes one clip for each scene. The Rust renderer joins the
clips. The engine does not make the full video.

Reasons:

1. Motion, image and stock scenes can be in the same video.
2. The renderer, its timing and its audio stay as they are.
3. If one scene changes, Retake draws only that scene again. Part B needs this.

Cost: a motion scene is encoded two times. Use a near-lossless codec for the
clip to keep the quality.

## 5. Scene engine

New folder: `engine/`. Language: TypeScript. It runs on Node and headless
Chromium. Elixir starts it as a separate process, as it does for the renderer.

### 5.1 Scene contract

A scene is one JavaScript module:

```js
export async function setup(ctx) { /* make the objects */ }
export function seek(t) { /* draw the frame at time t, in seconds */ }
```

`ctx` contains: `width`, `height`, `fps`, `durationMs`, `seed`, `words`,
`theme`, `props`, `random()` and the permitted libraries.

Rules for a scene:

1. `seek(t)` must give the same picture for the same `t`.
2. `seek(t)` must not depend on the frame before it.
3. The scene must not use `Date`, `Math.random`, timers or CSS animation.
4. The scene must not use the network.
5. The scene must read its size from `ctx`. It must not contain fixed sizes.

These rules make the output repeatable. They also let the browser editor move
to any point in a scene.

### 5.2 Two levels

| Level | The model writes | Use |
|---|---|---|
| 1. Template | JSON values for a tested template | Default. Small open-source models can do this |
| 2. Free code | A complete scene module | For scenes that no template can show. Needs a strong code model |

Build level 1 first. It gives a dependable result with weak models. It is also
the fallback when free code fails.

First templates: title, key points, large number, bar chart, line chart,
process diagram, comparison, timeline, quote, 3D object, 3D particles,
and location card. Each template must support both formats.

### 5.3 Libraries

Use three.js, D3 and a small set of our own easing functions. Bundle the fonts.
Pin all versions. Make the Chromium version part of the Nix flake.

Do not use Remotion as the base. Its licence requires payment from companies
with more than 3 employees. Retake is open source, so its users would get this
limit too. HyperFrames (HeyGen, Apache 2.0) has the same basic idea as this
engine. Compare it with our engine in milestone A0 before we build more.

### 5.4 Check and repair loop

1. Check the code against the rules (static check).
2. Draw 5 test frames at low resolution.
3. Reject the scene if:
   - the code causes an error,
   - a frame is empty,
   - all the frames are the same,
   - the same time gives two different pictures,
   - text goes out of the safe area.
4. Send the errors to the model and ask for a correction. Do this 2 times
   maximum.
5. If the scene still fails, use a template. Then use an image. Then use stock.
6. Record the reason as a warning on the video.

A video must not fail because one animation fails.

### 5.5 Safety

**WARNING:** The engine runs code that a model wrote. A bad prompt can cause
harmful code. Treat all scene code as untrusted.

1. Block all network access from the page.
2. Keep the Chromium sandbox on. Do not run the engine as root.
3. Give the process no API keys and no access to other files.
4. Set a time limit and a memory limit for each scene.
5. In the browser editor, run scenes in a sandboxed iframe with its own origin.
   The Retake API has no login. Without the iframe, scene code could call it.

Level 1 templates do not run model code. This is one more reason to use them
as the default.

## 6. Models

Each job is a slot in a profile. To change a model, change one line.

| Slot | Job | Cloud example | Local example |
|---|---|---|---|
| `llm` | Script and template values | Groq | Ollama |
| `code` (new, optional) | Free scene code | A strong code model | A code model on Ollama or vLLM |
| `tts` | Voice-over | ElevenLabs (new) | Kokoro |
| `stt` | Word times, when `tts` gives none | Groq Whisper | Whisper server |
| `motion` (new, optional) | Draw a scene | not applicable | `scene_engine` |
| `image` | Pictures | Cloudflare FLUX | An open image model server (new adapter) |
| `stock` | Fallback | Pexels, Pixabay | none |

- If a profile has no `code` slot, use only templates.
- If a profile has no `motion` slot, the pipeline does what it does today.
- `scene_engine` is an adapter behind `Retake.Providers.Client`. Thus the cache,
  provenance and test fakes work without new code.
- The cache key for a clip contains: engine version, scene code or template
  values, size, fps, length, word times and seed.

### ElevenLabs adapter

- Endpoint: `POST /v1/text-to-speech/{voice_id}/with-timestamps`.
- It returns the audio and the start and end time of each character. Group the
  characters into words.
- An adapter can now return JSON or bytes, not both. Add an optional metadata
  field to the adapter result and to the cache entry.
- The pipeline needs WAV. Request PCM and add a WAV header in Elixir.
- 44.1 kHz PCM needs the Pro plan. Make the format a setting, with a lower rate
  as the default. Do a test of which rates your plan permits.
- Report the cost of each call, so that the budget limits work. The default
  limit is 0.50 USD for each video.
- The free plan does not permit commercial use, and it requires attribution.

## 7. Captions and text

F04 plans to draw text in Rust. The browser already draws text well, and the
editor preview needs the same captions.

Recommendation: the engine draws captions and overlays as a transparent layer.
The Rust renderer puts the layer on top of each scene.

- Advantage: one implementation for the video and for the editor preview.
- Cost: the renderer must read a clip with transparency. Each frame with
  captions goes through Chromium.

Transitions (crossfade, fade through black) stay in Rust.

## 8. Formats

| Name | Size | Use |
|---|---|---|
| `vertical` | 1080x1920 | Shorts, Reels, TikTok. Default |
| `horizontal` | 1920x1080 | YouTube |

This part is small, but it touches many files:

| Area | Change |
|---|---|
| `spec/video.schema.json`, `spec/SPEC.md`, examples | Permit the two sizes. Set version 0.3 |
| `api/lib/retake/spec.ex` | Move 0.2 specs to 0.3. The old size stays valid |
| `crates/retake_render/src/spec.rs` | Accept the two sizes |
| `api/lib/retake/pipeline/assemble.ex` | Use the size of the brief |
| `api/lib/retake/pipeline/script.ex` | Tell the model the format. Now it says "vertical" |
| `api/lib/retake/pipeline/stock.ex` | Search and sort by the correct orientation |
| `api/lib/retake/pipeline/images.ex`, `config/providers.example.toml` | Send the size with each request. Now the config fixes it |
| Video API, `mix retake.video` | Add `format` |
| `web/src/screens/Create.tsx`, `Result.tsx`, `VideoCard.tsx` | Add the choice. Show the correct shape |
| `fixtures/`, tests | Add one horizontal fixture |

## 9. Changes to the video spec (0.3)

1. `output`: 1080x1920 or 1920x1080.
2. `scenes[].intent.motion` (optional): `level`, `template`, `props`, or the
   description for free code.
3. Scene code is stored as an asset. The clip refers to it in its provenance.
4. `capability` gets the new values `motion` and `code`.
5. A caption layer asset (section 7).

Intent and assets stay separate (AGENTS.md rule 4).

## 10. Test of the main risk

I did a small test on 2026-12-23: headless Chromium, 4 CPU cores, no GPU,
one page, 15 frames for each case, two runs.

| Scene | Size | Time for each frame | Calculated time for 45 s at 30 fps |
|---|---|---|---|
| 2D SVG, 60 moving shapes | 1920x1080 | 51 ms | 1.2 minutes |
| three.js, lights and shadow | 1920x1080 | 131 ms | 2.9 minutes |
| three.js, lights and shadow | 1080x1920 | 155 ms | 3.5 minutes |

- Each frame was identical in the two runs.
- The time includes the screen capture. It does not include video encoding.
- The sample is small and the scenes are simple. Complex scenes will be slower.

Result: the method is possible without a GPU. To decrease the time, draw two or
more scenes at the same time.

Not tested: other computers, long scenes, scenes that a model wrote, and
transparent capture.

## 11. Milestones

Do one milestone at a time. Each milestone gets an entry in `features.json`.

### Part A: standalone pipeline

| ID | Work | Size | Complete when |
|---|---|---|---|
| A0 | Engine test. Compare our engine with HyperFrames | S | One 10 s scene becomes a clip in the two formats. The decision is recorded |
| A1 | Horizontal format, spec 0.3 | S | The current pipeline makes a horizontal video |
| A2 | Scene engine, `motion` slot, voice before visuals, first 4 templates | L | A prompt makes a video with no stock footage |
| A3 | ElevenLabs adapter | S | Audio and word times come from one call |
| A4 | Captions and overlays, transitions | M | Captions follow the voice in the two formats |
| A5 | The other templates | M | Each template passes the checks in the two formats |
| A6 | Free code, repair loop, safety controls | L | Harmful test scenes are blocked. Failed scenes use the fallback |
| A7 | Music and loudness (F05b), repeatable output (F06) | M | The current tests for F05b and F06 pass |
| A8 | Exit test | S | See below |

A1 and A3 do not depend on the engine. They can start immediately.

**Exit test for Part A:**

1. Use 10 different prompts in the two formats (20 videos).
2. Each video finishes with no manual correction.
3. No video uses stock footage.
4. The `dev` profile makes a video with no cloud provider.
5. A person looks at each video and records the result in `docs/ACCEPTANCE.md`.

### Part B: agentic editor in the browser

Part B needs its own detailed specification. This is the outline.

| ID | Work | Complete when |
|---|---|---|
| B1 | Versions, edit operations, partial regeneration | A change to one scene makes only that scene again |
| B2 | Browser preview with the same scene engine | The user can play and move through the video without a render |
| B3 | Editor screen: scenes, preview, timeline, inspector | The user can edit text, template values, order and length |
| B4 | Edit agent (chat) | "Make scene 2 faster" changes the correct scene |
| B5 | Test set for the agent | A fixed list of requests has a measured success rate |

Rules for the agent:

1. The agent changes the spec only through typed operations. Examples: change
   narration, change template values, replace a visual, move a scene.
2. Retake validates each operation before it uses it.
3. The agent shows the changes and the cost before a paid call.
4. The user can undo each change.

Because `seek(t)` is the same function in the browser and in the engine, a
motion scene looks the same in the preview and in the MP4. GPU and font
differences can cause small changes. Stock and image scenes need a simple
browser version of the Rust pan and zoom.

## 12. Risks

| Risk | Control |
|---|---|
| Free code from open-source models is often bad | Templates are the default. Measure the success rate in A6 |
| All videos look the same | Themes, a seed, and more templates |
| Slow 3D scenes | Time limit, parallel scenes, optional GPU |
| Harmful scene code | Section 5.5 |
| Chromium changes the picture after an update | Pin the version. Put the engine version in the cache key |
| The engine makes the setup larger | Keep the `motion` slot optional |

## 13. Decisions for you

| # | Question | Recommendation |
|---|---|---|
| 1 | Is the engine a clip maker for the Rust renderer, or does it replace the renderer? | Clip maker (section 4) |
| 2 | Templates first, or free code first? | Templates first |
| 3 | Who draws captions: the engine or Rust? | The engine (section 7) |
| 4 | Our engine or HyperFrames? | Decide after A0 |
| 5 | Is 3 minutes sufficient for horizontal videos? | Yes for Part A |

After approval:

1. Add milestones A0 to A8 to `features.json`.
2. Update `docs/ROADMAP.md`. Motion scenes are not in Phase 1 now, and
   AGENTS.md rule 10 does not permit work from later phases.
3. Record the decisions in `DECISIONS.md`.
4. Start A0.

## 14. Sources

- ElevenLabs, speech with timestamps: https://elevenlabs.io/docs/api-reference/text-to-speech/convert-with-timestamps
- ElevenLabs, API prices and plan limits: https://elevenlabs.io/pricing/api
- ElevenLabs, billing and use rights: https://elevenlabs.io/docs/overview/administration/billing
- Remotion licence: https://github.com/remotion-dev/remotion/blob/main/LICENSE.md
- HyperFrames: https://github.com/heygen-com/hyperframes
