/**
 * Particle runtime types (extracted from spine-particle-wallpaper-engine's
 * src/config.type.ts on 2026-12-23).
 *
 * @license
 * Spine Wallpaper Engine. This is a Spine animation player for wallpaper engine.
 * Copyright (C) 2023 Spicy Wolf
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see <https://www.gnu.org/licenses/>.
 */

/**
 * Minimal transform contract for a particle system mesh (same shape as the
 * host engine's MeshConfig; kept local so this runtime is self-contained).
 */
export type ParticleMeshBase = {
  scale: number;
  position: {
    x: number;
    y: number;
    z: number;
  };
};

/**
 * Minimal config collection shape accepted by sub-emitter validation helpers.
 * The host engine's Configs object is structurally compatible.
 */
export type ParticleConfigSource = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  meshes?: any[];
};

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * particle —— Unity ParticleSystem 的参数化移植（新增的第 4 种 mesh 类型）
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * 为什么要有这一种：游戏里"摩天轮/轿厢、云、心形气球、飞鸟、星点、扫光"这 8 样
 * 全是 **Unity ParticleSystem**，既不是 UI Image 图层、也不是 Spine 动画，
 * 所以"照 prefab 的 Image 节点复刻分层背景"那条路天然拿不到它们。
 *
 * 长度量（speed / size / radius / length / magnitude）**统一用 prefab 单位**给出，
 * 由 `unitScale` 一次换算到 three.js 世界单位。这样 config 里的数字可以逐项
 * 跟游戏包内的 typetree 数值对照（便于回归），换算只有一处乘法。
 */
export type ParticleMinMax = {
  /**
   * Unity `ParticleSystemCurveMode`（**2026-12-18 用 Unity 2022.3.62f2 实测纠正**）：
   *   0 = Constant（取 `a`）
   *   1 = Curve（`a × keysA(t)`）
   *   2 = TwoCurves（逐粒子固定随机系数 `mix` 在 `b×keysB(t)` 与 `a×keysA(t)` 间插值）
   *   3 = TwoConstants（`lerp(a,b,mix)`；出生时或每次求值按粒子抽签）
   * ⚠️ 旧注释把 2/3 写反（2=随机两常量、3=随机两曲线）且旧实现把两者混为一谈：
   *   `mode=2` 的 `keysB` 从未被消费（S9 `niao.sizeModule` / S8 `trail01.velocity` 均受影响）。
   */
  mode: number;
  a: number;
  b: number;
  /** maxCurve 的关键帧 [[t,v],...]，t∈[0,1]（按寿命归一化） */
  keysA?: number[][];
  /** minCurve 的关键帧 */
  keysB?: number[][];
  /**
   * ── 以下 4 项只在**带关键帧**时可能用到 ──
   * 对应 Unity `AnimationCurve` 的端点取值模式：序列化字段 `m_PreInfinity` / `m_PostInfinity`。
   *
   * 取值（★ 2026-12-22 用 Unity 2022.3.62f2 `CurveWrapProbe` 实测序列化映射纠正）：
   *   `0 = PingPong`（乒乓折返）、`1 = Loop`（整条曲线循环）、
   *   `2 = Clamp / ClampForever`（保持端点值；**缺省字段 = 2**）、
   *   `3 = Default`（实测同 Loop）。
   * ⚠️ 旧解码注释曾把 serialized 值误标为 `0 Constant / 1 Linear / 2 Cycle / 3 CycleOffset / 4 Oscillate`，
   *   并据此对 post=1 做端点切线线性外推 —— 实际 post=1 是 **Loop**。
   *
   * ★★ 为什么必须带上：蝴蝶/火苗等曲线关键帧只覆盖寿命前一段（如 Lilyiro_S5 `hudie`
   *   `RotationModule.x` 末键在 t=0.1537、S6 `hudie01` `uv.frameOverTime` 末键在 t=0.0826），
   *   缺失该字段时旧运行期按端点常值钳死 ⇒ 翅膀扇一下就静止。扩展 schema 写出原始 serialized
   *   值后，运行期按 Loop/PingPong/Clamp 正确循环/折返/保持。
   */
  pre?: number;
  post?: number;
  /** 首键 `inSlope`（保留的解码元数据；serialized 端点模式无 Linear 外推，运行期不做端点斜率外推） */
  headSlope?: number;
  /** 末键 `outSlope`（同上；保留作诊断/兼容） */
  tailSlope?: number;
  /**
   * `minCurve`（B 侧，`keysB`）自己的端点模式元数据。
   * Unity 对 maxCurve 与 minCurve 分别序列化 `m_PreInfinity` / `m_PostInfinity` 与斜率；
   * mode=2（TwoCurves）下 `keysB` 必须用这一组而不是 A 侧的值。
   * 缺省 ⇒ 回退到 A 侧字段（兼容旧 config）。
   */
  preB?: number;
  postB?: number;
  headSlopeB?: number;
  tailSlopeB?: number;
  /**
   * 每个关键帧的切线 `[[inSlope, outSlope], ...]`，与 `keysA`/`keysB` 一一对应
   * （Unity `Keyframe.inSlope/outSlope`；`in` = 左切线、`out` = 右切线）。
   *
   * 2026-12-21 P2：旧解码器只保留首/尾斜率（端点外推用），段内按**线性**插值；
   * S8 `trail01.velocity` 等曲线在 prefab 里带非线性切线。扩展 schema 时解码器
   * 写出这两个可选数组，运行期据此用**三次 Hermite** 求值；缺省（旧 config）
   * 仍按分段线性，逐位兼容。`weightedMode` 暂不参与（资产均为 0）。
   */
  tangentsA?: Array<[number, number]>;
  /** `keysB` 的逐键切线 `[[inSlope, outSlope], ...]` */
  tangentsB?: Array<[number, number]>;
};

export type ParticleMeshConfig = ParticleMeshBase & {
  type: 'particle';
  /** 系统名（= prefab 里的节点名），仅用于调试/HUD */
  name: string;
  /**
   * Unity `ParticleSystem.randomSeed` / `autoRandomSeed`（only written by the
   * decoder when the prefab has `autoRandomSeed = false`, i.e. a fixed seed).
   *
   * Runtime seed rule:
   *   · `autoRandomSeed === false` (or omitted) AND finite `randomSeed` ⇒
   *     use the prefab's fixed seed verbatim (0 is a valid seed). The system
   *     name is NOT mixed in, so two systems with the same fixed seed and the
   *     same config produce the identical random sequence (Unity behaviour;
   *     required for paired halves such as Ennis_S4 `hudie` / `hudie (1)`).
   *   · otherwise (old configs without the fields) ⇒ legacy
   *     `1013 + name.length * 7919` fallback, bit-identical to the old engine.
   *
   * When `autoRandomSeed` is explicitly `true`, the seed pair is ignored and
   * the legacy fallback is used (decoder never emits that combination).
   */
  randomSeed?: number;
  autoRandomSeed?: boolean;
  /**
   * 把本粒子系统的渲染**裁剪到原游戏可见范围**（设计画幅 `config.width × config.height`
   * 对应的原始取景矩形，投影到本系统 `position.z` 平面）。
   *
   * 用途：内容原本位于原游戏画布之外，但壁纸在更「高」的视口（16:9 / 16:10 的
   * `fitAspect:'width'`）会多露出设计画幅上方/下方区域 ⇒ 开启本开关后，超出设计画幅的
   * 片元被 discard，还原原游戏可见范围。典型：S9 `yun` 云层（位于设计画幅上方、原游戏
   * 仅露出底部约 6px 全透明区；`renderer.mesh` 补齐后才与 prefab 几何一致）。
   *
   * 实现：`ParticleAnimator` 片元着色器按 mesh 本地坐标矩形裁剪，矩形由
   * `initScene.designFrame.rectAtZ(position.z)` 给出。缺省 `false` ⇒ 旧工程逐位不变。
   */
  clipToDesignFrame?: boolean;
  /**
   * 设计画幅**下边界之外的柔和淡出带宽度**（世界单位；`>0` 生效，缺省/0 = 关闭）。
   *
   * 与 `clipToDesignFrame` 共用同一套矩形（`initScene.designFrame.rectAtZ(position.z)`），
   * 但只处理**下边界**：设计画幅下边界（含）以上保持原样，向下经过本宽度线性淡出到
   * 全透明。用途：内容原本延伸到设计画幅下方、原游戏因取景只在画幅内露出；`fitAspect:'width'`
   * 在比设计画幅窄的视口（16:10 / 3:2 等）会多露出画幅下方，若粒子素材在画幅外有硬切边
   * （S6 `hua01/hua02` 贴图底边被平切），硬裁剪（`clipToDesignFrame`）会在屏幕内留下一条
   * 直线，淡出则自然收掉。
   *
   * 判据：淡出带宽度必须小于「设计画幅下边界 → 贴图硬切边最高点」的距离，否则切边仍会
   * 以残影出现。S6 的 hua01/hua02 实测该距离约 57 世界单位，配置 `50`。
   * 缺省 `undefined` ⇒ 着色器分支关闭，旧工程逐位不变。
   */
  fadeBelowDesignFrame?: number;
  /**
   * **可选**：Mesh 粒子（`renderMode=4`）把有限网格沿 **U 方向**继续外推指定宽度
   * （单位 = 原 UV 网格 U 宽度；`0.5` = 多延半张网格）。缺省 `0`/未声明 ⇒ 原网格
   * 逐位不变。
   *
   * 用途：`Asuna_S6` 烟雾 `particle2_2`（`FX_Model_smoke09`）的纹理是可 repeat 的
   * 滚动噪声，但源网格在 U=1 处直接截断，画面右侧会留下一条笔直斜切边；按规则
   * `nU×nV` UV 网格的最后一列线性外推 U>1 的列后，滚动贴图/`_mask02` 连续采样，
   * 烟雾自然延伸到右侧画外（设计画幅内不再出现网格边）。只对规则 UV 网格生效，
   * 非规则网格会忽略并告警；三角形绕序沿用原网格第一格的排列。
   */
  meshExtendU?: number;
  textureFileName: string;
  /**
   * `_mask` 槽的贴图名；**空槽 = 采样返回 (1,1,1,1)**（Unity 默认白图），
   * 此时省略该字段即可 —— 8 个系统里只有 `saoguang` 有值（`FX_cf_saoguang012`）。
   *
   * ★ 注意载体：`UVliudong` 的片元取的是 `_mask` 的 **rgb**（不是 alpha），
   * 所以这张必须是**灰度图**。08 阶段合成的"alpha 型"（rgb 全白、alpha 均值 36）
   * 会让遮罩完全失效 —— 那正是"扫光是一条粗白带"的直接原因之一。
   */
  maskFileName?: string;
  /** Unity 粒子材质：多数普通混合；star / saoguang 是加色 */
  blend: 'normal' | 'add';
  /**
   * 材质 `_Alphe`（片元亮度乘子，直读自 `m_SavedProperties.m_Floats`）。
   * 实测：star=1.5 / yun·niao·motianl·chexiang·chexiang(1)=1.05 / qiqiu·saoguang=1.0。
   * 两支 shader 的片元**都**乘它 ⇒ 漏抄会让 star 差 1.5 倍、其余差 0~5%。
   */
  alphe: number;
  /**
   * **可选**：材质着色（整系统一个常量乘子），逐通道乘在片元的 rgb 与 alpha 上
   * （加色组在「预乘 alpha」之前乘，常规组同时乘 rgb 与 alpha）。缺省 `undefined`
   * ⇒ 视为 `(1,1,1,1)`，着色器里乘的是精确的 1.0 ⇒ **旧工程逐位不变**。
   *
   * 为什么要有它（2026-12-19，批量管线配套）：`alphe` 只对应 `FX_qqc/UVliudong*`
   * 家族的 `_Alphe`；游戏里大量粒子走 Unity 标准 shader，它们的片元是
   *   · `Legacy Shaders/Particles/Additive`：`(2 × vertexColor) × tex × _TintColor`，alpha 截断到 1
   *   · `Legacy Shaders/Particles/Alpha Blended`：`(2 × vertexColor) × tex × _TintColor`
   * 这是**从游戏包里反编译出的片元程序**读出来的（GLES 版 GLSL，两支都是
   * `u_xlat0 = vs_COLOR0 + vs_COLOR0; u_xlat0 = u_xlat0 * _TintColor; … × tex`），
   * 不是查文档：加色与常规的系数**相同**，都是 2。`_TintColor` 的 shader 缺省值是
   * `(0.5,0.5,0.5,0.5)`，`2×0.5=1` 恰好中性；美术把 tint 调离 0.5 时，不乘它，
   * 加色粒子（如 `_TintColor.r=0.679` ⇒ 应为 1.358）整体偏暗、Alpha Blended 粒子
   * 亮度和不透明度整体跑偏。
   * 生成器把「按 shader 语义折算后的乘子」写在这里：`tint = k × <shader 的颜色属性>`，
   * k 取自 `decode/material.py` 的 `SHADER_COLOR_SEMANTICS`（Legacy 系 `_TintColor`
   * k=2；`FX_qqc/UVliudong*` 的 `_Color` k=1；`FX_qqc/Particle_Add` 的 `_Color`
   * rgb k=2、alpha 恒 1）。
   *
   * 与 `startColor` 的分工：`startColor` / `startColorGradient` 是**逐粒子**的
   * `vs_COLOR0`（ParticleSystem 的 startColor），`tint` 是**材质常量**；两者相乘
   * 才是 Unity 的片元输入色。S8/S6 golden 曾把 `2×_TintColor` 手工折进 `startColor`
   * （`1.358491 = 2 × 0.6792456`，`fx_touch1_glow` 正是 blend=normal）—— 那是本字段
   * 出现前的等价做法，所以这两个 skin 的 profile 钉了 `materialTint:false`，避免乘两遍。
   */
  tint?: [number, number, number, number];
  /**
   * 粒子 startColor（InitialModule.startColor 的 maxColor；mode=Color ⇒ 出生时在
   * minColor~maxColor 间随机，本套数据 minColor 恒为白 ⇒ 取 maxColor 即上界）。
   * 实测只有 star / saoguang 不是白：**淡蓝 + alpha=0.5098(=130/255)**。
   * 漏乘它会让这两个系统既偏亮又丢色偏。
   */
  startColor: [number, number, number, number];
  /**
   * ★★ **逐粒子随机起始色**（`MinMaxGradient` 的梯度侧，2026-10-13 新增）。
   *
   * 为什么必须有它：Unity 的 `startColor` 有 5 档（`ParticleSystemGradientMode`）：
   *   0=Color / 1=Gradient / 2=TwoColors / 3=TwoGradients / **4=RandomColor**。
   *   除 0（和 2 的纯色随机）外，**每颗粒子在梯度上随机取一点、终生不变**。
   *   蝶语吟花 `yuan_glow` 是 **mode=4**：颜色键 淡青→蓝→紫，
   *   alpha 键 `(0)→0.588`、`(1)→0.275` ⇒ 逐粒子 alpha ∈ **[0.275, 0.588]**（均值 0.43）。
   *   旧实现只把梯度拍平成 `startColor=(1,1,1,1)` ⇒ 每颗都按 alpha=1 画：
   *   实测「同时可见 9 个全亮光圈」，而实录只有 4~6 个、明暗差异极大（2026-10-13 定位）。
   *
   * 缺省（`undefined`）⇒ 退回下面的 `startColor` 常量，与旧 config 逐位一致。
   * `mode=3` 时另带 `minColorKeys`/`minAlphaKeys`：逐粒子在 max↔min 两梯度间随机 lerp。
   */
  startColorGradient?: {
    mode: number;
    /** `[[t, [r,g,b]], ...]`，t∈[0,1]（颜色键的时间轴与 alpha 键**各自独立**） */
    colorKeys: Array<[number, number[]]>;
    /** `[[t, a], ...]`，t∈[0,1] */
    alphaKeys: number[][];
    minColorKeys?: Array<[number, number[]]>;
    minAlphaKeys?: number[][];
  };
  /** 世界单位 / prefab 单位（= wpp × k，随本系统的 z 平面而变） */
  unitScale: number;
  /** 节点 localScale（游戏原值 30 / 7.871…）。噪声在粒子系统**本地未缩放空间**采样，
   *  需要它才能把 prefab 单位的坐标折回去 */
  localScale: number;
  /**
   * 节点 Y 轴缩放折算（非均匀缩放节点专用，如 LightCloud_S2 `shui` 节点缩放
   * `[62.89, 15.21, 32.34]` 时 `localScale=62.89`、`localScaleY=15.21`）。
   * 缺省 / 非有限值 ⇒ 回退 `localScale`（等比缩放行为逐位不变）。
   * 只作用于粒子图元尺寸 `sizeY`；发射器/速度/噪声的 `localScale` 口径不变。
   */
  localScaleY?: number;
  /**
   * 视觉尺寸总缩放系数，默认 1。
   *
   * ★ 这是一个**全局等比**旋钮（不再按系统分别给值）。原实现只对 star/saoguang
   * 给 0.1、其余给 1，**破坏了包内的相对尺度** —— 恒等式
   * `px = startSize × localScale × 1.581176`（与 z 无关）下，star 会比同伴小 33 倍、
   * saoguang 小 17 倍，而游戏里它们只是"小一点"而非"小两个数量级"。
   * 因此改回"8 个系统同一个系数"，只整体等比缩放，保持彼此比例。
   *
   * 只作用于尺寸，不影响速度 / 形状半径 / 发射位置。
   */
  sizeScale?: number;
  /**
   * `startDelay`（秒）：系统每周期延后多久才发射。直读自 typetree 顶层
   * （与 `lengthInSec` / `scalingMode` 同级）。本套只有 **star = 0.9 s** 非零，
   * 其余 7 个为 0 ⇒ 这是"扫光消失时星星出现"的机制本身。
   */
  startDelay: number;
  /**
   * `ParticleSystem.startDelay` 的 MinMaxCurve 形态（`minMaxState ≠ 0` 且非零时解码器写出）。
   *
   * Unity 的 Start Delay 是 MinMaxCurve；原解码器只取 `scalar`，把所有非恒定档压成常量：
   * 全皮肤扫描里 4 个动作特效（2 个皮肤，`FX_UI/..._touch2 lianhua`）是 TwoConstants
   * `[1.0, 1.5]` s。`mode = 3` 在每次系统起播（构造/`restart`/`clear→ensureStarted`）
   * 时抽一次随机延时；`mode = 1` 取曲线 t=0 值，`mode = 2` 在 t=0 两曲线间按一次随机
   * 系数插值（两者属近似，现有素材未使用；与 `spawnValue` 同口径）。
   * ⚠️ `startDelay` 数值字段始终保留作为回退；本字段缺省 `undefined` ⇒ 直接走数值路径，
   * 不消耗 rng，旧工程逐位不变。
   */
  startDelayCurve?: ParticleMinMax;
  /** 节点的 Z 轴旋角（度）—— 决定 Circle 形状上粒子的初始相位 */
  nodeRotZ: number;
  /** 本地 +Z 经节点四元数旋转后投影到 XY 并归一化（发射方向）；无分量时给 [0,0] */
  emitDir: [number, number];
  /**
   * **可选**：节点的**世界**四元数 `[x, y, z, w]`（Unity `Transform.rotation`）。
   *
   * 为什么需要它：`nodeRotZ` + `emitDir` 只记录了本地 X/Z 轴在屏幕上的投影，
   * 无法区分「本地 Y 也在屏幕内」（纯绕 Z 旋转，S6/S8 的多数粒子）与
   * 「本地 Y 指向屏幕深度」（S9 `qiqiu`/`niao` 的 `localEuler=(295.996,90,270)`：
   * 本地 Y→世界 −Z，形状底面圆盘在 Unity 里投影成一条沿本地 X 的线段，而旧 2D 模型
   * 把它当成屏幕内圆盘）。提供该字段后引擎按真实 3D 投影采样形状与局部速度；
   * 缺省 ⇒ 沿用旧 `nodeRotZ` 2D 口径（既有 config 逐位不变）。
   */
  nodeQuat?: [number, number, number, number];
  /** Unity lengthInSec：系统循环周期。burst 在每周期内按 time 重新触发 */
  cycleSec: number;
  maxNumParticles: number;
  prewarm: boolean;
  /**
   * 是否**开场就自动跑**（缺省 **true** = 现状，老 config 零影响）。
   *
   * ★★ 为什么需要它（2026-10-14，`config.actionEffects` 配套）：
   *   游戏里的「动作特效 prefab」（`FX_Freesia_S6_Background_chat` 这类）是
   *   **动作播的那一刻才 Instantiate**、播完销毁 —— 它的 `playOnAwake = true`
   *   只对"被实例化出来的那个 prefab"成立。
   *   而壁纸侧这些系统是**常驻 mesh**：若照 `playOnAwake` 自动跑，页面一加载
   *   就会把 burst（`bao` / `shan` 这类一次性特效）当场放掉，之后点击反而不见了。
   *
   *   ⇒ 这类组一律写 `autoplay: false`：**开场不发射、不推进系统时钟**，
   *     等 `config.actionEffects` 触发 `ParticleAnimator.restart()` 时才从 0 开始跑。
   *
   * 语义边界（如实标注）：
   *   · 只挡"**发射**"。构造时若 `prewarm: true` 也不预热（预热本身就是发射的模拟），
   *     一次性特效本来也不该预热 —— 本工程两支特效 `prewarm` 均为 false。
   *   · `restart()` 会把它置为已启动，所以"触发 → 重播"这条路不受影响。
   *   · 与 `mesh.visible` 无关：本引擎的可见性一直由 `setDrawRange` 按存活粒子数决定，
   *     没有粒子可画 = 不可见。
   */
  autoplay?: boolean;
  /**
   * Unity `ParticleSystem.MainModule.looping`（缺省 **true** = 现状，老 config 零影响）。
   *
   * 语义（Unity 官方）：`looping` 打开 ⇒ 一个 `lengthInSec`（= 本 config 的 `cycleSec`）
   *   的发射周期结束后**重复**；关闭 ⇒ **只跑一个周期就停**（已发射的粒子照旧走完寿命）。
   *
   * ★★ 为什么需要它（2026-10-14，`config.actionEffects` 配套）：
   *   动作特效 prefab 里的系统**全是 `looping = false`**（`_chat` 的 bao/glow01/lizi_san/shan、
   *   `_touch2` 的两簇花瓣）。它们的意图是"动作触发 → 放一次 → 结束"，配合
   *   `startDelay`（`_chat` 是 **7 s**、`_touch2` 是 1.6/1.7 s）落在 10.667 s 的动作里。
   *   引擎原先**只有 `cycleSec`**、没有 `looping` 概念 ⇒ 同一段 burst 会每 `cycleSec`
   *   （1.0~1.3 s）重放一次、**永远不停**，与"一次性特效"完全不符。
   *
   * 语义边界：
   *   · 只挡**发射**：emit 窗口 = `[startDelay, startDelay + cycleSec)`，只走第 0 个周期；
   *     窗口内已发射的粒子仍按各自寿命正常演化、淡出。
   *   · `restart()` 会把周期计数与 `stopped` 一起复位 ⇒ 每次触发都完整重放一遍。
   *   · **缺省 true** ⇒ 旧 config 逐位不变。非动作特效按 prefab 真值输出 `looping`
   *     （`looping=false` 显式下发；`true` 省略以保 config 形状/黄金配置零回归）；
   *     动作特效同样按 prefab 真值输出 `looping`（`true`/`false` 显式写出）。动作
   *     播放期间运行时**honor prefab looping**（跨多个周期循环），动作结束/取消/
   *     重置时宿主调用 `ParticleAnimator.stopEmitting()` 停止继续发射（已发粒子继续
   *     淡出）；子发射器实例同样可在父粒子存活期循环，父死后停止发射。
   *   · S6 背景 `hua01`/`hua02` 数据上也是 `looping=false`，但既有观感是按"每 20 s
   *     一轮"验收的，由 Freesia_S6 的 profile override `looping: null` 移除该字段
   *     保留旧行为（不是引擎硬编码皮肤名）。
   */
  looping?: boolean;
  /**
   * Unity `ParticleSystem.ringBufferMode`（Main module）:
   *   0 = Disabled（缺省，标准寿命行为）
   *   1 = PauseUntilReplaced（寿命到点后停在末态，占住槽位直到被新粒子替换）
   *   2 = LoopUntilReplaced（寿命到点后回到循环区间继续播，直到被新粒子替换）
   *
   * 本引擎按环形缓冲容量 `maxNumParticles` 实现：满员时新发射按**出生顺序 FIFO**
   * 替换最旧粒子；缺省 / 0 ⇒ 与旧版逐位一致（满员停发、寿命到点回收）。
   * ⚠️ 旧 TODO 把 1/2 写成 "Looping/Ping-Pong"；Unity 枚举实际是
   * `PauseUntilReplaced=1` / `LoopUntilReplaced=2`（Pause 不是 Ping-Pong）。
   */
  ringBufferMode?: number;
  /**
   * Unity `ParticleSystem.ringBufferLoopRange`：归一化寿命循环区间 `[start, end]`
   *（`0..1`，缺省 `[0, 1]`；循环时从 `end` 回绕到 `start`）。
   * 仅 `ringBufferMode === 2` 消费；非法区间（`end <= start`）回退 `[0, 1]`。
   * 解码器从 raw `{x, y}` 写成 `[x, y]`。
   */
  ringBufferLoopRange?: [number, number];
  /**
   * Unity `ParticleSystem.cullingMode`：
   *   0 = Automatic / 1 = PauseAndCatchup / 2 = Pause / 3 = AlwaysSimulate。
   *
   * **2026-12-25：离屏剔除已从运行时整体移除** —— 所有粒子系统始终模拟（等价于
   * AlwaysSimulate），不再根据相机视口暂停/补算。本字段仅保留在解码层与
   * `ParticleAnimator.getSnapshot().cullingMode` 用于兼容旧 config / 验收脚本，
   * 不影响运行。
   */
  cullingMode?: number;
  /**
   * Unity MainModule `simulationSpace`（raw `moveWithTransform`）：
   *   `'local'`（缺省，0）= 粒子跟随发射器；`'world'`（1）= 粒子在世界空间模拟。
   *
   * 2026-12-21 P2/P3：运行期跟踪发射器 `mesh.position` / `mesh.quaternion` /
   * `mesh.scale` 的完整 TRS 变化：Local 下粒子局部坐标不变（跟随发射器变换）；
   * World 下按 `inv(T_new)·T_old` 补偿粒子局部坐标/速度/轨迹，使已发射粒子保持在
   * 世界定点。`trail.worldSpace` 的轨迹点按同一规则处理。
   * `world` 仍解除 `InheritVelocityModule` 的 Local 守卫（官方语义：Local 下忽略）。
   */
  simulationSpace?: 'local' | 'world';
  /**
   * **工程侧可选**：给发射器一个恒定的配置速度（**世界单位/秒**，`[vx, vy]`）。
   *
   * 本引擎的粒子节点通常是静止的（没有 Rigidbody/动画驱动 Transform）；需要
   * `rateOverDistance`、移动发射器的 `simulationSpace` 转换或 `trail.worldSpace`
   * 演示/使用时，可由 config 提供这个速度，运行期每帧积分到 `mesh.position`。
   * 外部代码直接改 `mesh.position` 同样会被跟踪（两者叠加）。缺省 `undefined`
   * ⇒ 发射器静止，旧工程逐位不变。
   */
  emitterVelocity?: [number, number];
  startLifetime: ParticleMinMax;
  startSpeed: ParticleMinMax;
  startSize: ParticleMinMax;
  startSizeY: ParticleMinMax;
  startSizeZ: ParticleMinMax;
  size3D: boolean;
  /** Legacy Z（2D 屏幕滚转）初始旋转；`startRotation3D` 未开启时仍只消费这一项 */
  startRotation: ParticleMinMax;
  /**
   * Unity `InitialModule.rotation3D`：开启后初始旋转按 X/Y/Z 三轴欧拉角给出。
   * ⚠️ **本项目 2D 近似（未在 Unity 实测等价）**：把粒子视为面向相机的 quad，
   * ×Z 仍走现有屏幕滚转（取反号），×X/Y 用正交投影把 quad 本地轴投到屏幕：
   * 固定欧拉顺序 `Rz(-startZ) · Ry(startY) · Rx(startX)`；X 绕相机 X 轴 ⇒ 高度乘
   * `cos(X)`，Y 绕相机 Y 轴 ⇒ 宽度乘 `cos(Y)`，同时开启有剪切，`|det|` 可到 0
   * （侧对相机消失）。无透视缩放/无真实相机俯仰，故不等同 Unity 3D 渲染。
   * 缺省 / false ⇒ 忽略 X/Y/Z 新字段，走 legacy `startRotation`，旧 config 逐位不变。
   */
  startRotation3D?: boolean;
  /** `startRotationX` 的 MinMaxCurve（弧度，raw 同名） */
  startRotationX?: ParticleMinMax;
  /** `startRotationY` 的 MinMaxCurve（弧度，raw 同名） */
  startRotationY?: ParticleMinMax;
  /** `startRotationZ`（弧度）；缺省回退 legacy `startRotation` */
  startRotationZ?: ParticleMinMax;
  /**
   * Unity `InitialModule.gravityModifier` —— **缩放 `Physics.gravity`**（官方：
   * "Gravity Modifier: Scales the gravity value set in the Physics window.
   * A value of zero switches gravity off."）。0 ⇒ 关闭。
   *
   * ★ 2026-12-18 用 Unity 2022.3.62f2 实测纠正：`scalingMode = Hierarchy`（本工程）
   *   下重力加速度**不随 `localScale` 放大** —— scale=1 与 scale=30 的粒子**世界位移**
   *   完全相同（1 s 位移 −0.250155；`Particle.velocity` 是 local 值、随 scale 反比缩放，
   *   恰好抵消）。真正的换算只有 `unitScale`（prefab 单位→引擎世界单位）：
   *   世界加速度 = `−gravityModifier × 9.81 × unitScale`；若配置带
   *   `gravityUnitScale`（设计 px / Unity 世界单位；UI form 真值 37.5）再乘该因子：
   *   `−gravityModifier × 9.81 × unitScale × gravityUnitScale`。
   *   旧实现多乘了 `localScale`（S6 花瓣 scale=30 ⇒ 重力强 30 倍）。
   *
   * ⚠️ 假设：`Physics.gravity` 保持 Unity 默认 (0, −9.81, 0)。
   * 缺省 0 ⇒ **旧 config 零影响**。
   *
   * ⚠️ 本字段是**常量近似值**：`gravityModifier` 在 Unity 里是 MinMaxCurve。
   *   非恒定档（`mode = 1/2/3`，例如 `TwoConstants` 随机两常量）解码器会额外写出
   *   `gravityModifierCurve`，引擎优先消费它（逐粒子按 `mixFor(p.vmix, MIX_GRAVITY)`
   *   固定随机系数 + **系统归一化时间** `(systemTime − startDelay) / cycleSec` 求值，
   *   这是 Unity MainModule 曲线的实测口径，不是粒子 `age/life`）；本字段保留作为旧引擎/
   *   畸形配置的兼容回退。
   */
  gravityModifier?: number;
  /**
   * `InitialModule.gravityModifier` 的曲线/随机形态（`minMaxState ≠ 0` 且非零时写出）。
   * 语义同其他 `ParticleMinMax`：`mode=3` 逐粒子 `[b,a]` 固定随机；`mode=1/2` 曲线按
   * **系统归一化时间**求值（`(systemTime − startDelay) / cycleSec`，循环系统按周期取模，
   * 非循环钳在 [0,1]；Unity 2022.3 `GravityProbe.cs` 实测：Linear 曲线在 duration=1 下
   * 结果与粒子 `startLifetime` 无关）。世界加速度 = `−曲线值 × 9.81 × unitScale`（不乘
   * `localScale`，与常量路径同一公式）。缺省 `undefined` ⇒ 走数值 `gravityModifier`。
   */
  gravityModifierCurve?: ParticleMinMax;
  /**
   * `gravityModifier` 的设计 px / Unity 世界单位因子。UI form 路径真值为 `37.5`
   * （`base.apk` `level0/UICamera` 正交 size 10 + `mainui.prefab` CanvasScaler 750：
   * `750 / (2 × 10) = 37.5`），由解码器在重力非零时写入；旧默认 `30` 已被证伪，
   * 仅旧 `scene.json` 缓存兼容保留。缺省 `1` ⇒ 旧 config 逐位不变。
   *
   * `Physics.gravity` 是 Unity **世界单位**（m/s²），而粒子局部速度/尺寸是 prefab
   * 设计像素单位。UI form 的 Canvas 根有效缩放为 1/37.5（ScreenSpaceCamera，
   * planeDistance=100，UICamera ortho 10），即 1 设计像素 = 1/37.5 Unity 世界单位
   * ⇒ 重力在设计像素系里要 ×37.5：
   *   世界加速度 = `−gravityModifier × 9.81 × unitScale × gravityUnitScale`。
   * 不能改用节点自身 `localScale` 代替：节点缩放对 Hierarchy 粒子世界位移无影响
   * （见 `gravityModifier` 注释 / `_regress/115`）；该因子是 UI form 的 Canvas 层级换算。
   * 常量路径与 `gravityModifierCurve` 曲线路径都乘该因子。
   */
  gravityUnitScale?: number;
  /**
   * RotationModule（rotationOverLifetime）：
   * - `a` = 标量角速度（**弧度/秒**）
   * - `keysA` 横轴 = 归一化寿命 `age/life`，纵轴 = 角速度倍率
   *
   * 引擎在 `step()` 里按当前 `age/life` **逐帧**采样 `lifeMul(rotationCurve, pr, vmix)`
   * 再积分成 `p.rot`；不能在出生时只采样一次当常量（S6 `hua01/hua02` 的曲线是
   * `+2°/s → -2°/s`，整段寿命净转角 0、最大摆幅 10°；冻结在 t=0 会变 40° 斜转）。
   */
  rotationEnabled: boolean;
  /** Rotation over Lifetime 的 Z 轴角速度（raw 序列化的 `curve`；2D 屏幕滚转） */
  rotationCurve: ParticleMinMax;
  /**
   * Unity `RotationModule.separateAxes`：开启后 X/Y/Z 三轴独立。
   * ⚠️ **本项目 2D 近似**：Z 仍由 `rotationCurve` 驱动屏幕滚转；X/Y 按相机
   * X/Y 轴（右手系、X 再 Y）逐帧旋转本地轴基并正交投影（与 `startRotation3D`
   * 同一投影口径；不是 Unity 3D 逐值等价）。缺省 / false ⇒ 忽略 X/Y 字段，
   * 旧 config 逐位不变。
   */
  rotationSeparateAxes?: boolean;
  /** Rotation over Lifetime 的 X 轴角速度（弧度/秒，raw `x`） */
  rotationCurveX?: ParticleMinMax;
  /** Rotation over Lifetime 的 Y 轴角速度（弧度/秒，raw `y`） */
  rotationCurveY?: ParticleMinMax;
  /**
   * `VelocityModule`（Velocity over Lifetime）。
   *
   * ★ P2（2026-10-16）补齐 `z` / `orbital` / `orbitalOffset` / `radial` / `space`；
   *   全部新字段**可选且缺省视为"关闭/零"** ⇒ 旧 config 逐位无影响。
   *   语义依据见 `docs/design/RESEARCH_粒子系统复刻参考.md` §5（`_p2_` 那几条）。
   */
  velocity: {
    enabled: boolean;
    x: ParticleMinMax;
    y: ParticleMinMax;
    /**
     * `VelocityModule.speedModifier` 的旧标量口径（常量 `scalar`）。
     * 运行期仅在未提供 `speedModifierCurve` 时沿用旧行为（出生速度乘子）；
     * 提供了曲线时改由 `speedModifierCurve` 逐帧按归一化寿命求值。
     */
    speedModifier: number;
    /**
     * `VelocityModule.speedModifier` 的完整 MinMaxCurve（官方 *"Applies a multiplier
     * to the speed of particles, along/around their current direction of travel."*）。
     * 缺省/常量 ⇒ 旧 config 保持 `speedModifier` 标量出生乘子逐位不变；曲线
     * （如 Lilyiro_S5 `hudie`：飞行中段降到 0.0159 让蝴蝶在脸前悬停，末段恢复 1）
     * 每帧按 `age/life` 求值，乘到本帧速度/轨道/径向位移上，返回时恢复原速度。
     */
    speedModifierCurve?: ParticleMinMax;
    /**
     * z 轴线性速度（prefab 单位/秒）。
     *
     * ⚠️ 本引擎是 **2D 渲染**：z **不参与渲染位置**（粒子恒在其 mesh 的 z 平面上），
     *   所以 z 速度**唯一可见的作用**是进入"速度大小" `|v| = hypot(vx, vy, vz)`，
     *   进而影响 `ColorBySpeed` / `SizeBySpeed` / `RotationBySpeed` 的取样位置。
     *   （Unity 里 z 还会让粒子远离/靠近相机 ⇒ 透视缩放，本引擎没有这层，如实标注。）
     */
    z?: ParticleMinMax;
    /**
     * `inWorldSpace`：0 = Local（缺省）、1 = World。
     *
     * Local ⇒ x/y 是**发射器本地坐标**下的速度，要按节点旋角转回世界
     * （既有行为，见 `Particle.localRot`）；World ⇒ 直接用、不转。
     * ⚠️ 既有 config **没有这个字段** ⇒ 缺省 0 = Local = 现状。
     */
    space?: number;
    /** 绕 X 轴的轨道角速度（**弧度/秒**） */
    orbitalX?: ParticleMinMax;
    /** 绕 Y 轴的轨道角速度（弧度/秒） */
    orbitalY?: ParticleMinMax;
    /** 绕 Z 轴的轨道角速度（弧度/秒）—— 2D 里**只有这一支**在屏幕内可见 */
    orbitalZ?: ParticleMinMax;
    /** 轨道中心的 x（prefab 单位，系统本地空间） */
    orbitalOffsetX?: number;
    orbitalOffsetY?: number;
    orbitalOffsetZ?: number;
    /** 远离（正）/ 朝向（负）轨道中心的**径向速度**（prefab 单位/秒） */
    radial?: ParticleMinMax;
  };
  /**
   * `ForceModule`（Force over Lifetime）—— **加速度**（prefab 单位/秒²，Unity 语义：
   * "Particles can be accelerated by forces"，质量按 1 处理）。
   *
   * 与 `gravityModifier` 同口径地每帧 `v += a·dt`（半隐式欧拉），
   * 且按 `scalingMode = Hierarchy` 乘 `localScale × unitScale`。
   * 缺省 `undefined` / `enabled: false` ⇒ 整段短路。
   */
  force?: {
    enabled: boolean;
    x: ParticleMinMax;
    y: ParticleMinMax;
    z?: ParticleMinMax;
    /** 0 = Local（缺省，按节点旋角折算到世界）、1 = World（不折算） */
    space?: number;
    /**
     * `randomized`（Unity：Two Constants / Two Curves 档下**每帧**重抽一次）。
     * ⚠️ 本引擎**未实现**逐帧重抽（仍按"出生抽一次"），如实标注：
     *    它只在"随机两常量/双曲线"档下才有区别，本工程当前无系统启用。
     */
    randomized?: boolean;
  };
  /**
   * `InheritVelocityModule`（Inherit Velocity）。
   *
   * ★★ 官方硬口径（ScriptReference 逐字）：*"The inherit velocity module only has an
   *    effect if the Particle System is set to simulate in world space. If the system is
   *    simulating in local space, this module is ignored."*
   *   ⇒ 本引擎照此守卫：`simulationSpace !== 1` 时**整段不生效**。
   *   本工程三个产物 `moveWithTransform` 全为 **0（Local）** ⇒ 该模块对现有产物零影响。
   *
   * `emitterVelocity`：发射器自身速度（**世界单位/秒**）。Unity 由 Rigidbody 速度
   *   或"本帧 Transform 位移"算出；本引擎的粒子系统都是**静止的背景节点**，
   *   没有这个量 ⇒ 由 config 显式给出（缺省 `[0,0]`）。
   */
  inheritVelocity?: {
    enabled: boolean;
    /** 0 = Initial（出生时加一次）、1 = Current（每帧跟随） */
    mode?: number;
    curve?: ParticleMinMax;
    emitterVelocity?: [number, number];
    /** `InitialModule.moveWithTransform`：0 = Local、1 = World。缺省 0 ⇒ 模块被忽略 */
    simulationSpace?: number;
  };
  /**
   * `ColorBySpeedModule`：颜色随**速度**变化。
   *
   * 公式（feng3d `ParticleColorBySpeedModule`，与官方"speed range 归一化"一致）：
   *   `rate = clamp((|v| − range[0]) / (range[1] − range[0]), 0, 1)`
   *   `color = gradient(rate)`，**逐通道乘进**粒子颜色（含 alpha）。
   * ⚠️ `range` 是 **prefab 单位/秒**（引擎里先乘 `localScale × unitScale` 再比）。
   */
  colorBySpeed?: {
    enabled: boolean;
    /** 与 `startColorGradient` 同构（`[[t,[r,g,b]]]` / `[[t,a]]`） */
    colorKeys?: Array<[number, number[]]>;
    alphaKeys?: number[][];
    minColorKeys?: Array<[number, number[]]>;
    minAlphaKeys?: number[][];
    mode?: number;
    range?: [number, number];
  };
  /**
   * `SizeBySpeedModule`：尺寸随速度变化（**倍率**，乘在 `sizeOverLifetime` 之外）。
   *
   * 公式同 ColorBySpeed 的 `rate`；`!separateAxes` ⇒ `y = z = x`（等比）。
   * ⚠️ 序列化里**主曲线叫 `curve`（= x 轴）**，另有 `y` / `z`（见 `54_审计` 实测键名）。
   */
  sizeBySpeed?: {
    enabled: boolean;
    curve: ParticleMinMax;
    y?: ParticleMinMax;
    z?: ParticleMinMax;
    separateAxes?: boolean;
    range?: [number, number];
  };
  /**
   * `RotationBySpeedModule`：自旋角速度随速度变化（**弧度/秒**）。
   *
   * 公式同上；⭐ 序列化里**主曲线 `curve` 是 z 轴**（`x` / `y` 是另外两轴，2D 下用不上）
   *   —— 默认常量 **0.7854 = π/4**，与 feng3d 的 `Math.PI / 4` 默认值逐位吻合，互为佐证。
   * 与 `rotationCurve` 同口径**取负号**（Unity 屏幕自转角反号，见 `spawn()` 处说明）。
   */
  rotationBySpeed?: {
    enabled: boolean;
    curve: ParticleMinMax;
    x?: ParticleMinMax;
    y?: ParticleMinMax;
    separateAxes?: boolean;
    range?: [number, number];
  };
  /**
   * ── P3「渲染侧」：`ParticleSystemRenderer`（2026-10-17）──────────────────
   *
   * 依据 = Unity 官方手册 Renderer module **逐字**（`docs/design/RESEARCH…` §4.12）：
   *   · Billboard *"The particle always faces the Camera."*
   *   · Stretched Billboard *"faces the Camera but with various scaling applied"* ＋
   *     手册 2021.2+ 的硬补充：*"particles are aligned to face the Camera **and also
   *     aligned to their velocity**. This alignment occurs **regardless of the Velocity
   *     Scale value** — even if Velocity Scale is set to 0, particles in this mode still
   *     align to the velocity."*
   *   · Horizontal Billboard *"The particle plane is parallel to the XZ 'floor' plane."*
   *   · Vertical Billboard *"The particle is upright on the world Y-axis, but turns to face
   *     the Camera."*
   *   · Mesh *"The particle is rendered from a 3D Mesh instead of a Texture."*
   *   · None *"useful when using the Trails module, if you want to only render the trails"*
   *   · Pivot（ScriptReference 逐字）*"The units are expressed as a multiplier of the
   *     particle sizes, relative to their diameters. For example, a value of 0.5 adjusts
   *     the pivot by the particle radius, allowing particles to rotate around their edges."*
   *   · Sorting Fudge *"Bias of particle system sort ordering. Lower values increase the
   *     relative chance that particle systems are drawn over other transparent GameObjects…
   *     **This setting only affects where an entire system appears in the scene** — it does
   *     not perform sorting on individual particles within a system."*
   *
   * ★★ 三种"平面朝向"的**世界基向量**不是猜的，而是 Cocos `particle-common.chunk`
   *    逐行可对照（与本项目 P2 查 galacean 同一套办法）：
   *      · Billboard ：基 = 相机 right / up
   *      · Horizontal：基 = 世界 (1,0,0) 与 (0,0,−1) ⇒ 法线沿 **世界 ±Y**，即水平面 ✓
   *      · Vertical  ：基 = 相机 right 的**水平分量** 与 世界 (0,1,0) ⇒ 竖直且绕 Y 转向相机 ✓
   *
   * ★★ 本引擎是 **2D 分层渲染 + 正视相机**（相机在 `(cameraX, camY, 0)` 看向 −Z、
   *    无俯角、无偏航）⇒ 后两档在该管线下会**几何退化**，逐条标注在下面的字段上
   *    （用户 2026-10-17 拍板"全量忠实实现"）—— 这是投影的必然结果，不是实现取巧。
   *
   * ⚠️ 整个字段**缺省不声明** ⇒ 与 P3 之前逐位一致（Billboard + 绕中心枢轴 + 不动 z）。
   */
  renderer?: {
    /** 0 Billboard / 1 Stretched / 2 Horizontal / 3 Vertical / 4 Mesh / 5 None。缺省 0 */
    renderMode?: number;
    /**
     * 0 View / 1 World / 2 Local / 3 Facing / 4 Velocity。缺省 0。
     *
     * ★ 在本引擎相机（无 roll / 无俯角 / 无偏航）下 View / World / Facing 三档落到
     *   "屏幕对齐"；**`2` Local 不是**：官方定义 *"aligned to the Transform component
     *   of their GameObject"* ⇒ 图元朝向还要叠上发射器节点绕 Z 的旋角 `nodeRotZ`
     *   （`ParticleAnimator` 用 `rAlignLocal` 消费；S9 `yun` 的 `nodeRotZ=-15.912°`
     *   即此档）。`p.localRot` 只管形状采样 / 局部速度，不能代替渲染朝向。
     * ★ `4` Velocity：粒子基准朝向 = 该粒子**速度方向**的屏幕角。
     */
    alignment?: number;
    /**
     * `ParticleSystemRenderer.m_SortMode`（Unity `ParticleSystemSortMode`）：
     *   0 None（不排序，保持发射顺序） / 1 Distance（按到相机位置距离） /
     *   2 OldestInFront（最老的最前） / 3 YoungestInFront（最年轻的在最先） /
     *   4 Depth（按到相机平面的深度） / 5 DistanceReverse / 6 DepthReverse。
     *
     * 2026-12-21 P2：仅影响**同一系统内**粒子的绘制顺序（本引擎单 mesh 无索引，
     * 按顶点/三角形追加顺序后画者盖前画者；官方 *"closer to the Camera on top of
     * those that are further away"* ⇒ Distance 按远→近追加）。排序不改变模拟顺序；
     * 相机去向取 `Scene.camera`（缺席时用原点/看向 −Z 的默认正视相机）。
     * 缺省 0 ⇒ 旧 config 逐位不变。
     */
    sortMode?: number;
    /**
     * 渲染锚点：**粒子直径的倍数**（ScriptReference 逐字 *"multiplier of the particle
     * sizes, relative to their diameters"*；*"0.5 … allowing particles to rotate around
     * their edges"*）。
     *
     * ★ 语义（2026-10-25 按 S6 实录更正，TODO §1.7 D2）：**锚点 = quad 上距中心
     *   `−pivot×尺寸` 的点，钉在粒子位置上** —— `ang=0` 时 quad 静态偏移
     *   `+pivot×尺寸`，自转绕锚点做刚体旋转。例：`[0,+0.5,0]` = 底边钉在位置上、
     *   quad 整体在位置**上方**半直径、绕底边摆（S6 hua01/hua02 即此，游戏实录证实
     *   "花整体上移半直径"）。缺省 `[0,0,0]` = 中心钉在位置上（绕中心转）。
     */
    pivot?: [number, number, number];
    /** Stretched：沿速度方向的**长度** = `|v|·velocityScale + lengthScale·size`（见 §4.13） */
    velocityScale?: number;
    lengthScale?: number;
    /** 屏幕尺寸钳制，**视口高的比例**（手册原文：该两项仅 Billboard 档生效）。缺省不钳制 */
    minParticleSize?: number;
    maxParticleSize?: number;
    /** 逐粒子按概率镜像：`fx` ⇒ 该比例的粒子 UV-u 反转。缺省 `[0,0,0]` */
    flip?: [number, number, number];
    /** 是否允许粒子绕**相机 Z** 自转（= 本引擎的屏幕自转角）。缺省 `true` */
    allowRoll?: boolean;
    /**
     * 排序偏差（**整个系统**的次序，不参与系统内逐粒子排序）。
     * ★ 换算必须显式给出：Unity 如何把无量纲的 fudge 折进排序距离**未公开**，
     *   而本引擎的透明排序完全由 `mesh.position.z` 决定 ⇒ 缺省 `fudgeToZ: 0`
     *   （**不生效**，现有产物的 z 序逐位不变）。
     */
    sortingFudge?: number;
    /** `1` 单位 fudge 折成多少**世界单位 z**（正 = 更靠近相机）。缺省 `0` = 关闭 */
    fudgeToZ?: number;
    /**
     * Mesh 档的顶点集。缺省（或索引为空）⇒ **回退 quad**。
     * 坐标口径 = **原样、不归一化**：顶点直接乘**当前帧尺寸**，与 Cocos
     * `compScale = scale * size` 同式。本工程 `FX_Model_ZC_Plane13` extent ≈ 3.96×1.76
     * （远超"直径 1"）、`FX_Model_ZC_Ring03` ≈ 0.46（≈直径 1）⇒ 两者尺度本来就由美术
     * 按各自需要定，**不能擅自归一化**。`scale` 是留给数据层的调节旋钮（缺省 1）。
     */
    mesh?: {
      /** xy pairs per vertex (stride 2; legacy) — see `positionsZ` for 3D meshes */
      positions: number[];
      uv0: number[];
      indices: number[];
      /**
       * Per-vertex z coordinate (length = vertex count), present only when the
       * Unity Mesh has non-zero z (Ennis_S4 `fx_cf_hudie01` curved wing). Absent
       * for legacy 2D mesh configs (runtime keeps the exact old 2D layout).
       */
      positionsZ?: number[];
      /** Per-vertex normals (x,y,z triples) decoded from Unity channel 1
       *  (stored for parity/diagnostics; current particle shader is unlit) */
      normals?: number[];
      /** Per-vertex tangents (x,y,z,w quads) decoded from Unity channel 2
       *  (stored for parity/diagnostics; current particle shader is unlit) */
      tangents?: number[];
      name?: string;
      scale?: number;
    };
  };
  /**
   * Unity `SizeModule`（Size over Lifetime）。
   * `curve` 是 X 轴（Unity 序列化里的主曲线 `curve`）；`separateAxes = true` 时
   * Y 使用 `y` 曲线（缺省回退 `curve`），Z 仅保留数据（2D 渲染不消费厚度）。
   * 缺省 `separateAxes` / 无 `y` ⇒ 与旧版逐位一致（Y 跟随 X）。
   */
  sizeModule: {
    enabled: boolean;
    curve: ParticleMinMax;
    separateAxes?: boolean;
    y?: ParticleMinMax;
    z?: ParticleMinMax;
  };
  /**
   * 有效 alpha / RGB 随寿命的曲线（已按 Unity 语义折算过；见 alphaSource）。
   *
   * Unity 的 Color over Lifetime 是 `MinMaxGradient`：
   *   · `mode = 1` Gradient：max 侧一条梯度，RGBA 同时沿寿命变化；
   *   · `mode = 3` TwoGradients：max/min 两条梯度，每颗粒子按出生抽签系数在两梯度间
   *     做 lerp（alpha 与 RGB 用同一个 `mixFor(p.vmix, MIX_ALPHA)`）；
   *   · `enabled = false` 时 Unity 完全忽略梯度 —— 既有 golden 对 alpha 仍有
   *     `alphaSource = 'constant'` 的残留兼容路径，但 RGB 只在 `enabled = true` 且
   *     梯度非白时由解码器写出 `colorKeys`（旧 config 缺省 ⇒ 不乘，逐位不变）。
   */
  colorModule: {
    enabled: boolean;
    /**
     * Unity `MinMaxGradient` 的 `minMaxState`（缺省 = 1 Gradient，兼容旧 config）：
     *   0 = Color（常量色，写进 constant 的 alphaKeys/colorKeys）
     *   1 = Gradient（沿寿命采样 max 梯度）
     *   2 = TwoColors（每粒子二选一 min/max 常量色，写入 `mode: 2` + `*KeysMin`）
     *   3 = TwoGradients（省略 `mode`，由 `alphaMix`/`colorMix` 推断，逐粒子插值）
     *   4 = RandomColor（出生时按 `mixFor(vmix, MIX_COLOR_RANDOM)` 从梯度取一点，终生不变）
     */
    mode?: number;
    alphaKeys: number[][];
    /**
     * ★ `MinMaxGradient` 的 **min 侧**（`minMaxState = 3` TwoGradients 才有）。
     * 官方语义：**每颗粒子在两条梯度之间随机 lerp**。
     * 蝶语吟花 `yuan_glow`：max 侧在寿命 63%~100% 里走 `0.784→0.078→0.588→0`（**两次快闪**），
     * min 侧是 `0→0.972→0`（**单次平滑起伏**）。旧实现只取 max ⇒ 全体粒子一起急闪，
     * 实录里则明显更缓更疏（2026-10-13）。
     * 缺省 ⇒ 只用 `alphaKeys`，与旧 config 逐位一致。
     */
    alphaKeysMin?: number[][];
    /** `true` ⇒ 逐粒子按出生抽签的 `vmix` 在 `alphaKeys` ↔ `alphaKeysMin` 之间 lerp */
    alphaMix?: boolean;
    /**
     * `Color over Lifetime` 的 **RGB 梯度 max 侧**：`[[t, [r,g,b]], ...]`，t∈[0,1]。
     * 与 `alphaKeys` 的时间轴各自独立（Unity Gradient 的颜色键与 alpha 键分开存）。
     * 只在 `enabled = true` 且梯度非白时由解码器写出；缺省 ⇒ RGB 乘子恒 1（旧工程逐位不变）。
     * 全皮肤扫描里 101 个皮肤 876 个系统是 Gradient 模式（其中 105 个 / 35 皮肤非白 RGB）。
     * mode 0/2 的常量色也会写成长度为 2 的常量 keys；mode 4 同样写 max 梯度调色板。
     */
    colorKeys?: Array<[number, number[]]>;
    /** `mode = 3`（TwoGradients）的 **RGB min 侧**；解码器保证与 `colorKeys` 成对出现 */
    colorKeysMin?: Array<[number, number[]]>;
    /** `true` ⇒ 逐粒子在 `colorKeys` ↔ `colorKeysMin` 之间 lerp（与 `alphaMix` 同因子） */
    colorMix?: boolean;
    /** colorModule = 来自 ColorModule.gradient；constant = ColorModule 关闭，旧配置
     *  仍按残留 alphaKeys 近似未公开 shader 淡出（既有 golden 的兼容路径，存疑项）；
     *  disabled = 显式确认 ColorModule 关闭、alpha 恒定（profile 打开
     *  `respectColorModuleEnabled` 时由解码器写入，如 Colcher_S2 楼梯花） */
    alphaSource: string;
  };
  uv: {
    enabled: boolean;
    tilesX: number;
    tilesY: number;
    cycles: number;
    /** 0 = WholeSheet（寿命内播完整个序列） */
    animationType: number;
    /**
     * Unity `UVModule.frameOverTime`。★ **它的 mode 决定"是否随寿命变化"**，
     * 这正是"气球在空中由黄变粉"那个 bug 的根因所在：
     *
     *   · **曲线**（mode 1，`keysA` 非空）⇒ 值随归一化寿命 t 从 a 走到 a·keysA(1)。
     *     配合 `cycles` 就是"寿命内把整个序列播 cycles 遍"。
     *     **只有 `niao` 是这一支**（4×2 = 8 帧、cycles 5 ⇒ 寿命内播 5 遍）。
     *   · **双曲线**（mode 2，`keysA/keysB` 非空）⇒ 逐粒子固定随机系数在
     *     minCurve/maxCurve 间插值（Unity 2022.3 实测）；
     *   · **常量 / 随机两常量**（mode 0/3，或 mode 1/2 但曲线为空）⇒ **值与 t 无关**，
     *     粒子出生时取一次、终生不变。**`qiqiu` 是这一支**：
     *     mode 3（TwoConstants）且 keysA 为空 ⇒ 随机两常量 [0, 0.9999] × 2 帧
     *     ⇒ 一半气球黄、一半粉，且**不会在空中渐变**。
     *
     * ⚠️ 早先的实现对**所有**节点都套了曲线口径（`floor(pr·cycles·total) % total`），
     *    于是 `qiqiu` 被迫在寿命里从黄渐变到粉。别再把这两种语义混为一谈。
     *
     * 缺省 `null` ⇒ 按"寿命内匀速播完"处理（= 曲线 0→1），仅为兼容不带该字段的旧 config。
     */
    frameOverTime: ParticleMinMax | null;
    /**
     * 材质 `_UV_t.xy`（UV / 秒）：贴图 UV 的**连续**平移速度。
     * shader 顶点里的公式是 `texUV = _offon·(in_TEXCOORD1 − _UV_t·t) + _UV_t·t + in_TEXCOORD0`，
     * `_UV_t = 0` 时退化成 `texUV = _offon·in_TEXCOORD1 + in_TEXCOORD0`。
     * 实测 8 个材质里**只有 yun 非零（x = −0.008）**，其余 7 个是模板值 0。
     *
     * 实现（`ParticleAnimator.buildGeometry`）：`du = driftX * systemTime`，与
     * `uv.enabled` **无关** —— `_UV_t` 是材质属性，UV 模块关闭（yun 就是这样）时
     * shader 仍然做 `_UV_t·t + in_TEXCOORD0`。`_mask` 的 UV 不随之移动（`_UV_t.zw=0`）。
     * ⚠️ 无限漂移会把贴图卷过四边；本贴图不可平铺 ⇒ 重复周期边界会出现硬接缝。
     */
    driftX: number;
    driftY: number;
    /**
     * 贴图 wrap 模式（工程侧字段；Unity 的 `Texture2D.m_TextureSettings.m_WrapU/V`：
     * 0=Repeat、1=Clamp）。
     *   · `clamp`（默认）：`saoguang` 的两张贴图边缘全黑（实测左右/上下边差 0.00），
     *     `texUV.x` 虽会落到 [−0.30, 1.30]，Clamp 与 Repeat 视觉差异极小 ⇒ 取 Clamp。
     *   · `repeat`：`FX_cf_yun011` 原资产 `m_WrapU/V=0`（Repeat）；`_UV_t.x=-0.008`
     *     × 1000 s 寿命会让 UV 走 8 个周期，而该贴图左右边缘差 29.98（**不可平铺**）
     *     ⇒ 周期性硬接缝是原资产数据本身的性质（不是适配开关引起的）。
     *     ⚠️ S9 的 yun 位于设计画幅上方（原游戏屏幕外），需配合 `renderer.mesh` +
     *     `clipToDesignFrame` 把渲染裁剪回设计画幅（还原原游戏可见范围）；若直接
     *     全屏渲染，会在 16:9/16:10 露出的画幅上方看到这条云带与接缝。
     */
    wrap: 'clamp' | 'repeat';

    /* ═══════════════════════════════════════════════════════════════════════
     * ── P4（2026-10-17）：Texture Sheet Animation 的其余字段 ──
     *
     * 以下字段**全部可选**，且**缺省时与 P4 之前逐位一致**（判据见 `_regress/74_`）。
     * 依据（逐字）：
     *   · Unity 手册 Texture Sheet Animation module（2021.3 英文 / 7000.0 英文两版比对）
     *   · Unity `Modules/ParticleSystem/ScriptBindings/ParticleSystemModules.bindings.cs`
     *     的 `TextureSheetAnimationModule`（2021.3 与 6000.0 两版比对）
     *   · `ScriptReference/ParticleSystem.TextureSheetAnimationModule-speedRange`（Remarks 逐字）
     *   · 全包普查 `_work_UV与噪声/01_全包P4普查.py`（41996 个 ParticleSystem）
     * ═══════════════════════════════════════════════════════════════════════ */

    /**
     * `TextureSheetAnimationModule.timeMode`（官方 `ParticleSystemAnimationTimeMode`）：
     *   · **0 = Lifetime（缺省）** —— 用 `frameOverTime` 曲线沿**归一化寿命**取样（现状）；
     *   · 1 = Speed —— 用**粒子速度**映射到帧（见 `speedRange`），**不随寿命推进**；
     *   · 2 = FPS —— 用固定帧率按**秒**推进，**与寿命/速度无关**。
     *
     * ⚠️ 官方 UI 在 Speed / FPS 两档下**隐藏 `frameOverTime` 与 `cycles`**
     *   （`UVModuleUI.OnInspectorGUI`：FPS 档只显示 `fps`、Speed 档只显示 `speedRange`）
     *   ⇒ 本引擎在这两档下同样**不消费** `frameOverTime` / `cycles`。
     */
    timeMode?: number;
    /**
     * `TextureSheetAnimationModule.fps`（帧/秒）：**只在 `timeMode = 2` 时生效**。
     * 官方 UI 措辞 *"Specify the Frames Per Second of the animation."* / 属性表
     * *"FPS — Sample frames based on the specified frames-per-second value."*
     * ⇒ 帧号 = `⌊startFrame×帧数 + 粒子年龄 × fps⌋`，再对帧数取模回绕。
     * 缺省 `30`（Unity 模板默认值；全包普查 13716 条里 13570 条就是 30）。
     */
    fps?: number;
    /**
     * `TextureSheetAnimationModule.speedRange`：**只在 `timeMode = 1` 时生效**。
     *
     * ★★ 官方 `ScriptReference` Remarks **逐字**给出了它的语义（这是本档唯一的权威口径）：
     *   *"Specify how particle speeds are mapped to the animation frames. If a particle is
     *   travelling slower than the minimum speed, it uses the first frame. If a particle is
     *   travelling faster than the maximum speed, then it uses the final frame. For all other
     *   speeds, the particle chooses a frame based on how far between the minimum and maximum
     *   value its speed is."*
     * ⇒ `帧 = round(startFrame×帧数 + rate × (帧数 − 1))`、`rate = clamp((|v| − min)/(max − min), 0, 1)`
     *   —— 注意这是**按当前速度静态选帧**，**不是**"速度越快播得越快"（后者是常见误解）。
     *
     * ⚠️ 单位是**世界单位/秒**（与本引擎 `p.spd` 同口径）⇒ 构造时乘 `localScale × unitScale`。
     * 缺省 `[0, 1]`（Unity 模板默认值）。
     */
    speedRange?: [number, number];
    /**
     * `TextureSheetAnimationModule.startFrame` —— **0..1 归一化相位**（Unity 官方
     * ScriptReference：*"in the range 0 to 1"*；2026-12-29 修正，旧实现误当帧号）。
     * 逐粒子从这条 MinMaxCurve 抽一个相位（复用 `lifeMulMix(..., p.vmix)`，不额外
     * 消耗 rng）；实际帧偏移 = `startFrame × 帧数`（nF = 整表 tilesX×tilesY 或
     * SingleRow 的 tilesX），再按各 timeMode 加到帧号上并对 nF 回绕。
     * 缺省 / 常量 0 ⇒ `0×nF = 0`，与旧式逐位相同。
     */
    startFrame?: ParticleMinMax;
    /**
     * `TextureSheetAnimationModule.animation`（官方 `ParticleSystemAnimationType`）：
     *   · **0 = Whole Sheet** —— 整张表按「左→右、上→下」播完 `tilesX × tilesY` 帧（现状）；
     *   · 1 = Single Row —— 只播**一行**（`tilesX` 帧），行号由 `rowMode` 决定。
     * 官方手册 *"Single Row (that is, each row of the sheet represents a separate
     * Animation sequence)."*
     *
     * ⚠️ 与 `uv.animationType` 是**同一个字段**：`animationType` 已在旧 config 里存在
     *   （长期只被当作"0 = WholeSheet"用）⇒ 此处**沿用**它（1 = Single Row），
     *   不新增同义字段。
     */
    /**
     * `TextureSheetAnimationModule.rowMode`（官方 `ParticleSystemAnimationRowMode`）：
     *   · **0 = Custom（缺省）** —— 所有粒子都用固定行 `rowIndex`；
     *   · 1 = Random —— **每颗粒子出生时**随机选一行（官方 *"Randomly select a row for each
     *     particle when producing the animation"*；手册另有一句 *"Random Row … powerful as a
     *     way to break up conspicuous regularity"*）；
     *   · 2 = Mesh Index —— 按粒子所用网格的子网格序号选行。本引擎每套系统只用**一个**
     *     mesh（`renderer.mesh`），子网格恒为 0 ⇒ **等价于 Custom 且 `rowIndex = 0`**（如实标注）。
     *
     * ⚠️ 只在 `animationType = 1`（Single Row）时被官方 UI 显示 ⇒ 本引擎同样只在 SingleRow 档消费它。
     */
    rowMode?: number;
    /** `TextureSheetAnimationModule.rowIndex`：**只在 `animationType = 1` 且 `rowMode = 0` 时生效**。缺省 0。 */
    rowIndex?: number;
    /**
     * `TextureSheetAnimationModule.flipU` / `flipV` —— ★★ **Unity 已废弃字段**。
     *
     * `ScriptReference/ParticleSystem.TextureSheetAnimationModule-flipU` 逐字：
     *   *"Obsolete — flipU property is deprecated. Use `ParticleSystemRenderer.flip.x`
     *   instead."*（`flipV` 同）
     * ⇒ 它与 P3 已实现的 `renderer.flip`（`ParticleSystemRenderer.flip` 的 x/y 分量）
     *   是**同一件事的旧别名**，语义 = **"逐粒子按比例翻转"**（Unity 手册 *"Mirror a
     *   proportion of the particles…"*，取值 `[0, 1]`）。
     *
     * 本引擎的处理：**只在 `renderer.flip` 缺省时**把它当作回退值（取 `clamp01`），
     * 两者都缺省 ⇒ 0（**与 P3 逐位一致**）。
     * 依据：全包普查 13716 条启用 UV 的系统里 `flipU/flipV` **全部是 0.0**
     *   （美术实际用的是 `ParticleSystemRenderer.flip` —— 本工程 `niao` / `yun`
     *   的 renderer flip 就是 `[1,0,0]`，而它们的 UV flip 是 0，正好互相印证）。
     */
    flipU?: number;
    flipV?: number;
  };
  /**
   * ★ 材质贴图槽的 Tiling / Offset（Unity 材质的 `m_TexEnvs <slot>.m_Scale/m_Offset`
   *   ⇒ shader uniform `<slot>_ST`），2026-12-20 新增（Akaset_S4 鱼群/水流）。
   *
   * 主贴图（`_Texture` / `_MainTex` / `_Dffuse`）在 shader 顶点阶段**最后**做
   *   `texUV = uv' × scale + offset`（缺省 `scale=(1,1)`、`offset=(0,0)`），
   * 其中 `uv'` 已含 UV 模块 / CustomData / `_UV_t` 漂移。引擎在 `buildGeometry`
   * 把同一变换烘进顶点 UV（采样器 wrap 仍按 `uv.wrap`）。
   *
   * 为什么必须有：Akaset_S4 的 `yu02` 材质 `_Texture` scale.x = **−2.5**（水平镜像 +
   * 平铺 2.5 次）、`yu01` scale.x = **5.0**（平铺 5 次）。忽略负缩放不仅让鱼群密度差几倍，
   * 还会把鱼头朝向再翻回去（`nodeQuat` 镜像 + 材质镜像两层共同决定鱼头朝向）。
   * 另有 `glow03` 的 `_Dffuse` scale=(0.1,0.8) 等。
   *
   * 缺省 / 未声明 ⇒ 恒等变换，旧工程逐位不变。
   */
  textureUvScale?: [number, number];
  textureUvOffset?: [number, number];
  /** `_mask` 槽的 `m_Scale/m_Offset`（shader 用 `in_TEXCOORD0 × mask_ST`，不随漂移）；缺省恒等 */
  maskUvScale?: [number, number];
  maskUvOffset?: [number, number];
  /**
   * `_mask02` 第二遮罩槽（`FX_qqc/UVliudong` / `UVliudong_Blended02`，2026-12-26）。
   *
   * 顶点阶段的 UV 与 `_Texture` 一样带时间漂移，但漂移系数来自材质 float
   * `_Mask_U` / `_Mask_V`（不是 `_UV_t`），再乘自身的 `_mask02_ST`：
   *   `mask02UV = (in_TEXCOORD0 + (_Mask_U,_Mask_V) * time) * _mask02_ST.xy + _mask02_ST.zw`
   * 片元阶段取 `.x`：
   *   - `UVliudong_Blended02`：只乘 **alpha**（rgb 不受它影响）；
   *   - `UVliudong`（加色）：乘在预乘后的 **rgb** 上（alpha 恒 1）。
   * 缺省（旧工程没有该字段）⇒ 不采样，逐位不变。
   */
  mask02FileName?: string;
  mask02UvScale?: [number, number];
  mask02UvOffset?: [number, number];
  /** `_mask02` 槽采样器 wrap（缺省回退 `uv.wrap`，与 `maskWrap` 同口径） */
  mask02Wrap?: 'clamp' | 'repeat';
  /** `_Mask_U` / `_Mask_V`：`_mask02` UV 随全局 `_Time.y` 的漂移速度（UV/秒） */
  mask02DriftX?: number;
  mask02DriftY?: number;
  /**
   * `FX_qqc/FX_rongjie_ruanbian` / `FX_qqc/FX_rongjie_ruanbian_add` dissolve
   * material (`_Rongjie_tietu` noise mask + `_Rongjie/_Edge_width/_Ruanying`
   * thresholds + `_Main_color/_Edge_color` + `_Alpha`). Decoded by
   * `material.py` only for those two shaders; absent ⇒ generic shader path.
   *
   * Runtime formula (verbatim from the compiled GLES fragment programs in
   * `work/audit/shaders_glsl/0029_*` and `0006_*`):
   *   rj   = texture2D(_Rongjie_tietu, uv * ST).x + 1.0
   *   m0   = 1 - vsColor.a  (clamped above at 2)
   *   thr  = m0 + _Rongjie;  inner = smooth01((clamp(rj - 2.01*thr) - (1-R)) / (2R-1))
   *   thr2 = clamp(thr + _Edge_width, 0, 1); outer = smooth01((clamp(rj - 2.01*thr2) - (1-R)) / (2R-1))
   *   rgb  = lerp(tex.rgb*_Edge_color.rgb, tex.rgb*_Main_color.rgb*vsColor.rgb, inner)
   *   a    = outer * (tex.a * _Alpha * mask.r * _Edge_color.a)
   *   `_add` variant: rgb *= a, out.a = 1 (One/One additive).
   * `uv` is the particle UV after Texture Sheet Animation; each slot applies
   * its own `_<slot>_ST` (`textureUvScale/Offset`, `maskUvScale/Offset`,
   * `rongjieUvScale/Offset`).
   */
  dissolve?: {
    /** `_Rongjie_tietu` texture file (exported as `meta.dissolve_texture`) */
    textureFileName?: string;
    /** `_Rongjie` threshold offset (Range 0..2, default 0) */
    rongjie?: number;
    /** `_Edge_width` edge band width (default 0) */
    edgeWidth?: number;
    /** `_Ruanying` softness (Range 0.5..1, default 0.5; shipped assets use 1) */
    ruanying?: number;
    /** `_Alpha` float multiplier (also mirrored to `alphe` by the decoder) */
    alpha?: number;
    /** `_Main_color` RGBA (rgb multiplied into the main texture) */
    mainColor?: [number, number, number, number];
    /** `_Edge_color` RGBA (rgb edge tint; alpha scales final alpha) */
    edgeColor?: [number, number, number, number];
    /** `_Rongjie_tietu_ST` tiling/offset */
    rongjieUvScale?: [number, number];
    rongjieUvOffset?: [number, number];
  };
  /** `_Rongjie_tietu` sampler wrap override (same convention as `mask02Wrap`) */
  dissolveWrap?: 'clamp' | 'repeat';
  /**
   * 主贴图/遮罩贴图各自的采样器 wrap（来自材质 `Texture2D.m_TextureSettings`
   * `m_WrapU/V`：0=Repeat、1=Clamp；工程侧只区分 repeat/clamp）。
   * 缺省 ⇒ 回退旧字段 `uv.wrap`（单一 wrap 同时控制主贴图/遮罩/噪声，旧 config 逐位不变）。
   * 2026-12-23：Freesia_S5 `shui_ring`（主贴图 repeat、ST 负缩放）与 `guang`（ST 负缩放）
   * 曾因单一 `uv.wrap='clamp'` 把 UV 采样钳到透明边缘而整层不可见。
   */
  textureWrap?: 'clamp' | 'repeat';
  maskWrap?: 'clamp' | 'repeat';
  /**
   * `FX_qqc/raodong_add` / `Sprites/raodong_add` 的噪声扰动层（2026-12-20，Akaset_S4 `glow03`）。
   *
   * shader 用第二张噪声贴图 `_Raodong_tex` 的 `.xy` 扰动主贴图采样 UV，并独立旋转/漂移
   * 噪声 UV；遮罩只取 `_mask` 的蓝通道 `.z`，最后做主贴图灰度点积后加色（`out.a = 1`）。
   * 完整公式见 `ParticleAnimator.ts` 的 `raodong_add` 分支与
   * `docs/reports/REPORT_Akaset_S4水流层次不足排查_2026-12-20.md`。
   *
   * 仅当 `blend === 'add'` 且存在本字段时启用新着色路径；缺省（旧工程）逐位不变。
   * 非 add 的 `raodong_alphablended` 暂走原 `UVliudong_Blended` 路径。
   */
  raodong?: {
    /** `_Raodong_tex_ST.xy`（默认 `[1, 1]`） */
    uvScale?: [number, number];
    /** `_Raodong_tex_ST.zw`（默认 `[0, 0]`） */
    uvOffset?: [number, number];
    /** `_Rongdong_UV.xy`：噪声层随 `_Time.y` 的线性漂移（默认 `[0, 0]`） */
    drift?: [number, number];
    /** `_G_Raodong_qiangdu`：扰动 UV 偏移强度（默认 0.2） */
    strength?: number;
    /** `_Rotater`：噪声 UV 绕 (0.5, 0.5) 的旋转角速度（弧度/秒） */
    rotater?: number;
    /**
     * `_qiangdu`：仅当 ≠1 时由管线写出（元信息）。
     * ⚠️ 管线已按材质语义把 `_qiangdu` 乘进 `tint.rgb`，着色器**不要**再乘一次，
     * 否则 `_qiangdu ≠ 1` 的皮肤会平白平方。
     */
    maskStrength?: number;
    /** `_quse`：`raodong_alphablended` 的去饱和系数（`rgb += quse*(gray-rgb)`；缺省 1） */
    quse?: number;
    /** `_Power_i`：`raodong_alphablended` 的 Gamma 幂（`pow(rgb, power)`；缺省 1） */
    power?: number;
    /**
     * 独立噪声贴图文件名（`_Raodong_tex` 与主贴图不是同一张时才有；
     * 缺省 = 与主贴图共用 `uMap`）。
     */
    textureFileName?: string;
  };
  /**
   * `CustomDataModule` → 顶点流 `Custom1XYZW(34)` → shader `in_TEXCOORD1`。
   *
   * ★ 这是 saoguang"从左到右扫过去"的**真身**（不是 `_UV_t`：实测 `_UV_t` 真的是 0，
   *   运行时没有任何东西写它 —— C# 元数据 0 命中、Lua 3676 脚本 0 命中、
   *   11601 个 AnimationClip 0 命中）。
   *
   * 机制：`CustomDataModule.vector0_0` 是一条曲线（`scalar=0.3`，寿命内从 +1.0 线性降到
   * −1.0），经顶点流送进 shader 的 `in_TEXCOORD1`，配合材质 `_offon = 1` 使
   * `texUV = in_TEXCOORD1 + in_TEXCOORD0` ⇒ UV 平移 **0.6028 单位 / 1.5 s**，
   * 方向**从左到右**（推导见 `_解包结论_扫光与星星_准确复现规格.md` §4）。
   *
   * ⚠️ `in_TEXCOORD1 ≡ Custom1.xy` 是**逻辑锁定、非直读**（Unity 顶点流打包规则 +
   * 四条"只有 saoguang"的证据互相咬合）。唯一的可判定实验就是本字段实现后
   * 扫过行程应为 0.6 UV / 1.5 s、方向从左到右（`_验证_粒子.py` 已加该判据）。
   */
  customData: {
    /** = `CustomDataModule.enabled`；8 个节点里只有 saoguang 是 true */
    enabled: boolean;
    /** = 材质 `_offon`：是否把 `in_TEXCOORD1` 这一项加进来（只有 saoguang 是 1） */
    offon: number;
    /**
     * Legacy 别名 = `vector0_0` 的 MinMaxCurve（stream 0 component 0）。
     * 旧 config 只写这个字段；新 decoder 可继续写它，同时把 2×4 全量写进 `vectors`。
     */
    curve: ParticleMinMax;
    /**
     * Unity `CustomDataModule` 的曲线对象，解码器按原始键名输出 `vector0_0` …
     * `vector1_3`（stream 0 = `Custom1XYZW` → `in_TEXCOORD1`；stream 1 = `Custom2XYZW`
     * → `in_TEXCOORD2`）。缺失 / null = 0。**只有 stream 0 的 component 0/1 有本引擎
     * 已实现的着色器目标**（`_Texture` 的 UV 平移 `texUV = _offon·Custom1.xy + uv`；
     * 以及 raodong 的 `in_TEXCOORD1.x` 权重）；`vector0_2`/`vector0_3` 与整条 stream 1
     * 属 metadata-only，本引擎不臆造 shader 行为。`curve` 缺省时 component 0 回退到
     * `vectors.vector0_0`（运行时宽容接受 2×4 数组，配置契约以 keyed 对象为准）。
     */
    vectors?: Partial<
      Record<
        | 'vector0_0'
        | 'vector0_1'
        | 'vector0_2'
        | 'vector0_3'
        | 'vector1_0'
        | 'vector1_1'
        | 'vector1_2'
        | 'vector1_3',
        ParticleMinMax | null
      >
    >;
    /** 原始 `CustomDataModule.mode0/mode1`（元数据） */
    modes?: [number, number];
    /** 原始 `vectorComponentCount0/1`（元数据） */
    componentCounts?: [number, number];
    // 注：平移量**只加在 `_Texture` 上**，`_mask` 的 UV 恒为 `in_TEXCOORD0`（不动）——
    // 依据是 `_UV_t.zw = 0` 且 `_mask_offon = 0`（8 个材质实测），故不需要开关字段。
  };
  emission: {
    rateOverTime: ParticleMinMax;
    /**
     * Unity `EmissionModule.rateOverDistance`（**每移动 1 个 Unity/prefab 单位**
     * 发射的粒子数；官方："The number of particles emitted per unit of distance moved."）。
     *
     * 2026-12-21 P2：解码器仅在模块启用且值非零时写出。运行期跟踪发射器每帧的
     * 世界位移（`emitterVelocity` 或外部 `mesh.position` 更新），按
     * `世界位移 / unitScale` 折算成 prefab 距离再乘该速率（Emissions 按路径
     * 插值到帧内位置/出生时刻）。缺省 / 零 ⇒ 不发射，旧工程逐位不变。
     */
    rateOverDistance?: ParticleMinMax;
    bursts: Array<{ time: number; count: ParticleMinMax }>;
  };
  shape: {
    enabled: boolean;
    /**
     * Unity `ParticleSystemShapeType`（2021.3 枚举，已核对官方
     * `Modules/ParticleSystem/Managed/ParticleSystemEnums.cs`）。
     *
     * **已实现**：
     *   `0 Sphere` / `2 Hemisphere`（+ obsolete 变体 `1 SphereShell` / `3 HemisphereShell`）
     *     —— **真 3D 球/半球**（2026-12-29 P1）：体积/壳层按三维半径 CDF 均匀采样，
     *     保留 z 坐标并按 `m_Scale` / `shape rotX/rotY` / `nodeQuat` 投影；半球仅本地
     *     z≥0 半空间；**方向 = 径向**（*"a Sphere emits particles outward in all directions"*）。
     *     与 `10 Circle` 的平面 XY 圆盘不再是同一路径（旧 2D 圆盘近似已移除）。
     *   `4 Cone`（+ `7 ConeShell`）/ `8 ConeVolume`（+ `9 ConeVolumeShell`）：底面圆盘 + 轴向位移，
     *     方向发散按 Unity 2022.3 实测：`tan(dev) = tan(angle)·(ρ/ρ_max)`
     *     （ConeVolume 的 `ρ_max` 是截面半径 `R + t·tan(angle)`；旧实现写 `(ρ/R)·(angle/2)`
     *     少算了一半最大偏轴角且 ConeVolume 归一化半径用错）。
     *   `5 Box`：盒体体积内均匀（含 `boxZ = m_Scale.z` 深度；旧 config 无 boxZ 时保留
     *     平面 XY 兼容路径），方向 = `emitDir`（本地 +Z）。
     *   `10 Circle`（+ `11 CircleEdge`）：圆盘，方向 = 径向（平面内）。
     *   `12 SingleSidedEdge`：线段（沿本地 X、半长 = `radius`），方向 = 本地 +Y。
     *   `15 BoxShell` / `16 BoxEdge`：盒体表面 / 12 条棱（Unity 2022.3 实测：面/棱按
     *     面积/长度加权选轴；`boxThickness` 0 = 纯表面/棱、1 = 向内铺满；方向 = 本地 +Z）。
     *   `17 Donut`：XY 平面内圆环（大半径 `radius`、管半径 `donutRadius`，`radiusThickness`
     *     0 = 管表面、1 = 管体积按截面面积均匀），位置/方向按管截面角 θ 与环角 φ
     *     采样；方向 = 从管中心向外的单位向量（含本地 Z 分量），再按 `m_Scale` 缩放归一。
     *   `18 Rectangle`：XY 矩形（尺寸 `boxX × boxY`，厚 0），方向 = 本地 +Z。
     *
     * **未实现**：`6 Mesh` / `13-14 MeshRenderer/SkinnedMeshRenderer` / `19-20 Sprite*`
     *   —— 这些需要从 prefab 解析并采样真实网格/精灵几何，本工程 1295 个系统中
     *   使用数为 0，解码器不会输出这些类型的几何数据，仍落到圆盘兜底并写 warning
     *   （见 `docs/TODO.md` §1.5）。
     *
     * ★ 全形状共用一套采样口径：位置取在**发射器本地空间**，再按
     *   `m_Scale` / `m_Rotation` / `m_Position` 施加 Unity 的 `TRS` 变换（先缩放、
     *   再旋转、最后平移）；2D 渲染只投影 XY（`nodeQuat` 下按节点四元数投影）。
     */
    type: number;
    /** 锥在顶点处的张角（度）：0 = 圆柱、90 = 平盘（只对 Cone / ConeVolume 有意义） */
    angle: number;
    /**
     * 形状半径（**`m_Scale` 未折算的原值**；实际半径 = radius × boxX/boxY）。
     * `SingleSidedEdge(12)` 下是线段的**半长**（全长 `2·radius`）。
     */
    radius: number;
    /**
     * 锥长：仅 `ConeVolume(8)` 参与几何（`Cone(4)`=Base 的出生点在**近盘**上，不用它）。
     *
     * ★★ 2026-10-16（P1）：锥是**从近盘向远处张开**的截锥 —— 近盘（半径 = `radius`）在
     *   发射器原点、远盘（半径 = `radius + length·tan(angle)`）在轴向 `length` 处。
     *   依据是 Unity 官方 gizmo 源码 `ConeFrustrumHandle.cs` 的注释与
     *   `farRadius = |range·tan(angle)| + nearRadius`；旧实现当成"顶点在发射器"的反向锥。
     */
    length: number;
    /**
     * ── 以下 5 项来自 `ShapeModule.m_Scale` / `m_Position` / `m_Rotation`（2026-10-12 新增）──
     * 单位与 `radius` 同为**发射器本地量**（引擎里再乘 `localScale × unitScale`）。
     *
     * **`m_Scale` 各轴缩放（2026-10-16 起对全部形状生效）**：官方 tooltip
     * "Scale the emission shape" ⇒ 采样点被逐轴放大（`docs/design/RESEARCH…` §4.2）。
     * 施加顺序严格按 Unity 的 `TRS`（`ShapeModuleUI.OnShapeToolGUI`）：
     * **先各轴缩放 → 再 3D 旋转（Unity Euler 顺序 Z→X→Y，即矩阵 `Ry·Rx·Rz`，
     * `rotX/rotY/rotZ`）→ 最后加平移**
     * （旧写法把节点旋角折进方位角，等价于"缩放最外层"，仅在等比时与 `TRS` 同意；
     * `rotX=rotY=0` 时逐位退化为旧的绕 Z 旋转，既有 config 零回归）。
     * ⚠ 缺省 / 非有限 ⇒ 1；**显式 0 保留压扁语义**（Unity 实测：S9 `niao` 的
     * `m_Scale=(1,0,1)` 把本地 Y 压成 0；旧实现把 0 当 1）。
     *
     * **例外：Box（`type = 5`）**：`boxX/boxY` 是盒体的 x/y **全长**（粒子在这个范围里
     * 均匀取点）。缺省按 Unity 默认 1；显式 0 退化成该轴点发射。
     *
     * **Cone（`4`）/ ConeVolume（`8`）**：半径 = `radius × (boxX, boxY)`
     * （`190_生成S8动作特效.py` 现下发 `radius = 7` + `boxX/boxY = 150`，由引擎乘出 1050；
     * 旧写法是在数据层预先乘好 —— 那段"数据层折算"已撤销，否则会乘两次）。
     */
    boxX?: number;
    boxY?: number;
    /**
     * `m_Scale.z`（缺省 1）：对 Cone/ConeVolume 只在 `nodeQuat` 路径下参与方向投影
     * （Unity 实测 `ParticleProbe7`：方向横向分量按 x/y 缩放、轴向按 z 缩放；
     * S8 的 `(150,150,150)` 与 `(1,1,1)` 方向一致，S9 `niao` 的 `(1,0,1)` 本地 vy≡0）。
     * 2026-12-21 P2 起 BoxShell/BoxEdge/Donut 也消费 `boxZ`（盒体深度/管深度及方向）；
     * 纯 2D 形状的位置采样仍只消费 `boxX/boxY`。
     */
    boxZ?: number;
    /**
     * `m_Position`：形状相对发射器的平移（**最后**叠加，不随 `rotZ` 旋转）。
     * ★ 2026-10-16 起对**全部**形状生效（此前只有 Box 消费它）。
     */
    offsetX?: number;
    offsetY?: number;
    /**
     * `m_Rotation.z`（度）：形状自身的额外旋角，与节点在屏幕内的旋角 `nodeRotZ`
     * **同轴相加**成 `rot`。`rot` 同时决定：① 采样点绕原点的旋转；② 径向/朝向类方向的基准；
     * ③ 写进运行期的"本地→世界旋角"（供 `VelocityModule` 的 x/y 折算，与 Box 同口径）。
     * ★ 2026-10-16 起对**全部**形状生效（此前只有 Box 消费它）。
     */
    rotZ?: number;
    /**
     * `m_Rotation.x` / `m_Rotation.y`（度，可选；缺省 0 = 旧行为）：形状自身的完整
     * 3D 欧拉旋角。Unity `Quaternion.Euler(x,y,z)` 的轴序是 Z→X→Y（矩阵
     * `Ry·Rx·Rz`，先 Rz 再 Rx 再 Ry），施加在缩放后的本地采样点 / 发射方向
     * （Cone 轴向等）上，再经节点旋角（`nodeQuat` 或 `nodeRotZ`）投影。Aurora_S5
     * `yinpu_q` 的 Cone 底面因此从 XY 平面转到 XZ 平面（屏幕投影成线段），
     * 锥轴本地 +Z → 本地 −Y。缺省 / 0 时运行时逐位走旧的 `rotZ + nodeRotZ` 2D
     * 路径，既有配置不变。
     */
    rotX?: number;
    rotY?: number;
    /**
     * Unity `ShapeModule.radiusThickness`：发射粒子的体积比例。
     *   **0 = 只从外表面**发射、**1 = 从整个体积**发射。
     *
     * ★ 分布口径（2026-10-16 定案，见 `docs/design/RESEARCH_粒子系统复刻参考.md` §4.1）：`ρ = R·(1 − th + th·√u)`，
     *   `u = rand()` ⇒ **面积均匀**（`th = 1` 时圆盘内单位面积粒子数相同）。
     *   Circle 的随机分支与 Cone / ConeVolume 分支**已经是同一个式子**
     *   （`ParticleAnimator.ts` 两处），故本轮"修锥形"**不需要**再统一口径。
     *   Sphere/Hemisphere 为真 3D，按**体积** CDF `ρ = R·cbrt((1−th)³ + u·(1−(1−th)³))`
     *   采样（th=0 为壳层、th=1 为球体体积均匀）。
     *   ⚠ 不采用 Cocos / feng3d 的线性口径（`ρ ∈ [R(1−th), R]`）：Unity 手册对该字段的
     *     表述是 "proportion of the **volume**"，对圆盘而言"体积"= 面积 ⇒ √u 更贴合字面。
     *
     * 实测：qiqiu / niao（Cone / ConeVolume）= **1.0**；
     *   chexiang ×2（Circle + `arcMode = 3` BurstSpread）= **0.0**
     *   ⇒ 10 颗轿厢落在**圆周**上（均布分支本来就按圆周写死，恰好一致）；
     *   yuan_glow（Circle + `arcMode = 0` Random）= **0.8**
     *   ⇒ 半径在 [0.2R, R] 内按面积比例随机（2026-10-13 起 Circle 随机分支才用它）；
     *   S8 特效 `fx_touch1_glow / _glow_1`（Cone + `arcMode = 0`）= **0.8 / 0.7**。
     * 缺省 1（兼容不带该字段的旧 config）。
     */
    radiusThickness?: number;
    /** 方位角张角（度）：**球族/圆盘族（0/2/10）与锥形（4/8）共用**（2026-10-16 锥形、2026-12-29 球族） */
    arc: number;
    /**
     * Unity `ParticleSystemShapeMultiModeValue`：
     *   **0 = Random** / 1 = Loop / 2 = Ping-Pong / **3 = BurstSpread（沿弧均布）**。
     * ★ 圆盘族（`0/2/10`）、球族与锥形（`4/8`）**共用这一套**（2026-10-13 Circle、
     *   2026-10-16 Cone、2026-12-29 球族起）：
     *   · `0` Random      ⇒ 弧内随机取角（消费一次 rng）；
     *   · `1` Loop        ⇒ `(birthTime · arcSpeed · 360°) mod arc`（不消费 rng；
     *                        Unity 2022.3 P1Probe 实测）；
     *   · `2` PingPong    ⇒ 以 `2·arc` 为周期在 `[0, arc]` 往返的三角波（不消费 rng）；
     *   · `3` BurstSpread ⇒ 按本批次发射序号沿弧均布（圆盘族沿用"直接落在圆周上、
     *                        不看 `radiusThickness`"，因为 `chexiang` 摩天轮靠它）。
     */
    arcMode: number;
    /**
     * Unity `ShapeModule.arcSpeed`（缺省 1）：仅在 `arcMode = 1 Loop` / `2 PingPong`
     * 时消费，单位为「每秒 360°」。解码器只在非 1 时输出。
     */
    arcSpeed?: number;
    /**
     * Unity `ShapeModule.arcSpread`（缺省 0）：弧上发射位置稀疏化；0 = 关闭。
     * 解码保留；运行时当前按 0 连续处理（本工程全包为 0），构造期遇到非 0 会
     * 显式 `console.warn`（Unity P1Probe 证明其会离散化弧上角度，属已知限制）。
     */
    arcSpread?: number;
    /**
     * Unity `ShapeModule.donutRadius`（prefab 本地单位）：Donut(17) 环管的**管半径**。
     * 位置 = `radial(φ)·(radius + r·cosθ) + z·(r·sinθ)`，`r ∈ [R_d·(1−th), R_d]` 按
     * `sqrt(lerp((1−th)^2,1,u))` 采样（2026-12-21 Unity 2022.3 实测：外缘 = radius+donutRadius、
     * 内缘 = radius−donutRadius）。
     */
    donutRadius?: number;
    /**
     * Unity `ShapeModule.boxThickness`（0..1，`[x,y,z]`；BoxShell/BoxEdge 消费）：
     * 控制壳体/棱向内挤出的厚度比例（0 = 纯表面/棱，1 = 从表面铺到中心）。缺省 `[0,0,0]`。
     */
    boxThickness?: [number, number, number];
    /**
     * Unity `ShapeModule.randomDirectionAmount`（0..1）：把初始出射方向朝随机方向
     * 混合（0 无效果、1 完全随机；官方 *"Override the initial direction of travel with
     * a random direction."*）。本引擎 2D 投影近似：非 `nodeQuat` 路径取屏幕平面内
     * 均匀随机方向（`nodeQuat` 路径取均匀球面方向后投影），混合后归一化并保持
     * `startSpeed` 量级。缺省 0 ⇒ 旧工程逐位不变。
     */
    randomDirectionAmount?: number;
    /**
     * Unity `ShapeModule.sphericalDirectionAmount`（0..1）：把初始出射方向朝
     * "从 Shape Transform 中心向外"的径向混合。缺省 0 ⇒ 不生效。
     */
    sphericalDirectionAmount?: number;
    /**
     * Unity `ShapeModule.randomPositionAmount`（prefab 本地单位，0..1）：
     * *"Move the starting positions by a random amount, up to this maximum value."*
     *
     * Unity 2022.3 实测（各形状逐轴测分布）：出生时每个本地轴叠加一个均匀随机偏移
     * `uniform(-1,1) · amount · m_Scale_axis`，在 `m_Rotation` / `m_Position` 之前
     * 施加（与形状采样点同一本地空间）；`m_Scale_axis` 是 **形状缩放**（不是盒体半长：
     * Box scale.x=10 时偏移范围 ±10）。缺省 / 0 ⇒ 不消耗 rng、旧工程逐位不变。
     * 需要时解码器同时写出 `boxZ`（缺省按 1）。
     */
    randomPositionAmount?: number;
    /**
     * Unity `ShapeModule.alignToDirection`：*"Align particles based on their initial
     * direction of travel."*
     *
     * Unity 2022.3 BakeMesh 实测：出生时把粒子朝向四元数设为 `LookRotation(初始速度)`
     * （粒子本地 +Z 朝向 **−速度**，本地 +Y 取世界 up 在垂直速度平面的投影；再绕本地
     * Z 施加 `−startRotation` 滚转）；2D 屏幕看到的是该 3D 过朝向的投影 —— 速度位于
     * 屏幕平面内时四边形会被**侧向压扁**（本地一个轴投影为 0），不是屏幕内旋转。
     * 本引擎用粒子级 `tiltBasis` 投影本地 X/Y 轴复现该投影；缺省 false ⇒ 旧路径逐位不变。
     */
    alignToDirection?: boolean;
  };
  clamp: {
    enabled: boolean;
    /**
     * Unity `LimitVelocityOverLifetimeModule.dampen`。
     * ★ 2026-12-18 Unity 实测：每秒收敛速率 = `−30·ln(1−dampen)`，即每步乘
     *   `(1−dampen)^(30·dt)`（dampen=0.01/0.03/0.1/0.3/0.5 全部精确吻合）。
     *   且钳制对象是**总速度**（含 VelocityOverLifetime / 重力），不是只钳初速。
     */
    dampen: number;
    magnitude: ParticleMinMax;
    multiplyDragByParticleSize: boolean;
  };
  noise: {
    enabled: boolean;
    /** 官方语义：strength 与 frequency 的**相对**关系来自数据；
     *  绝对量级无法从公开资料推导（Unity 内部归一化常数未公开）→ 用 gain 校准 */
    strength: number;
    frequency: number;
    damping: boolean;
    /**
     * Unity `ParticleSystemNoiseQuality`：**0 Low(1D) / 1 Medium(2D) / 2 High(3D)**。
     *
     * Unity 2022.3 实测（固定坐标网格）：Low 的位移分量分别只依赖单个坐标（`N_x=f(y)`、
     * `N_y=f(z)`、`N_z=f(x)`，= 三路 1D 势场的 curl 复用）；Medium 用二维势场
     * （`(y,z)/(z,x)/(x,y)` 三路平面），High 用 3D 势场。三者绝对场不同、幅值
     * Low > Medium > High。缺省 / 2 ⇒ 与既有 High 路径逐位一致。
     */
    quality: number;
    positionAmount: number;
    gain: number;
    /**
     * Optional decoded `NoiseModule.strength` / `positionAmount` MinMaxCurves
     * (mode 1 Curve / 2 TwoCurves / 3 TwoConstants). Present only when the raw
     * curve is non-constant; runtime samples them per particle over normalized
     * lifetime (`lifeMulMix(mm, pr, mixFor(p.vmix, salt))`). Old configs omit
     * them and keep the constant `strength` / `positionAmount` path verbatim.
     */
    strengthCurve?: ParticleMinMax;
    strengthYCurve?: ParticleMinMax;
    strengthZCurve?: ParticleMinMax;
    positionAmountCurve?: ParticleMinMax;

    /* ═══════════════════════════════════════════════════════════════════════
     * ── P4（2026-10-17）：Noise 模块的其余字段 ──
     *
     * 以下字段**全部可选**，且**缺省时与 P4 之前逐位一致**（判据见 `_regress/74_`）。
     * 依据：Unity 手册 Noise module 属性表**逐字** + Cocos
     *   `cocos/particle/noise.ts`（`getNoise` 的 fBm 叠层与 `getNoiseParticle` 的滚动）
     *   + 全包普查 `_work_UV与噪声/01_全包P4普查.py`（41996 个 ParticleSystem）。
     * ═══════════════════════════════════════════════════════════════════════ */

    /**
     * `NoiseModule.octaveCount`（官方手册 *"Octaves — Specify how many layers of
     * overlapping noise are combined to produce the final noise values."*）。
     *   · **缺省 / 1 ⇒ 单层（现状，逐位不变）**；
     *   · `n > 1` ⇒ 在**势场**上叠 n 层（curl 是线性算子 ⇒ 先叠势场再取旋度，
     *     结果仍是**无源无汇**的 curl 场，不会退化成"叠出来的乱向量"）。
     * 实现见 `ParticleAnimator.curl3()` 的叠层支路（逐层累加，每层差分步长随频率自适应；
     * 振幅/频率的叠法照 Cocos `ParticleNoise.getNoise`）。
     */
    octaves?: number;
    /**
     * `NoiseModule.octaveMultiplier`（手册逐字 *"For each additional noise layer,
     * **reduce the strength by this proportion**"*）⇒ 第 k 层振幅 = `mul^k`。
     * 缺省 `0.5`（Unity 模板默认；全包普查 1663 条启用 Noise 的**全部**是 0.5）。
     */
    octaveMultiplier?: number;
    /**
     * `NoiseModule.octaveScale`（手册逐字 *"For each additional noise layer,
     * **adjust the frequency by this multiplier**"*）⇒ 第 k 层频率 = `scale^k`。
     * 缺省 `2.0`（同上，全包 1663 条全是 2.0）。
     */
    octaveScale?: number;
    /**
     * `NoiseModule.scrollSpeed`（手册逐字 *"Move the noise field over time to cause
     * **more unpredictable and erratic** particle movement."*）。
     *
     * 口径（照 Cocos `ParticleNoise.getNoiseParticle`：`accSpeed = speed × t`，
     * 且偏移加在**频率缩放之前**的粒子空间里）⇒
     * `采样点 = (粒子坐标 + scrollSpeed × 系统时间) × frequency`。
     * 缺省 / 0 ⇒ **不加偏移**（且走原来的乘式，保证逐位不变）。
     *
     * ⚠️ 以下两点是**本项目口径**（Unity 内部未公开，如实标注）：
     *   ① 单标量 curve 在三个轴上**等量**平移（= 沿 (1,1,1) 对角滚动）。
     *      Unity 的 `separateAxes` 会把它拆成 XYZ 三条，但**本工程三个产物全为 false**，
     *      且全包 1663 条里 `separateAxes = true` 只有 4 条 ⇒ 不做分轴形式。
     *   ② 偏移量不做 `localScale / unitScale` 折算（保持"噪声场自己的尺度"）。
     */
    scrollSpeed?: ParticleMinMax;
    /**
     * `NoiseModule.sizeAmount`（手册逐字 *"A multiplier to control how much the noise
     * affects particle **sizes**."*）⇒ 尺寸乘子 `1 + 标量噪声 × sizeAmount`。
     *
     * ★ **取哪一路噪声值**：另开**第 4 路 Perlin 标量场**（`ParticleAnimator.noiseScalar`）。
     *   为什么不用 curl 的某个分量：① Perlin 本身**有界**（约 ±0.7）⇒
     *   `1 + 标量 × sizeAmount` 不会把尺寸乘成负数；② 与可见位移（只消费 curl 的 x/y）
     *   **不相关**，不会出现"往哪边推就往哪边胀"的假相关。
     *   ⚠️ Unity 未公开它的取值来源 ⇒ **本项目口径，存疑项**。
     *
     * 缺省 / 0 ⇒ 乘子恒为 1（**逐位等于现状**），且**连那 1 次 Perlin 采样都不做**。
     */
    sizeAmount?: ParticleMinMax;
    /**
     * `NoiseModule.rotationAmount`（手册逐字 *"A multiplier to control how much the noise
     * affects particle rotations, **in degrees per second**."*）。
     * ⇒ `Δ自转角 = 噪声_z × rotationAmount × (π/180) × dt`（取负号，与
     *   `rotationCurve` / `rotationBySpeed` 同一个"屏幕反号"口径）。
     *
     * ★ 取值源 = curl 场的 **z 分量**（2D 渲染本来就丢弃的那一路 ⇒ 不与可见位移相关）。
     * 缺省 / 0 ⇒ 不产生自转（**逐位等于现状**）。
     */
    rotationAmount?: ParticleMinMax;
    /**
     * `NoiseModule.separateAxes`（手册逐字 *"Control the strength and remapping
     * **independently on each axis**."*）⇒ 位置的推力**逐轴**改用
     * `strength / strengthY / strengthZ` 三条强度，而不是一条 `strength`。
     * 缺省 / false ⇒ 三轴共用 `strength`（现状）。
     * ⚠️ 全包 1663 条启用 Noise 的系统里只有 **4 条**开了它，本工程三个产物**全为 false**。
     */
    separateAxes?: boolean;
    /** `NoiseModule.strengthY`（仅 `separateAxes = true` 时生效）；缺省回退到 `strength` */
    strengthY?: number;
    /** `NoiseModule.strengthZ`（仅 `separateAxes = true` 时生效）；缺省回退到 `strength` */
    strengthZ?: number;
    /**
     * Unity `NoiseModule.remapEnabled`（2022-12-21 P3）：把**最终噪声值**过 `remap` 曲线。
     *
     * Unity 2022.3 实测（固定坐标+已知 remap 曲线）：每个轴的原始噪声分量 `n ∈ [-1,1]`
     * 先归一化到 `t = (n + 1) / 2 ∈ [0,1]`，再按 remap 曲线求值作为该轴的新分量
     * （单位 remap 曲线 `0→1` ⇒ `(n+1)/2`；线性 `-1→1` 曲线与未开启 remap 逐值相同；
     * 常量 2 ⇒ 各轴恒为 2）。`separateAxes` 时三轴分别用 `remap`(X)/`remapY`/`remapZ`；
     * 否则只用 `remap`。缺省 false ⇒ 不消耗 rng、旧工程逐位不变。
     * ⚠️ Unity 2022.3 不存在 Multiplicative/Additive remap mode 字段（Inspector 只有开关
     *    + 曲线）；此处的语义就是该版本的实测唯一口径。
     */
    remapEnabled?: boolean;
    /** Unity `NoiseModule.remap`（= X 轴 remap 曲线；`MinMaxCurve` 的 x 轴为归一化噪声值）。 */
    remap?: ParticleMinMax;
    /** `NoiseModule.remapY`：仅 `separateAxes = true` 且 `remapEnabled` 时消费。 */
    remapY?: ParticleMinMax;
    /** `NoiseModule.remapZ`：仅 `separateAxes = true` 且 `remapEnabled` 时消费（rotation 取 z）。 */
    remapZ?: ParticleMinMax;
  };
  /** 整组绕枢轴匀速自转（摩天轮轮毂）。pivot 是**相对本 mesh 原点**的世界单位偏移。
   *  ★ 未挂自转的系统（star / saoguang）在 config 里是 `null` —— 类型必须含 null，
   *  否则与运行期数据不符，代码里的判空会变成"TS 看不见的防御"（改动它不会被编译拦住）。
   *
   *  `rotateSelf`：粒子**自身贴图朝向**是否跟随组旋转（叠加 gAng）。
   *  - `true`（轮盘本体）：粒子出生在枢轴原点（shape.enabled=false ⇒ p.x=p.y=0），
   *    公转位移为零，不叠 gAng 就纹丝不动 —— 轮盘必须叠；
   *  - 缺省/`false`（轿厢 chexiang）：保持初始朝向 `startRotation` 始终竖直，
   *    叠了会"转到下方时头朝下"。旧 config 不带此字段 ⇒ 行为与改动前完全一致。 */
  groupRotation: {
    pivotX: number;
    pivotY: number;
    degPerSec: number;
    rotateSelf?: boolean;
  } | null;
  /**
   * ═══════════════════════════════════════════════════════════════════════════
   * `TrailModule` —— 丝带轨迹（Unity 的 Trail / Ribbon 渲染模式）
   * ═══════════════════════════════════════════════════════════════════════════
   *
   * 为什么需要它：**丝带粒子没有"四边形"可画**。`trail01` 的 `startSize = 0` 是
   * 正常值 —— 丝带的宽度不来自 `startSize`，而来自 `TrailModule.widthOverTrail`；
   * 所以只按 quad 渲染时会被 `hw <= 0.01` 静默跳过，**整条效果凭空消失**且不报错。
   *
   * 数据来源（`out/S8_particles.json` 的 `TrailModule`，逐字读，非推测）：
   *   `{enabled:true, mode:0, ratio:1.0, lifetime:{TwoConstants,0.5,0.5},
   *     minVertexDistance:0.2, textureMode:0(Stretch), ribbonCount:1,
   *     worldSpace:false, dieWithParticles:true, sizeAffectsWidth:false,
   *     sizeAffectsLifetime:false, inheritParticleColor:true,
   *     widthOverTrail:{TwoConstants,15,10},
   *     colorOverTrail:  4 个 alpha 键 [0, .038, .700, 1] → [0, 1, 1, 0]
   *     colorOverLifetime: 2 个 alpha 键 [.791, 1] → [1, 0]}`
   *
   * ⚠️ **近似与 2026-12-21 P2 更新**：
   *   · 本引擎丝带顶点颜色走 `aStartCol`（RGBA）+ `aAlpha`；S8 `trail01` 的
   *     `colorOverTrail` / `colorOverLifetime` RGB 键为纯白（见上），但其他皮肤
   *     （扫描 20 条有非白 trail RGB、2 条 colorOverLifetime RGB、3 条 mode3）已由
   *     P2 补齐解码与逐顶点相乘（`colorOver*ColorKeys` / `ColorKeysMin` /
   *     `AlphaMin` / `Mix`）；无新字段的旧 config 只走原 alpha 路径，逐位不变。
   *   · `minCurve` 参与 `mode=2`（TwoCurves）：逐粒子固定随机系数在两条曲线间插值
   *     （2026-12-18 起 `lifeMul` 统一处理；S8 `trail01` 的 velocity.x/y 正是 mode=2）。
   *   · `mode=0(Particles)` 是唯一的轨迹生成方式（值本身就是它的语义），不另设开关。
   */
  trail: {
    /** = `TrailModule.enabled`；为 false 时完全走原来的 quad 分支 */
    enabled: boolean;
    /**
     * `TrailModule.lifetime`：**粒子寿命的倍率**（不是绝对秒数）。
     * Unity 2022.3.62f2 实测（`TrailLifetimeProbe.cs`，2026-12-23）：
     * `plife=12、life=0.1 ⇒ 轨迹点存活 1.2s`；`plife=2 ⇒ 0.2s`；`plife=0.5 ⇒ 0.05s`；
     * `TwoConstants` 粒子按各自抽到的寿命缩放。逐粒子有效寿命 =
     * `trail.lifetime × 该粒子 startLifetime`（运行时 `Particle.trailLifeEff`）。
     * 丝带长度 ≈ `粒子速度 × 有效寿命`。
     */
    lifetime: number;
    /**
     * `TrailModule.minVertexDistance`（prefab 单位）：粒子每个模拟步位移达到该值
     * 才记一个轨迹点。`0`（hudie）⇒ 只要位移非零就**每帧**记点（悬停/低速段同样
     * 持续记点，不会饿死）；`>0` 时只在每帧位移足够时记点（Unity 实测，不是
     * `speed×lifetime/maxPoints` 抽稀）。`maxPoints` 只是缓冲容量上限。
     */
    minVertexDistance: number;
    /**
     * `TrailModule.widthOverTrail`（prefab 单位，`TwoConstants` ⇒ 每条轨迹随机取一个）。
     * 语义与 `startSize` **同单位同缩放**：世界宽度 = 取值 × `localScale` × `unitScale`。
     */
    width: ParticleMinMax;
    /**
     * `TrailModule.textureMode`（Unity `ParticleSystemTrailTextureMode`，原始序列化值）：
     *   · 0 = **Stretch**（缺省）—— 贴图沿整条丝带铺一次。Unity 2022.3 实测
     *     （`TrailUvProbe`，2026-12-23）：`u = 累计弧长 / 总弧长`（0=头、1=尾；
     *     变速轨迹仍严格按弧长分配，重复头段的零长度段不占弧长）。
     *   · 1 = **Tile** —— 沿丝带按距离平铺，重复率受材质 Tiling 控制（官方：
     *     *"Repeat the texture along the trail. To set the tiling rate, use
     *     Material.SetTextureScale."*）。本引擎实现 `u = (累计弧长 / (unitScale×37.5)) ×
     *     textureUvScale.x + textureUvOffset.x`（`_Texture_ST`）：距离换算成 **Unity
     *     世界单位**（37.5 设计 px / 单位，2026-12-29 修正旧实现直接用引擎世界单位
     *     导致贴图重复 37.5 倍过密）；mask U 同步。
     *   · 2 = **DistributePerSegment** —— 整条丝带贴图只铺一次，但假设所有顶点等距
     *     （官方注释：*"Map the texture once along the entire length of the trail,
     *     assuming all vertices are evenly spaced."*）⇒ `u = 段序号 / 总段数`，
     *     再施加 `_Texture_ST`。
     *   · 3 = **RepeatPerSegment**（2026-12-21 P2）—— 每段重复一次：
     *     `u = (段序号 + 0..1) × textureUvScale.x + textureUvOffset.x`（相邻段 u 连续
     *     递增 1 再乘材质 Tiling；Unity 实测每段 u 从整数 k 到 k+1）。
     *   · 4 = **Static**（2026-12-21 P2）—— 轨迹点 UV 在**记录时冻结**，之后增删点
     *     不再改变：`u = −(粒子从出生累计走过的世界距离) × textureUvScale.x +
     *     textureUvOffset.x`（Unity 实测：沿 x 匀速运动时点 u = −x；头端用当前粒子
     *     行程，历史点用各自冻结值）。
     *
     * ★ 2026-12-21 对照 `UnityCsReference` `ParticleSystemEnums.cs`：
     *   `Stretch=0, Tile=1, DistributePerSegment=2, RepeatPerSegment=3, Static=4`
     *   （旧 TODO 扫描表把 mode 1/2 标签写反，源码为准）。
     */
    textureMode: number;
    /**
     * Unity `TrailModule` 其余 P1 解码字段（metadata；当前 2D 渲染不消费）：
     * `mode` 0 Particles / 1 Ribbon、`ratio`（存活粒子生成轨迹比例，显式 0 保留）、
     * `ribbonCount`、`sizeAffectsLifetime`、`attachRibbonsToTransform`、
     * `splitSubEmitterRibbons`、`generateLightingData`。
     */
    mode?: number;
    ratio?: number;
    ribbonCount?: number;
    sizeAffectsLifetime?: boolean;
    attachRibbonsToTransform?: boolean;
    splitSubEmitterRibbons?: boolean;
    generateLightingData?: boolean;
    /**
     * `TrailModule.sizeAffectsWidth`（Unity 默认 false）：开启后粒子尺寸作为丝带宽度
     * 的乘子（官方 ScriptReference：*"Set whether the particle size acts as a multiplier
     * on top of the trail width."* / 手册 *"the Trail width is multiplied by the particle
     * size."*）。
     *
     * 单位口径（本引擎 2D 近似，已在注释中标明未在 Unity 实测）：
     *   · `widthOverTrail` 与 `startSize` 都是 prefab/本地单位，只经一次
     *     `localScale × unitScale` 换算到世界；
     *   · 乘子 = **当前有效粒子本地尺寸**（prefab 单位）：`startSize` × `sizeScale` ×
     *     Size over Lifetime / Size by Speed / Noise（取 X 轴），**不含** `localScale ×
     *     unitScale`（否则会把世界宽再乘世界尺寸，双重缩放）；
     *   · `worldHalfWidth = (widthOverTrail · 该本地尺寸乘子 / 2) × localScale × unitScale`。
     *     例：`width=2, startSize=4, localScale=2, unitScale=3`（无其他倍率）⇒
     *     本地宽 `8` → 世界全宽 `48`（半宽 `24`），而不是 `2·6 × 4·6 = 288`。
     *   · `widthOverTrail` 曲线按归一化弧长逐顶点求值（Unity `TrailGeomProbe`：
     *     t=0 头宽 → t=1 尾宽）；mode=1 曲线沿弧长逐段插值，其余模式每条轨迹常量。
     * ⚠️ 近似：非等比缩放/Separate Axes 下只取 X 轴尺寸；`widthOverTrail` 的
     *   TwoCurves 模式仍按出生常量（不逐粒子混合）。
     */
    sizeAffectsWidth?: boolean;
    /**
     * `TrailModule.inheritParticleColor`（Unity 默认 true）：官方 *"Toggle whether the
     * trail inherits the particle color as its starting color."*。
     * false ⇒ 丝带不继承粒子的 startColor / Color over Lifetime / ColorBySpeed 与粒子
     * alpha 门控，基色取白 `(1,1,1,1)`，仅由 `colorOverTrail` / `colorOverLifetime` 的
     * 键调制。2026-12-21 起两个 color 梯度的 RGB 键也已解码并逐顶点相乘（见下方
     * `colorOver*ColorKeys`），非白 trail 颜色不再丢失。
     */
    inheritParticleColor?: boolean;
    /**
     * `TrailModule.dieWithParticles`（Unity 默认 true）：true ⇒ 粒子死亡时丝带立即消失；
     * false ⇒ 粒子移除后把轨迹点转入**独立 detached 状态**，继续按 `lifetime` 淘汰并
     * 用 `colorOverLifetime` alpha 衰减，直到所有点自然过期（官方：*"When false, each
     * trail persists until all its points have naturally expired, based on its lifetime."*）。
     * 本引擎冻结粒子死亡前的丝带颜色/宽度，并以移除时刻为“头端点”的年龄起点；
     * ⚠️ 近似：Unity 内部逐点生命周期/颜色槽未公开，这里沿用本引擎既有的
     * “按点龄采样 colorOverLifetime”口径。
     */
    dieWithParticles?: boolean;
    /**
     * `TrailModule.worldSpace`（Unity 默认 false）：官方 *"Drop new trail points in
     * world space, regardless of Particle System Simulation Space."*。
     * 2026-12-21 P2：发射器可移动（`emitterVelocity` 或外部更新 `mesh.position`）时，
     * true 的轨迹点（含 detached）按世界坐标固定补偿；false 时跟随 `simulationSpace`
     * （Local ⇒ 随发射器，World ⇒ 固定世界坐标）。静态发射器下两者仍观测等价。
     */
    worldSpace?: boolean;
    /**
     * `colorOverTrail` 的 alpha 键 `[[t, a], ...]`，`t` = **沿丝带的归一化弧长**
     * （0 = 头部，即粒子当前所在处；1 = 尾部；与 `textureMode` 无关，Unity
     * `TrailColorProbe` 实测与 Stretch UV 同步）。
     */
    colorOverTrailAlpha?: number[][];
    /**
     * `colorOverLifetime` 的 alpha 键，`t` = **粒子归一化寿命 `age / startLifetime`**。
     * Unity `TrailColorProbe` 实测：整条丝带在同一帧用同一个 `t`（不是逐轨迹点年龄），
     * 即粒子生命周期末尾整条丝带一起淡出；沿带方向的淡出由 `colorOverTrail` 负责。
     */
    colorOverLifetimeAlpha?: number[][];
    /**
     * ★ 2026-12-21 P2：Trail `colorOverTrail` / `colorOverLifetime` 是 Unity
     * `MinMaxGradient`，此前只解了 max 侧 alpha；以下可选字段补齐 **RGB 梯度**与
     * `TwoGradients` 的 min 侧（解码器仅在非白/非默认时写出；旧 config 缺省 ⇒
     * 只走原有 alpha 路径，逐位不变）：
     *   · `<prefix>Mode`：0 Color / 2 TwoColors / 3 TwoGradients / 4 RandomColor；
     *     缺省 = 1 Gradient。
     *   · `<prefix>ColorKeys` / `<prefix>ColorKeysMin`：`[[t, [r,g,b]], ...]`。
     *   · `<prefix>AlphaMin`：min 侧 alpha 键（与 `colorOverTrailAlpha` 同格式）。
     *   · `<prefix>Mix`：`true` ⇒ 逐粒子在 max/min 之间按固定随机系数混合（mode3）
     *     或二选一（mode2，按 <0.5 选 min）。
     * 运行期把 RGB 因子与 alpha 一起乘进丝带顶点（`inheritParticleColor=false` 时
     * 基色取白仍乘 trail 自己的梯度）。
     */
    colorOverTrailMode?: number;
    colorOverTrailColorKeys?: Array<[number, number[]]>;
    colorOverTrailColorKeysMin?: Array<[number, number[]]>;
    colorOverTrailAlphaMin?: number[][];
    colorOverTrailMix?: boolean;
    colorOverLifetimeMode?: number;
    colorOverLifetimeColorKeys?: Array<[number, number[]]>;
    colorOverLifetimeColorKeysMin?: Array<[number, number[]]>;
    colorOverLifetimeAlphaMin?: number[][];
    colorOverLifetimeMix?: boolean;
    /**
     * ★ **工程侧旋钮**（不是 Unity 字段）：每条轨迹的点数上限（环形缓冲容量）。
     *
     * Unity 每帧按 `minVertexDistance` 记点（`minDistance=0` 时 60fps 每秒 60 点），
     * 有效寿命 = `lifetime × 粒子寿命` ⇒ 所需点数 ≈ `粒子寿命 × lifetime × 60`。
     * 解码器按最长粒子寿命估算并留 8 点余量，夹在 `[64, 512]`；装满后覆盖最旧槽。
     * （旧实现固定 64 并靠 `speed×lifetime/maxPoints` 抽稀步长，已废弃。）
     */
    maxPoints?: number;
    /**
     * ★ Trail 独立材质槽（Unity `ParticleSystemRenderer.m_Materials[1]`）：
     * 存在 `textureFileName` 时丝带改用自己的 texture/mask/shader 属性，主图元与
     * 丝带在运行时按 material group 分开绘制。字段由解码器从第二材质解码；旧 config
     * 没有这些字段 ⇒ 丝带继续复用主材质贴图，逐位不变。
     */
    textureFileName?: string;
    maskFileName?: string | null;
    blend?: 'add' | 'normal';
    alphe?: number;
    tint?: [number, number, number, number];
    /** Trail 材质 `_Texture_ST` / `_mask_ST` */
    textureUvScale?: [number, number];
    textureUvOffset?: [number, number];
    maskUvScale?: [number, number];
    maskUvOffset?: [number, number];
    /** Trail 材质 `_UV_t`（UV/秒；`UVliudong` 系 shader 的贴图流动） */
    driftX?: number;
    driftY?: number;
    /**
     * Trail material second-mask (`_mask02`) / raodong layer (2026-12-29).
     * Same semantics as the top-level fields, but applied to the trail
     * material slot only (the trail fragment shader uses its own uniforms and
     * its own `aMask02Uv` / `aRd` values). Absent ⇒ trail material keeps the
     * old generic path.
     */
    mask02FileName?: string;
    mask02UvScale?: [number, number];
    mask02UvOffset?: [number, number];
    mask02Wrap?: 'clamp' | 'repeat';
    mask02DriftX?: number;
    mask02DriftY?: number;
    raodong?: {
      uvScale?: [number, number];
      uvOffset?: [number, number];
      drift?: [number, number];
      strength?: number;
      rotater?: number;
      maskStrength?: number;
      quse?: number;
      power?: number;
      textureFileName?: string;
    };
  } | null;

  /* ═══════════════════════════════════════════════════════════════════════════
   * ── P5「Sub Emitters」· 结构定案（2026-10-17）─────────────────────────────
   *
   * ✅ **P5-a 结构/校验 + P5-b 运行时已接线（2026-12-21）**：
   *    运行时只消费 `birth` / `death` 两档；`collision` / `trigger` 被校验器判 error 并剔除，
   *    `manual` 因无调用入口被运行时明确忽略（仅保留声明）；继承位五位均已消费
   *    （`duration` 2026-12-21 P2 起按父系统归一化 age/duration 采样子 MainModule 曲线）。
   *    但类型即契约：数据层可以照此产出，校验器 `src/subEmitterConfig.ts` 会拦住
   *    引用缺失 / 自引用 / 成环 / 枚举非法；`_regress/75_回归_子发射器结构.ts` 钉住这些规则。
   *
   * ## 依据（官方逐字，见 `docs/design/RESEARCH_粒子系统复刻参考.md` §4.16）
   *
   * · 模块作用：*"additional particle emitters that are **created at a particle's position
   *   at certain stages of its lifetime**"*
   * · 实例是什么：*"Sub-emitters are **ordinary Particle System objects** created in the
   *   scene… This means that sub-emitters **can have sub-emitters of their own**"*
   * · 五档触发：Birth *"When the particles are created."* / Death *"…destroyed."* /
   *   Collision *"…collide with an object."* / Trigger *"…interact with a Trigger collider."* /
   *   Manual *"Only triggered when requested via script."*
   * · ★ 限制：*"Note that the **Collision, Trigger, Death and Manual** events can only use
   *   **burst emission** in the Emission module."*
   * · 继承：手册 *"you can transfer properties from the parent particle to each newly created
   *   particle using the Inherit options. The transferrable properties are size, rotation,
   *   color and lifetime."*；逐位说明见 `SubEmitterInherit` 的定义
   * · 概率：*"Determines the proportion of sub-emitter spawn events that successfully triggers
   *   the associated sub-emitter."*
   *
   * ## 序列化字段（要映射到本 config 的**全集**）
   *
   * ```
   * SubModule = { enabled, subEmitters: [{ emitter(PPtr<ParticleSystem>), type, properties, emitProbability }] }
   * type       ∈ { Birth=0, Collision=1, Death=2, Trigger=3, Manual=4 }
   * properties = 位掩码 { Color=1<<0, Size=1<<1, Rotation=1<<2, Lifetime=1<<3, Duration=1<<4 }
   * ```
   * ★★ **判据必须是 `enabled`**：全包 41977 个 `ParticleSystem` **每一个**都带一个模板默认条目
   *   `subEmitters: [{emitter: null, type: 0, properties: 0, emitProbability: 1.0}]`、`enabled: false`
   *   ⇒ 按"数组非空即命中"会把整包算成命中（本项目第 1 条铁律的又一例）。
   *
   * ## ★ 为什么绑定写在**父 mesh** 上、而不是另开一张顶层注册表
   *
   *   1. **数据流的现实**：S6/S8 的生成链是"遍历 prefab 子树、收集所有 `ParticleSystem`
   *      （滤掉 `Effect` 分组容器）"⇒ Unity 自动建的 `SubEmitter*`
   *      （`SubModuleUI.CreateSubEmitter` 的命名规则）**天然会落在 `meshes[]` 里**。
   *      另开注册表就得把同一份粒子参数写两遍 ⇒ 违反本工程的"单一真源"。
   *   2. 与既有惯例一致：`actionEffects[].particles`、`cabinGroups` 都是**按 `name` 引用**。
   *
   * ## 全包实测（`_work_SubEmitters/`，41996 个 ParticleSystem）
   *
   *   子发射器条目 **756**（`enabled` 才算数）、父系统 **261**、被引用目标 **117**；
   *   类型 `Birth 637 / Death 101 / Collision 13 / Manual 5`；继承位 **`Nothing` 占 88%**；
   *   `emitProbability` 只有 `1.0(750) / 0.5(6)`；**68 个目标被 ≥2 个父共用（最多 159 个父）**；
   *   15 个目标自己也是父（嵌套）；9 条自引用（脏数据）。
   *   ★ **本工程三个产物（S9/S8/S6 六个 prefab、39 个节点）一个子发射器都没有**
   *     ⇒ P5 对本作是纯能力建设。
   */

  /**
   * 本系统作为**父**时声明的子发射器绑定。缺省 / `[]` ⇒ 无（现状）。
   *
   * 触发时机 = 父**粒子**的 Birth / Death（在 `spawn()` 与寿命到期 / ring buffer 替换的移除点
   * 取事件，每颗粒子每个事件恰好一次；`clear()` / `restart()` 不触发）。每次事件按
   * `probability` 用父系统确定性 RNG 掷一次骰子，命中则在**该粒子所在世界/屏幕位置 + 父系统 z**
   * 激活池中的一个 `target` 实例。
   */
  subEmitters?: SubEmitterBinding[];

  /**
   * `true` ⇒ **本系统永不独立发射**，只作为子发射器的**实例模板**被克隆
   * （`index.ts` 不创建顶层常驻实例、不进 `meshUpdateCallbacks`、不按自己的 `emission` 跑）。
   * 若 actionEffects / 事件级 `particles` 确实按名字引用它，另建一个 `autoplay:false` 的
   * 动作驱动实例放入 `particleByName`（仍不独立发射）。缺省 `false` ⇒ 现状。
   *
   * ⚠️ 与 `autoplay: false` **不重叠、不合并**：
   *   · `autoplay: false` = "建出来但先不跑，等 `restart()`"（动作特效那批用的，S8/S6 正在用）；
   *   · `subOnly: true` = "**永不**独立跑，只当模板"。
   *   两者可同时出现（子专用系统又由动作触发），语义仍是两件事。
   *
   * ★ 为什么必须有它：现有生成链会把子树里的**所有** `ParticleSystem` 收进 `meshes[]`
   *   ⇒ 子专用节点（`SubEmitter0/1/2`）会被当成独立系统也播一遍。
   */
  subOnly?: boolean;
};

/**
 * P5 · 子发射器的触发时机（官方 `ParticleSystemSubEmitterType`）。
 *
 * ⚠️ `'collision'` / `'trigger'` 依赖的 **Collision / Trigger 模块本工程明确不复刻**
 * （见 `docs/design/RESEARCH_粒子系统复刻参考.md` §4.16）⇒ 这两个值**声明合法但校验器判 error 并剔除**，
 * 不会执行。`'manual'` 由运行期公开 API `ParticleAnimator.triggerManualSubEmitter`
 * （对应 Unity `ParticleSystem.TriggerSubEmitter`）触发；`birth` / `death` 随粒子事件触发。
 */
export type SubEmitterTrigger =
  | 'birth'
  | 'death'
  | 'collision'
  | 'trigger'
  | 'manual';

/**
 * P5 · 继承位（官方 `ParticleSystemSubEmitterProperties`，5 位逐字见下）。
 *
 * ```
 * InheritColor    "When spawning new particles, **multiply the start color** by the color
 *                  of the parent particles."
 * InheritSize     "When spawning new particles, **multiply the start size** by the size
 *                  of the parent particles."
 * InheritRotation "When spawning new particles, **add the start rotation** to the rotation
 *                  of the parent particles."
 * InheritLifetime "**New particles will have a shorter lifespan, the closer their parent
 *                  particles are to death.**"
 * InheritDuration "When spawning new particles, **use the duration and age properties from
 *                  the parent system, when sampling MainModule curves in the Sub-Emitter**."
 * ```
 *
 * `'duration'`（2026-12-21 P3 复核）：Unity 2022.3.62f2 探针（Birth/Death/Manual 全覆盖，
 *   父系统 duration=4 与粒子 lifetime=10 刻意不同）实测——子发射器粒子的 MainModule
 *   曲线**无论该位是否设置**都按**父粒子归一化寿命 `age / life`** 采样（birth=0、
 *   death=1、manual=age/life），设置 `InheritDuration` 未观察到任何差异（按该版本
 *   runtime 行为视为无额外效果；文档描述的"父系统 duration/age"口径未在 2022.3 生效）。
 *   引擎按实测行为实现：所有子发射器都以父粒子 `pr` 作为初始 MainModule 采样时间。
 */
export type SubEmitterInherit =
  | 'color'
  | 'size'
  | 'rotation'
  | 'lifetime'
  | 'duration';

/**
 * P5 · 一条"父 → 子"的绑定。对应 Unity `SubModule.subEmitters[]` 的一条。
 *
 * 位置与 z 的口径（**不由 config 表达**，引擎固定按下述规则做）：
 *   · 实例位置 = `父 mesh.position + 父粒子的 (x, y)`；
 *   · 实例 `z` = **父系统的 z**。
 *   依据：Unity 的 UI 建子发射器时会 `localPosition = Vector3.zero; localRotation = identity`
 *   （`SubModuleUI.CheckIfChild` 的 reparent 分支）⇒ 实例**挂在父系统的变换上**，
 *   位置与 z 都跟父。若数据层给出的 target `position.z` 与父不同 ⇒ 校验器**报警**
 *   （实测全包有 29 条"目标不是父系统后代"的脏数据）。
 */
export type SubEmitterBinding = {
  /**
   * 被实例化的系统：引用 `meshes[].name`（**必须存在且是 `type: 'particle'`**）。
   * 对应 Unity 的 `emitter` PPtr。缺失 ⇒ 校验报错并忽略该条（不抛异常）。
   */
  target: string;
  /** 触发时机，缺省 `'birth'`。 */
  trigger?: SubEmitterTrigger;
  /**
   * 继承位，缺省 `[]`（= `InheritNothing`）。可写 `'all'`（= 全 5 位）/ `'nothing'`。
   * 实测全包 756 条里 **667 条是 `Nothing`（88%）**，非空只有 89 条
   * （`Size 53` / `Rotation 13` / `Size|Rotation 7` / `Color|Size|Rotation|Duration 6` …）。
   */
  inherit?: SubEmitterInherit[] | 'all' | 'nothing';
  /** `[0,1]`，**每次触发事件**掷一次骰子。缺省 `1`。实测只有 `1.0` 与 `0.5` 两档。 */
  probability?: number;
  /**
   * ★ **同屏实例池大小**（最多同时存在几个实例）。缺省 **4**。
   *
   * 为什么必须显式给：实测**68 个目标被 ≥2 个父共用、最多的一个被 159 个父共用**
   * ⇒ 池必须**按绑定（每父一份）**，不给上限就是性能炸弹（见 §成本）。
   */
  instances?: number;
  /**
   * 每个实例的**粒子上限**（工程侧旋钮，不是 Unity 字段）。缺省 ⇒ 由数据层
   * （`tools/asset_pipeline/adapters/scene_model.py` `_wire_sub_emitters`）按
   * `min(target.maxNumParticles, ceil(1.5 × max(Σburst, rateOverTime × 最长寿命秒数)))` 反推。
   *
   * ⚠️ **不能照搬 target 的 `maxNumParticles`**：实测该字段 `1000 → 367` 条
   *   （1000 是 Unity 模板默认值）⇒ 照搬会让"每边 `instances: 8`"的代价达到
   *   **Σ 3 023 472 个粒子槽**；按上式收敛后是 **Σ 34 200（均值 6.8/边）**。
   */
  instanceMaxNum?: number;
};
