/**
 * The handoff between `gpu-turn` and `gpu-rack` (docs/native-video/spec.md, section 5.12): where the
 * GPU and the camera are at the cut, and how fast they move. `s` is seconds from the cut: negative in
 * the first shot, positive in the second.
 */
import { GPU_BASE_Y } from './gpu.ts'
import type { CameraPose } from './stage3d.ts'

export const FAN_SECONDS_AT_CUT = 7

export function gpuAtCut(s: number) {
  return { rotationX: 0.12, rotationY: 0.42 + 0.05 * s, y: GPU_BASE_Y }
}

export function cameraAtCut(s: number): CameraPose {
  return { position: [0, 0.95 - 0.02 * s, 5.6 - 0.06 * s], target: [0, 0, 0], fov: 34 }
}
