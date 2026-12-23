# NOTICE

**spine-particle-runtime**

This project is licensed under the GNU General Public License v3.0 — see [LICENSE](./LICENSE).

It was extracted on 2026-12-23 from
[`awei808/spine-particle-wallpaper`](https://github.com/awei808/spine-particle-wallpaper)
(`src/animator/ParticleAnimator.ts`, `src/subEmitterConfig.ts`, particle config types and
`tools/asset_pipeline/decode/particle.py` + shared AB decode helpers).

The host engine derives from:

> **spine-wallpaper-engine**
> <https://github.com/spicy-wolf/spine-wallpaper-engine>
> Copyright (C) 2024 Spicy Wolf
> Licensed under the GNU General Public License v3.0

The particle runtime reproduces Unity 2022.3.62f2 `ParticleSystem` semantics using
parameters decoded from the game's serialized prefab typetrees. No game assets, textures,
audio or text are included in this repository.

## Third-party components

- **three.js** — MIT License. <https://github.com/mrdoob/three.js>
- **UnityPy** (only for the Python decoder when reading real asset bundles) — MIT License.
