/**
 * Host-scene adapter for the standalone particle runtime.
 *
 * The particle runtime needs only a handful of host-engine services:
 * the current three.js camera/scene, the design-frame rectangle (for clipping
 * and fade bands), and the current visible rectangle (host API kept for
 * compatibility; off-screen culling was removed from the runtime on 2026-12-25).
 * The host binds these once via `bindParticleScene`; when unbound (headless
 * unit tests) the defaults reproduce the pre-existing null-camera behavior.
 */
import * as THREE from 'three';

export type ParticleFrameRect = {
  left: number;
  right: number;
  bottom: number;
  top: number;
};

export type ParticleSceneBinding = {
  getScene: () => THREE.Scene | null;
  getCamera: () => THREE.PerspectiveCamera | null;
  designFrameRectAtZ: (z: number) => ParticleFrameRect | null;
  visibleRectAtZ: (z: number) => ParticleFrameRect | null;
};

let binding: ParticleSceneBinding = {
  getScene: () => null,
  getCamera: () => null,
  designFrameRectAtZ: () => null,
  visibleRectAtZ: () => null,
};

export function bindParticleScene(
  partial: Partial<ParticleSceneBinding> | null
): void {
  binding = {
    getScene: partial?.getScene ?? (() => null),
    getCamera: partial?.getCamera ?? (() => null),
    designFrameRectAtZ: partial?.designFrameRectAtZ ?? (() => null),
    visibleRectAtZ: partial?.visibleRectAtZ ?? (() => null),
  };
}

export const particleScene = {
  get scene(): THREE.Scene | null {
    return binding.getScene();
  },
  get camera(): THREE.PerspectiveCamera | null {
    return binding.getCamera();
  },
  designFrame: {
    rectAtZ: (z: number): ParticleFrameRect | null =>
      binding.designFrameRectAtZ(z),
  },
  visibleRectAtZ: (z: number): ParticleFrameRect | null =>
    binding.visibleRectAtZ(z),
};
