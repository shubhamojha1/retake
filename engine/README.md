# Scene engine

A shot written in code goes in, and a silent video clip comes out. This is milestone A0 of
`docs/native-video/spec.md`. The pipeline uses it for animated scenes (`Retake.Pipeline.Motion`).

```
just shot gpu-turn                               # vertical clip for the renderer
just shot gpu-turn --format horizontal --preview # for watching in any player
just shot gpu-turn --quality high                # drawn at two times the size
just shot gpu-turn --stills 6                    # one picture with 6 moments
just shot gpu-turn/v1                            # an earlier version
```

Templates (`templates/`) are shots that a model fills in with values. `catalog.json` has the use, the
schema and an example of each one. All of them use `src/lib/kit.ts` for the backdrop, the header and
the timing, and `config/look.json` for the colours and fonts.

```
just shot diagram --format horizontal --stills 6          # the example from the catalog
just shot diagram --input scene.json --preview            # your own values, words and length
```

To add a template: write `templates/<name>.ts`, and add its entry to `catalog.json`.

Output goes to `.retake/shots/`. Run it in the Nix shell and not as root: the engine refuses to
start without the Chromium sandbox.

## How it works

1. `src/bundle.ts` checks the shot's code and joins it with its libraries. A shot can import
   three.js, D3, `src/lib`, `parts` and other shots only.
2. `src/browser.ts` opens a page in headless Chromium with no network access.
3. `src/render.ts` calls `seek(t)` for each frame and captures the page as a PNG.
4. `src/encode.ts` sends the PNGs to FFmpeg: H.264, BT.709 colours, full colour detail.

The contract for a shot is `src/contract.ts`. The picture must depend on `t` only.

`parts/` has things that shots share: the GPU model, the 3D stage, and the handoff that keeps
the GPU in the same place at the cut between `gpu-turn` and `gpu-rack`.

## The free code test

Claude wrote the five shots below in the development session, from the descriptions in
`docs/native-video/pr-2.md`. It looked at frames of each version and then changed the code. The
versions are in `shots/`. Shared parts changed too, so an old version does not look exactly as it
did when it was new. `big-number` was a template, not free code, and is now in `templates/`.

| Shot | Problems seen in v1 | Correction in v2 |
|---|---|---|
| `gpu-turn` | Coloured patches on the floor. Pale light rings. Dark body | New floor, exact theme colours, brighter body, light that moves in |
| `gpu-rack` | Cards looked white. The vertical frame cut the card. 1.8 s for each frame | Darker wall, wider vertical view, simpler copies (about 1 s for each frame) |
| `data-pipeline` | The vertical title touched the edges | Smaller title |
| `time-breakdown` | It showed `57.49999999999999%`. Bars covered each other while they moved | Rounded values. Bars move across first, then down |
| `randomness` | Dots covered the text. The first steps made a ring | Lower and smaller cloud, steps of different lengths |

All five needed a second version. A person or a model must look at the frames: no automatic check
found these problems.
