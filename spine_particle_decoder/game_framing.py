"""Read the game's framing baseline (UI form canvas + UI camera + scene metadata).

The skin prefabs themselves do not contain the game's CanvasScaler, UI camera
or MainCity scene camera.  The real sources are read-only:

* ``03_prefabs/ui.ab`` -> ``assets/03_prefabs/ui/mainui.prefab``
  root ``MainUI``: ``Canvas`` (ScreenSpaceCamera, planeDistance 100) and
  ``CanvasScaler`` (1334x750, match height 1.0, reference PPU 100).  The
  ``SoulSpineCell/SpineRoot`` + ``SoulSpineCell/Point_Root`` local scales are
  recorded as metadata only (their 0.1 is overwritten at runtime and is NOT
  evidence for the UI unit conversion).
* ``base.apk`` -> ``assets/bin/Data/data.unity3d`` -> SerializedFile
  ``level0`` -> GameObject ``UICamera``: Camera (orthographic,
  orthographic_size 10.0, near 0.3, far 200, culling mask 32).  Every UI form
  in the game uses ``Canvas(renderMode=1 ScreenSpaceCamera, planeDistance=100)
  + worldCamera = UICamera + CanvasScaler 1334x750 matchHeight=1``, so the
  design-px-per-world-unit truth is ``750 / (2 * 10) = 37.5``.
* ``01_scenes/maincity.ab`` (all SerializedFiles; camera/Canvas are in
  ``BuildPlayer-MainCity``, not the first shared-assets file): ``Main Camera``
  (orthographic, size 37.5) and the WorldSpace ``Weather`` Canvas.  This is
  the *scene world* path (10 design px per world unit) and is kept only as
  metadata (``scene_world_*``), never as the UI form factor.

Derivation (UI form path)::

    world_units_per_prefab_unit = 2 * ui_camera.orthographic_size / reference_resolution.y
    design_px_per_world_unit    = reference_resolution.y / (2 * ui_camera.orthographic_size)

When the APK is unavailable the documented built-in fallback
``UI_CAMERA_ORTHOGRAPHIC_SIZE_FALLBACK = 10.0`` (measured 2026-12-27 from
``base.apk`` ``level0``) is used with provenance ``builtin_fallback`` and a
warning; new derivations never fall back to the disproved legacy 30.  The
legacy 30 remains only for old ``scene.json`` files that predate ``unit_scale``
(backward compatibility, not a correct value).
"""

from __future__ import annotations

import json
import math
import os
from pathlib import Path
from typing import Any

from .asset_refs import read_typetree
from .prefab_walk import _is_canvas_scaler_component, parse_canvas_scaler

# Legacy magic number kept ONLY for old scene.json files without unit_scale
# and direct decoder callers that pass no derived factor.  30 has been
# disproved as a game value (no 1/30 canvas/camera exists in 4255 + 12065
# prefabs or 12 scenes); the UI form truth is 37.5 design px per world unit.
LEGACY_DESIGN_PX_PER_WORLD_UNIT = 30.0

# Built-in fallback measured 2026-12-27 from base.apk
# (assets/bin/Data/data.unity3d, SerializedFile level0, GameObject UICamera):
# orthographic = true, orthographic_size = 10.0.  Used only when the APK is
# unavailable/unreadable (provenance builtin_fallback); never 30.
UI_CAMERA_ORTHOGRAPHIC_SIZE_FALLBACK = 10.0

# mainui.prefab CanvasScaler reference resolution height (1334x750), measured
# 2026-12-27.  Used only when the CanvasScaler itself cannot be read.
UI_CANVAS_REFERENCE_HEIGHT_FALLBACK = 750.0

GAME_FRAMING_CACHE_SCHEMA = 2

APK_DATA_MEMBER = "assets/bin/Data/data.unity3d"
DEFAULT_STARTUP_SCENE = "level0"
DEFAULT_UI_CAMERA_NAME = "UICamera"
# Relative to the resource root (resources/Android): sibling base.apk or one
# inside the Android folder.
DEFAULT_APK_CANDIDATES = ("../base.apk", "base.apk")

DEFAULT_GAME_FRAMING_SOURCES: dict[str, str] = {
    "apk": "",
    "ui_bundle": "03_prefabs/ui.ab",
    "ui_prefab": "assets/03_prefabs/ui/mainui.prefab",
    "scene_bundle": "01_scenes/maincity.ab",
    "scene_camera": "Main Camera",
    "world_canvas": "Weather",
    "spine_root_node_path": "SoulSpineCell/SpineRoot",
    "point_root_node_path": "SoulSpineCell/Point_Root",
}

GAME_FRAMING_ENV: dict[str, str] = {
    "apk": "SOULTIDE_GAME_APK",
    "ui_bundle": "SOULTIDE_GAME_UI_BUNDLE",
    "ui_prefab": "SOULTIDE_GAME_UI_PREFAB",
    "scene_bundle": "SOULTIDE_GAME_SCENE_BUNDLE",
    "scene_camera": "SOULTIDE_GAME_SCENE_CAMERA",
    "world_canvas": "SOULTIDE_GAME_WORLD_CANVAS",
    "spine_root_node_path": "SOULTIDE_GAME_SPINE_ROOT_NODE",
    "point_root_node_path": "SOULTIDE_GAME_POINT_ROOT_NODE",
}

# Alias env names following the repo's generic ``WK_*`` convention.
GAME_FRAMING_ENV_ALIASES: dict[str, str] = {
    "apk": "WK_GAME_APK",
    "ui_bundle": "WK_GAME_UI_BUNDLE",
    "ui_prefab": "WK_GAME_UI_PREFAB",
    "scene_bundle": "WK_GAME_SCENE_BUNDLE",
    "scene_camera": "WK_GAME_SCENE_CAMERA",
    "world_canvas": "WK_GAME_WORLD_CANVAS",
    "spine_root_node_path": "WK_GAME_SPINE_ROOT_NODE",
    "point_root_node_path": "WK_GAME_POINT_ROOT_NODE",
}

# Profile keys accepted under ``profile["calibration"]["gameBaseline"]`` (or
# ``profile["gameBaseline"]``); same names as DEFAULT_GAME_FRAMING_SOURCES.
PROFILE_SOURCE_KEYS = tuple(DEFAULT_GAME_FRAMING_SOURCES)


def resolve_sources(
    *,
    profile: dict[str, Any] | None = None,
    overrides: dict[str, Any] | None = None,
    env: dict[str, str] | None = None,
) -> dict[str, str]:
    """Resolve source paths with precedence: overrides > env > profile > default.

    Bundle/prefab/node values are resource-root-relative paths or names.
    ``apk`` is the exception: it may be a filesystem path (CLI / env / profile)
    or empty, which means auto-discover ``<root>/../base.apk`` then
    ``<root>/base.apk`` relative to the resource root.  Never hardcode a
    machine absolute path.
    """
    out = dict(DEFAULT_GAME_FRAMING_SOURCES)
    if isinstance(profile, dict):
        raw = None
        calib = profile.get("calibration")
        if isinstance(calib, dict) and isinstance(calib.get("gameBaseline"), dict):
            raw = calib["gameBaseline"]
        elif isinstance(profile.get("gameBaseline"), dict):
            raw = profile["gameBaseline"]
        if isinstance(raw, dict):
            for key in PROFILE_SOURCE_KEYS:
                value = raw.get(key)
                if isinstance(value, str) and value.strip():
                    out[key] = value.strip()
    environ = os.environ if env is None else env
    for key in PROFILE_SOURCE_KEYS:
        for env_name in (GAME_FRAMING_ENV[key], GAME_FRAMING_ENV_ALIASES[key]):
            value = environ.get(env_name)
            if isinstance(value, str) and value.strip():
                out[key] = value.strip()
                break
    if isinstance(overrides, dict):
        for key in PROFILE_SOURCE_KEYS:
            value = overrides.get(key)
            if isinstance(value, str) and value.strip():
                out[key] = value.strip()
    return out


def resolve_apk_path(
    sources: dict[str, str] | None,
    root: Path | str | None,
) -> Path | None:
    """Resolve base.apk: explicit source value, else root-relative candidates."""
    raw = str((sources or {}).get("apk") or "").strip()
    if raw:
        return Path(raw).expanduser()
    if root is None:
        return None
    base = Path(root)
    for rel in DEFAULT_APK_CANDIDATES:
        candidate = Path(os.path.normpath(str(base / rel)))
        if candidate.is_file():
            return candidate
    return None


# ---------------------------------------------------------------------------
# Typetree helpers (duck-typed so tests can use fake objects/environments)
# ---------------------------------------------------------------------------


def _num(value: Any, default: float | None = None) -> float | None:
    try:
        if isinstance(value, bool):
            return default
        out = float(value)
        if not math.isfinite(out):
            return default
        return out
    except (TypeError, ValueError):
        return default


def _vec3(value: Any, default: float = 0.0) -> dict[str, float]:
    src = value if isinstance(value, dict) else {}
    out: dict[str, float] = {}
    for key in ("x", "y", "z"):
        num = _num(src.get(key), None)
        out[key] = float(default if num is None else num)
    return out


def _quat(value: Any) -> dict[str, float]:
    src = value if isinstance(value, dict) else {}
    defaults = {"x": 0.0, "y": 0.0, "z": 0.0, "w": 1.0}
    out: dict[str, float] = {}
    for key, default in defaults.items():
        num = _num(src.get(key), None)
        out[key] = float(default if num is None else num)
    return out


def _transform_fields(rt_tt: dict[str, Any]) -> dict[str, Any]:
    return {
        "local_position": _vec3(rt_tt.get("m_LocalPosition"), 0.0),
        "local_scale": _vec3(rt_tt.get("m_LocalScale"), 1.0),
        "local_rotation": _quat(rt_tt.get("m_LocalRotation")),
        "size_delta": _vec3(rt_tt.get("m_SizeDelta"), 0.0),
    }


def _go_components(env: Any, go_tt: dict[str, Any]) -> list[tuple[str, dict[str, Any], int]]:
    out: list[tuple[str, dict[str, Any], int]] = []
    for item in go_tt.get("m_Component") or []:
        if not isinstance(item, dict):
            continue
        pptr = item.get("component", item)
        if not isinstance(pptr, dict):
            continue
        if int(pptr.get("m_FileID", 0) or 0) != 0:
            continue
        pid = int(pptr.get("m_PathID", 0) or 0)
        if not pid:
            continue
        obj = env.obj(pid)
        if obj is None:
            continue
        try:
            ctype = str(obj.type.name)
        except Exception:
            ctype = ""
        try:
            ctt = read_typetree(obj)
        except Exception:
            ctt = {}
        out.append((ctype, ctt, pid))
    return out


def _path_suffix_match(parts: list[str], suffix: str) -> bool:
    want = [p for p in suffix.replace("\\", "/").split("/") if p]
    if not want or len(parts) < len(want):
        return False
    tail = parts[-len(want):]
    return [p.casefold() for p in tail] == [p.casefold() for p in want]


def _find_prefab_root(env: Any, prefab_path: str) -> tuple[str | None, int | None]:
    low = prefab_path.replace("\\", "/").lower().lstrip("/")
    container = getattr(env, "container", None) or {}
    if low in container:
        try:
            return low, int(container[low])
        except (TypeError, ValueError):
            pass
    base = low.rsplit("/", 1)[-1]
    hits: list[tuple[str, int]] = []
    for raw_path, pid in container.items():
        lp = str(raw_path).lower()
        if lp == low or lp.endswith("/" + low) or lp.endswith("/" + base):
            try:
                hits.append((lp, int(pid)))
            except (TypeError, ValueError):
                continue
    if not hits:
        finder = getattr(env, "find_container_by_go_name", None)
        if callable(finder):
            stem = base[:-7] if base.endswith(".prefab") else base
            try:
                for raw_path, pid in finder(stem) or []:
                    hits.append((str(raw_path).lower(), int(pid)))
            except Exception:
                hits = []
    if not hits:
        return None, None
    hits.sort(key=lambda item: (0 if item[0] == low else 1, len(item[0])))
    return hits[0]


# ---------------------------------------------------------------------------
# MainUI prefab (Canvas / CanvasScaler / SpineRoot + Point_Root scales)
# ---------------------------------------------------------------------------


def read_ui_canvas_layout(
    store: Any,
    sources: dict[str, str],
    warnings: list[str] | None = None,
) -> dict[str, Any]:
    """Read ``mainui.prefab`` from ``03_prefabs/ui.ab`` (read-only)."""
    ui_bundle = sources["ui_bundle"]
    ui_prefab = sources["ui_prefab"]
    out: dict[str, Any] = {
        "bundle": ui_bundle,
        "prefab_path": ui_prefab,
        "found": False,
        "canvas_scaler": None,
        "canvas": None,
        "spine_root": None,
        "point_root": None,
        "error": None,
    }
    try:
        env = store.get(ui_bundle)
    except Exception as exc:
        out["error"] = f"cannot read {ui_bundle}: {type(exc).__name__}: {exc}"
        if warnings is not None:
            warnings.append("game framing: " + out["error"])
        return out
    resolved_path, root_pid = _find_prefab_root(env, ui_prefab)
    if not root_pid:
        out["error"] = f"prefab {ui_prefab!r} not found in {ui_bundle}"
        if warnings is not None:
            warnings.append("game framing: " + out["error"])
        return out
    out["found"] = True
    out["prefab_path"] = resolved_path or ui_prefab
    out["root_pid"] = root_pid

    scaler_depth: int | None = None
    canvas_depth: int | None = None
    visited: set[int] = set()
    max_depth = 12

    def visit(go_pid: int, parts: tuple[str, ...], depth: int) -> None:
        nonlocal scaler_depth, canvas_depth
        if go_pid in visited or depth > max_depth:
            return
        visited.add(go_pid)
        go = env.obj(go_pid)
        if go is None:
            return
        go_tt = read_typetree(go)
        name = str(go_tt.get("m_Name") or "")
        cur_parts = parts + (name,)
        cur_path = "/".join(cur_parts)
        rt_tt: dict[str, Any] | None = None
        for ctype, ctt, _cpid in _go_components(env, go_tt):
            if ctype in ("Transform", "RectTransform"):
                rt_tt = ctt
                continue
            if ctype == "Canvas" or (ctype == "MonoBehaviour" and "m_RenderMode" in ctt):
                if out["canvas"] is None and (canvas_depth is None or depth < canvas_depth):
                    canvas_depth = depth
                    out["canvas"] = {
                        "node_path": cur_path,
                        "node_name": name,
                        "render_mode": int(ctt.get("m_RenderMode", 0) or 0),
                        "plane_distance": _num(ctt.get("m_PlaneDistance"), 0.0),
                        "camera_bound": bool(
                            int((ctt.get("m_Camera") or {}).get("m_PathID", 0) or 0)
                        ),
                        "enabled": bool(ctt.get("m_Enabled", 1)),
                        "sorting_order": int(ctt.get("m_SortingOrder", 0) or 0),
                    }
            if _is_canvas_scaler_component(ctype, "", ctt):
                if scaler_depth is None or depth < scaler_depth:
                    scaler_depth = depth
                    parsed = parse_canvas_scaler(ctt)
                    parsed.update(
                        {
                            "node_path": cur_path,
                            "node_name": name,
                            "depth": depth,
                        }
                    )
                    out["canvas_scaler"] = parsed
        if rt_tt is not None:
            fields = _transform_fields(rt_tt)
            if out["spine_root"] is None and _path_suffix_match(
                list(cur_parts), sources["spine_root_node_path"]
            ):
                out["spine_root"] = {"node_path": cur_path, "node_name": name, **fields}
            if out["point_root"] is None and _path_suffix_match(
                list(cur_parts), sources["point_root_node_path"]
            ):
                out["point_root"] = {"node_path": cur_path, "node_name": name, **fields}
            if depth < max_depth:
                for child in rt_tt.get("m_Children") or []:
                    if not isinstance(child, dict):
                        continue
                    if int(child.get("m_FileID", 0) or 0) != 0:
                        continue
                    cpid = int(child.get("m_PathID", 0) or 0)
                    if not cpid:
                        continue
                    cobj = env.obj(cpid)
                    if cobj is None:
                        continue
                    ctt = read_typetree(cobj)
                    gptr = ctt.get("m_GameObject") or {}
                    if int(gptr.get("m_FileID", 0) or 0) != 0:
                        continue
                    child_go = int(gptr.get("m_PathID", 0) or 0)
                    if child_go:
                        visit(child_go, cur_parts, depth + 1)

    try:
        visit(int(root_pid), (), 0)
    except Exception as exc:
        out["error"] = f"failed walking {ui_prefab}: {type(exc).__name__}: {exc}"
        if warnings is not None:
            warnings.append("game framing: " + out["error"])
    if out["canvas_scaler"] is None and warnings is not None:
        warnings.append(
            f"game framing: no CanvasScaler found in {ui_prefab} ({ui_bundle})"
        )
    if out["spine_root"] is None and warnings is not None:
        warnings.append(
            f"game framing: {sources['spine_root_node_path']} not found in {ui_prefab}"
        )
    return out


# ---------------------------------------------------------------------------
# MainCity scene (camera + world-space Canvas), scanning every SerializedFile
# ---------------------------------------------------------------------------


def _serialized_entries(env: Any) -> list[dict[str, Any]]:
    iter_fn = getattr(env, "iter_serialized_files", None)
    if callable(iter_fn):
        try:
            entries = iter_fn()
            if isinstance(entries, list):
                return entries
        except Exception:
            pass
    entries = getattr(env, "sf_entries", None)
    if isinstance(entries, list) and entries:
        return entries
    sf = getattr(env, "sf", None)
    objects = getattr(env, "objects", None)
    if isinstance(objects, dict) and objects:
        return [
            {
                "name": getattr(env, "name", "") or "default",
                "cab": getattr(env, "name", "") or "default",
                "sf": sf,
                "objects": objects,
            }
        ]
    return []


def _scan_scene_objects(objects: dict[Any, Any]) -> dict[str, Any]:
    go_names: dict[int, str] = {}
    transforms_by_pid: dict[int, dict[str, Any]] = {}
    transform_by_go: dict[int, dict[str, Any]] = {}
    comps_by_go: dict[int, list[tuple[str, dict[str, Any], int]]] = {}

    for raw_pid, obj in (objects or {}).items():
        try:
            pid = int(raw_pid)
        except (TypeError, ValueError):
            continue
        try:
            tn = str(obj.type.name)
        except Exception:
            continue
        if tn == "GameObject":
            tt = read_typetree(obj)
            go_names[pid] = str(tt.get("m_Name") or "")
    for raw_pid, obj in (objects or {}).items():
        try:
            pid = int(raw_pid)
        except (TypeError, ValueError):
            continue
        try:
            tn = str(obj.type.name)
        except Exception:
            continue
        if tn not in ("Transform", "RectTransform", "Camera", "Canvas"):
            continue
        tt = read_typetree(obj)
        gptr = tt.get("m_GameObject") or {}
        if int(gptr.get("m_FileID", 0) or 0) != 0:
            continue
        go_pid = int(gptr.get("m_PathID", 0) or 0)
        comps_by_go.setdefault(go_pid, []).append((tn, tt, pid))
        if tn in ("Transform", "RectTransform"):
            entry = {
                "pid": pid,
                "go_pid": go_pid,
                "tt": tt,
                "is_rect": tn == "RectTransform",
            }
            transforms_by_pid[pid] = entry
            if go_pid:
                transform_by_go[go_pid] = entry
    return {
        "go_names": go_names,
        "transforms_by_pid": transforms_by_pid,
        "transform_by_go": transform_by_go,
        "comps_by_go": comps_by_go,
    }


def _node_path(
    scan: dict[str, Any], go_pid: int, transform: dict[str, Any] | None
) -> str:
    parts: list[str] = []
    seen: set[int] = set()
    cur = transform
    while cur:
        pid = int(cur.get("pid", 0) or 0)
        if pid in seen:
            break
        seen.add(pid)
        g = int(cur.get("go_pid", 0) or 0)
        parts.append(scan["go_names"].get(g, ""))
        father = int((cur["tt"].get("m_Father") or {}).get("m_PathID", 0) or 0)
        cur = scan["transforms_by_pid"].get(father) if father else None
    if parts:
        return "/".join(reversed(parts))
    return scan["go_names"].get(go_pid, "")


# ---------------------------------------------------------------------------
# Startup scene in the APK (assets/bin/Data/data.unity3d -> level0 UICamera)
# ---------------------------------------------------------------------------


def _load_apk_serialized_objects(apk_path: Path) -> dict[str, dict[int, Any]]:
    """Read ``data.unity3d`` from the APK (read-only) and group by SerializedFile.

    Injectable so tests can supply a synthetic ``level0`` fixture without a
    real APK.  The APK's ``data.unity3d`` is stored uncompressed; we read only
    that one member and never extract anything to disk.
    """
    import io
    import zipfile

    import UnityPy  # type: ignore

    with zipfile.ZipFile(apk_path) as zf:
        try:
            raw = zf.read(APK_DATA_MEMBER)
        except KeyError as exc:
            raise ValueError(f"{APK_DATA_MEMBER} not found in {apk_path.name}") from exc
    env = UnityPy.load(io.BytesIO(raw))
    out: dict[str, dict[int, Any]] = {}
    for obj in getattr(env, "objects", None) or []:
        assets_file = getattr(obj, "assets_file", None)
        name = str(getattr(assets_file, "name", "") or "")
        try:
            pid = int(getattr(obj, "path_id", 0) or 0)
        except (TypeError, ValueError):
            continue
        if not pid:
            continue
        out.setdefault(name, {}).setdefault(pid, obj)
    return out


def _culling_mask_value(value: Any) -> int | None:
    if isinstance(value, dict):
        bits = value.get("m_Bits")
        if bits is None:
            bits = value.get("bits")
        try:
            return int(bits) if bits is not None else None
        except (TypeError, ValueError):
            return None
    try:
        if isinstance(value, bool) or value is None:
            return None
        return int(value)
    except (TypeError, ValueError):
        return None


def read_ui_camera_layout(
    apk_path: Path | str | None,
    warnings: list[str] | None = None,
) -> dict[str, Any]:
    """Read ``level0/UICamera`` Camera from ``base.apk`` (read-only).

    The UI forms of the game are instantiated under a Canvas with
    ``renderMode=1 (ScreenSpaceCamera)`` and ``worldCamera = UICamera`` from
    the startup scene ``level0`` (UnityPy exposes it as a SerializedFile in
    ``assets/bin/Data/data.unity3d``).  Missing APK / scene / camera never
    raises: ``available: False`` + ``error`` let the derivation use the
    documented built-in fallback.
    """
    out: dict[str, Any] = {
        "available": False,
        "apk": str(apk_path) if apk_path else None,
        "apk_member": APK_DATA_MEMBER,
        "startup_scene": DEFAULT_STARTUP_SCENE,
        "game_object": DEFAULT_UI_CAMERA_NAME,
        "serialized_file": None,
        "serialized_files": [],
        "name": None,
        "node_path": None,
        "enabled": None,
        "orthographic": None,
        "orthographic_size": None,
        "near_clip": None,
        "far_clip": None,
        "field_of_view": None,
        "culling_mask": None,
        "depth": None,
        "local_position": None,
        "local_scale": None,
        "local_rotation": None,
        "error": None,
    }

    def fail(message: str) -> dict[str, Any]:
        out["error"] = message
        if warnings is not None:
            warnings.append("game framing: " + message)
        return out

    if apk_path is None:
        return fail(
            "UI camera APK unavailable: base.apk not found (candidates "
            + ", ".join(DEFAULT_APK_CANDIDATES)
            + " under resource root)"
        )
    path = Path(apk_path)
    if not path.is_file():
        return fail(f"UI camera APK unavailable: {path.name} not found ({path})")
    try:
        objects_by_file = _load_apk_serialized_objects(path)
    except Exception as exc:
        return fail(
            f"cannot read {APK_DATA_MEMBER} from {path.name}: "
            f"{type(exc).__name__}: {exc}"
        )
    out["serialized_files"] = sorted(objects_by_file)
    sf_name = None
    objects = None
    want_scene = DEFAULT_STARTUP_SCENE
    for name, objs in objects_by_file.items():
        if name == want_scene:
            sf_name, objects = name, objs
            break
    if objects is None:
        for name, objs in objects_by_file.items():
            if name.casefold() == want_scene.casefold():
                sf_name, objects = name, objs
                break
    if objects is None:
        return fail(
            f"startup scene {want_scene!r} not found in {APK_DATA_MEMBER} of "
            f"{path.name} (serialized files: {', '.join(out['serialized_files']) or 'none'})"
        )
    out["serialized_file"] = sf_name
    scan = _scan_scene_objects(objects)
    want_name = DEFAULT_UI_CAMERA_NAME
    go_pid = None
    for pid, name in scan["go_names"].items():
        if str(name or "").strip().casefold() == want_name.casefold():
            go_pid = pid
            break
    if go_pid is None:
        return fail(
            f"GameObject {want_name!r} not found in startup scene {sf_name!r} "
            f"of {path.name}"
        )
    transform = scan["transform_by_go"].get(go_pid)
    node_path = _node_path(scan, go_pid, transform)
    camera_comp = None
    for ctype, ctt, _cpid in scan["comps_by_go"].get(go_pid, []):
        if ctype == "Camera":
            camera_comp = ctt
            break
    if camera_comp is None:
        return fail(
            f"GameObject {want_name!r} in startup scene {sf_name!r} has no Camera component"
        )
    fields = _transform_fields(transform["tt"]) if transform else {}
    out.update(
        {
            "available": True,
            "name": str(scan["go_names"].get(go_pid) or want_name),
            "node_path": node_path,
            "enabled": bool(camera_comp.get("m_Enabled", 1)),
            "orthographic": bool(camera_comp.get("orthographic", False)),
            "orthographic_size": _num(camera_comp.get("orthographic size"), None),
            "near_clip": _num(camera_comp.get("near clip plane"), None),
            "far_clip": _num(camera_comp.get("far clip plane"), None),
            "field_of_view": _num(camera_comp.get("field of view"), None),
            "culling_mask": _culling_mask_value(camera_comp.get("m_CullingMask")),
            "depth": _num(camera_comp.get("m_Depth"), None),
            **fields,
        }
    )
    return out


def read_scene_layout(
    store: Any,
    sources: dict[str, str],
    warnings: list[str] | None = None,
) -> dict[str, Any]:
    """Read camera + WorldSpace Canvas from ``01_scenes/maincity.ab``.

    Every ``SerializedFile`` in the bundle is scanned: ``maincity.ab`` loads
    the small ``BuildPlayer-MainCity.sharedAssets`` first, while the camera
    and Canvas live in the second file.  Previously ``BundleEnv`` only kept
    the first SerializedFile, which made the scene camera invisible.
    """
    scene_bundle = sources["scene_bundle"]
    out: dict[str, Any] = {
        "bundle": scene_bundle,
        "serialized_files": [],
        "available": False,
        "camera": None,
        "world_canvas": None,
        "error": None,
    }
    try:
        env = store.get(scene_bundle)
    except Exception as exc:
        out["error"] = f"cannot read {scene_bundle}: {type(exc).__name__}: {exc}"
        if warnings is not None:
            warnings.append("game framing: " + out["error"])
        return out
    entries = _serialized_entries(env)
    cameras: list[dict[str, Any]] = []
    canvases: list[dict[str, Any]] = []
    for entry in entries:
        if not isinstance(entry, dict):
            continue
        sf_name = str(entry.get("name") or entry.get("cab") or "")
        out["serialized_files"].append(sf_name)
        objects = entry.get("objects")
        if not isinstance(objects, dict) or not objects:
            sf = entry.get("sf")
            objects = getattr(sf, "objects", None) if sf is not None else None
        if not isinstance(objects, dict) or not objects:
            continue
        scan = _scan_scene_objects(objects)
        for go_pid, comps in scan["comps_by_go"].items():
            go_name = scan["go_names"].get(go_pid, "")
            transform = scan["transform_by_go"].get(go_pid)
            path = _node_path(scan, go_pid, transform)
            fields = _transform_fields(transform["tt"]) if transform else {}
            for ctype, ctt, cpid in comps:
                if ctype == "Camera":
                    cameras.append(
                        {
                            "name": go_name,
                            "node_path": path,
                            "serialized_file": sf_name,
                            "bundle": scene_bundle,
                            "enabled": bool(ctt.get("m_Enabled", 1)),
                            "orthographic": bool(ctt.get("orthographic", False)),
                            "orthographic_size": _num(ctt.get("orthographic size"), 0.0),
                            "near_clip": _num(ctt.get("near clip plane"), 0.0),
                            "far_clip": _num(ctt.get("far clip plane"), 0.0),
                            "field_of_view": _num(ctt.get("field of view"), 0.0),
                            **fields,
                        }
                    )
                elif ctype == "Canvas":
                    canvases.append(
                        {
                            "name": go_name,
                            "node_path": path,
                            "serialized_file": sf_name,
                            "bundle": scene_bundle,
                            "render_mode": int(ctt.get("m_RenderMode", 0) or 0),
                            "plane_distance": _num(ctt.get("m_PlaneDistance"), 0.0),
                            "enabled": bool(ctt.get("m_Enabled", 1)),
                            "sorting_order": int(ctt.get("m_SortingOrder", 0) or 0),
                            **fields,
                        }
                    )
    if not out["serialized_files"]:
        out["error"] = f"no SerializedFile objects in {scene_bundle}"
    want_camera = str(sources.get("scene_camera") or "Main Camera")
    cam_hits = [
        c for c in cameras if c["name"].strip().casefold() == want_camera.strip().casefold()
    ]
    if not cam_hits:
        cam_hits = [c for c in cameras if c["name"].strip() == want_camera.strip()]
    if cam_hits:
        cam_hits.sort(key=lambda c: 0 if c.get("enabled") else 1)
        out["camera"] = cam_hits[0]
    elif cameras:
        cameras.sort(key=lambda c: 0 if c.get("enabled") else 1)
        out["camera"] = cameras[0]
        if warnings is not None:
            warnings.append(
                f"game framing: scene camera {want_camera!r} not found; using {cameras[0]['name']!r}"
            )
    else:
        if warnings is not None:
            warnings.append(
                f"game framing: no Camera component found in {scene_bundle} "
                f"(scanned serialized files: {', '.join(out['serialized_files'])})"
            )

    want_canvas = str(sources.get("world_canvas") or "Weather")
    canvas_hits = [
        c
        for c in canvases
        if c["name"].strip().casefold() == want_canvas.strip().casefold()
    ]
    if not canvas_hits:
        canvas_hits = [c for c in canvases if c["render_mode"] == 2]
    if not canvas_hits and canvases:
        canvas_hits = canvases[:1]
    if canvas_hits:
        out["world_canvas"] = canvas_hits[0]
    elif warnings is not None:
        warnings.append(f"game framing: world-space Canvas {want_canvas!r} not found in {scene_bundle}")

    out["available"] = out["camera"] is not None
    if not out["available"] and not out["error"]:
        out["error"] = f"MainCity camera {want_camera!r} not found in {scene_bundle}"
    return out


# ---------------------------------------------------------------------------
# Derivation + baseline assembly
# ---------------------------------------------------------------------------


def _scale_magnitude(local_scale: Any) -> float | None:
    if not isinstance(local_scale, dict):
        return None
    for key in ("x", "y"):
        value = _num(local_scale.get(key), None)
        if value is not None and abs(value) > 1e-12:
            return abs(value)
    return None


def derive_world_unit_scale(
    ui_layout: dict[str, Any] | None,
    scene_layout: dict[str, Any] | None = None,
    warnings: list[str] | None = None,
    *,
    ui_camera: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Derive the UI form ``world_units_per_prefab_unit`` from UI camera + CanvasScaler.

    UI form path (what the wallpaper replicates)::

        design_px_per_world_unit    = reference_resolution.y / (2 * ui_camera.orthographic_size)
        world_units_per_prefab_unit = 2 * ui_camera.orthographic_size / reference_resolution.y

    With the game's ``level0/UICamera`` (orthographic size 10) and
    ``mainui.prefab`` CanvasScaler (reference height 750) this is
    ``37.5`` design px / ``0.0266667`` world units per prefab unit.  The
    precondition is that ``UICamera`` is orthographic and the UI form Canvas
    is ``renderMode=1`` (ScreenSpaceCamera).

    ``scene_layout`` (MainCity ``Main Camera`` ortho 37.5 + ``Weather``) is
    kept as metadata only (``scene_world_*`` = 0.1 / 10; scene world layer
    only).  ``SpineRoot`` / ``Point_Root`` local scales are metadata too and
    no longer participate in the self-check.  When the APK / camera / UI form
    is unavailable, the documented built-in fallback
    ``UI_CAMERA_ORTHOGRAPHIC_SIZE_FALLBACK`` (10.0) is used with provenance
    ``builtin_fallback`` + warning; new derivations never return 30.
    """
    out: dict[str, Any] = {
        "source": "builtin_fallback",
        "formula": "reference_resolution.y/(2*ui_camera.orthographic_size)",
        "ui_design_px_per_world_unit": None,
        "world_units_per_prefab_unit": None,
        "worldUnitsPerPrefabUnit": None,
        "design_px_per_world_unit": None,
        "designPxPerWorldUnit": None,
        "scene_world_units_per_prefab_unit": None,
        "scene_world_design_px_per_world_unit": None,
        "ui_camera_orthographic_size": None,
        "ui_camera_source": "builtin_fallback",
        "builtin_ui_camera_orthographic_size": UI_CAMERA_ORTHOGRAPHIC_SIZE_FALLBACK,
        "legacy_design_px_per_world_unit": LEGACY_DESIGN_PX_PER_WORLD_UNIT,
        "self_check": None,
    }
    ui = ui_layout if isinstance(ui_layout, dict) else {}
    scaler = ui.get("canvas_scaler") if isinstance(ui.get("canvas_scaler"), dict) else {}
    ref = (
        scaler.get("reference_resolution")
        if isinstance(scaler.get("reference_resolution"), dict)
        else {}
    )
    ref_y_raw = _num(ref.get("y"), None)
    ref_ok = ref_y_raw is not None and ref_y_raw > 0
    canvas = ui.get("canvas") if isinstance(ui.get("canvas"), dict) else {}
    render_mode: int | None = None
    if "render_mode" in canvas:
        try:
            render_mode = int(canvas.get("render_mode"))
        except (TypeError, ValueError):
            render_mode = None
    plane_distance = _num(canvas.get("plane_distance"), None)
    form_screen_space = render_mode == 1

    cam = ui_camera if isinstance(ui_camera, dict) else {}
    cam_available = bool(cam.get("available", True)) if cam else False
    cam_ortho = cam.get("orthographic") is True
    cam_size = _num(cam.get("orthographic_size"), None)
    cam_valid = bool(
        cam_available and cam_ortho and cam_size is not None and cam_size > 0
    )

    fallback_reasons: list[str] = []
    if not cam_valid:
        if not cam:
            fallback_reasons.append("UI camera unavailable from APK level0")
        elif not cam_available:
            err = cam.get("error")
            fallback_reasons.append(
                "UI camera unavailable from APK level0"
                + (f" ({err})" if err else "")
            )
        elif not cam_ortho:
            fallback_reasons.append(
                f"UI camera {cam.get('name') or DEFAULT_UI_CAMERA_NAME!r} is not orthographic"
            )
        else:
            fallback_reasons.append(
                f"UI camera {cam.get('name') or DEFAULT_UI_CAMERA_NAME!r} has invalid orthographic_size"
            )
    if not form_screen_space:
        fallback_reasons.append(
            f"UI form Canvas renderMode={render_mode} (expected 1 ScreenSpaceCamera)"
        )
    if not ref_ok:
        fallback_reasons.append("CanvasScaler reference resolution unavailable")

    if not fallback_reasons:
        ortho_size = float(cam_size)  # type: ignore[arg-type]
        ref_used = float(ref_y_raw)  # type: ignore[arg-type]
        source = "derived_from_ui_camera"
        ui_camera_source = "apk"
    else:
        ortho_size = float(UI_CAMERA_ORTHOGRAPHIC_SIZE_FALLBACK)
        ref_used = (
            float(ref_y_raw)
            if ref_ok
            else float(UI_CANVAS_REFERENCE_HEIGHT_FALLBACK)
        )
        source = "builtin_fallback"
        ui_camera_source = "builtin_fallback"
        if warnings is not None:
            warnings.append(
                "game framing: "
                + "; ".join(fallback_reasons)
                + f"; using builtin fallback orthographic_size={UI_CAMERA_ORTHOGRAPHIC_SIZE_FALLBACK:g} "
                + "(measured 2026-12-27 from base.apk level0 UICamera) -> "
                + f"design_px_per_world_unit={ref_used / (2.0 * ortho_size):g}"
            )

    world_units = 2.0 * ortho_size / ref_used
    design_px = ref_used / (2.0 * ortho_size)

    # Scene world path metadata only: Main Camera ortho 37.5 + Weather canvas.
    scene = scene_layout if isinstance(scene_layout, dict) else {}
    scene_cam = scene.get("camera") if isinstance(scene.get("camera"), dict) else {}
    scene_ortho = scene_cam.get("orthographic") is True
    scene_ortho_size = _num(scene_cam.get("orthographic_size"), None)
    scene_wu: float | None = None
    scene_dpx: float | None = None
    if scene_ortho and scene_ortho_size is not None and scene_ortho_size > 0:
        candidate = 2.0 * scene_ortho_size / ref_used
        if candidate > 0 and math.isfinite(candidate):
            scene_wu = candidate
            scene_dpx = 1.0 / candidate

    tol = 1e-3
    render_ok = render_mode == 1
    plane_ok = plane_distance is not None and abs(plane_distance - 100.0) <= tol
    canvas_scale = 2.0 * ortho_size / ref_used
    scale_ok = abs(canvas_scale - world_units) <= tol * max(abs(world_units), 1e-9)
    consistent = bool(render_ok and plane_ok and scale_ok)
    if not consistent and warnings is not None:
        warnings.append(
            "game framing: UI form self-check mismatch: "
            f"render_mode={render_mode} (want 1), plane_distance={plane_distance} (want 100), "
            f"canvas_scale={canvas_scale:g} vs world_units_per_prefab_unit={world_units:g}"
        )

    spine_root = ui.get("spine_root") if isinstance(ui.get("spine_root"), dict) else None
    point_root = ui.get("point_root") if isinstance(ui.get("point_root"), dict) else None
    spine_scale = _scale_magnitude(
        (spine_root or {}).get("local_scale") if isinstance(spine_root, dict) else None
    )
    point_scale = _scale_magnitude(
        (point_root or {}).get("local_scale") if isinstance(point_root, dict) else None
    )
    world_canvas = scene.get("world_canvas") if isinstance(scene.get("world_canvas"), dict) else None
    scene_canvas_height: float | None = None
    if isinstance(world_canvas, dict):
        wc_scale = _scale_magnitude(world_canvas.get("local_scale"))
        wc_size = (
            world_canvas.get("size_delta")
            if isinstance(world_canvas.get("size_delta"), dict)
            else {}
        )
        wc_h = _num(wc_size.get("y"), None)
        if wc_scale is not None and wc_h is not None:
            scene_canvas_height = abs(wc_scale * wc_h)
    scene_camera_height = (
        2.0 * scene_ortho_size
        if scene_ortho and scene_ortho_size is not None and scene_ortho_size > 0
        else None
    )
    scene_canvas_matches: bool | None = None
    if scene_canvas_height is not None and scene_camera_height is not None:
        scene_canvas_matches = abs(scene_canvas_height - scene_camera_height) <= tol * max(
            abs(scene_camera_height), 1e-9
        )

    check = {
        "consistent": consistent,
        "tolerance": tol,
        # Only the UI form checks below participate in `consistent`.
        "ui_form_canvas_node_path": canvas.get("node_path"),
        "ui_form_canvas_render_mode": render_mode,
        "ui_form_canvas_render_mode_ok": render_ok,
        "ui_form_canvas_plane_distance": plane_distance,
        "ui_form_canvas_plane_distance_ok": plane_ok,
        "ui_camera_orthographic": cam_ortho if cam else None,
        "ui_camera_orthographic_size": cam_size,
        "ui_camera_source": ui_camera_source,
        "reference_resolution_y": float(ref_y_raw) if ref_ok else None,
        "canvas_scale": canvas_scale,
        "canvas_scale_matches_world_units": scale_ok,
        # Metadata only (never affects `consistent`).  SpineRoot / Point_Root
        # local scales are runtime-overwritten and not unit evidence.
        "spine_root_node_path": spine_root.get("node_path")
        if isinstance(spine_root, dict)
        else None,
        "spine_root_local_scale": spine_scale,
        "point_root_node_path": point_root.get("node_path")
        if isinstance(point_root, dict)
        else None,
        "point_root_local_scale": point_scale,
        "scene_camera_name": scene_cam.get("name"),
        "scene_camera_orthographic_size": scene_ortho_size,
        "scene_world_units_per_prefab_unit": scene_wu,
        "scene_world_design_px_per_world_unit": scene_dpx,
        "camera_view_height_world": scene_camera_height,
        "world_canvas_height_world": scene_canvas_height,
        "world_canvas_matches_camera_height": scene_canvas_matches,
    }
    out.update(
        {
            "source": source,
            "ui_design_px_per_world_unit": design_px,
            "world_units_per_prefab_unit": world_units,
            "worldUnitsPerPrefabUnit": world_units,
            "design_px_per_world_unit": design_px,
            "designPxPerWorldUnit": design_px,
            "scene_world_units_per_prefab_unit": scene_wu,
            "scene_world_design_px_per_world_unit": scene_dpx,
            "ui_camera_orthographic_size": ortho_size,
            "ui_camera_source": ui_camera_source,
            "ui_form_reference_resolution_y": float(ref_y_raw) if ref_ok else None,
            "self_check": check,
        }
    )
    return out


def _file_fingerprint(path: Path) -> dict[str, int] | None:
    try:
        st = path.stat()
        return {"size": int(st.st_size), "mtime_ns": int(st.st_mtime_ns)}
    except OSError:
        return None


def _source_fingerprints(store: Any, sources: dict[str, str]) -> dict[str, dict[str, int]]:
    root = getattr(store, "root", None)
    if root is None:
        return {}
    out: dict[str, dict[str, int]] = {}
    for key in ("ui_bundle", "scene_bundle"):
        rel = str(sources.get(key) or "").replace("\\", "/")
        if not rel:
            continue
        fp = _file_fingerprint(Path(root) / rel)
        if fp is not None:
            out[rel] = fp
    return out


def _apk_cache_entry(apk_path: Path | None) -> dict[str, Any]:
    return {
        "path": str(apk_path) if apk_path else None,
        "fingerprint": _file_fingerprint(apk_path) if apk_path else None,
    }


def _cache_load(
    cache_path: Path,
    sources: dict[str, str],
    store: Any,
    apk_path: Path | None = None,
) -> dict[str, Any] | None:
    if not cache_path.is_file():
        return None
    try:
        data = json.loads(cache_path.read_text(encoding="utf-8"))
    except Exception:
        return None
    if not isinstance(data, dict) or data.get("schema") != GAME_FRAMING_CACHE_SCHEMA:
        return None
    if data.get("sources") != sources:
        return None
    fps = data.get("fingerprints")
    baseline = data.get("baseline")
    if not isinstance(fps, dict) or not fps or not isinstance(baseline, dict):
        return None
    if data.get("apk") != _apk_cache_entry(apk_path):
        return None
    root = getattr(store, "root", None)
    if root is None:
        return None
    for rel, fp in fps.items():
        cur = _file_fingerprint(Path(root) / str(rel))
        if cur is None or cur != fp:
            return None
    record = getattr(store, "record_touch", None)
    if callable(record):
        for rel in fps:
            record(rel)
    return baseline


def _cache_store(
    cache_path: Path,
    sources: dict[str, str],
    store: Any,
    baseline: dict[str, Any],
    apk_path: Path | None = None,
) -> None:
    fps = _source_fingerprints(store, sources)
    if not fps:
        return
    try:
        cache_path.parent.mkdir(parents=True, exist_ok=True)
        tmp = cache_path.with_name(
            f"{cache_path.name}.{os.getpid()}.tmp"
        )
        tmp.write_text(
            json.dumps(
                {
                    "schema": GAME_FRAMING_CACHE_SCHEMA,
                    "sources": sources,
                    "fingerprints": fps,
                    "apk": _apk_cache_entry(apk_path),
                    "baseline": baseline,
                },
                ensure_ascii=False,
                indent=1,
            ),
            encoding="utf-8",
        )
        os.replace(tmp, cache_path)
    except Exception:
        try:
            tmp.unlink()
        except Exception:
            pass


def read_game_baseline(
    store: Any,
    *,
    sources: dict[str, str] | None = None,
    profile: dict[str, Any] | None = None,
    env: dict[str, str] | None = None,
    overrides: dict[str, Any] | None = None,
    cache_path: Path | str | None = None,
    warnings: list[str] | None = None,
) -> dict[str, Any]:
    """Read UI canvas + UI camera (+ MainCity metadata) and return the baseline.

    Missing sources / malformed data never raise.  Without the APK or the UI
    form CanvasScaler the unit factor still falls back to the documented
    built-in UI camera constant (37.5 design px / world unit, provenance
    ``builtin_fallback``) with a warning; ``available`` only describes whether
    ``mainui.prefab`` CanvasScaler was readable.  Old ``scene.json`` files
    with no baseline keep the legacy 30 only in ``_game_framing_metadata`` /
    the projector (backward compatibility).  The optional ``cache_path``
    avoids re-loading ``ui.ab`` / ``data.unity3d``; the cache is validated
    against each bundle's and the APK's size + mtime_ns.
    """
    merged_overrides: dict[str, Any] = dict(overrides or {})
    if isinstance(sources, dict):
        merged_overrides.update(sources)
    src = resolve_sources(profile=profile, overrides=merged_overrides, env=env)
    root = getattr(store, "root", None)
    apk_path = resolve_apk_path(src, root)
    cache_file = Path(cache_path) if cache_path else None
    if cache_file is not None:
        cached = _cache_load(cache_file, src, store, apk_path)
        if cached is not None:
            if warnings is not None:
                for w in cached.get("warnings") or []:
                    if w not in warnings:
                        warnings.append(w)
            return json.loads(json.dumps(cached))

    local_warnings: list[str] = []
    ui_layout = read_ui_canvas_layout(store, src, local_warnings)
    ui_camera = read_ui_camera_layout(apk_path, local_warnings)
    scene_layout = read_scene_layout(store, src, local_warnings)
    unit_scale = derive_world_unit_scale(
        ui_layout, scene_layout, local_warnings, ui_camera=ui_camera
    )

    ui_ok = bool(ui_layout.get("canvas_scaler"))
    scene_ok = bool(scene_layout.get("available"))
    available = bool(ui_ok)
    reason: str | None = None
    if not available:
        reasons: list[str] = []
        if not ui_ok:
            reasons.append(ui_layout.get("error") or "mainui CanvasScaler unavailable")
        if not scene_ok:
            reasons.append(scene_layout.get("error") or "maincity scene camera unavailable")
        reason = "; ".join(reasons)

    if available:
        scaler = ui_layout.get("canvas_scaler") or {}
        if isinstance(scaler, dict):
            scaler = dict(scaler)
            scaler["bundle"] = src["ui_bundle"]
            scaler["prefab_path"] = ui_layout.get("prefab_path")
        camera = scene_layout.get("camera")
        if isinstance(camera, dict):
            camera = dict(camera)
            camera["bundle"] = src["scene_bundle"]
        world_canvas = scene_layout.get("world_canvas")
        if isinstance(world_canvas, dict):
            world_canvas = dict(world_canvas)
            world_canvas["bundle"] = src["scene_bundle"]
    else:
        scaler = ui_layout.get("canvas_scaler")
        camera = scene_layout.get("camera")
        world_canvas = scene_layout.get("world_canvas")

    baseline = {
        "available": available,
        "source": "game_mainui_prefab" if available else "game_mainui_prefab_unavailable",
        "reason": reason,
        "canvas_scaler": scaler,
        "canvas": ui_layout.get("canvas"),
        "spine_root": ui_layout.get("spine_root"),
        "point_root": ui_layout.get("point_root"),
        "ui_camera": ui_camera,
        "scene_camera": camera,
        "world_canvas": world_canvas,
        "serialized_files": list(scene_layout.get("serialized_files") or []),
        "world_units_per_prefab_unit": unit_scale.get("world_units_per_prefab_unit"),
        "worldUnitsPerPrefabUnit": unit_scale.get("world_units_per_prefab_unit"),
        "design_px_per_world_unit": unit_scale.get("design_px_per_world_unit"),
        "designPxPerWorldUnit": unit_scale.get("design_px_per_world_unit"),
        "scene_world_units_per_prefab_unit": unit_scale.get(
            "scene_world_units_per_prefab_unit"
        ),
        "scene_world_design_px_per_world_unit": unit_scale.get(
            "scene_world_design_px_per_world_unit"
        ),
        "unit_scale": unit_scale,
        "sources": src,
        "warnings": list(local_warnings),
    }
    if warnings is not None:
        for w in local_warnings:
            if w not in warnings:
                warnings.append(w)
    if cache_file is not None and available:
        _cache_store(cache_file, src, store, baseline, apk_path)
    return baseline
