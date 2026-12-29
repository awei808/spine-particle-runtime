/**
 * Host-scene adapter for the standalone particle runtime.
 *
 * The particle runtime needs only a handful of host-engine services:
 * the current three.js camera/scene, the design-frame rectangle (for clipping
 * and fade bands), and the current visible rectangle (used for
 * `min/maxParticleSize`; off-screen culling was removed from the runtime on
 * 2026-12-25). The host binds these once via `bindParticleScene`; when unbound
 * (headless unit tests) the defaults reproduce the pre-existing null-camera
 * behavior.
 *
 * Since 2026-12-27 the binding also carries an optional **projection bridge**
 * (`getProjection` / `getUnitScale`). Both keys are optional and default to the
 * legacy perspective behavior, so hosts that do not supply them keep bit-exact
 * pre-existing output. In orthographic mode the particle runtime replaces the
 * per-mesh `meshConfig.unitScale` (baked from `s(z_mesh)`) with the host's
 * constant `s` (world units per design pixel, independent of mesh z), and it
 * resolves the viewport world height for `min/maxParticleSize` from
 * `visibleRectAtZ` instead of a nonexistent perspective `camera.fov`.
 */
import * as THREE from 'three';

export type ParticleFrameRect = {
  left: number;
  right: number;
  bottom: number;
  top: number;
};

/** Projection model of the host scene. Default = `'perspective'` (legacy). */
export type ParticleProjection = 'perspective' | 'orthographic';

export type ParticleSceneBinding = {
  getScene: () => THREE.Scene | null;
  /**
   * Camera used for render-mode basis / per-particle sorting. Widened to
   * `THREE.Camera` because orthographic mode uses `THREE.OrthographicCamera`
   * (which has no `.fov`); both perspective and orthographic cameras extend
   * `THREE.Camera`.
   */
  getCamera: () =>
    | THREE.Camera
    | THREE.PerspectiveCamera
    | THREE.OrthographicCamera
    | null;
  designFrameRectAtZ: (z: number) => ParticleFrameRect | null;
  visibleRectAtZ: (z: number) => ParticleFrameRect | null;
  /**
   * Optional projection model (`'perspective' | 'orthographic'`).
   * Omitted / any other value ⇒ `'perspective'` (bit-identical to pre-bridge
   * behavior).
   */
  getProjection?: () =>
    | ParticleProjection
    | string
    | null
    | undefined;
  /**
   * Optional orthographic constant `s` (world units per design pixel, = the
   * host's `getUnitScale()`). Only read when `getProjection()` reports
   * `'orthographic'` **and** the value is a finite positive number; otherwise
   * the runtime falls back to `meshConfig.unitScale`.
   */
  getUnitScale?: () => number | null | undefined;
  /**
   * Optional orthographic layer compensation `k(z) = |base.z| / |z|` (the
   * host's `layerCompensation(z)`, anchored on the base texture depth). The
   * pipeline bakes each layer's world position/size with its own `s(z)`; in
   * orthographic mode the mesh's **position** (x/y only — particle sizes are
   * already scaled by the constant `s` through `getUnitScale`) must be
   * multiplied by `k` to sit on the base plane. Only read when
   * `getProjection()` reports `'orthographic'`; invalid values fall back to 1.
   */
  getLayerCompensation?: (z: number) => number | null | undefined;
  /**
   * Optional current camera anchor `(x, y)` in world space (host's
   * `getCameraAnchor()`). Orthographic anchor compensation is
   * `p' = anchor + (p - anchor) * k`; it depends on `camY` which can change
   * on resize. Unbound / invalid ⇒ `(0, 0)`.
   */
  getCameraAnchor?: () =>
    | { x: number; y: number }
    | null
    | undefined;
  /**
   * Optional host subscription for camera-anchor changes (resize). Called by
   * the host after `applyCameraFit`; returns an unsubscribe function if the
   * host supports it.
   */
  registerLayerAnchor?: (
    listener: (camX: number, camY: number) => void
  ) => (() => void) | void;
  /**
   * Optional global shader clock (`_Time.y` semantics, seconds, monotonic).
   * Material UV drift (`_UV_t`, `_Mask_U/_Mask_V`, `_Rongdong_UV`, raodong
   * rotate/drift) must use this shared clock rather than a per-system
   * `systemTime` (which restarts when an action replay calls `restart()`).
   * Omitted / invalid ⇒ wall-clock fallback (`performance.now()/1000`).
   */
  getGlobalTime?: () => number | null | undefined;
};

let binding: ParticleSceneBinding = {
  getScene: () => null,
  getCamera: () => null,
  designFrameRectAtZ: () => null,
  visibleRectAtZ: () => null,
  getProjection: undefined,
  getUnitScale: undefined,
  getLayerCompensation: undefined,
  getCameraAnchor: undefined,
  registerLayerAnchor: undefined,
  getGlobalTime: undefined,
};

export function bindParticleScene(
  partial: Partial<ParticleSceneBinding> | null
): void {
  binding = {
    getScene: partial?.getScene ?? (() => null),
    getCamera: partial?.getCamera ?? (() => null),
    designFrameRectAtZ: partial?.designFrameRectAtZ ?? (() => null),
    visibleRectAtZ: partial?.visibleRectAtZ ?? (() => null),
    getProjection: partial?.getProjection,
    getUnitScale: partial?.getUnitScale,
    getLayerCompensation: partial?.getLayerCompensation,
    getCameraAnchor: partial?.getCameraAnchor,
    registerLayerAnchor: partial?.registerLayerAnchor,
    getGlobalTime: partial?.getGlobalTime,
  };
}

export const particleScene = {
  get scene(): THREE.Scene | null {
    return binding.getScene();
  },
  get camera(): THREE.Camera | null {
    return binding.getCamera();
  },
  /**
   * Active projection model; `'perspective'` when the host does not bind
   * `getProjection` or returns anything other than `'orthographic'`.
   */
  get projection(): ParticleProjection {
    const p = binding.getProjection ? binding.getProjection() : null;
    return p === 'orthographic' ? 'orthographic' : 'perspective';
  },
  /**
   * Orthographic constant `s` (world units per design pixel), or `null` in
   * perspective / when the host does not supply a finite positive value.
   */
  get unitScale(): number | null {
    if (particleScene.projection !== 'orthographic') {
      return null;
    }
    const u = binding.getUnitScale ? binding.getUnitScale() : null;
    return typeof u === 'number' && Number.isFinite(u) && u > 0 ? u : null;
  },
  designFrame: {
    rectAtZ: (z: number): ParticleFrameRect | null =>
      binding.designFrameRectAtZ(z),
  },
  visibleRectAtZ: (z: number): ParticleFrameRect | null =>
    binding.visibleRectAtZ(z),
  /**
   * Orthographic layer compensation `k(z) = |base.z| / |z|` for a layer's
   * mesh position; `1` in perspective or when the host does not bind a valid
   * positive value (bit-identical legacy behavior).
   */
  layerCompensation(z: number): number {
    if (particleScene.projection !== 'orthographic') {
      return 1;
    }
    const f = binding.getLayerCompensation;
    if (!f) {
      return 1;
    }
    const k = f(z);
    return typeof k === 'number' && Number.isFinite(k) && k > 0 ? k : 1;
  },
  /**
   * Current camera anchor (x, y) used by orthographic anchor compensation
   * `p' = anchor + (p - anchor) * k`; `(0, 0)` when unbound / invalid.
   */
  get cameraAnchor(): { x: number; y: number } {
    const f = binding.getCameraAnchor;
    if (!f) {
      return { x: 0, y: 0 };
    }
    const a = f();
    if (
      !a ||
      typeof a.x !== 'number' ||
      typeof a.y !== 'number' ||
      !Number.isFinite(a.x) ||
      !Number.isFinite(a.y)
    ) {
      return { x: 0, y: 0 };
    }
    return { x: a.x, y: a.y };
  },
  /**
   * Global shader clock in seconds (Unity `_Time.y` equivalent). Hosts may bind
   * `getGlobalTime`; otherwise a monotonic wall clock is used so material UV
   * drift continues across `ParticleAnimator.restart()` (systemTime resets).
   */
  get globalTime(): number {
    const f = binding.getGlobalTime;
    if (f) {
      const v = f();
      if (typeof v === 'number' && Number.isFinite(v)) {
        return v;
      }
    }
    const perf =
      typeof performance !== 'undefined' && performance
        ? performance.now()
        : Date.now();
    return perf / 1000;
  },
  /** Subscribe to camera-anchor changes; no-op unsubscribe when unbound. */
  registerAnchorListener(
    listener: (camX: number, camY: number) => void
  ): () => void {
    const f = binding.registerLayerAnchor;
    if (!f) {
      return () => undefined;
    }
    const off = f(listener);
    return typeof off === 'function' ? off : () => undefined;
  },
};
