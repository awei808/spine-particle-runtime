# spine-particle-runtime

A standalone, framework-light **Unity `ParticleSystem` runtime for WebGL / three.js** (2D/2.5D projection)
plus a **Python decoder** for Unity prefab particle typetrees. Extracted from
[`awei808/spine-particle-wallpaper-engine`](https://github.com/awei808/spine-particle-wallpaper)
on 2026-12-23 so the particle replication work can evolve and be tested independently.

## Status / provenance

- License: **GNU GPL-3.0** (see `LICENSE`, `NOTICE.md`).
- Derived from `spicy-wolf/spine-wallpaper-engine` (GPL-3.0) and game prefab research.
- **No game assets are included** (no textures, audio, skeleton data, or game text).
- Runtime behaviour is aligned against Unity **2022.3.62f2** probes:
  - `trail.lifetime` is a multiplier of particle `startLifetime`;
  - trail points are recorded whenever per-step displacement ≥ `minVertexDistance`;
  - Stretch UV and `colorOverTrail` use normalized arc length;
  - `colorOverLifetime` samples the particle normalized lifetime uniformly;
  - `widthOverTrail` curves evaluate along trail arc length;
  - curves support PingPong/Loop/Clamp wrap modes and per-key Hermite tangents.
- 2026-12-26: `_mask02` second mask slot (`UVliudong` / `UVliudong_Blended02`, with its own
  `_mask02_ST` and `_Mask_U/_Mask_V` drift) and optional `meshExtendU` regular-grid mesh
  extrusion for U-repeat scrolling sheets (Asuna_S6 smoke) are supported; both are opt-in
  (`mask02FileName` / `meshExtendU` absent leaves old configs unchanged).

## Layout

```
src/
  ParticleAnimator.ts   # Unity ParticleSystem runtime (geometry + ShaderMaterial)
  subEmitterConfig.ts   # sub-emitter validation / binding DAG resolution
  particleTypes.ts      # ParticleMeshConfig / ParticleMinMax / SubEmitter* types
  sceneBridge.ts        # host hooks: camera, scene, design/visible frame rects,
                        # optional projection bridge (getProjection / getUnitScale / getLayerCompensation)
  index.ts
spine_particle_decoder/ # Python Unity typetree -> ParticleMeshConfig decoder
  particle.py           # build_particle_model / trail / material / renderer
  material.py           # material/shader/texture parameter extraction
  prefab_walk.py        # Unity prefab walker + transform helpers
  bundle_store.py       # bounded UnityPy bundle store (all SerializedFiles; obj/iter_objects first-wins)
  game_framing.py       # game baseline reader (base.apk level0 UICamera + mainui CanvasScaler + MainCity metadata)
  asset_refs.py         # PPtr resolution helpers
  ab_reader.py          # UnityFS / iqigam prefix helpers
  errors.py
tests/
  run.ts                # standalone runtime regression (three.js in Node)
  python/               # decoder unit tests
  fixtures/unity_particle_reference_2022_3.json
```

## Using the TypeScript runtime

The host owns `three` and renders the returned `THREE.Mesh`; configure the host scene hooks once:

```ts
import * as THREE from 'three';
import { ParticleAnimator, bindParticleScene } from 'spine-particle-runtime';

bindParticleScene({
  getScene: () => scene,
  getCamera: () => camera,
  designFrameRectAtZ: (z) => /* design frame world rect at z */ null,
  visibleRectAtZ: (z) => /* current visible rect at z */ null,
});

const animator = new ParticleAnimator(meshConfig, texture, maskTexture /* optional */, ...);
scene.add(animator.getMesh());
animator.update(deltaSeconds);
```

Call `setSubEmitterBindings(resolveSubEmitterBindings(configs), factory)` (or
`configureSubEmitters(configs, factory)`) for systems with `subEmitters`.

### Orthographic projection bridge (2026-12-27)

`bindParticleScene()` accepts optional keys in addition to the four legacy hooks:

```ts
bindParticleScene({
  getScene: () => scene,
  getCamera: () => camera, // PerspectiveCamera | OrthographicCamera | null
  designFrameRectAtZ: (z) => null,
  visibleRectAtZ: (z) => null,
  getProjection: () => 'perspective' | 'orthographic', // omitted / any other value => 'perspective'
  getUnitScale: () => s, // world units per design pixel; only read in orthographic
  getLayerCompensation: (z) => k, // position anchor compensation k = |base.z| / |z|; only read in orthographic
  getCameraAnchor: () => ({ x: camX, y: camY }), // current camera anchor; unbound / invalid => (0, 0)
  registerLayerAnchor: (listener) => () => {}, // called on resize; returns unsubscribe if supported
});
```

- Only an explicit `'orthographic'` from `getProjection()` **and** a finite positive
  `getUnitScale()` activates the orthographic path; omitting the optional keys (or any other
  value) keeps the pre-existing perspective output bit-identical.
- `particleScene.projection` / `particleScene.unitScale` / `particleScene.layerCompensation(z)` /
  `particleScene.cameraAnchor` / `particleScene.registerAnchorListener(listener)` expose the
  resolved values and host subscription.
- In orthographic mode `ParticleAnimator` resolves every prefab-unit → world-unit conversion
  through the single constant `s` (`resolveParticleUnitScale`), takes the viewport world height
  for `min/maxParticleSize` from `visibleRectAtZ(z)` (camera-frustum fallback) instead of the
  non-existent `camera.fov`, and `sortingFudge` only affects sort depth. It anchor-compensates only
  the mesh position: `p' = cam + (p - cam) * k` (`mesh.scale` stays 1; particle sizes already use
  the constant `s`), computes clip/fade local rects relative to the compensated position, and
  skips a second compensation for sub-emitter cloned configs (`WeakSet`). When `k !== 1` it
  registers an anchor listener so resize shifts the mesh by `Δ = (Δcam) * (1 - k)`, preserving
  runtime emitter displacement and sub-emitter positions. `unitScale` is resolved once in the
  constructor; a host that wants live projection switching without rebuilding must make that read
  dynamic.
- The Python side (`spine_particle_decoder/game_framing.py`) derives the **UI form** baseline
  from `base.apk` `assets/bin/Data/data.unity3d` `level0` `UICamera` (orthographic size 10) +
  `mainui.prefab` CanvasScaler reference height 750:
  `design_px_per_world_unit = 750 / (2 * 10) = 37.5` / `world_units_per_prefab_unit = 0.0266667`,
  consumed by `particle.py`'s `resolve_local_scale` (`own * 37.5`, no UI-px hint rewrite) and
  `gravityUnitScale` (37.5, not multiplied by own/parent scale; `gravityModifierCurve` mode 3
  TwoConstants stays per-particle random). The MainCity `Main Camera` (ortho 37.5) + `Weather`
  path is scene-world metadata only (0.1 / 10). Missing APK uses the documented built-in
  `UI_CAMERA_ORTHOGRAPHIC_SIZE_FALLBACK = 10.0` -> 37.5 with `builtin_fallback` provenance and a
  warning; the legacy 30 is retained only for old `scene.json` files (disproved as a game value).
  `spine_unit.py` also parses `SkeletonDataAsset.defaultMix` for `scene.spineMix` (see the host
  repo's design doc for details).

## Using the Python decoder

Add this repository root to `PYTHONPATH` (or install it), then:

```python
from spine_particle_decoder.particle import build_particle_model
```

The decoder expects a `BundleStore` (UnityPy) and raw prefab node data; see `spine_particle_decoder/particle.py`.

## Development

Requires Node.js + `three` (>=0.149) and Python 3.10+ (UnityPy only for real bundle decoding).

```bash
npm run typecheck
npm run test:ts
npm run test:py
npm test
```

In the host monorepo this repository lives at `packages/spine-particle-runtime` as a git submodule.
