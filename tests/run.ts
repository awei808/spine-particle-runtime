/* eslint-disable @typescript-eslint/no-var-requires */
import * as THREE from 'three';
import {
  ParticleAnimator,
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

console.log(`\nresult: pass=${pass} fail=${fail}`);
if (fail) throw new Error('runtime tests failed');
