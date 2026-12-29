/* eslint-disable @typescript-eslint/no-var-requires */
import * as THREE from 'three';
import {
  ParticleAnimator,
  Rng,
  resolveSubEmitterBindings,
  validateSubEmitters,
  bindParticleScene,
  particleScene,
} from '../src';

let pass = 0;
let fail = 0;
function chk(label: string, cond: boolean, detail = ''): void {
  if (cond) pass++;
  else fail++;
  console.log(
    `[${cond ? 'OK  ' : 'FAIL'}] ${label}${detail ? '  ' + detail : ''}`
  );
}
const near = (a: number, b: number, eps = 1e-4): boolean =>
  Math.abs(a - b) <= eps;
const K = (a: number): any => ({ mode: 0, a, b: a });

function makeBase(name: string, over: any = {}): any {
  const c: any = {
    type: 'particle',
    name,
    textureFileName: name + '.png',
    maskFileName: null,
    blend: 'normal',
    alphe: 1,
    startColor: [1, 1, 1, 1],
    unitScale: 1,
    localScale: 1,
    sizeScale: 1,
    startDelay: 0,
    nodeRotZ: 0,
    emitDir: [1, 0],
    cycleSec: 10,
    maxNumParticles: 8,
    prewarm: false,
    looping: false,
    autoplay: true,
    startLifetime: K(10),
    startSpeed: K(0),
    startSize: K(1),
    startSizeY: K(1),
    startSizeZ: K(1),
    size3D: false,
    startRotation: K(0),
    rotationEnabled: false,
    rotationCurve: K(0),
    velocity: { enabled: false, x: K(0), y: K(0), speedModifier: 1 },
    sizeModule: { enabled: false, curve: K(1) },
    colorModule: { enabled: false, alphaKeys: [], alphaSource: 'constant' },
    uv: {
      enabled: false,
      tilesX: 1,
      tilesY: 1,
      cycles: 1,
      animationType: 0,
      frameOverTime: null,
      driftX: 0,
      driftY: 0,
      wrap: 'clamp',
    },
    customData: { enabled: false, offon: 0, curve: K(0) },
    emission: { rateOverTime: K(0), bursts: [{ time: 0, count: K(1) }] },
    shape: {
      enabled: false,
      type: 10,
      angle: 25,
      radius: 0,
      length: 5,
      radiusThickness: 1,
      arc: 360,
      arcMode: 0,
      boxX: 1,
      boxY: 1,
      offsetX: 0,
      offsetY: 0,
      rotZ: 0,
    },
    clamp: { enabled: false, dampen: 0, magnitude: K(1) },
    noise: {
      enabled: false,
      strength: 0,
      frequency: 0,
      damping: true,
      quality: 2,
      positionAmount: 0,
      gain: 0,
    },
    scale: 1,
    position: { x: 0, y: 0, z: -1000 },
    groupRotation: null,
  };
  return Object.assign(c, over);
}
function trailCfg(trailOver: any = {}, over: any = {}, lifetime = 10): any {
  const trail: any = {
    enabled: true,
    lifetime: 0.5,
    minVertexDistance: 0.1,
    width: K(2),
    textureMode: 0,
    colorOverTrailAlpha: [],
    colorOverLifetimeAlpha: [],
    maxPoints: 8,
  };
  Object.assign(trail, trailOver);
  return makeBase(
    't',
    Object.assign(
      {
        startLifetime: K(lifetime),
        startSize: K(4),
        startSpeed: K(0),
        velocity: { enabled: true, x: K(10), y: K(0), speedModifier: 1 },
        emission: { rateOverTime: K(0), bursts: [{ time: 0, count: K(1) }] },
        trail,
        // These tests measure ribbon vertices only: RenderMode=None(5) is the
        // Unity mode that hides the default particle quad while keeping trails.
        renderer: { renderMode: 5, alignment: 2, pivot: [0, 0, 0] },
      },
      over
    )
  );
}
const anim = (c: any): any => new ParticleAnimator(c, new THREE.Texture());
const geom = (a: any): any => {
  const n = a.geometry.drawRange.count;
  const pos = a.geometry.getAttribute('position').array as Float32Array;
  const uv = a.geometry.getAttribute('uv').array as Float32Array;
  const sc = a.geometry.getAttribute('aStartCol').array as Float32Array;
  return {
    n,
    pos: Array.from(pos.slice(0, n * 3)),
    uv: Array.from(uv.slice(0, n * 2)),
    sc: Array.from(sc.slice(0, n * 4)),
  };
};
const bounds = (g: any): any => {
  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity;
  for (let i = 0; i < g.n; i++) {
    const x = g.pos[i * 3];
    const y = g.pos[i * 3 + 1];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  return { minX, maxX, minY, maxY };
};

// 1. trail.lifetime multiplier + per-frame sampling
{
  const a = anim(
    trailCfg(
      { lifetime: 0.1, minVertexDistance: 0, maxPoints: 200, width: K(1) },
      {
        startLifetime: K(12),
        velocity: { enabled: true, x: K(10), y: K(0), speedModifier: 1 },
      }
    )
  );
  for (let i = 0; i < 90; i++) a.update(1 / 60);
  const pts = a.getSnapshot().particles[0].trailPts;
  const b = bounds(geom(a));
  chk(
    'trail lifetime = plife*trail.lifetime (1.2s) => ~73 pts / 12 units',
    pts >= 70 && pts <= 78 && b.minX > 2.7 && b.minX < 3.3 && b.maxX > 14.7,
    `pts=${pts} b=${JSON.stringify(b)}`
  );
}
// 2. slow motion records every frame
{
  const a = anim(
    trailCfg(
      { lifetime: 0.1, minVertexDistance: 0, maxPoints: 200, width: K(1) },
      {
        startLifetime: K(12),
        velocity: { enabled: true, x: K(0.5), y: K(0), speedModifier: 1 },
      }
    )
  );
  for (let i = 0; i < 30; i++) a.update(1 / 60);
  const pts = a.getSnapshot().particles[0].trailPts;
  chk(
    'slow hover still records per-frame points',
    pts >= 28 && pts <= 32 && Math.abs(bounds(geom(a)).maxX - 0.25) < 0.02,
    `pts=${pts}`
  );
}
// 3. Stretch arc-length UV + colorOverTrail + widthOverTrail
{
  const a = anim(
    trailCfg(
      {
        lifetime: 1,
        minVertexDistance: 0,
        maxPoints: 200,
        width: {
          mode: 1,
          a: 1,
          b: 1,
          keysA: [
            [0, 1],
            [1, 0.5],
          ],
          keysB: [],
          pre: 2,
          post: 2,
        },
        textureMode: 0,
        colorOverTrailColorKeys: [
          [0, [0, 0, 0]],
          [1, [1, 1, 1]],
        ],
        colorOverTrailMode: 1,
      },
      {
        startLifetime: K(1),
        velocity: {
          enabled: true,
          x: {
            mode: 1,
            a: 1,
            b: 1,
            keysA: [
              [0, 4],
              [1, 0.5],
            ],
            keysB: [],
            pre: 2,
            post: 2,
          },
          y: K(0),
          speedModifier: 1,
        },
      }
    )
  );
  for (let i = 0; i < 48; i++) a.update(1 / 60);
  const g = geom(a);
  const segs = Math.floor(g.n / 6);
  const ratios: number[] = [];
  for (let s = 1; s < segs; s++) {
    const o = s * 6;
    const ax = (g.pos[o * 3] + g.pos[(o + 1) * 3]) / 2;
    const ay = (g.pos[o * 3 + 1] + g.pos[(o + 1) * 3 + 1]) / 2;
    const bx = (g.pos[(o + 2) * 3] + g.pos[(o + 5) * 3]) / 2;
    const by = (g.pos[(o + 2) * 3 + 1] + g.pos[(o + 5) * 3 + 1]) / 2;
    const L = Math.hypot(bx - ax, by - ay);
    if (L > 1e-6) ratios.push((g.uv[(o + 2) * 2] - g.uv[o * 2]) / L);
  }
  const rMin = Math.min(...ratios);
  const rMax = Math.max(...ratios);
  chk(
    'Stretch UV is arc-length normalized',
    ratios.length > 10 &&
      rMax / rMin < 1.02 &&
      near(g.uv[0], 0, 0.03) &&
      near(g.uv[(g.n - 1) * 2], 1, 0.03),
    `ratio=${rMin.toFixed(5)}..${rMax.toFixed(5)}`
  );
  let colOk = g.n > 0;
  for (let i = 0; i < g.n; i++) {
    if (Math.abs(g.sc[i * 4] - g.uv[i * 2]) > 0.06) {
      colOk = false;
      break;
    }
  }
  chk('colorOverTrail RGB follows normalized arc length', colOk);
  const wAt = (s: number): number => {
    const o = s * 6;
    return Math.hypot(
      g.pos[o * 3] - g.pos[(o + 1) * 3],
      g.pos[o * 3 + 1] - g.pos[(o + 1) * 3 + 1]
    );
  };
  chk(
    'widthOverTrail curve tapers head->tail',
    near(wAt(0), 1, 0.05) && wAt(segs - 1) > 0.4 && wAt(segs - 1) < 0.7,
    `head=${wAt(0).toFixed(3)} tail=${wAt(segs - 1).toFixed(3)}`
  );
}
// 4. colorOverLifetime uses particle normalized lifetime uniformly
{
  const a = anim(
    trailCfg(
      {
        lifetime: 0.1,
        minVertexDistance: 0,
        maxPoints: 200,
        width: K(1),
        colorOverLifetimeColorKeys: [
          [0, [0, 0, 0]],
          [1, [1, 1, 1]],
        ],
        colorOverLifetimeMode: 1,
      },
      {
        startLifetime: K(12),
        velocity: { enabled: true, x: K(10), y: K(0), speedModifier: 1 },
      }
    )
  );
  for (let i = 0; i < 18; i++) a.update(1 / 60);
  const g = geom(a);
  let minR = Infinity;
  let maxR = -Infinity;
  for (let i = 0; i < g.n; i++) {
    const r = g.sc[i * 4];
    if (r < minR) minR = r;
    if (r > maxR) maxR = r;
  }
  chk(
    'colorOverLifetime sampled at particle pr uniformly',
    g.n > 0 && maxR - minR < 0.002 && near(maxR, 0.3 / 12, 0.003),
    `r=${minR.toFixed(5)}..${maxR.toFixed(5)}`
  );
}
// 5. subemitter validation + runtime follow
{
  const parentCfg = makeBase('parent', {
    startSpeed: K(10),
    startLifetime: K(10),
    maxNumParticles: 1,
    emission: { rateOverTime: K(0), bursts: [{ time: 0, count: K(1) }] },
    subEmitters: [{ target: 'child', trigger: 'birth', inherit: 'nothing' }],
  });
  const childCfg = makeBase('child', {
    maxNumParticles: 24,
    startLifetime: K(10),
    startSpeed: K(0),
    startSize: K(2),
    simulationSpace: 'world',
    emission: { rateOverTime: K(10), bursts: [] },
  });
  const cfg = { meshes: [parentCfg, childCfg] };
  chk(
    'validateSubEmitters accepts valid child binding',
    validateSubEmitters(cfg).length === 0
  );
  chk(
    'resolveSubEmitterBindings resolves parent->child',
    resolveSubEmitterBindings(cfg).length === 1
  );
  const created: any[] = [];
  const factory = (c: any): any => {
    const x: any = new ParticleAnimator(c, new THREE.Texture());
    created.push(x);
    return x;
  };
  const pa: any = new ParticleAnimator(parentCfg, new THREE.Texture());
  pa.configureSubEmitters(cfg, factory);
  for (let i = 0; i < 90; i++) pa.update(1 / 60);
  const child = created[0];
  const childMeshX = child ? child.getMesh().position.x : 0;
  const worldXs = child
    ? child.getSnapshot().particles.map((p: any) => childMeshX + p.x)
    : [];
  const spread =
    worldXs.length > 1 ? Math.max(...worldXs) - Math.min(...worldXs) : 0;
  chk(
    'subemitter mesh follows parent and world particles spread',
    !!child &&
      Math.abs(childMeshX - pa.particles[0].x) < 1e-6 &&
      worldXs.length >= 5 &&
      spread > 5,
    `childMeshX=${childMeshX.toFixed(2)} p=${pa.particles[0].x.toFixed(
      2
    )} spread=${spread.toFixed(2)}`
  );
}
// 6. scene bridge
{
  const rect = { left: -100, right: 100, bottom: -50, top: 50 };
  const cam = new THREE.PerspectiveCamera(60, 1, 0.1, 1000);
  bindParticleScene({
    getCamera: () => cam,
    designFrameRectAtZ: () => rect,
    visibleRectAtZ: () => rect,
  });
  chk(
    'scene bridge exposes bound camera and rects',
    particleScene.camera === cam &&
      particleScene.designFrame.rectAtZ(-100) === rect &&
      particleScene.visibleRectAtZ(-100) === rect
  );
  bindParticleScene(null);
  chk(
    'scene bridge can be unbound',
    particleScene.camera === null &&
      particleScene.designFrame.rectAtZ(-100) === null
  );
}


// 7. prewarm uses lengthInSec (not steady-state / max particles)
{
  const a = anim(
    makeBase('prewarm', {
      prewarm: true,
      cycleSec: 1,
      looping: true,
      maxNumParticles: 10,
      startLifetime: K(5),
      emission: { rateOverTime: K(1.5), bursts: [] },
    })
  );
  chk(
    'prewarm simulates exactly lengthInSec (1.5/s * 1s => 1 particle)',
    a.getSnapshot().count === 1 && near(a.getSnapshot().systemTime, 1, 1e-9),
    `count=${a.getSnapshot().count} t=${a.getSnapshot().systemTime}`
  );
}
// 8. fixed randomSeed (0 legal) ignores name; legacy fallback keeps name seed
{
  const mk = (name: string, seed?: number) =>
    anim(
      makeBase(name, {
        ...(seed === undefined
          ? {}
          : { randomSeed: seed, autoRandomSeed: false }),
        maxNumParticles: 1,
        emission: { rateOverTime: K(0), bursts: [{ time: 0, count: K(1) }] },
      })
    );
  const a = mk('a', 0);
  const b = mk('a much longer name', 0);
  a.update(0.05);
  b.update(0.05);
  chk(
    'fixed randomSeed=0: same seed + same config but different name => identical vmix/position',
    a.getSnapshot().particles[0].vmix === b.getSnapshot().particles[0].vmix &&
      a.getSnapshot().particles[0].x === b.getSnapshot().particles[0].x
  );
  const c = mk('legacyName');
  c.update(0.05);
  chk(
    'legacy config fallback seed = 1013 + name.length * 7919',
    near(c.getSnapshot().particles[0].vmix, new Rng(1013 + 10 * 7919).next(), 1e-12)
  );
}
// 9. ringBufferMode=1 keeps advancing rotation while age is clamped
{
  const a = anim(
    makeBase('ring1', {
      ringBufferMode: 1,
      looping: false,
      startLifetime: K(1),
      maxNumParticles: 1,
      rotationEnabled: true,
      rotationCurve: K(Math.PI / 2),
      emission: { rateOverTime: K(0), bursts: [{ time: 0, count: K(1) }] },
    })
  );
  for (let i = 0; i < 60; i++) a.update(1 / 60);
  const r1 = a.getSnapshot().particles[0].rotDeg;
  for (let i = 0; i < 60; i++) a.update(1 / 60);
  const s = a.getSnapshot().particles[0];
  chk(
    'ring1: age clamped at life but rotation keeps accumulating',
    near(s.age, 1, 1e-9) && near(r1, -90, 0.5) && near(s.rotDeg, -180, 0.5),
    `age=${s.age} rot=${s.rotDeg}`
  );
}
// 10. startFrame is a 0..1 phase; rateOverTime curve samples over cycle time
{
  const a = anim(
    makeBase('uvstart', {
      startLifetime: K(2),
      uv: {
        enabled: true,
        tilesX: 4,
        tilesY: 2,
        cycles: 1,
        animationType: 0,
        frameOverTime: K(0),
        driftX: 0,
        driftY: 0,
        wrap: 'clamp',
        startFrame: K(0.5),
      },
      emission: { rateOverTime: K(0), bursts: [{ time: 0, count: K(1) }] },
    })
  );
  a.update(0.05);
  chk(
    'startFrame=0.5 on 4x2 sheet starts at frame 4',
    a.getSnapshot().particles[0].uvFrame === 4,
    `frame=${a.getSnapshot().particles[0].uvFrame}`
  );
  const r = anim(
    makeBase('rate', {
      cycleSec: 2,
      looping: true,
      maxNumParticles: 100,
      startLifetime: K(10),
      emission: {
        rateOverTime: {
          mode: 1,
          a: 2,
          b: 0,
          keysA: [
            [0, 0],
            [1, 1],
          ],
          keysB: [],
          pre: 2,
          post: 2,
        },
        bursts: [],
      },
    })
  );
  for (let i = 0; i < 120; i++) r.update(1 / 60);
  chk(
    'rateOverTime curve 0->2/s over 2s emits ~2 particles after first cycle',
    r.getSnapshot().count >= 1 && r.getSnapshot().count <= 3,
    `count=${r.getSnapshot().count}`
  );
}
// 11. dissolve uniforms + attribute
{
  const cfg = makeBase('dissolve', {
    blend: 'add',
    dissolve: {
      rongjie: 0.1,
      edgeWidth: -0.08,
      ruanying: 1,
      alpha: 0.8,
      mainColor: [2, 2, 2, 1],
      edgeColor: [4.7, 3.6, 7.1, 0.75],
      rongjieUvScale: [0.5, 0.5],
      rongjieUvOffset: [0.1, 0.2],
    },
    emission: { rateOverTime: K(0), bursts: [{ time: 0, count: K(1) }] },
  });
  const dissTex = new THREE.Texture();
  const a: any = new ParticleAnimator(
    cfg,
    new THREE.Texture(),
    null,
    undefined,
    0,
    null,
    null,
    null,
    null,
    dissTex
  );
  a.update(0.05);
  chk(
    'dissolve material wires uniforms and UV attribute',
    a.mesh.material.uniforms.uDissolve.value === 1 &&
      a.mesh.material.uniforms.uRjMap.value === dissTex &&
      !!a.geometry.getAttribute('aDissolveUv') &&
      /rjSmoothIn/.test(a.mesh.material.fragmentShader)
  );
}


// 12. P1: UV cycles < 1 is fractional (no longer clamped to 1)
{
  const mk = (uvOver: any): any =>
    anim(
      makeBase('uv-cycles', {
        startLifetime: K(10),
        uv: Object.assign(
          {
            enabled: true,
            tilesX: 1,
            tilesY: 4,
            cycles: 1,
            animationType: 0,
            frameOverTime: K(0.9999),
            driftX: 0,
            driftY: 0,
            wrap: 'clamp',
          },
          uvOver
        ),
        emission: { rateOverTime: K(0), bursts: [{ time: 0, count: K(1) }] },
      })
    );
  const half = mk({ cycles: 0.5 });
  const two = mk({ cycles: 2 });
  const missing = mk({});
  delete missing.cfg.uv.cycles;
  half.update(0.05);
  two.update(0.05);
  missing.update(0.05);
  chk(
    'uv cycles=0.5 uses fractional cycles (frame 1 vs old clamped frame 3)',
    half.getSnapshot().particles[0].uvFrame === 1,
    `frame=${half.getSnapshot().particles[0].uvFrame}`
  );
  chk(
    'uv integer cycles=2 unchanged (frame 3); missing cycles defaults to 1 (frame 3)',
    two.getSnapshot().particles[0].uvFrame === 3 &&
      missing.getSnapshot().particles[0].uvFrame === 3
  );
}
// 13. P1: ForceModule.z runtime acceleration / motion
{
  const mk = (z: number) =>
    anim(
      makeBase('force-z', {
        startLifetime: K(10),
        force: {
          enabled: true,
          x: K(0),
          y: K(0),
          z: K(z),
          space: 1,
        },
        emission: { rateOverTime: K(0), bursts: [{ time: 0, count: K(1) }] },
      })
    );
  const a = mk(10);
  for (let i = 0; i < 6; i++) a.update(1 / 60);
  const p = a.getSnapshot().particles[0];
  chk(
    'Force.z=10 world accelerates vz≈1 and moves z≈0.05 at t=0.1',
    near(p.vz, 1, 1e-6) && near(p.z, 7 / 120, 2e-3),
    `vz=${p.vz.toFixed(4)} z=${p.z.toFixed(4)}`
  );
  const b = mk(0);
  b.update(0.1);
  chk('Force without z keeps vz=0/z=0 (legacy)', b.getSnapshot().particles[0].vz === 0);
}
// 14. P1: Box samples 3D volume with boxZ; old config without boxZ stays 2D
{
  const sampleBox = (extra: any): any[] => {
    const a = anim(
      makeBase('box-z', {
        maxNumParticles: 2000,
        emission: { rateOverTime: K(0), bursts: [{ time: 0, count: K(2000) }] },
        shape: Object.assign(
          {
            enabled: true,
            type: 5,
            boxX: 10,
            boxY: 2,
            radiusThickness: 1,
            arc: 360,
            arcMode: 0,
            offsetX: 0,
            offsetY: 0,
            rotZ: 0,
          },
          extra
        ),
      })
    );
    a.update(0.05);
    return a.getSnapshot().particles;
  };
  const z3 = sampleBox({ boxZ: 4 });
  const zs = z3.map((p: any) => p.z);
  chk(
    'Box boxZ=4 fills local z volume ±2',
    Math.min(...zs) < -1.9 && Math.max(...zs) > 1.9 && Math.max(...zs) <= 2.001,
    `z=${Math.min(...zs).toFixed(3)}..${Math.max(...zs).toFixed(3)}`
  );
  const old = sampleBox({});
  chk(
    'legacy Box without boxZ stays flat XY (z=0)',
    old.every((p: any) => p.z === 0)
  );
}
// 15. P1: Sphere/Hemisphere true 3D volume/shell + scale + shape rotation
{
  const sampleShape = (shape: any, count = 1200): any[] => {
    const a = anim(
      makeBase('shape3d', {
        maxNumParticles: count,
        emission: { rateOverTime: K(0), bursts: [{ time: 0, count: K(count) }] },
        shape: Object.assign(
          {
            enabled: true,
            radius: 10,
            radiusThickness: 1,
            arc: 360,
            arcMode: 0,
            boxX: 1,
            boxY: 1,
            offsetX: 0,
            offsetY: 0,
            rotZ: 0,
          },
          shape
        ),
      })
    );
    a.update(0.05);
    return a.getSnapshot().particles;
  };
  const vol = sampleShape({ type: 0 });
  const r3 = vol.map((p: any) => Math.hypot(p.x, p.y, p.z));
  const inner = r3.filter((r: number) => r < 5).length / r3.length;
  chk(
    'Sphere(0) depth z spans both sides and volume-uniform radius (r<5 ≈ 12.5%)',
    Math.max(...r3) <= 10.001 &&
      Math.min(...vol.map((p: any) => p.z)) < -7 &&
      Math.max(...vol.map((p: any) => p.z)) > 7 &&
      inner > 0.09 &&
      inner < 0.16,
    `rMax=${Math.max(...r3).toFixed(2)} inner=${(inner * 100).toFixed(1)}%`
  );
  const shell = sampleShape({ type: 0, radiusThickness: 0 });
  const rs = shell.map((p: any) => Math.hypot(p.x, p.y, p.z));
  chk(
    'Sphere shell thickness=0 keeps all particles at radius R',
    Math.min(...rs) > 9.999 && Math.max(...rs) < 10.001
  );
  const hemi = sampleShape({ type: 2 });
  chk(
    'Hemisphere(2) keeps local z>=0 half-space and reaches +z',
    Math.min(...hemi.map((p: any) => p.z)) >= -1e-9 &&
      Math.max(...hemi.map((p: any) => p.z)) > 7
  );
  const circle = sampleShape({ type: 10, radiusThickness: 1 });
  const cInner =
    circle.filter((p: any) => Math.hypot(p.x, p.y) < 5).length / circle.length;
  chk(
    'Circle(10) stays flat XY disk with area-uniform radius (r<5 ≈ 25%)',
    circle.every((p: any) => p.z === 0) && cInner > 0.2 && cInner < 0.3,
    `inner=${(cInner * 100).toFixed(1)}%`
  );
  const scaled = sampleShape({ type: 0, radiusThickness: 0, boxX: 2, boxY: 1, boxZ: 3 });
  chk(
    'Sphere m_Scale=(2,1,3) scales each axis (semi-axes 20/10/30)',
    Math.max(...scaled.map((p: any) => Math.abs(p.x))) > 18 &&
      Math.max(...scaled.map((p: any) => Math.abs(p.x))) <= 20.001 &&
      Math.max(...scaled.map((p: any) => Math.abs(p.z))) > 27 &&
      Math.max(...scaled.map((p: any) => Math.abs(p.z))) <= 30.001
  );
  const rx90 = sampleShape({ type: 2, radiusThickness: 0, rotX: 90 });
  chk(
    'Hemisphere shape rotX=90 rotates local +z half into -y',
    Math.max(...rx90.map((p: any) => p.y)) <= 1e-6 &&
      Math.min(...rx90.map((p: any) => p.y)) < -7
  );
  const ry90 = sampleShape({ type: 2, radiusThickness: 0, rotY: 90 });
  chk(
    'Hemisphere shape rotY=90 rotates local +z half into +x',
    Math.min(...ry90.map((p: any) => p.x)) >= -1e-6 &&
      Math.max(...ry90.map((p: any) => p.x)) > 7
  );
}
// 16. P1: arcMode 1 Loop / 2 PingPong (Unity P1Probe), mode 0/3 distinct
{
  const runArc = (mode: number, speed = 1): number[] => {
    const a = anim(
      makeBase('arc', {
        maxNumParticles: 20,
        looping: true,
        emission: { rateOverTime: K(10), bursts: [] },
        shape: {
          enabled: true,
          type: 10,
          radius: 1,
          radiusThickness: 0,
          arc: 120,
          arcMode: mode,
          arcSpeed: speed,
          boxX: 1,
          boxY: 1,
          offsetX: 0,
          offsetY: 0,
          rotZ: 0,
        },
      })
    );
    for (let i = 0; i < 6; i++) a.update(0.1);
    return a
      .getSnapshot()
      .particles.map((p: any) =>
        ((Math.atan2(p.y, p.x) * 180) / Math.PI + 360) % 360
      );
  };
  const loop = runArc(1, 1);
  const ping = runArc(2, 1);
  const loopHalf = runArc(1, 0.5);
  const rand = runArc(0, 1);
  const burst = runArc(3, 1);
  chk(
    'arcMode=1 Loop speed=1 yields Unity 36° steps (36,72,108,24,60,96)',
    loop.length === 6 &&
      loop.every(
        (v, i) => near(v, [36, 72, 108, 24, 60, 96][i], 0.05)
      ),
    loop.map((v) => v.toFixed(1)).join(',')
  );
  chk(
    'arcMode=1 Loop speed=0.5 yields 18° steps',
    loopHalf.every((v, i) => near(v, [18, 36, 54, 72, 90, 108][i], 0.05)),
    loopHalf.map((v) => v.toFixed(1)).join(',')
  );
  chk(
    'arcMode=2 PingPong speed=1 reflects at 120° (36,72,108,96,60,24)',
    ping.every((v, i) => near(v, [36, 72, 108, 96, 60, 24][i], 0.05)),
    ping.map((v) => v.toFixed(1)).join(',')
  );
  const isStep = (arr: number[], step: number): boolean =>
    arr.every((v) => near(v / step, Math.round(v / step), 0.005));
  chk(
    'arcMode=0 Random is continuous/random; BurstSpread 3 differs from Loop/PingPong',
    !isStep(rand, 36) &&
      burst.every((v) => near(v, 0, 1e-6)) &&
      !loop.every((v, i) => near(v, rand[i], 0.5))
  );
}
// 17. P1: no-Shape branch writes localRot so local Velocity/Force use node rotation
{
  const a = anim(
    makeBase('noshape-rot', {
      nodeRotZ: 30,
      startLifetime: K(10),
      velocity: { enabled: true, x: K(10), y: K(0), speedModifier: 1 },
      emission: { rateOverTime: K(0), bursts: [{ time: 0, count: K(1) }] },
    })
  );
  a.update(0.1);
  const p = a.getSnapshot().particles[0];
  chk(
    'No Shape: localRot=nodeRotZ and initial velocity displacement follows node rotation',
    near(p.localRotDeg, 30, 1e-6) &&
      near(p.x, 10 * 0.1 * Math.cos(Math.PI / 6), 2e-3) &&
      near(p.y, 10 * 0.1 * Math.sin(Math.PI / 6), 2e-3),
    `rot=${p.localRotDeg} p=(${p.x.toFixed(3)},${p.y.toFixed(3)})`
  );
}
// 18. P1: renderer allowRoll / min-maxParticleSize / renderMode4 no-mesh warning
{
  const mkR = (over: any) => anim(makeBase('renderer-p1', over));
  const baseR = {
    maxNumParticles: 1,
    startLifetime: K(10),
    startSize: K(4),
    startSizeY: K(2),
    size3D: true,
    startRotation: K(Math.PI / 6),
    emission: { rateOverTime: K(0), bursts: [{ time: 0, count: K(1) }] },
  };
  const rolled = mkR(Object.assign({}, baseR, { renderer: { renderMode: 0 } }));
  const noRoll = mkR(
    Object.assign({}, baseR, { renderer: { renderMode: 0, allowRoll: false } })
  );
  rolled.update(0.05);
  noRoll.update(0.05);
  const br = bounds(geom(rolled));
  const bn = bounds(geom(noRoll));
  chk(
    'renderer.allowRoll=false ignores startRotation (axis-aligned 4x2 vs rotated bbox)',
    near(bn.maxX - bn.minX, 4, 1e-4) &&
      near(bn.maxY - bn.minY, 2, 1e-4) &&
      br.maxX - br.minX > 4.1 &&
      br.maxY - br.minY > 2.1,
    `roll=${(br.maxX - br.minX).toFixed(2)}x${(br.maxY - br.minY).toFixed(2)}`
  );
  const mkClamp = (renderer: any) =>
    anim(
      makeBase('clamp-size', {
        maxNumParticles: 1,
        startLifetime: K(10),
        startSize: K(100),
        emission: { rateOverTime: K(0), bursts: [{ time: 0, count: K(1) }] },
        renderer,
      })
    );
  const viewH = 2 * 1000 * Math.tan(Math.PI / 6);
  const maxed = mkClamp({ renderMode: 0, maxParticleSize: 0.05 });
  const minned = mkClamp({ renderMode: 0, minParticleSize: 0.2 });
  const notBillboard = mkClamp({
    renderMode: 2,
    maxParticleSize: 0.05,
  });
  maxed.update(0.05);
  minned.update(0.05);
  notBillboard.update(0.05);
  chk(
    'renderer maxParticleSize clamps billboard to 5% of viewport height; minParticleSize floors to 20%',
    near(maxed.getSnapshot().particles[0].size * ((0 + 1) / 1), 100, 1e-6) &&
      near(bounds(geom(maxed)).maxX - bounds(geom(maxed)).minX, 0.05 * viewH, 1e-3) &&
      near(bounds(geom(minned)).maxX - bounds(geom(minned)).minX, 0.2 * viewH, 1e-3),
    `max=${(bounds(geom(maxed)).maxX - bounds(geom(maxed)).minX).toFixed(2)} min=${(bounds(geom(minned)).maxX - bounds(geom(minned)).minX).toFixed(2)}`
  );
  chk(
    'min/maxParticleSize do not apply to non-Billboard mode',
    near(
      bounds(geom(notBillboard)).maxX - bounds(geom(notBillboard)).minX,
      100,
      1e-3
    )
  );
  const warnings: string[] = [];
  const origWarn = console.warn;
  console.warn = (...args: any[]) => warnings.push(args.map(String).join(' '));
  let meshless: any;
  try {
    meshless = mkClamp({ renderMode: 4 });
    meshless.update(0.05);
  } finally {
    console.warn = origWarn;
  }
  chk(
    'renderMode=4 without mesh warns and falls back to visible quad (no crash)',
    warnings.some((w) => /renderMode=4/.test(w) && /mesh/i.test(w)) &&
      geom(meshless).n === 6
  );
}
// 19. P1: sortingFudge runtime zShift direction and legacy compatibility
{
  const mkF = (renderer: any): any => {
    const a = anim(
      makeBase('fudge', {
        maxNumParticles: 1,
        emission: { rateOverTime: K(0), bursts: [{ time: 0, count: K(1) }] },
        renderer,
      })
    );
    a.update(0.05);
    return a;
  };
  const f1 = mkF({ renderMode: 0, sortingFudge: -2, fudgeToZ: 0.5 });
  const f2 = mkF({ renderMode: 0, sortingFudge: 3, fudgeToZ: 0.25 });
  const old = mkF({ renderMode: 0, sortingFudge: -2 });
  const action = mkF({ renderMode: 0, sortingFudge: -2, fudgeToZ: 0 });
  chk(
    'fudgeToZ: zShift = -(sortingFudge*fudgeToZ) applied once to mesh.z',
    near(f1.getSnapshot().z, -1000 + 1, 1e-9) &&
      near(f1.getMesh().position.z, -1000 + 1, 1e-9) &&
      near(f2.getSnapshot().z, -1000 - 0.75, 1e-9),
    `f1=${f1.getSnapshot().z} f2=${f2.getSnapshot().z}`
  );
  chk(
    'old config without fudgeToZ and action config with fudgeToZ=0 keep z=-1000',
    old.getSnapshot().z === -1000 && action.getSnapshot().z === -1000
  );
}
// 20. P1: trail width TwoCurves mode2 and maxPoints/maxDetached caps
{
  const mkTrail = (tv: any, over: any = {}) => {
    const a: any = anim(
      trailCfg(
        Object.assign(
          {
            lifetime: 1,
            minVertexDistance: 0,
            maxPoints: 200,
            width: {
              mode: 2,
              a: 1,
              b: 2,
              keysA: [
                [0, 1],
                [1, 0.2],
              ],
              keysB: [
                [0, 2],
                [1, 1],
              ],
              pre: 2,
              post: 2,
            },
          },
          tv
        ),
        Object.assign(
          {
            maxNumParticles: 1,
            startLifetime: K(1),
            velocity: { enabled: true, x: K(10), y: K(0), speedModifier: 1 },
          },
          over
        )
      )
    );
    return a;
  };
  const a = mkTrail({});
  for (let i = 0; i < 30; i++) a.update(1 / 60);
  const p: any = a.particles[0];
  const mix = p.trailWidthMix;
  const w0 = mix * 1 + (1 - mix) * 2; // width(0): lerp(b, a) per existing lifeMul convention
  const w1 = mix * 0.2 + (1 - mix) * 1;
  const g = geom(a);
  const segs = Math.floor(g.n / 6);
  const wAt = (s: number): number => {
    const o = s * 6;
    return Math.hypot(
      g.pos[o * 3] - g.pos[(o + 1) * 3],
      g.pos[o * 3 + 1] - g.pos[(o + 1) * 3 + 1]
    );
  };
  chk(
    'trail width mode=2 uses one per-particle mix for the whole ribbon (head->tail follows both curves)',
    mix >= 0 &&
      mix <= 1 &&
      segs > 4 &&
      near(wAt(0), w0, 0.08) &&
      near(wAt(segs - 1), w1, 0.12),
    `mix=${mix.toFixed(3)} head=${wAt(0).toFixed(2)}/${w0.toFixed(2)} tail=${wAt(segs - 1).toFixed(2)}/${w1.toFixed(2)}`
  );
  const capHi: any = mkTrail({ maxPoints: 99999 });
  const capLo: any = mkTrail({ maxPoints: 0 });
  chk(
    'trail maxPoints clamped to [2,2048] (no vertex explosion)',
    capHi.trailMaxPts === 2048 && capLo.trailMaxPts === 2,
    `hi=${capHi.trailMaxPts} lo=${capLo.trailMaxPts}`
  );
  const det: any = mkTrail(
    { maxPoints: 16 },
    {
      maxNumParticles: 100,
      trail: {
        enabled: true,
        lifetime: 0.5,
        minVertexDistance: 0.1,
        width: {
          mode: 2,
          a: 1,
          b: 2,
          keysA: [
            [0, 1],
            [1, 0.2],
          ],
          keysB: [
            [0, 2],
            [1, 1],
          ],
          pre: 2,
          post: 2,
        },
        textureMode: 0,
        colorOverTrailAlpha: [],
        colorOverLifetimeAlpha: [],
        maxPoints: 16,
        dieWithParticles: false,
      },
    }
  );
  chk(
    'detached trail pool capped at 64 even when maxNumParticles=100',
    det.maxDetached === 64
  );
}
// 21. P1: action looping truth honored during action; host stopEmitting stops it
{
  const mkLoop = (autoplay: boolean): any => {
    const a: any = anim(
      makeBase('act-loop', {
        autoplay,
        looping: true,
        cycleSec: 1,
        maxNumParticles: 10,
        startLifetime: K(5),
        emission: { rateOverTime: K(0), bursts: [{ time: 0, count: K(1) }] },
      })
    );
    if (!autoplay) a.restart();
    return a;
  };
  const act = mkLoop(false);
  for (let i = 0; i < 210; i++) act.update(1 / 60); // 3.5s => bursts at 0,1,2,3
  const activeCount = act.getSnapshot().count;
  chk(
    'autoplay:false action with prefab looping=true honors looping across cycles (>2 cycles)',
    activeCount >= 3,
    `count=${activeCount}`
  );
  act.stopEmitting();
  for (let i = 0; i < 60; i++) act.update(1 / 60);
  const stoppedCount = act.getSnapshot().count;
  chk(
    'stopEmitting stops new cycles while existing action particles keep fading',
    stoppedCount === activeCount,
    `before=${activeCount} after=${stoppedCount}`
  );
  act.restart();
  for (let i = 0; i < 150; i++) act.update(1 / 60);
  chk(
    'restart() clears the stop flag and action loops again',
    act.getSnapshot().count >= 2,
    `count=${act.getSnapshot().count}`
  );
  const bg = mkLoop(true);
  for (let i = 0; i < 180; i++) bg.update(1 / 60);
  chk(
    'background/prefab looping=true still repeats each cycle',
    bg.getSnapshot().count >= 2
  );
}
// 22. P1: sub-emitter rateOverDistance follows parent path and stops at parent death
{
  const parentCfg = makeBase('p-sub', {
    maxNumParticles: 2,
    startLifetime: K(4),
    startSpeed: K(10),
    emission: { rateOverTime: K(0), bursts: [{ time: 0, count: K(1) }] },
    subEmitters: [{ target: 'c-sub', trigger: 'birth', inherit: 'nothing', instances: 1 }],
  });
  const childCfg = makeBase('c-sub', {
    subOnly: true,
    looping: true,
    maxNumParticles: 100,
    startLifetime: K(5),
    startSpeed: K(0),
    simulationSpace: 'local',
    emission: { rateOverTime: K(0), rateOverDistance: K(2), bursts: [] },
  });
  const created: any[] = [];
  const factory = (cfg: any): any => {
    const x: any = new ParticleAnimator(cfg, new THREE.Texture());
    created.push(x);
    return x;
  };
  const pa: any = new ParticleAnimator(parentCfg, new THREE.Texture());
  pa.configureSubEmitters({ meshes: [parentCfg, childCfg] } as any, factory as any);
  for (let i = 0; i < 90; i++) pa.update(1 / 60);
  const child = created[0];
  const childSnap = child.getSnapshot();
  const childWorldX = childSnap.particles.map(
    (p: any) => child.getMesh().position.x + p.x
  );
  chk(
    'sub-emitter rateOverDistance emits along moving parent path (not static at origin)',
    !!child &&
      childSnap.count > 10 &&
      Math.max(...childWorldX) - Math.min(...childWorldX) > 10 &&
      Math.min(...childWorldX) >= -0.05 &&
      Math.max(...childWorldX) <= pa.particles[0].x + 0.5,
    `count=${childSnap.count} span=${(Math.max(...childWorldX) - Math.min(...childWorldX)).toFixed(2)} parentX=${pa.particles[0].x.toFixed(2)}`
  );
  // advance past parent death at 4s; existing children finish while emission stops
  for (let i = 0; i < 180; i++) pa.update(1 / 60); // t=4.5
  const c1 = child.getSnapshot().count;
  const stopped = child.subEmitStopped === true;
  for (let i = 0; i < 30; i++) pa.update(1 / 60); // t=5.0 (no child deaths yet)
  const c2 = child.getSnapshot().count;
  chk(
    'sub-emitter stops emitting after parent death but existing children remain alive',
    pa.getSnapshot().count === 0 && stopped && c1 > 0 && c2 <= c1,
    `parent=${pa.getSnapshot().count} stopped=${stopped} c1=${c1} c2=${c2}`
  );
}
// 23. P1: sub-emitter inherit size uses parent local size (different scales not double-counted)
{
  const parentCfg = makeBase('p-inh', {
    localScale: 2,
    unitScale: 3,
    maxNumParticles: 1,
    startSize: K(10),
    startLifetime: K(2),
    startSpeed: K(0),
    startColor: [0.2, 0.4, 0.6, 0.8],
    startRotation: K(Math.PI / 6),
    emission: { rateOverTime: K(0), bursts: [{ time: 0, count: K(1) }] },
    subEmitters: [{ target: 'c-inh', trigger: 'death', inherit: ['size', 'color', 'rotation', 'lifetime'], instances: 1 }],
  });
  const childCfg = makeBase('c-inh', {
    subOnly: true,
    localScale: 5,
    unitScale: 7,
    maxNumParticles: 4,
    startSize: K(4),
    startLifetime: K(5),
    startSpeed: K(0),
    startColor: [1, 1, 1, 1],
    emission: { rateOverTime: K(0), bursts: [{ time: 0, count: K(1) }] },
  });
  const created: any[] = [];
  const factory = (cfg: any): any => {
    const x: any = new ParticleAnimator(cfg, new THREE.Texture());
    created.push(x);
    return x;
  };
  const pa: any = new ParticleAnimator(parentCfg, new THREE.Texture());
  pa.configureSubEmitters({ meshes: [parentCfg, childCfg] } as any, factory as any);
  for (let i = 0; i < 140; i++) {
    pa.update(1 / 60);
    if (pa.getSnapshot().count === 0) break; // death at 2s; inspect immediately
  }
  const snap = pa.getSubEmitterSnapshot();
  const slot = snap.pools[0].slots[0];
  const cp = slot.snapshot && slot.snapshot.particles[0];
  chk(
    'inherit size: child world size = childStart * parentLocalSize * childScale * childUnitScale (not parent world size)',
    !!slot.inherited &&
      near(slot.inherited.sizeX, 10, 1e-6) &&
      !!cp &&
      near(cp.size, 4 * 10 * 5 * 7, 1e-2),
    `inh=${slot.inherited && slot.inherited.sizeX} size=${cp && cp.size.toFixed(1)}`
  );
  chk(
    'inherit color/rotation/lifetime snapshot (parent startColor, roll, death pr=1 => 0.05s life)',
    !!slot.inherited &&
      near(slot.inherited.colorR, 0.2, 1e-9) &&
      near(slot.inherited.colorG, 0.4, 1e-9) &&
      near(slot.inherited.colorA, 0.8, 1e-9) &&
      near(slot.inherited.rot, -Math.PI / 6, 1e-9) &&
      !!cp &&
      near(cp.life, 0.05, 1e-6),
    `rot=${slot.inherited && slot.inherited.rot} life=${cp && cp.life}`
  );
}
// 24. P1: 3D mesh vertices (positionsZ) use full rotation; legacy 2D mesh unchanged
{
  const mesh3 = {
    name: 'wing3d',
    positions: [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0],
    positionsZ: [0, 0.5, 0.2, -0.4],
    uv0: [0, 0, 1, 0, 1, 1, 0, 1],
    indices: [0, 1, 2, 0, 2, 3],
    normals: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1],
    tangents: [1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1],
    scale: 1,
  };
  const meshCfg = (mesh: any, extra: any = {}) =>
    makeBase('mesh3d', Object.assign({
      maxNumParticles: 1,
      startLifetime: K(10),
      startSize: K(2),
      startSizeY: K(4),
      startSizeZ: K(1.5),
      size3D: true,
      startRotation3D: true,
      startRotationX: K(0),
      startRotationY: K(0),
      startRotationZ: K(0),
      emission: { rateOverTime: K(0), bursts: [{ time: 0, count: K(1) }] },
      renderer: { renderMode: 4, alignment: 0, pivot: [0, 0, 0], mesh },
    }, extra));
  const flat = {
    name: 'wing2d',
    positions: [0, 0, 1, 0, 1, 1, 0, 1],
    uv0: [0, 0, 1, 0, 1, 1, 0, 1],
    indices: [0, 1, 2, 0, 2, 3],
    scale: 1,
  };
  const a2 = anim(meshCfg(flat));
  a2.update(0.05);
  const p2 = a2.getSnapshot().particles[0];
  const g2 = geom(a2);
  const rel2 = [0, 1].map((k) => [
    g2.pos[k * 3] - p2.x,
    g2.pos[k * 3 + 1] - p2.y,
  ]);
  chk(
    'legacy 2D mesh (no positionsZ) unchanged: z=0 vertices scale by sizeX/Y',
    near(rel2[0][0], 0, 1e-5) &&
      near(rel2[1][0], 2, 1e-5) &&
      near(rel2[1][1], 0, 1e-5) &&
      g2.n === 6
  );
  const a3 = anim(
    meshCfg(mesh3, {
      startRotationX: K((80 * Math.PI) / 180),
      startRotationY: K((90 * Math.PI) / 180),
      startRotationZ: K((90 * Math.PI) / 180),
    })
  );
  for (let i = 0; i < 4; i++) a3.update(0.05); // p at (2,0) from velocity? no vel -> center 0
  const p3 = a3.getSnapshot().particles[0];
  const g3 = geom(a3);
  // indices are [0,1,2, 0,2,3]; compare unique vertices 0,1,2,3
  const rel3 = [0, 1, 2, 5].map((k) => [
    g3.pos[k * 3] - p3.x,
    g3.pos[k * 3 + 1] - p3.y,
  ]);
  // Unity P1Probe Mesh View rot(80,90,90) relative to particle position (2,0):
  // v0 (0,0), v1 (2.09985,-0.391309), v2 (2.02171,0.0518543), v3 (-0.10419,0.590885)
  const exp = [
    [0, 0],
    [2.09985, -0.391309],
    [2.02171, 0.0518543],
    [-0.10419, 0.590885],
  ];
  chk(
    '3D mesh with positionsZ matches Unity Mesh View rot(80,90,90) vertices (incl. z depth)',
    rel3.every((r, i) => near(r[0], exp[i][0], 2e-3) && near(r[1], exp[i][1], 2e-3)),
    rel3.map((r) => `(${r[0].toFixed(3)},${r[1].toFixed(3)})`).join(' ')
  );
  const mesh2 = flat;
  const a4 = anim(
    meshCfg(mesh2, {
      startRotationX: K((80 * Math.PI) / 180),
      startRotationY: K((90 * Math.PI) / 180),
      startRotationZ: K((90 * Math.PI) / 180),
    })
  );
  a4.update(0.05);
  const g4 = geom(a4);
  const p4 = a4.getSnapshot().particles[0];
  const rel4 = [0, 1, 2, 3].map((k) => [
    g4.pos[k * 3] - p4.x,
    g4.pos[k * 3 + 1] - p4.y,
  ]);
  chk(
    'same mesh without positionsZ follows old 2D path (z ignored)',
    near(rel4[0][1], 0, 1e-5) && Math.abs(rel4[2][1]) > 0.01
  );
}

// 25. P1 review: mesh3D sizeZ RNG stream (constant/equal TwoConstants no draw; deferred draw)
{
  const mesh = {
    name: 'm3',
    positions: [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0],
    positionsZ: [0, 0.5, 0.2, -0.4],
    uv0: [0, 0, 1, 0, 1, 1, 0, 1],
    indices: [0, 1, 2, 0, 2, 3],
    scale: 1,
  };
  const mk = (sz: any, withZ = true): any => {
    const m = Object.assign({}, mesh);
    if (!withZ) delete (m as any).positionsZ;
    return anim(
      makeBase('rng-sizez', {
        randomSeed: 7,
        autoRandomSeed: false,
        maxNumParticles: 4,
        startLifetime: K(10),
        startSize: K(4),
        startSizeY: K(3),
        startSizeZ: sz,
        size3D: true,
        emission: { rateOverTime: K(0), bursts: [{ time: 0, count: K(3) }] },
        renderer: { renderMode: 4, alignment: 0, pivot: [0, 0, 0], mesh: m },
      })
    );
  };
  const eq3 = mk({ mode: 3, a: 1, b: 1 });
  const eq0 = mk({ mode: 0, a: 1, b: 1 });
  const flat = mk({ mode: 3, a: 1, b: 1 }, false);
  const rnd = mk({ mode: 3, a: 1, b: 2 });
  [eq3, eq0, flat, rnd].forEach((a) => a.update(0.05));
  const vm = (a: any): number[] =>
    a.getSnapshot().particles.map((p: any) => p.vmix);
  chk(
    'mesh3D startSizeZ TwoConstants a===b consumes no RNG (vmix stream identical to constant/2D)',
    vm(eq3).join(',') === vm(eq0).join(',') &&
      vm(eq3).join(',') === vm(flat).join(','),
    `eq3=${vm(eq3).map((v) => v.toFixed(3)).join(',')} eq0=${vm(eq0).map((v) => v.toFixed(3)).join(',')}`
  );
  chk(
    'mesh3D random startSizeZ draw is deferred after vmix/other spawn randoms (first particle vmix unchanged)',
    near(vm(rnd)[0], vm(eq3)[0], 1e-12) &&
      rnd.particles[0].sizeZ !== eq3.particles[0].sizeZ,
    `vmix0 ${vm(rnd)[0]} vs ${vm(eq3)[0]}`
  );
}
// 26. P1 review: arcSpread non-zero warns (runtime treats continuous 0)
{
  const warnings: string[] = [];
  const ow = console.warn;
  console.warn = (...args: any[]) => warnings.push(args.map(String).join(' '));
  let a: any;
  try {
    a = anim(
      makeBase('arc-spread', {
        emission: { rateOverTime: K(0), bursts: [{ time: 0, count: K(1) }] },
        shape: {
          enabled: true,
          type: 10,
          radius: 1,
          radiusThickness: 0,
          arc: 120,
          arcMode: 1,
          arcSpread: 0.5,
          boxX: 1,
          boxY: 1,
          offsetX: 0,
          offsetY: 0,
          rotZ: 0,
        },
      })
    );
    a.update(0.05);
  } finally {
    console.warn = ow;
  }
  chk(
    'arcSpread != 0 warns at construction and does not crash',
    warnings.some((w) => /arcSpread/.test(w)) && a.getSnapshot().count === 1
  );
}

// ── 2026-12-30 fixes: non-uniform localScaleY + planar Z-dust + mesh3D non-Velocity Z sign ──
{
  console.log('\n[localScaleY / planar Z dust / non-Velocity mesh3D Z sign]');
  // 1) Non-uniform localScaleY scales sizeY only; sizeLocalY (parent inherit) stays local.
  const mkNonUniform = (over: any) =>
    makeBase(
      'nu',
      Object.assign(
        {
          startSize: K(2),
          size3D: true,
          startSizeY: K(4),
          localScale: 62.89,
          unitScale: 2,
          renderer: { renderMode: 0, alignment: 0, pivot: [0, 0, 0] },
        },
        over
      )
    );
  const aNU = anim(mkNonUniform({ localScaleY: 15.21 }));
  aNU.update(0.01);
  const pNU = aNU.particles[0];
  chk(
    'non-uniform localScaleY multiplies sizeY by Y scale (not X localScale)',
    near(pNU.sizeX, 2 * 62.89 * 2, 1e-3) && near(pNU.sizeY, 4 * 15.21 * 2, 1e-3) &&
      near(pNU.sizeLocalY, 4, 1e-6),
    `sizeX=${pNU.sizeX?.toFixed(2)} sizeY=${pNU.sizeY?.toFixed(2)} sizeLocalY=${pNU.sizeLocalY}`
  );
  const aU = anim(mkNonUniform({}));
  aU.update(0.01);
  const pU = aU.particles[0];
  chk(
    'omitted localScaleY keeps legacy localScale scaling for sizeY',
    near(pU.sizeY, 4 * 62.89 * 2, 1e-3)
  );

  // 2) positionsZ float32 residue (<=1e-4) must keep legacy 2D path (same vertices as no Z).
  const planarMesh = {
    name: 'planar',
    positions: [0, 0, 2, 0, 2, 1, 0, 1],
    positionsZ: [2.6e-6, -3.1e-6, 1.2e-6, 0],
    uv0: [0, 0, 1, 0, 1, 1, 0, 1],
    indices: [0, 1, 2, 0, 2, 3],
    scale: 1,
  };
  const mkPlanar = (msh: any) =>
    makeBase(
      'planar',
      Object.assign({}, {
        startSize: K(10),
        startRotation: K(0),
        emission: { rateOverTime: K(0), bursts: [{ time: 0, count: K(1) }] },
        nodeRotZ: 88.58,
        renderer: { renderMode: 4, alignment: 2, pivot: [0, 0, 0], mesh: msh },
      })
    );
  const dustA = anim(mkPlanar(planarMesh));
  dustA.update(0.01);
  const noZMesh = Object.assign({}, planarMesh);
  delete (noZMesh as any).positionsZ;
  const cleanA = anim(mkPlanar(noZMesh));
  cleanA.update(0.01);
  const gd = geom(dustA);
  const gc = geom(cleanA);
  chk(
    'mesh positionsZ float32 residue (~3e-6) stays on legacy 2D path (nodeRotZ=88.58 preserved)',
    gd.n === gc.n && gd.pos.every((v: number, i: number) => near(v, gc.pos[i], 1e-3)),
    `n=${gd.n}/${gc.n} firstVert=(${gd.pos[0]?.toFixed(2)},${gd.pos[1]?.toFixed(2)})`
  );
  const realZMesh = Object.assign({}, planarMesh, { positionsZ: [0, 0.5, 0.5, 0] });
  const realZA = anim(mkPlanar(realZMesh));
  realZA.update(0.01);
  chk(
    'real positionsZ (0.5 > 1e-4) still enters mesh3D path',
    realZA.rMeshZ !== null
  );

  // 3) Non-Velocity mesh3D at eulerX=eulerY=0 must equal legacy 2D rotation (+p.rot),
  //    while Velocity-aligned mesh3D keeps the P1Probe-calibrated -p.rot branch.
  const triWing = {
    name: 'w',
    positions: [0.3, -0.2, 1.1, 0.4, 0.6, 0.9],
    positionsZ: [0.1, 0.4, -0.2],
    uv0: [0, 0, 1, 0, 0.5, 1],
    indices: [0, 1, 2],
    scale: 1,
  };
  const mkRotMesh = (msh: any, over: any = {}) =>
    makeBase(
      'rotm',
      Object.assign(
        {
          startSize: K(3),
          startRotation: K(37 * (Math.PI / 180)),
          emission: { rateOverTime: K(0), bursts: [{ time: 0, count: K(1) }] },
          renderer: { renderMode: 4, alignment: 2, pivot: [0, 0, 0], mesh: msh },
        },
        over
      )
    );
  const legacyRot = anim(mkRotMesh(triWing));
  legacyRot.rMeshZ = null; // force legacy 2D path on identical frozen instance
  legacyRot.update(0.01);
  const gl = geom(legacyRot);
  legacyRot.rMeshZ = new Float32Array([0.1, 0.4, -0.2]);
  legacyRot.update(0.01);
  const gm = geom(legacyRot);
  chk(
    'non-Velocity mesh3D with eulerX=eulerY=0 matches legacy 2D +p.rot vertices',
    gl.n === gm.n &&
      gl.pos.every((v: number, i: number) => near(v, gm.pos[i], 1e-3)),
    `legacy[0]=(${gl.pos[0]?.toFixed(3)},${gl.pos[1]?.toFixed(3)}) mesh3D[0]=(${gm.pos[0]?.toFixed(3)},${gm.pos[1]?.toFixed(3)})`
  );
}

console.log(`\nresult: pass=${pass} fail=${fail}`);
if (fail) throw new Error('runtime tests failed');
