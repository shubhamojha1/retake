# Plan for PR #2: scene engine test (milestone A0)

Status: draft, for approval. The full plan is in `docs/native-video/spec.md`.
Writing style: this document follows ASD-STE100 writing rules.

## 1. Goal

Show that Retake can draw good scenes with code, on a clean computer and in CI.
After this pull request, one command makes a clip:

```sh
just shot big-number --format horizontal --quality high
```

The pull request also decides: our engine, or HyperFrames.

## 2. Scope

| In PR #2 | Not in PR #2 |
|---|---|
| Plan draft 3 and the milestones in `features.json` | Changes to the Elixir pipeline |
| New folder `engine/` (TypeScript) | The `motion` slot in `providers.toml` (A2) |
| Two shots: one template and one free code shot | Automatic use of free code (A6) |
| Two formats and three quality levels, for clips only | A horizontal final video (A1) |
| A comparison with HyperFrames | Voice, captions and anchors |

The output is a silent clip. The web app does not change.

## 3. Before the start

1. **F16 is still "active".** The rule is one feature at a time. Do the last test
   of generated images and set F16 to `passing`, or set it to `blocked`.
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
- **Free code:** a three.js shot with lights and shadow. An LLM writes it from the
  contract only. A person reads the code before it runs. Keep the prompt and the
  first answer in the repository, so that the result is honest.

### Task 5. Automatic tests

1. The clip has the correct size, frame rate and number of frames.
2. Two runs give identical frames.
3. `seek(2)` gives the same picture after `seek(0)` and after `seek(5)`.
4. No frame is empty, and the first and middle frames are different.
5. A shot cannot send data with `fetch`, WebSocket or WebRTC. The test uses local
   servers and counts the connections.
6. A known colour in a shot has the same value in the clip, with a small tolerance.
7. The Rust renderer accepts the vertical clip in a spec. It rejects horizontal
   output until A1.

### Task 6. Measurements and decision

- Measure the time for each frame: two shots, two formats, and the levels `draft`,
  `standard` and `high`.
- Make the same two shots with HyperFrames. Compare the quality, time, setup size,
  repeatable output, and agreement with our contract.
- Record the result and the decision in `DECISIONS.md` and `PROGRESS.md`.

Limit the HyperFrames work to these two shots.

## 5. Complete when

1. `just setup`, `just check` and `just test` pass from a clean clone and in CI.
2. The four clips exist (two shots in two formats).
3. The owner looks at the clips and accepts the picture quality.
4. The HyperFrames decision is in `DECISIONS.md`.

If the owner does not accept the quality, stop. Do not start A2.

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
| HyperFrames is better than our engine | Use it behind the same command. Tasks 1, 2, 4 and 5 stay useful |

## 8. Pull requests after this one

| PR | Milestone |
|---|---|
| #3 | A1: horizontal format, spec 0.3, and correct colours in the Rust renderer (B1) |
| #4 | A3: ElevenLabs adapter |
| #5 | A2: scene engine in the pipeline |
| #6 | A2a: anchors and shots |
| #7 | A2b: channel pack |
| #8 | A6: free code with safety controls |
