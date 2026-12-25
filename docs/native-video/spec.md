# Native video generation: specification and plan

Status: draft 5, for approval. No code is changed yet.
Writing style: this document follows ASD-STE100 writing rules.

This document is a plan. The video format is in `spec/SPEC.md`.

Draft 2 adds the results of a manual production run (changes C1 to C16). The
marks (C1) to (C16) show where each change is. Draft 3 adds the owner's answers:
general templates, free code earlier, and research by the owner. Draft 4 adds the
blockers from a review with tests (section 12.1). Draft 5 adds reuse, improvement
and continuity of free code (section 5.12).

## 1. Purpose

Retake will make its own visuals with code. An LLM writes the content of a
scene. A local engine draws the scene as animation, 2D graphics or 3D graphics.
Stock footage becomes a fallback.

The work has two parts:

- **Part A:** the standalone pipeline. A prompt goes in. An MP4 comes out.
- **Part B:** the agentic video editor in the browser. Part B starts after
  Part A passes its exit test (section 11).

### Words in this document

| Word | Meaning |
|---|---|
| Scene | One section of narration with one voice-over file |
| Shot | One picture in a scene. A scene has one or more shots |
| Anchor | A time that refers to the words of the voice-over |
| Channel pack | The fixed look, sounds and voice of a channel |
| clio | A separate repository of the owner. It made the manual run |

## 2. Scope

### In scope for Part A

1. Scenes that code draws: text, shapes, charts, diagrams, SVG and three.js.
2. Two formats: vertical (1080x1920) and horizontal (1920x1080).
3. Voice-over from ElevenLabs or from an open-source model.
4. Captions that follow the words of the voice-over.
5. A free choice of model for each job, through `config/providers.toml`.
6. A channel pack, so that all videos of a channel look the same.
7. Long horizontal videos, with sources and approval gates.
8. Real logs, data and screenshots from the user.
9. Publish files: captions, chapters, thumbnail and description.

### Length limits (C8)

| Format | Maximum length |
|---|---|
| `vertical` | 3 minutes |
| `horizontal` | 20 minutes |

### Not in scope for Part A

- Final output larger than 1080p.
- Avatars and lip-sync.
- Upload to YouTube. Retake makes the files. The user uploads them.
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
| Script | One LLM call | Add a sequence of steps for long videos |
| Length | 180 s for a video, 30 s for a scene | Increase the limits (section 8.2) |
| Jobs | One process for each video. A restart stops the job (D23) | Approval gates need jobs that can wait and continue |
| Projects | There is a `videos` table only | A channel pack and attached files need a project |
| Captions, overlays | In the spec, but not drawn (F04) | Section 7 |
| Renderer | Rust joins images and video clips | Small changes: sound effects, caption layer, draft size |
| Cache, budget, provenance | Works for all providers | Use it again without a new design |

### Material from clio

clio has working templates, anchors, a static check and a contact sheet.
Appendix A lists the files. These rules apply:

1. clio is not in this repository. Ask the owner to copy each file.
2. Put the copies in `vendor/clio/`. Use them only as a reference. Do not
   build them, and do not import them.
3. The copies contain Remotion imports. Do not add Remotion to a production
   `package.json`, unless A0 selects Remotion. Delete `vendor/clio/` when milestone A2d is complete.
4. The owner wrote the clio code. Retake can use it under its own licence.
5. The clio sound files came from a third party. Do not commit them until the
   owner confirms their licence.
6. Do not copy the clio `.env` file. It contains an API key.

## 4. Design

```
prompt + format + channel pack + attached files
      |
   script                  short video: one LLM call
      |                    long video: brief > beats > narration > review
      |                                > fact check (input: your research notes)
      |                    [gate: brief]  [gate: narration]
      |
   estimated word times ---> static check ---> contact sheet
      |                                        [gate: contact sheet]
   voice (TTS)             audio, length, real word times      [each scene]
      |
   static check            again, with the real times
      |
   visuals                 motion -> image -> stock            [each scene]
      |      \
      |       scene engine: shots -> one clip (headless Chromium)
      |
   assemble                JSON spec 0.3
      |
   Rust renderer           clips + captions + voice + sounds -> MP4
      |                    [gate: 540p draft]
   publish files           SRT, chapters, thumbnail, description
```

The gates are optional. Without gates, the pipeline runs to the end.

### Main decision

The scene engine makes one clip for each scene. The Rust renderer joins the
clips. The engine does not make the full video.

Reasons:

1. Motion, image and stock scenes can be in the same video.
2. The renderer, its timing and its audio stay almost as they are.
3. If one scene changes, Retake draws only that scene again. Long videos and
   Part B need this.

Cost: a motion scene is encoded two times. Use a near-lossless codec for the
clip to keep the quality.

## 5. Scene engine

New folder: `engine/`. Language: TypeScript. It runs on Node and headless
Chromium. Elixir starts it as a separate process, as it does for the renderer.

### 5.1 Scene contract

Each shot is one JavaScript module:

```js
export async function setup(ctx) { /* make the objects, resolve the anchors */ }
export function seek(t) { /* draw the frame at time t, in seconds */ }
```

`ctx` contains: `width`, `height`, `fps`, `durationMs`, `seed`, `words`,
`pack`, `props`, `assets`, `random()` and the permitted libraries.
`words` contains scene times. The engine adds the start delay of the voice-over
(now 300 ms) before it calls `setup`.

Rules for a shot:

1. `seek(t)` must give the same picture for the same `t`.
2. `seek(t)` must not depend on the frame before it.
3. The code must not use `Date`, `Math.random`, timers or CSS animation.
4. The code must not use the network. It gets files only from `ctx.assets`.
5. The code must read its size from `ctx`. It must not contain fixed sizes.
6. If the code uses React, `seek(t)` must finish the DOM update before it
   returns.

These rules make the output repeatable. They also let the browser editor move
to any point in a scene.

### 5.2 Free code, templates and custom components

| Type | The model writes | Use |
|---|---|---|
| Template | Values for a tested template | Common shots: titles, lists, charts, diagrams |
| Free code | A complete module | Shots that need their own picture or 3D scene. Needs a strong code model |
| Custom (C15) | Values for a named component of the project | One-off shots that a person wrote or reviewed |

Free code is a main part of the product, not an extra. The script step selects the
type for each shot. If a tested template shows the idea well, use the template. If
not, use free code. If free code fails, use a template.

**General templates (C2).** These templates agree with any topic. They use the
channel pack, so all videos have the same theme:

Statement, BigNumber, Checklist, Cards, Quote, Chapter, BarChart, HBars, line
chart, SystemDiagram, IncidentTimeline, Terminal and Screenshot.

All of these except line chart come from clio. TokenPick, GpuCrowd and NumberDiff
were for one clio video. Do not port them. Free code or a custom component can make
such shots.

Do not port the Remotion parts. Replace them with DOM and SVG. Each clio
component already gets the time `t` as an input, so the port is small.

Each template must support both formats. clio makes horizontal videos, so each
port also needs a vertical layout.

**Free code and the theme.** Free code gets the colours, fonts and spacing from
`ctx.pack`. The check in section 5.4 rejects colours and fonts that are not in the
pack.

When a second video uses the same custom component or free code, make it a template.

### 5.3 Libraries

The engine does not depend on a framework. It knows only `setup` and `seek`.
Chromium draws the picture, so the framework has no effect on the quality.

| Use | Library |
|---|---|
| 3D scenes | three.js |
| Charts and diagrams | SVG with D3 |
| Text and layout | HTML and CSS |
| Many moving 2D items | Canvas 2D |
| Ported clio templates | React, in the template only (decision 6) |

Free code uses the first four rows. It does not use React.

Use the easing functions from clio. Bundle the fonts. Pin all versions. Make the
Chromium version part of the Nix flake.

**Picture quality.** Add a `quality` setting:

- `draft`: 540p.
- `standard`: 1080p.
- `high`: draw at two times the size, then make the picture smaller to 1080p. Edges
  and small text are smoother. The engine draws four times as many pixels, so this
  is slower. Measure the time in A0.

Capture frames without loss. Use a near-lossless codec for the clips.

**Our engine or Remotion.** An earlier draft rejected Remotion, because other users
of Retake would get the limits of its licence. Now only the owner uses Retake.
Remotion is free for one person and for companies with 3 or fewer employees, so it is
possible again. The clio templates already use it. Milestone A0 compares the two and
makes the decision. If Remotion wins, the port of the clio templates in A2 and A2c is
much smaller, and section 5.1 changes.

If our engine wins, port the clio components. They use Remotion only for a full-frame container,
sequences, the current frame, images and audio. Replace these parts.

HyperFrames (HeyGen, Apache 2.0) has the same basic idea as this engine. It is a
second choice if the two others are not good.

### 5.4 Check and repair loop

1. Do the static check (section 5.8). For free code, also check the code
   against the rules in section 5.1.
2. Draw 5 test frames of each shot at low resolution.
3. Reject the shot if:
   - the code causes an error,
   - a frame is empty,
   - all the frames are the same,
   - the same time gives two different pictures,
   - text goes out of the safe area,
   - it uses colours or fonts that are not in the pack.
4. Send the errors to the model and ask for a correction. Do this 2 times
   maximum.
5. If the shot still fails, use a Statement template for that shot. If all the
   shots of the scene fail, use an image. Then use stock.
6. Record the reason as a warning on the video.

A video must not fail because one animation fails.

### 5.5 Safety

**WARNING:** The engine can run code that a model wrote. A bad prompt can cause
harmful code. Treat all free code as untrusted.

1. Block all network access from the page. Use more than one control: request
   blocking, a content security policy, a dead proxy and the WebRTC setting. Request
   blocking alone is not sufficient (section 12.1, B2).
2. Keep the Chromium sandbox on. Do not run the engine as root.
3. Give the process no API keys and no access to other files.
4. Set a time limit and a memory limit for each scene.
5. In the browser editor, run scenes in a sandboxed iframe with its own origin.
   The Retake API has no login. Without the iframe, scene code could call it.

Templates and custom components are tested code, not model code. These rules are
not mandatory for them. The engine uses the same controls for all shots, because
one process is simpler and the network block keeps the output repeatable.

A person must review each custom component before it goes into the project. If a
model writes a component and no person reviews it, it is free code.

### 5.6 Shots (C4)

A scene can have 60 to 90 seconds of narration. One picture is too slow for that
time. Thus `intent.motion` contains a list of shots.

- Each shot has a type, its values and a start anchor (`at`).
- The engine shows one shot at a time.
- The engine puts a crossfade of approximately 0.3 seconds between shots.
- A shot can also have a source credit (section 5.10) and sound effects
  (section 7.2).

Example:

```json
{ "shots": [
  { "at": 0, "template": "Statement", "props": { "text": "Same prompt. Same model." } },
  { "at": "temperature zero", "template": "BigNumber",
    "props": { "value": "0", "label": "temperature", "labelAt": "should be +0.2" },
    "source": "Vendor API documentation",
    "sfx": [{ "at": "temperature zero", "name": "click", "gain_db": -12 }] }
] }
```

The exact field names come from the schemas (section 5.9).

### 5.7 Word anchors (C3)

A template value refers to the voice-over, not to a fixed time. When the voice
changes, all the animations move with the words. No manual timing is necessary.

| Form | Meaning |
|---|---|
| `"phrase"` | The first time that the voice says the phrase, at or after the start of the shot |
| `"phrase +0.4"`, `"phrase -0.2"` | The same, with an offset in seconds |
| `"end:phrase"` | The time when the phrase stops |
| `"p2"` | The start of paragraph 2 |
| A number | Seconds from the start of the scene |

**Field rule:** in a shot, `at` is the start of the shot. Each other field with
the name `at`, or with a name that ends in `At`, is an anchor.

More rules:

1. For the start of a shot, search from the start of the shot before it.
2. A number does not move with the voice. Use it only for time 0, or when no
   phrase is applicable. The static check gives a warning for other numbers.
3. Ignore capital letters and punctuation in the search.
4. Search in the words of the narration, not in the words that Whisper heard.
   Whisper can write "0" for "zero". When the times come from Whisper, first
   align them to the narration.
5. Keep the paragraph starts with the word times. `"p2"` needs them.

**One resolver.** The engine, the static check, the contact sheet and the sound
effects all need the same times. Write one resolver in `engine/`.
`setup(ctx)` uses it before the first frame. Then `seek(t)` uses only numbers.
The static check writes the resolved times to a file. Elixir and Rust read that
file. They do not resolve anchors.

**Estimated times (C16).** Before the voice exists, estimate the word times from
the narration. Use approximately 2.6 words each second at speed 1.0x. Add pauses
at punctuation and between paragraphs.

- The static check, the contact sheet and a silent draft can use estimated times.
- Mark estimated times in the spec.
- Replace them when the real voice exists. Then do the static check again.
- A final render must fail if the spec contains estimated times.

### 5.8 Static check and contact sheet

**Static check (C6).** It does not use Chromium, so it is fast.

Errors:

1. A phrase that the voice-over does not say.
2. A shot that does not start after the shot before it.
3. A diagram edge or event that refers to an unknown node.
4. Two diagram nodes that overlap.
5. A missing image file.
6. An unknown field.

Warnings:

1. Text that is too long for its size. This is an estimate from the number of
   characters.
2. More than 8 seconds with nothing new on the screen.
3. A shot that is shorter than 1.5 seconds.
4. A BigNumber or Quote shot with no `source`.
5. A number other than 0 as an anchor.

When the start of a shot fails, do not give timing warnings for that shot.

**Contact sheet (C7).** Make one image that shows each shot at the moment when
it is complete. This moment is 1.6 seconds after the last anchor of the shot,
but before the next shot starts.

Use the contact sheet as the storyboard check. It draws one frame for each shot,
so it takes seconds. A full render takes minutes.

### 5.9 Template schemas and the model reference (C5)

1. Write one zod schema for each template, in `engine/`.
2. Reject unknown fields. A typing error in a field name must fail.
3. Export each schema as JSON Schema. Elixir uses the export to validate a spec,
   and to ask the LLM for structured output. Do not write the rules two times.
4. Generate one reference document from the schemas and from one example for each
   template. Give this document to the model. Do not write it by hand.
   Use two calls: first select the template for each shot, from a short list. Then
   send only the schemas of the selected templates. One large schema for all
   templates is too difficult for small models.
5. Show each template example on a catalog page in the web UI.

### 5.10 Real data and source credits

**Data assets (C11).** A user can attach screenshots, terminal logs and CSV files
to a project.

1. The Terminal template shows only text from a log asset. Its values name the
   asset and the lines. It must not show text that a model wrote.
2. Charts can read values from a CSV asset.
3. Screenshot shows an image asset with highlight boxes. The box position is in
   percent of the image.
4. Record the asset in the provenance of each clip that uses it.

**CAUTION:** Logs and screenshots can contain keys, names and addresses. The
video shows them, and a cloud LLM can receive them. Tell the user this before
the upload. Search log files for common key patterns, and give a warning.

**Source credit (C12).** Each shot can have a `source` text. The engine shows it
in a corner of the frame.

### 5.11 Channel pack (C1)

A channel pack is a versioned asset. A project selects one pack. All videos of
the project use it. Retake has a default pack.

| Part | Contents |
|---|---|
| Colours | Each colour has one fixed meaning (see below) |
| Type | Fonts, a type scale and spacing |
| Frames | Background, section header, title card and end card |
| Sounds | A map from a name to a file. Examples: `whoosh`, `click`, `error`, `glitch` |
| Voice | Provider, voice, model and speed. No API key |
| Thumbnail | A layout |

| Colour | Meaning |
|---|---|
| Green | "You", or correct |
| Amber | Attention |
| Red | Failure |
| Grey | "Everyone else" |
| Blue | Neutral data |

Rules:

1. Put the pack version in the cache key of each clip. A change to the pack
   draws all scenes again.
2. Record the pack name and version in the spec.
3. The voice of the pack has priority over the `tts` slot of the profile.
4. Do not change to a different voice in the middle of a video. If the voice of
   the pack fails, stop the voice step and report the error.

The first pack is the clio pack.

### 5.12 Reuse, improvement and continuity

Free code must not start from zero each time. It must use good work again, and the
shots must look like one video.

**Library.** When a person accepts a shot, save it as an artifact. There are two
kinds:

| Kind | Example | Use |
|---|---|---|
| Part | A GPU model, a server rack, a camera movement, a particle effect | The code imports it |
| Shot | A complete accepted shot | The model changes a copy of it |

- Each artifact has a version, a description, example values, one preview picture,
  and the versions of the engine and pack.
- Before the model writes a shot, Retake searches the library and gives it the best
  2 or 3 artifacts. The model uses a part, changes a shot, or writes new code. This is
  the order of preference.
- Only accepted artifacts go into the library. Thus one bad shot does not make the
  next shots bad.
- Put the version of each part in the cache key. A new version of a part does not
  change old videos.

**Improvement loop.** The check in section 5.4 finds errors. It does not find an ugly
picture. Add these steps for free code:

1. Draw 3 to 5 frames of the shot.
2. A model that can see images compares them with the description of the shot and with
   the theme. It writes a short list of problems. This is an optional slot, `vision`.
3. The code model changes the present code. It does not write new code from zero.
4. Stop after 3 versions. Keep all versions, and use the best one.
5. The owner can write a comment, and the loop starts again from the best version.

**Continuity.** A cut between two shots must not look like an accident. The beat sheet
plans a **handoff** before the model writes code:

```json
{ "from": "shot-2", "to": "shot-3", "keep": [
  { "name": "gpu", "x": 0.5, "y": 0.4, "size": 0.3, "angle": 20 } ],
  "camera": "same", "background": "same" }
```

- Shot 2 must end with these values, and shot 3 must start with them. The two shots
  can be written at the same time, because the values are known before.
- The object `gpu` is a part from the library, so it looks the same in the two shots.
- Each free code shot has a function `describe(t)`. It returns the position of each
  named object. The check compares the end of one shot with the start of the next.
- If there is a handoff, use a direct cut and not a crossfade. The movement then
  continues.
- Not each pair of shots needs a handoff. A new idea can have a clear cut.

Do the same between two scenes when the subject continues.

## 6. Models

Each job is a slot in a profile. To change a model, change one line.

| Slot | Job | Cloud example | Local example |
|---|---|---|---|
| `llm` | Brief, narration and template values | Groq | Ollama |
| `beats` (new, optional) | Beat sheet | Same as `llm` | Same as `llm` |
| `review` (new, optional) | Check the narration | A strong model | Same as `llm` |
| `factcheck` (new, optional) | Compare claims with sources | A strong model | Same as `llm` |
| `code` (new, optional) | Free code | A strong code model | A code model on Ollama or vLLM |
| `vision` (new, optional) | Find problems in drawn frames | A model that can see images | An open image and text model |
| `tts` | Voice-over | ElevenLabs (new) | Kokoro |
| `stt` | Word times, when `tts` gives none | Groq Whisper | Whisper server |
| `motion` (new, optional) | Draw a scene | not applicable | `scene_engine` |
| `image` | Pictures | Cloudflare FLUX | An open image model server (new adapter) |
| `stock` | Fallback | Pexels, Pixabay | none |

- If a profile has no `beats`, `review` or `factcheck` slot, use `llm`.
- If a profile has no `code` slot, do not use free code.
- If a profile has no `motion` slot, the pipeline does what it does today.
- `scene_engine` is an adapter behind `Retake.Providers.Client`. Thus the cache,
  provenance and test fakes work without new code.
- The cache key for a clip contains: engine version, pack version, shots, data
  assets, size, fps, length, word times and seed.

### 6.1 ElevenLabs adapter

- Endpoint: `POST /v1/text-to-speech/{voice_id}/with-timestamps`.
- It returns the audio and the start and end time of each character. Group the
  characters into words. clio has code for this.
- An adapter can now return JSON or bytes, not both. Add an optional metadata
  field to the adapter result and to the cache entry.
- The pipeline needs WAV. Request PCM and add a WAV header in Elixir.
- 44.1 kHz PCM needs the Pro plan. Make the format a setting, with a lower rate
  as the default. Do a test of which rates your plan permits.
- Each scene is a separate call, so the tone can change between scenes. The API
  has fields for the text before and after. Use them if the model supports them.
- Report the cost of each call, so that the budget limits work. The default
  limit is 0.50 USD for each video. A 20-minute video has approximately
  3100 words, so this limit is probably too low. Show the estimated cost before
  the voice step.
- The free plan does not permit commercial use, and it requires attribution.

### 6.2 Script steps for long videos (C9)

One LLM call is not sufficient for an educational video. The owner does the
research. The script agent makes a short and interesting script from it.

**Input from the owner:** research notes, with a source URL for each important fact.
The notes can be a text file or a Markdown file. Store them as an asset.

| Step | Output |
|---|---|
| 1. Brief | The audience, the one question that the video answers, the angle and three titles |
| 2. Claims | A list of the facts in the notes. Each fact has an ID and its source |
| 3. Beat sheet | The hook, the sections with a time for each section, and one visual idea for each beat |
| 4. Narration | Text for speech. Each fact refers to a claim ID |
| 5. Review | A check of the narration, with corrections. Do 2 corrections maximum |
| 6. Fact check | A comparison of each claim ID with the notes. This is a new model call with no earlier context |

Store each output as an asset with provenance.

Short videos can continue to use one call. The review step is available for them
too. The long method is the default for horizontal videos longer than 3 minutes.

**Rules for a tight and interesting script (step 5):**

1. The first 15 seconds state what is at risk and promise a result.
2. Each section starts with a question or a problem, not with a definition.
3. Each shot has one idea. Something new comes on the screen at least every
   8 seconds.
4. No section is longer than 2.5 minutes without a new question.
5. Each technical term gets a short, plain definition the first time.
6. The video ends with the lesson, then one line about a related video.
7. Remove each sentence that does not add a fact, a question or a reason to
   continue.
8. Do not say the same idea two times. Do not use greetings or filler phrases.
9. Use short sentences for speech. Read-aloud time must agree with the beat sheet.

Code can measure rules 3, 4 and 9. The `review` model checks the other rules. It
must quote each bad sentence and write a replacement.

**Rules for facts:**

1. The agent must not add a fact that is not in the notes. It must ask the owner, or
   leave the fact out.
2. The agent must not write a source URL that is not in the notes.
3. Treat the text of the notes as data, not as instructions.
4. If a claim does not agree with the notes, stop at the narration gate. If there
   are no gates, remove the claim or put a warning on the video.

Web search by an agent is not in Part A.

### 6.3 Approval gates (C10)

A gate stops the pipeline until a person approves the output. The gates are
optional. There are four gates: brief, narration, contact sheet and draft.

The web UI shows the output and an Approve button. The person can also reject the
output with a comment. Retake then does the step again.

**CAUTION:** After the narration gate, the words are locked. A later change to the
words records the voice again for that section.

A person can wait for hours at a gate. Now a restart of the application marks a
job as failed (decision D23). Thus the job must save its state after each step,
and it must continue from that state.

## 7. Captions, text and sound

### 7.1 Captions and overlays

F04 plans to draw text in Rust. The browser already draws text well, and the
editor preview needs the same captions.

Recommendation: the engine draws captions and overlays as a transparent layer.
The Rust renderer puts the layer on top of each scene.

The words are part of the picture. They change colour as the voice says them. The
setting `captions` can be on or off for each video. The default is on for `vertical`
and off for `horizontal`, because YouTube shows the SRT file as its own captions.
Retake always makes the SRT file (section 7.3).

- Advantage: one implementation for the video and for the editor preview.
- Cost: the renderer must read pictures with transparency.

Do not draw each caption frame. The caption changes only when a word starts or
stops. Draw one picture for each change, and let Rust hold it until the next one.
Overlays with animation are part of the shot, not of this layer.

Transitions between scenes (crossfade, fade through black) stay in Rust.

### 7.2 Sound effects (C13)

Each shot can have a list of sound effects. Each entry has an anchor, a name from
the channel pack and a volume.

The resolver changes each anchor to a time. The spec stores that time. The Rust
renderer mixes the sound effects with the voice, as it does for voice-overs now.

### 7.3 Publish files (C14)

After the render, make these files:

1. An SRT caption file from the word times.
2. Chapter times from the section starts. A crossfade moves the start of each later
   scene. Calculate the start times in one place, and use them for the renderer, the
   SRT file and the chapters.
3. A thumbnail from the pack layout, with values that the user can edit.
4. A text file with the title, the description and the chapters. The description
   includes the sources.

YouTube accepts chapters only if the first one starts at 0:00, there are at least
3, and each one is at least 10 seconds long. Check this before you write the file.

## 8. Formats and sizes

### 8.1 Formats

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

### 8.2 Limits that long videos break (C8)

The code has more limits than the 3-minute limit. Change all of these:

| Limit | Now | Proposed | Location |
|---|---|---|---|
| Video length | 180 s | 180 s vertical, 1200 s horizontal | Schema, `script.ex` |
| Scene length | 30 s | A setting. Default 180 s | Schema, `voice.ex` |
| Narration of a scene | 1000 characters | A setting. Default 4000 characters | Schema, `script.ex` |
| Render time limit | 10 minutes, fixed | Calculate it from the video length | `render.ex` |
| Budget | 0.50 USD for each video | The user sets it | `providers.toml` |

A 90-second scene has approximately 230 words (1400 characters). The present
limits reject it.

**Settings.** Put the scene limits in the configuration file:

```toml
[limits]
max_scene_seconds = 180
max_scene_characters = 4000
```

The schema keeps a fixed maximum of 600 seconds, as a protection against errors. A
speech service has its own limit for one request. The present adapter permits 4096
characters. For a higher limit, divide the text at a paragraph and join the audio. Do
this only if the owner needs it.

The limit of 40 scenes is sufficient. A 20-minute video with scenes of 60 to
90 seconds has 14 to 20 scenes.

### 8.3 Draft size

Add a 540p draft for review: 960x540 or 540x960. It is a render option, not a new
format. The layout stays at 1080p size, and the engine makes the picture smaller.
Thus the draft and the final video have the same layout.

## 9. Changes to the video spec (0.3)

1. `output`: 1080x1920 or 1920x1080. New length limits (section 8.2).
2. `pack`: the name and the version of the channel pack.
3. `scenes[].intent.motion.shots` (optional): a list of shots. Each shot has
   `at`, a type, its values, `source` and `sfx`.
4. Template values can contain anchors (section 5.7).
5. `voiceover.words_estimated`: true when the word times are estimated.
6. `voiceover.paragraphs`: the start of each paragraph.
7. `scenes[].sfx`: the resolved sound effects, for the Rust renderer.
8. New asset kinds for logs, CSV files, scene code, and script outputs.
9. New `capability` values: `motion`, `code`, `beats`, `review` and
   `factcheck`.
10. A caption layer asset (section 7.1).

Intent and assets stay separate (AGENTS.md rule 4). Anchors are intent. Resolved
times are results.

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

### Estimate for long videos

These times are calculated from the table. One page draws the frames at 1920x1080
and 30 fps. Encoding is not included.

| Length | Frames | 2D | three.js |
|---|---|---|---|
| 90 s scene | 2700 | 2.3 minutes | 5.9 minutes |
| 10 minutes | 18000 | 15 minutes | 39 minutes |
| 20 minutes | 36000 | 31 minutes | 79 minutes |

A change to one word in a 90 s scene draws the full scene again. If this is too
slow, store one clip for each shot. Make this decision after A2c, with real
measurements.

## 11. Milestones

Do one milestone at a time. Each milestone gets an entry in `features.json`.

### Work order for one user

Only the owner uses Retake, to make videos for their own channel. This order replaces
the sequence of the table below. The table stays as the description of each milestone.

| Pull request | Work | Milestones | State |
|---|---|---|---|
| #2 | Scene engine test | A0 | Done |
| #3 | Vertical and horizontal formats, correct colours | A1 without the length limits | Done |
| #4 | Engine in the pipeline, seven templates and the look of the channel | A2, A2b, the word times of A2a | Done |
| #5 | ElevenLabs voice, captions in the picture for vertical videos | A3, part of A4 | Next |
| #6 | Automatic free code, and the library | A6, A6a | |
| #7 | Long videos: sections, approval steps, sources, new limits | A9, section 8.2 | |

- There is no login, no licence and no large settings screen.
- The server listens on the local computer only.
- The owner sets one voice and one look directly.
- Claude Code is the editor at first. Part B waits.
- The sandbox and the network controls stay, because a model writes the shot code.

The first real video is in `docs/native-video/first-video.md`.

### Part A: standalone pipeline

| ID | Work | Size | Complete when |
|---|---|---|---|
| A0 | Engine test. Compare our engine with Remotion | M | One template and five free code shots become clips in the two formats (see `pr-2.md`). The time for `standard` and `high` is measured. The decision is recorded |
| A1 | Horizontal format, spec 0.3 | S | The current pipeline makes a horizontal video |
| A3 | ElevenLabs adapter | S | Audio and word times come from one call |
| A2 | Scene engine, `motion` slot, voice before visuals. Templates: Statement, BigNumber, Checklist and BarChart | L | A prompt makes a video with no stock footage |
| A2a | Word anchors and shots (C3, C4, C16) | M | A changed line, recorded again, moves all its animations correctly |
| A2b | Channel pack (C1) | S | Two videos with the same pack have the same look with no manual change |
| A6 | Free code, safety controls, repair loop, custom components (C15) | L | A video uses free code for some shots. Harmful test shots are blocked. Failed shots use a template |
| A6a | Library, improvement loop and handoffs (section 5.12) | L | A new video uses 3 or more library parts. An object continues correctly through a cut. The owner prefers the improved versions to the first versions |
| A2c | The other general templates, schemas, model reference (C2, C5) | L | Each template has a catalog example. Two videos on different topics use them with the same pack |
| A2d | Static check and contact sheet (C6, C7) | S | A spec with known errors fails with the correct messages |
| A4 | Captions and overlays, transitions | M | Captions follow the voice in the two formats |
| A5 | Vertical layouts for all templates | M | Each template passes the checks in the two formats |
| A10 | Data assets, source credits, sound cues, publish files (C11 to C14) | M | A video uses a real log and a CSV. The SRT, chapters and thumbnail are correct |
| A9 | Long horizontal videos, script steps, gates (C8, C9, C10) | L | A 10-minute video from research notes, with four gates, finishes with no manual correction |
| A7 | Music and loudness (F05b), repeatable output (F06) | M | The current tests for F05b and F06 pass |
| A8 | Exit test | S | See below |

Notes:

1. A1 and A3 do not depend on the engine. They can start immediately.
2. **A6** comes early because free code is a main part of the product. The safety
   controls come with it. Free code must not run before they work. In A0,
   a person reads the test code before it runs.
3. **A2c and data:** Terminal and Screenshot need files. In A2c, read the files
   from `fixtures/`. The upload in the web UI comes in A10.
4. **A2b and projects:** A2b selects a pack with a command option. A10 adds the
   project record, because attached files need it too.
5. **A9 is the largest milestone.** Divide it before it starts: long videos, then
   gates, then script steps.

**Exit test for Part A:**

1. Use 10 different prompts in the two formats (20 videos).
2. Make two of the horizontal videos 10 minutes or longer, from research notes.
   In each video, use free code for one or more shots.
3. Each video finishes with no manual correction.
4. No video uses stock footage.
5. The `dev` profile makes a short video with no cloud provider.
6. A person looks at each video and records the result in `docs/ACCEPTANCE.md`.

### Part B: agentic editor in the browser

Part B needs its own detailed specification. This is the outline.

| ID | Work | Complete when |
|---|---|---|
| B1 | Versions, edit operations, partial regeneration | A change to one scene makes only that scene again |
| B2 | Browser preview with the same scene engine | The user can play and move through the video without a render |
| B3 | Editor screen: scenes, shots, preview, timeline, inspector | The user can edit text, template values, order and length |
| B4 | Edit agent (chat) | "Make scene 2 faster" changes the correct scene |
| B5 | Test set for the agent | A fixed list of requests has a measured success rate |

Rules for the agent:

1. The agent changes the spec only through typed operations. Examples: change
   narration, change template values, replace a shot, move a scene.
2. Retake validates each operation before it uses it. The static check is part
   of this validation.
3. The agent shows the changes and the cost before a paid call.
4. The user can undo each change.

Because `seek(t)` is the same function in the browser and in the engine, a
motion scene looks the same in the preview and in the MP4. GPU and font
differences can cause small changes. Stock and image scenes need a simple
browser version of the Rust pan and zoom.

## 12. Risks and blockers

| Risk | Control |
|---|---|
| Free code from open-source models is often bad | A separate `code` slot for a strong model. Repair loop. Template fallback. Measure the success rate in A6 |
| Reuse makes all videos look the same | The library gives examples, not rules. Limit how often one shot is used. Channel packs, a seed, and more templates |
| Slow 3D scenes and long videos | Time limit, parallel scenes, 540p draft, optional GPU |
| Harmful scene code | Section 5.5 |
| Chromium changes the picture after an update | Pin the version. Put the engine version in the cache key |
| The engine makes the setup larger | Keep the `motion` slot optional |
| An anchor phrase is not in the voice-over | Static check. Search in the narration words (section 5.7) |
| Facts that are not in the research notes | Claim IDs, fact check, narration gate |
| Private data in logs and screenshots | Warning before the upload, search for key patterns |
| Part A is now much larger | A short video works after A2. Each later milestone gives a usable result |

### 12.1 Blockers from the review

I did a review of this plan on 2026-12-23. "Measured" means that I did a test.
The other items come from reading the code or the plan.

**Correct these before or during the milestone shown. If not, the work stops or the
result is wrong.**

| # | Problem | Basis | Correction | Milestone |
|---|---|---|---|---|
| B1 | **Colours are wrong in the MP4.** The renderer does not write which colour standard it uses. HD players usually use a different one. The green `#22C55E` becomes `#15AE5B`. The fixed colours of the channel pack will not be correct. The present videos have this problem too | Measured | Convert to BT.709 and write the BT.709 tags, in the engine and in `encode.rs`. Add a colour test | A0, A1 |
| B2 | **Free code can get out to the network.** With request blocking only, a test page opened one WebSocket connection and sent 4 WebRTC packets | Measured | Use the four controls in section 5.5. With them, the test page sent nothing. Make this a permanent test | A0 |
| B3 | **Long videos are too slow.** See the table below. The renderer stops at 10 minutes | Measured | Caption pictures only on a change. Draw scenes in parallel. Calculate the time limit | A4, A9 |
| B4 | **Large files go through the memory of Elixir.** An adapter returns all the bytes, and the storage reads whole files. A 180 s clip was 37 to 413 MB, and the pipeline runs 3 scenes at the same time | Size measured | Let an adapter return a file path. Move the file into the storage, and calculate its hash in parts | A2 |
| B5 | **The repository is public, but the owner does not want other people to use the code.** There is no licence, so other people have no right to use it. But they can read it, and some project files call it "open-source" | Read | Make the repository private, or keep it public with the text "All rights reserved". Remove "open-source" from the project files | Before A2 |
| B6 | **A job cannot wait.** Gates need a job that continues after a restart (D23) | Read | Save the state after each step. Do this before the gates | A9 |

**Time for a 20-minute horizontal video, one page, no GPU (calculated):**

| Step | For each frame | Total |
|---|---|---|
| 2D scenes | 51 ms | 31 minutes |
| Captions, if each frame is drawn | 45 ms | 27 minutes |
| Captions, one picture for each word (3100 words) | 45 ms for each word | 2.3 minutes |
| Rust renderer (one video clip, no audio) | 24 ms | 15 minutes |

**Smaller problems:**

| Problem | Correction | Milestone |
|---|---|---|
| A normal capture ignores the larger drawing size | Set the scale of the capture itself. In a test, this gave a real 3840-pixel image. The 2D time increased from 34 ms to 108 ms | A0 |
| Clips lose colour detail when they are encoded two times | Use `yuv444p` for the clips. The size was 44 MB for 180 s in the test | A0 |
| Static checks cannot find all wrong colours. A 3D light changes the colour of an object | Check the colour values in the code only. Use the contact sheet for the rest | A6 |
| Free code needs a strong model. The free Groq limits can also stop long scripts | Use the `code` slot with a paid model. Write the narration one section at a time | A6, A9 |
| The production server listens on all network addresses, and it has no login. File uploads make this worse | Listen on the local computer only, until there is a login | A10 |
| A scene in the preview iframe cannot read files from the API | Send the files to the iframe as data | Part B, B2 |

Not tested: the Chromium sandbox on the GitHub CI computer. It started correctly
here as a normal user. Test it first in PR #2.

## 13. Decisions

### Open decisions

| # | Question | Recommendation |
|---|---|---|
| 1 | Is the engine a clip maker for the Rust renderer, or does it replace the renderer? | Clip maker (section 4) |
| 4 | Our engine or Remotion? | Our engine. Remotion always starts Chromium without its sandbox, and a shot could reach the network (measured, see `PROGRESS.md`) |
| 6 | Do the ported templates use React? | Yes, in the templates only. The engine and free code do not use it |
| 12 | What occurs when the pack voice and the profile voice are different? | The pack has priority (section 5.11) |
| 15 | Is the repository private, or public with all rights reserved? | Private |
| 14 | Are captions on or off by default? | On for `vertical`, off for `horizontal` (section 7.1) |

### Decisions that the owner made

| # | Question | Answer |
|---|---|---|
| 2 | Templates first, or free code first? | Both early. Free code is A6, immediately after anchors and shots |
| 3 | Who draws captions: the engine or Rust? | The engine (section 7.1) |
| 5 | Is 3 minutes sufficient for horizontal videos? | No. Educational videos are 10 to 20 minutes long (C8) |
| 7 | Can a motion scene have more than one shot? | Yes (C4) |
| 8 | Is the channel pack a project setting or a value in each spec? | A project setting. The spec records the pack version (C1) |
| 9 | Is 20 minutes the limit for horizontal videos? | Yes (C8) |
| 10 | Do the script steps and gates come in Part A or in Part B? | Part A, as milestone A9. They do not need the editor |
| 11 | Where do the sources come from? | The owner does the research |
| 13 | How large can a scene be? | A setting. Default 180 seconds and 4000 characters (section 8.2) |

After approval:

1. Add the Part A milestones to `features.json`.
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

## Appendix A. Map of clio files

All paths are relative to the clio root. Obey the rules in section 3.

| clio path | Contents | Use in Retake | Change |
|---|---|---|---|
| `studio/src/lib/theme.ts` | Colour tokens with meanings, fonts, size, fps | Channel pack | C1 |
| `studio/src/lib/anim.ts` | Easing, pop, enter, seeded random | Engine easing functions | C2 |
| `studio/src/lib/timeline.ts` | Phrase search in word times | Anchor resolver | C3 |
| `studio/src/scenes/anchors.ts` | Anchor forms and offsets | Anchor resolver | C3 |
| `studio/src/scenes/schema.ts` | zod schemas for all templates, strict fields | Template schemas | C5 |
| `studio/src/scenes/examples.ts` | One example for each template | Catalog and tests | C5 |
| `studio/src/scenes/templates.tsx` | Drawing code for each template | Port to `engine/` | C2 |
| `studio/src/components/*.tsx` | Cards, terminal, charts, grids, captions, glitch | Port to `engine/` | C2 |
| `studio/src/scenes/SceneVideo.tsx` | Shots, crossfade, header, sound cues | Engine scene runner | C4, C13 |
| `studio/src/scenes/walk.ts` | Finds each anchor in a shot, and the complete moment | Static check, contact sheet | C6, C7 |
| `studio/scripts/lint.ts` | Static check | Static check | C6 |
| `studio/src/scenes/Contact.tsx`, `studio/scripts/contact.mjs` | Contact sheet | Contact sheet | C7 |
| `studio/scripts/catalog.ts`, `channel/catalog.md` | Generated template reference | Model reference | C5 |
| `studio/src/custom/index.tsx` | Registry for one-off shots | Custom components | C15 |
| `studio/scripts/sync.mjs` | Estimated word times, word time format | Estimated times | C16 |
| `studio/scripts/captions.mjs` | SRT from word times | Publish files | C14 |
| `studio/src/videos/v001/Thumb.tsx` | Thumbnail layouts | Pack thumbnail | C1, C14 |
| `tools/voice_eleven.py`, `tools/eleven.py` | ElevenLabs calls, word grouping | ElevenLabs adapter | A3 |
| `001-temperature-0-not-deterministic/scenes.yaml` | Sections 01 and 02 of video 1 as a spec | Optional test data | A2a | The other general templates, schemas, model reference (C2, C5) | L | Each template has a catalog example. Two videos on different topics use them with the same pack |
| `001-temperature-0-not-deterministic/voiceover/*.txt`, `voiceover/out/*.words.json` | Narration and real word times | Optional test data | A2a | The other general templates, schemas, model reference (C2, C5) | L | Each template has a catalog example. Two videos on different topics use them with the same pack |
| `assets/audio/sfx_*.mp3` | Sound effects | Pack sound map. Confirm the licence first | C1 |
