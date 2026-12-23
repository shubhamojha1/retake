# Plan for PR #2: scene engine test (milestone A0)

Status: draft, for approval. The full plan is in `docs/native-video/spec.md`.
Writing style: this document follows ASD-STE100 writing rules.

## 1. Goal

Show that Retake can draw good scenes with code, on a clean computer and in CI.
After this pull request, one command makes a clip:

```sh
just shot big-number --format horizontal --quality high
```

The pull request also decides: our engine, or Remotion.

## 2. Scope

| In PR #2 | Not in PR #2 |
|---|---|
| Plan draft 3 and the milestones in `features.json` | Changes to the Elixir pipeline |
| New folder `engine/` (TypeScript) | The `motion` slot in `providers.toml` (A2) |
| One template and five free code shots | Automatic use of free code (A6), the library (A6a) |
| Two formats and three quality levels, for clips only | A horizontal final video (A1) |
| A comparison with Remotion | Voice, captions and anchors |

The output is a silent clip. The web app does not change.

## 3. Before the start

1. F16 (generated images) is accepted and `passing`.
2. No clio file is necessary for this pull request.

## 4. Tasks

Make one commit for each task.

### Task 1. Records

- Add plan draft 3.
- Add milestones A0 to A10 to `features.json`, with A0 `active`. Write a check
  command for each one before it starts.
- Update `docs/ROADMAP.md`. Add motion scenes to Phase 1.
- Add decisions to `DECISIONS.md`: the engine makes clips, and the engine does not
  depend on a framework.

### Task 2. Tools

- Create `engine/` with TypeScript, three.js, D3 and `playwright-core`.
- Get Chromium from the Nix flake. nixpkgs has a headless Chromium that agrees with
  one Playwright version. Pin that version of `playwright-core`.
- Bundle one font with a free licence.
- Add `engine/` to `just setup`, `just test`, `just check` and CI.

### Task 3. Engine

- Load one shot module. Call `setup(ctx)` one time, and `seek(t)` for each frame.
- Capture each frame without loss, and send it to FFmpeg.
- Set the scale of the capture itself. If not, the `high` level has no effect.
- Encode the clip as `yuv444p` with BT.709 colours and tags.
- Use the same messages as the Rust renderer: `progress <done>/<total>`,
  `done <path>` and `error: <text>`.
- Block the network with four controls: request blocking, a content security policy,
  a dead proxy and the WebRTC setting. Keep the Chromium sandbox on.
- Stop with an error if a frame takes too long.

### Task 4. Shots

- **Template:** BigNumber, with HTML and CSS.
- **Free code:** an LLM (Claude, in the development session) writes five shots.

| # | Shot | What it tests |
|---|---|---|
| 1 | A 3D GPU that turns, with lights and shadow | 3D quality. Save the GPU as a part |
| 2 | The same GPU moves into a rack of servers | Reuse of a part. Continues from shot 1 with a handoff |
| 3 | A process diagram with moving data | Text and layout |
| 4 | A chart that changes into a different chart | Exact values and smooth movement |
| 5 | An abstract idea, for example "randomness", with particles | Creative quality |

Do these steps for each shot:

1. Give the LLM the contract, the theme and the description only. For shot 2, also
   give it the GPU part and the handoff.
2. A person reads the code before it runs.
3. Make up to 3 versions. After each version, write a comment on the frames. The LLM
   changes its present code.
4. Keep each prompt, each version and each comment. Do not correct the code by hand.
   Thus the result shows what the LLM can do.

### Task 5. Automatic tests

1. The clip has the correct size, frame rate and number of frames.
2. Two runs give identical frames.
3. `seek(2)` gives the same picture after `seek(0)` and after `seek(5)`.
4. No frame is empty, and the first and middle frames are different.
5. A shot cannot send data with `fetch`, WebSocket or WebRTC. The test uses local
   servers and counts the connections.
6. A known colour in a shot has the same value in the clip, with a small tolerance.
7. At the cut between free code shots 1 and 2, the GPU has the same position and size.
8. The Rust renderer accepts the vertical clip in a spec. It rejects horizontal
   output until A1.

### Task 6. Measurements and decision

- Measure the time for each frame: the template and the five shots, two formats, and the levels `draft`,
  `standard` and `high`.
- Make the template and free code shot 1 with Remotion, in a separate test folder.
  Test also if we can block its network access and keep the Chromium sandbox on. Compare the quality, time, setup size,
  repeatable output, and agreement with our contract.
- Record the result and the decision in `DECISIONS.md` and `PROGRESS.md`.

Limit the Remotion work to these two shots. Delete the test folder if our engine wins.

## 5. Complete when

1. `just setup`, `just check` and `just test` pass from a clean clone and in CI.
2. The twelve clips exist (six shots in two formats).
3. The owner gives each free code shot a result: good, needs work, or not usable.
   Four of the five must be good after 3 versions or less.
4. The cut between shots 1 and 2 looks continuous to the owner.
5. The Remotion decision is in `DECISIONS.md`.

If fewer than four shots are good, do not start A2. First try a stronger model or
more library parts, and do the test again.

## 6. What I know now

I measured these values on 2026-12-23: 4 CPU cores, no GPU, 1920x1080,
15 frames for each case.

| Shot | Normal | Two times the size |
|---|---|---|
| 2D shapes | 51 ms | Not known |
| three.js with shadow | 148 ms | 351 ms |

- The 3D time was 131 ms in an earlier run, so the values change between runs.
- In this test, the captured image was still 1920 pixels wide. When I set the scale
  of the capture itself, the image was 3840 pixels wide. The 2D time was then
  108 ms, against 34 ms in the same test.
- The review of the full plan is in `spec.md`, section 12.1. PR #2 corrects B1 (for
  clips) and B2.

## 7. Risks

| Risk | Control |
|---|---|
| The Chromium sandbox does not start on the CI computer | Test this first, in Task 2. Do not turn the sandbox off for free code |
| The Nix setup gets larger and CI gets slower | Measure the size and time. Use only the headless shell |
| Frames are different on another computer | The tests compare two runs on the same computer. This agrees with decision D12 |
| Remotion is better than our engine | Use it behind the same command. Tasks 1, 2, 4 and 5 stay useful |

## 8. Pull requests after this one

| PR | Milestone |
|---|---|
| #3 | A1: horizontal format, spec 0.3, and correct colours in the Rust renderer (B1) |
| #4 | A3: ElevenLabs adapter |
| #5 | A2: scene engine in the pipeline |
| #6 | A2a: anchors and shots |
| #7 | A2b: channel pack |
| #8 | A6: free code with safety controls |
| #9 | A6a: library, improvement loop and handoffs |
