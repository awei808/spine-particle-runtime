import json
import unittest
from pathlib import Path
from unittest import mock

from spine_particle_decoder.particle import (
    _trail_config,
    _trail_material_fields,
    build_particle_model,
    resolve_local_scale,
    resolve_local_scale_y,
)
from spine_particle_decoder.prefab_walk import _skeleton_time_scale
from spine_particle_decoder.game_framing import derive_world_unit_scale
from spine_particle_decoder.material import _material_alphe, _is_grab_pass, describe_material
from spine_particle_decoder import material as material_mod


class ParticleTrailDecoderTest(unittest.TestCase):
    def test_trail_lifetime_is_multiplier_and_sizes_buffer(self):
        hudie = _trail_config(
            {"TrailModule": {"enabled": True, "lifetime": {"scalar": 0.1}}},
            {"mode": 0, "a": 12.0, "b": 7.0, "keysA": [], "keysB": []},
        )
        self.assertEqual(hudie["lifetime"], 0.1)
        self.assertEqual(hudie["maxPoints"], 81)
        s8 = _trail_config(
            {"TrailModule": {"enabled": True, "lifetime": {"scalar": 0.5}}},
            {"mode": 3, "a": 8.0, "b": 10.0, "keysA": [], "keysB": []},
        )
        self.assertEqual(s8["maxPoints"], 308)
        default = _trail_config({"TrailModule": {"enabled": True}})
        self.assertEqual(default["maxPoints"], 64)
        self.assertEqual(default["textureMode"], 0)

    def test_trail_material_second_slot_fields(self):
        mat = {
            "name": "trailMat",
            "main_tex": {
                "name": "FX_tuowei02",
                "scale": [0.3, 1.0],
                "offset": [0.0, 0.0],
            },
            "mask_tex": {
                "name": "FX_ZC_Mask001",
                "scale": [1.0, 1.0],
                "offset": [0.1, 0.0],
            },
            "additive": True,
            "alphe": 1.0,
            "drift_x": -0.4,
            "drift_y": 0.0,
            "uv_t_declared": True,
            "tint": None,
        }
        fields, meta_tex, meta_info = _trail_material_fields(mat, True)
        self.assertEqual(fields["textureFileName"], "FX_tuowei02.png")
        self.assertEqual(fields["maskFileName"], "FX_ZC_Mask001.png")
        self.assertEqual(fields["blend"], "add")
        self.assertEqual(fields["textureUvScale"], [0.3, 1.0])
        self.assertEqual(fields["maskUvOffset"], [0.1, 0.0])
        self.assertEqual(fields["driftX"], -0.4)
        self.assertEqual(meta_tex["trail_texture"]["name"], "FX_tuowei02")
        self.assertEqual(meta_info["trail_material_name"], "trailMat")

    def test_reference_fixture_present(self):
        fixture = (
            Path(__file__).resolve().parents[1]
            / "fixtures"
            / "unity_particle_reference_2022_3.json"
        )
        data = json.loads(fixture.read_text(encoding="utf-8"))
        self.assertIn("meta", data)
        self.assertNotIn("Lilyiro", json.dumps(data))

    def test_material_helpers(self):
        self.assertTrue(_is_grab_pass("FX_qqc/Distort"))
        self.assertFalse(_is_grab_pass("FX_qqc/UVliudong"))
        shader = {
            "name": "FX_qqc/UVliudong",
            "properties": ["_Alphe", "_Color"],
            "props": [],
        }
        self.assertEqual(_material_alphe(shader, {"_Alphe": 1.0}), 1.0)


class ParticleModelSmokeTest(unittest.TestCase):
    def test_build_particle_model_smoke(self):
        raw = {
            "node_name": "t",
            "lq": (0, 0, 0, 1),
            "wq": (0, 0, 0, 1),
            "scale": 1.0,
            "ps": {
                "lengthInSec": 1.0,
                "InitialModule": {
                    "maxNumParticles": 2,
                    "startLifetime": {"minMaxState": 0, "scalar": 2.0},
                    "startSpeed": {"minMaxState": 0, "scalar": 0.0},
                    "startSize": {"minMaxState": 0, "scalar": 1.0},
                    "startColor": {
                        "minMaxState": 0,
                        "maxColor": {"r": 1, "g": 1, "b": 1, "a": 1},
                    },
                },
                "EmissionModule": {
                    "enabled": True,
                    "rateOverTime": {"minMaxState": 0, "scalar": 0.0},
                },
                "TrailModule": {
                    "enabled": True,
                    "lifetime": {"scalar": 0.1},
                    "minVertexDistance": 0.0,
                },
            },
            "renderer": {"m_RenderMode": 0},
            "materials": [{"m_FileID": 0, "m_PathID": 1}],
        }
        mat = {
            "name": "m",
            "main_tex": {"name": "T"},
            "mask_tex": None,
            "additive": False,
            "alphe": 1.0,
            "drift_x": 0.0,
            "drift_y": 0.0,
            "uv_t_declared": False,
            "tint": None,
        }
        with mock.patch(
            "spine_particle_decoder.particle.describe_material", return_value=mat
        ):
            built = build_particle_model(
                mock.Mock(), raw, [], extended=False
            )
        self.assertIsNotNone(built)
        self.assertEqual(built["model"]["trail"]["lifetime"], 0.1)
        # 2s particle life * 0.1 * 60 = 12 -> clamped to 64
        self.assertEqual(built["model"]["trail"]["maxPoints"], 64)



class MaterialMask02Test(unittest.TestCase):
    """_mask02 second mask slot (UVliudong / UVliudong_Blended02, 2026-12-26)."""

    def _describe(self, shader_props):
        mat_obj = mock.Mock()
        mat_obj.type.name = "Material"
        mat_obj.path_id = 42
        mat_obj.peek_name.return_value = ""
        store = mock.Mock()
        tt = {
            "m_Name": "Mat",
            "m_SavedProperties": {
                "m_Floats": [["_Mask_U", -1.0], ["_Mask_V", 0.25], ["_Alphe", 1.0]],
                "m_Colors": [],
                "m_TexEnvs": [
                    [
                        "_Texture",
                        {
                            "m_Texture": {"m_PathID": 10, "m_FileID": 0},
                            "m_Scale": {"x": 0.8, "y": 1.5},
                            "m_Offset": {"x": 0.0, "y": 0.0},
                        },
                    ],
                    [
                        "_mask",
                        {
                            "m_Texture": {"m_PathID": 11, "m_FileID": 0},
                            "m_Scale": {"x": 1.0, "y": 1.0},
                            "m_Offset": {"x": 0.0, "y": 0.0},
                        },
                    ],
                    [
                        "_mask02",
                        {
                            "m_Texture": {"m_PathID": 12, "m_FileID": 0},
                            "m_Scale": {"x": 0.5, "y": 3.0},
                            "m_Offset": {"x": 0.25, "y": -0.5},
                        },
                    ],
                ],
            },
            "m_Shader": {"m_PathID": 9, "m_FileID": 0},
        }
        shader = {
            "name": "FX_qqc/UVliudong_Blended02",
            "additive": False,
            "declares_uv_t": False,
            "properties": shader_props,
            "props": [],
        }
        tex_map = {10: "FX_ZC_Noise004", 11: "FX_mask04", 12: "FX_ZC_Noise01"}

        def fake_tex(_store, _rel, _env, pptr, _cands):
            pid = int(pptr["m_PathID"])
            return {
                "name": tex_map[pid],
                "bundle": "x.ab",
                "pid": pid,
                "wrap": "repeat" if pid != 11 else "clamp",
            }

        with mock.patch.object(
            material_mod,
            "resolve_pptr",
            return_value=(mat_obj, "x.ab", object()),
        ), mock.patch.object(material_mod, "read_typetree", return_value=tt), mock.patch.object(
            material_mod, "_describe_shader", return_value=shader
        ), mock.patch.object(
            material_mod, "_describe_texture", side_effect=fake_tex
        ):
            return describe_material(
                store,
                "x.ab",
                object(),
                {"m_PathID": 42, "m_FileID": 0},
                [],
            )

    def test_mask02_extracted_when_shader_declares_it(self):
        mat = self._describe(["_Texture", "_mask", "_mask02", "_Mask_U", "_Mask_V", "_Alphe"])
        self.assertEqual(mat["mask02_tex"]["name"], "FX_ZC_Noise01")
        self.assertEqual(mat["mask02_tex"]["scale"], [0.5, 3.0])
        self.assertEqual(mat["mask02_tex"]["offset"], [0.25, -0.5])
        self.assertAlmostEqual(mat["mask02_drift_x"], -1.0)
        self.assertAlmostEqual(mat["mask02_drift_y"], 0.25)

    def test_mask02_ignored_when_shader_does_not_declare_it(self):
        mat = self._describe(["_Texture", "_mask", "_Alphe"])
        self.assertIsNone(mat["mask02_tex"])
        self.assertEqual(mat["mask02_drift_x"], 0.0)
        self.assertEqual(mat["mask02_drift_y"], 0.0)


class GameFramingUnitScaleTest(unittest.TestCase):
    def _ui(self):
        return {
            "canvas": {
                "node_path": "MainUI",
                "render_mode": 1,
                "plane_distance": 100.0,
            },
            "canvas_scaler": {
                "reference_resolution": {"x": 1334.0, "y": 750.0},
            },
            "spine_root": {
                "node_path": "MainUI/Outer/SoulSpineCell/SpineRoot",
                "local_scale": {"x": 0.1, "y": 0.1, "z": 1.0},
            },
            "point_root": {
                "node_path": "MainUI/Outer/SoulSpineCell/Point_Root",
                "local_scale": {"x": 0.1, "y": 0.1, "z": 1.0},
            },
        }

    def _scene(self):
        return {
            "camera": {"orthographic": True, "orthographic_size": 37.5},
            "world_canvas": {
                "local_scale": {"x": 0.1, "y": 0.1, "z": 1.0},
                "size_delta": {"x": 2780.0, "y": 750.0, "z": 0.0},
            },
        }

    def test_derived_design_px_per_world_unit_uses_ui_camera(self):
        ui_camera = {"available": True, "name": "UICamera", "orthographic": True, "orthographic_size": 10.0}
        warnings: list[str] = []
        unit = derive_world_unit_scale(self._ui(), self._scene(), warnings, ui_camera=ui_camera)
        self.assertEqual(unit["source"], "derived_from_ui_camera")
        self.assertEqual(unit["ui_camera_source"], "apk")
        self.assertAlmostEqual(unit["world_units_per_prefab_unit"], 2.0 * 10.0 / 750.0)
        self.assertAlmostEqual(unit["design_px_per_world_unit"], 37.5)
        self.assertAlmostEqual(unit["ui_design_px_per_world_unit"], 37.5)
        # scene world path metadata (NOT the UI unit factor)
        self.assertAlmostEqual(unit["scene_world_units_per_prefab_unit"], 0.1)
        self.assertAlmostEqual(unit["scene_world_design_px_per_world_unit"], 10.0)
        check = unit["self_check"]
        self.assertTrue(check["consistent"])
        self.assertEqual(check["ui_form_canvas_render_mode"], 1)
        self.assertTrue(check["ui_form_canvas_render_mode_ok"])
        self.assertEqual(check["ui_form_canvas_plane_distance"], 100.0)
        self.assertTrue(check["ui_form_canvas_plane_distance_ok"])
        self.assertAlmostEqual(check["canvas_scale"], 2.0 * 10.0 / 750.0)
        self.assertEqual(check["ui_camera_source"], "apk")
        # SpineRoot / Point_Root / Weather stay metadata-only: tampering with
        # them must not flip `consistent`.
        ui_bad = self._ui()
        ui_bad["spine_root"]["local_scale"] = {"x": 0.08, "y": 0.08, "z": 1.0}
        ui_bad["point_root"]["local_scale"] = {"x": 0.08, "y": 0.08, "z": 1.0}
        unit_bad = derive_world_unit_scale(ui_bad, self._scene(), [], ui_camera=ui_camera)
        self.assertTrue(unit_bad["self_check"]["consistent"])
        self.assertEqual(warnings, [])

    def test_missing_or_non_orthographic_ui_camera_uses_builtin_fallback(self):
        warnings: list[str] = []
        missing = derive_world_unit_scale(self._ui(), self._scene(), warnings, ui_camera=None)
        self.assertEqual(missing["source"], "builtin_fallback")
        self.assertEqual(missing["ui_camera_source"], "builtin_fallback")
        self.assertAlmostEqual(missing["design_px_per_world_unit"], 37.5)
        self.assertAlmostEqual(missing["world_units_per_prefab_unit"], 2.0 * 10.0 / 750.0)
        self.assertAlmostEqual(missing["ui_camera_orthographic_size"], 10.0)
        self.assertTrue(any("builtin fallback" in w for w in warnings))
        # Never the disproved legacy 30.
        self.assertNotAlmostEqual(missing["design_px_per_world_unit"], 30.0)

        warnings_bad: list[str] = []
        non_ortho = derive_world_unit_scale(
            self._ui(),
            self._scene(),
            warnings_bad,
            ui_camera={"available": True, "name": "UICamera", "orthographic": False, "orthographic_size": 10.0},
        )
        self.assertEqual(non_ortho["source"], "builtin_fallback")
        self.assertAlmostEqual(non_ortho["design_px_per_world_unit"], 37.5)
        self.assertTrue(any("not orthographic" in w for w in warnings_bad))

    def test_local_scale_uses_ui_design_px_factor(self):
        raw = {"wsx": 0.95, "local_scale": [1.0, 1.0, 1.0]}
        self.assertAlmostEqual(resolve_local_scale(raw, {"scalingMode": 1}, 37.5), 37.5)
        self.assertAlmostEqual(resolve_local_scale(raw, {"scalingMode": 1}, 10.0), 10.0)
        self.assertAlmostEqual(resolve_local_scale(raw, {"scalingMode": 1}, 30.0), 30.0)
        raw_y = {"wsx": 1.45, "local_scale": [1.45, 1.0, 1.0]}
        self.assertAlmostEqual(resolve_local_scale(raw_y, {"scalingMode": 1}, 37.5), 1.45 * 37.5)
        big = {"wsx": 59.3, "local_scale": [59.3, 59.3, 1.0]}
        # Benten_S4 cahihonghuan: 59.3 world units (full-screen overlay), no UI-px hint rewrite.
        self.assertAlmostEqual(resolve_local_scale(big, {"scalingMode": 1}, 37.5), 2223.75)
        self.assertAlmostEqual(resolve_local_scale(big, {"scalingMode": 1}, 37.5, 5.0), 2223.75)

    def test_local_gravity_keeps_two_constants_curve_and_ignores_own_scale(self):
        raw = {
            "node_name": "SubEmitter0",
            "path": "Root/SubEmitter0",
            "lq": (0, 0, 0, 1),
            "wq": (0, 0, 0, 1),
            "scale": 1.0,
            "local_scale": [2.0, 2.0, 1.0],
            "ps": {
                "scalingMode": 1,
                "lengthInSec": 1.0,
                "InitialModule": {
                    "maxNumParticles": 2,
                    "startLifetime": {"minMaxState": 0, "scalar": 2.0},
                    "startSpeed": {"minMaxState": 0, "scalar": 0.0},
                    "startSize": {"minMaxState": 0, "scalar": 1.0},
                    "startColor": {
                        "minMaxState": 0,
                        "maxColor": {"r": 1, "g": 1, "b": 1, "a": 1},
                    },
                    # Asuna_S6 SubEmitter0: TwoConstants [1, 3] (a=3, b=1).
                    "gravityModifier": {
                        "minMaxState": 3,
                        "scalar": 3.0,
                        "minScalar": 1.0,
                    },
                },
                "EmissionModule": {
                    "enabled": True,
                    "rateOverTime": {"minMaxState": 0, "scalar": 10.0},
                },
            },
            "renderer": {"m_RenderMode": 0},
            "materials": [{"m_FileID": 0, "m_PathID": 1}],
        }
        mat = {
            "name": "m",
            "main_tex": {"name": "T"},
            "mask_tex": None,
            "additive": False,
            "alphe": 1.0,
            "drift_x": 0.0,
            "drift_y": 0.0,
            "uv_t_declared": False,
            "tint": None,
        }
        with mock.patch(
            "spine_particle_decoder.particle.describe_material", return_value=mat
        ):
            built = build_particle_model(
                mock.Mock(), raw, [], extended=False, ui_canvas_inverse_scale=37.5
            )
        model = built["model"]
        self.assertAlmostEqual(model["localScale"], 2.0 * 37.5)
        # gravity is in Unity world units: own localScale (2) must NOT multiply it
        self.assertAlmostEqual(model["gravityUnitScale"], 37.5)
        self.assertAlmostEqual(model["gravityModifier"], 2.0)  # mean reference only
        curve = model["gravityModifierCurve"]
        self.assertEqual(curve["mode"], 3)
        self.assertEqual(curve["a"], 3.0)
        self.assertEqual(curve["b"], 1.0)


class LoopingAndShapeRotationTest(unittest.TestCase):
    """2026-12-28: looping truth for all particles + full m_Rotation x/y."""

    def _raw(self, *, looping=None, shape=None):
        ps = {
            "scalingMode": 0,
            "lengthInSec": 1.0,
            "InitialModule": {
                "maxNumParticles": 20,
                "startLifetime": {"minMaxState": 0, "scalar": 99999.0},
                "startSpeed": {"minMaxState": 0, "scalar": 0.0},
                "startSize": {"minMaxState": 0, "scalar": 1.0},
                "startColor": {
                    "minMaxState": 0,
                    "maxColor": {"r": 1, "g": 1, "b": 1, "a": 1},
                },
            },
            "EmissionModule": {
                "enabled": True,
                "rateOverTime": {"minMaxState": 0, "scalar": 0.0},
            },
            "ShapeModule": shape
            or {
                "enabled": True,
                "type": 4,
                "angle": 20.0,
                "radius": {"value": 242.0},
                "length": 5.0,
                "radiusThickness": 0.0,
                "arc": {"value": 360.0},
                "arcMode": 0,
                "m_Scale": {"x": 0.5, "y": 1.0, "z": 1.0},
                "m_Position": {"x": 0.0, "y": 0.0},
                "m_Rotation": {"x": 90.0, "y": 0.0, "z": 0.0},
            },
        }
        if looping is not None:
            ps["looping"] = looping
        return {
            "node_name": "p",
            "lq": (0, 0, 0, 1),
            "wq": (0, 0, 0, 1),
            "scale": 1.0,
            "local_scale": [1.0, 1.0, 1.0],
            "ps": ps,
            "renderer": {"m_RenderMode": 0},
            "materials": [{"m_FileID": 0, "m_PathID": 1}],
        }

    def _build(self, raw, **kw):
        mat = {
            "name": "m",
            "main_tex": {"name": "T"},
            "mask_tex": None,
            "additive": False,
            "alphe": 1.0,
            "drift_x": 0.0,
            "drift_y": 0.0,
            "uv_t_declared": False,
            "tint": None,
        }
        with mock.patch(
            "spine_particle_decoder.particle.describe_material", return_value=mat
        ):
            return build_particle_model(mock.Mock(), raw, [], **kw)["model"]

    def test_non_looping_emitted_and_looping_omitted(self):
        self.assertIs(self._build(self._raw(looping=False))["looping"], False)
        self.assertNotIn("looping", self._build(self._raw(looping=True)))
        self.assertNotIn("looping", self._build(self._raw()))

    def test_shape_rotation_xy_emitted_with_full_trs(self):
        for extended in (False, True):
            shape = self._build(self._raw(), extended=extended)["shape"]
            self.assertEqual(shape["rotX"], 90.0)
            self.assertNotIn("rotY", shape)
            self.assertEqual(shape["rotZ"], 0.0)
            self.assertEqual(shape["offsetX"], 0.0)
            self.assertEqual(shape["offsetY"], 0.0)
            self.assertEqual(shape["boxX"], 0.5)
            self.assertEqual(shape["boxY"], 1.0)
            self.assertEqual(shape["boxZ"], 1.0)

    def test_shape_zero_rotation_stays_omitted(self):
        shape_cfg = {
            "enabled": True,
            "type": 4,
            "angle": 20.0,
            "radius": {"value": 242.0},
            "m_Scale": {"x": 0.5, "y": 1.0, "z": 1.0},
            "m_Rotation": {"x": 0.0, "y": 0.0, "z": 0.0},
        }
        shape = self._build(self._raw(shape=shape_cfg), extended=True)["shape"]
        self.assertNotIn("rotX", shape)
        self.assertNotIn("rotY", shape)



class ParticleBatch20261229DecoderTest(unittest.TestCase):
    """randomSeed/ui_wz/noise curves/dissolve/trail mask02+raodong (2026-12-29)."""

    def _raw(self, **ps_over):
        ps = {
            "scalingMode": 0,
            "lengthInSec": 1.0,
            "InitialModule": {
                "maxNumParticles": 4,
                "startLifetime": {"minMaxState": 0, "scalar": 1.0},
                "startSpeed": {"minMaxState": 0, "scalar": 0.0},
                "startSize": {"minMaxState": 0, "scalar": 1.0},
                "startColor": {
                    "minMaxState": 0,
                    "maxColor": {"r": 1, "g": 1, "b": 1, "a": 1},
                },
            },
            "EmissionModule": {
                "enabled": True,
                "rateOverTime": {"minMaxState": 0, "scalar": 0.0},
            },
        }
        ps.update(ps_over)
        return {
            "node_name": "p",
            "ui_x": 1.0,
            "ui_y": 2.0,
            "ui_wz": 3.25,
            "lq": (0, 0, 0, 1),
            "wq": (0, 0, 0, 1),
            "scale": 1.0,
            "local_scale": [1.0, 1.0, 1.0],
            "ps": ps,
            "renderer": {"m_RenderMode": 0},
            "materials": [{"m_FileID": 0, "m_PathID": 1}],
        }

    def _mat(self, **over):
        mat = {
            "name": "m",
            "main_tex": {"name": "T"},
            "mask_tex": None,
            "additive": False,
            "alphe": 1.0,
            "drift_x": 0.0,
            "drift_y": 0.0,
            "uv_t_declared": False,
            "tint": None,
        }
        mat.update(over)
        return mat

    def _build(self, raw, mat=None, **kw):
        with mock.patch(
            "spine_particle_decoder.particle.describe_material",
            return_value=mat or self._mat(),
        ):
            return build_particle_model(mock.Mock(), raw, [], **kw)

    def test_random_seed_only_emitted_when_auto_random_seed_false(self):
        built = self._build(self._raw(autoRandomSeed=False, randomSeed=0))
        model = built["model"]
        self.assertEqual(model["randomSeed"], 0)
        self.assertIs(model["autoRandomSeed"], False)
        # autoRandomSeed true / missing => legacy config shape (no fields).
        for ps_over in (
            {"autoRandomSeed": True, "randomSeed": 123},
            {"randomSeed": 123},
        ):
            model = self._build(self._raw(**ps_over))["model"]
            self.assertNotIn("randomSeed", model)
            self.assertNotIn("autoRandomSeed", model)
        model = self._build(
            self._raw(autoRandomSeed=False, randomSeed=305419896)
        )["model"]
        self.assertEqual(model["randomSeed"], 305419896)

    def test_meta_preserves_ui_wz(self):
        built = self._build(self._raw())
        self.assertEqual(built["meta"]["ui_wz"], 3.25)
        raw = self._raw()
        raw.pop("ui_wz")
        built = self._build(raw)
        self.assertEqual(built["meta"]["ui_wz"], 0.0)

    def test_noise_strength_and_position_amount_curves_decoded(self):
        noise = {
            "enabled": True,
            "strength": {
                "minMaxState": 1,
                "scalar": 2.0,
                "minScalar": 1.0,
                "maxCurve": {
                    "m_Curve": [
                        {"time": 0.0, "value": 0.5, "inSlope": 0.0, "outSlope": 0.0},
                        {"time": 1.0, "value": 1.0, "inSlope": 0.0, "outSlope": 0.0},
                    ],
                    "m_PreInfinity": 2,
                    "m_PostInfinity": 2,
                },
            },
            "frequency": 0.5,
            "positionAmount": {
                "minMaxState": 3,
                "scalar": 3.0,
                "minScalar": 1.0,
            },
        }
        model = self._build(self._raw(NoiseModule=noise))["model"]
        nc = model["noise"]
        self.assertEqual(nc["strengthCurve"]["mode"], 1)
        self.assertEqual(nc["strengthCurve"]["a"], 2.0)
        self.assertEqual(nc["strengthCurve"]["keysA"], [[0.0, 0.5], [1.0, 1.0]])
        self.assertEqual(nc["positionAmountCurve"]["mode"], 3)
        self.assertEqual(nc["positionAmountCurve"]["a"], 3.0)
        self.assertEqual(nc["positionAmountCurve"]["b"], 1.0)
        # Constant strength / positionAmount keep old shape (no curve fields).
        const_noise = {
            "enabled": True,
            "strength": {"minMaxState": 0, "scalar": 0.4},
            "frequency": 0.5,
            "positionAmount": {"minMaxState": 0, "scalar": 1.0},
        }
        nc2 = self._build(self._raw(NoiseModule=const_noise))["model"]["noise"]
        self.assertNotIn("strengthCurve", nc2)
        self.assertNotIn("positionAmountCurve", nc2)

    def test_dissolve_material_and_model_decoded(self):
        dissolve = {
            "texture": {"name": "FX_Rongjie", "bundle": "x.ab", "pid": 9},
            "rongjie": 0.1,
            "edge_width": -0.08,
            "ruanying": 1.0,
            "alpha": 0.9,
            "main_color": [2.0, 2.0, 2.0, 1.0],
            "edge_color": [4.7, 3.6, 7.1, 0.8],
            "uv_scale": [0.5, 0.5],
            "uv_offset": [0.0, 0.0],
        }
        mat = self._mat(
            dissolve=dissolve,
            main_tex={"name": "FX_cf_hudie03"},
        )
        built = self._build(self._raw(), mat)
        model = built["model"]
        d = model["dissolve"]
        self.assertEqual(d["textureFileName"], "FX_Rongjie.png")
        self.assertAlmostEqual(d["rongjie"], 0.1)
        self.assertAlmostEqual(d["edgeWidth"], -0.08)
        self.assertAlmostEqual(d["ruanying"], 1.0)
        self.assertAlmostEqual(d["alpha"], 0.9)
        self.assertEqual(d["mainColor"], [2.0, 2.0, 2.0, 1.0])
        self.assertEqual(d["edgeColor"], [4.7, 3.6, 7.1, 0.8])
        self.assertEqual(d["rongjieUvScale"], [0.5, 0.5])
        self.assertEqual(built["meta"]["dissolve_texture"]["name"], "FX_Rongjie")
        # Absent dissolve keeps model byte-shape.
        self.assertNotIn("dissolve", self._build(self._raw())["model"])

    def test_dissolve_cfg_helper_and_legacy_ex_tint(self):
        from spine_particle_decoder.material import _dissolve_cfg

        shader = {
            "name": "FX_qqc/FX_rongjie_ruanbian",
            "properties": [
                "_Rongjie", "_Edge_width", "_Ruanying", "_Alpha",
                "_Main_color", "_Edge_color",
            ],
            "props": [],
        }
        cfg = _dissolve_cfg(
            shader,
            {"_Rongjie": 0.25, "_Edge_width": -0.1, "_Ruanying": 1.0, "_Alpha": 0.75},
            {
                "_Main_color": {"r": 2, "g": 2, "b": 2, "a": 1},
                "_Edge_color": {"r": 1, "g": 2, "b": 3, "a": 0.5},
            },
            {"_Rongjie_tietu": {"name": "noise", "scale": [0.5, 0.25], "offset": [0.1, 0.2], "wrap": "repeat"}},
        )
        self.assertIsNotNone(cfg)
        self.assertAlmostEqual(cfg["rongjie"], 0.25)
        self.assertAlmostEqual(cfg["edge_width"], -0.1)
        self.assertAlmostEqual(cfg["ruanying"], 1.0)
        self.assertAlmostEqual(cfg["alpha"], 0.75)
        self.assertEqual(cfg["uv_scale"], [0.5, 0.25])
        self.assertEqual(cfg["uv_offset"], [0.1, 0.2])
        self.assertEqual(cfg["wrap"], "repeat")
        self.assertIsNone(
            _dissolve_cfg({"name": "FX_qqc/UVliudong", "properties": []}, {}, {}, {})
        )

        # Legacy Alpha Blended Ex must keep its `_TintColor` (previously None).
        ex_shader = {
            "name": "Legacy Shaders/Particles/Alpha Blended Ex",
            "properties": ["_MainTex", "_TintColor"],
            "props": [],
        }
        tint, note = material_mod._material_tint(
            ex_shader,
            {"_TintColor": {"r": 0.6792456, "g": 0.6792456, "b": 0.6792456, "a": 0.5019608}},
            {},
        )
        self.assertIsNone(note)
        self.assertAlmostEqual(tint[0], 1.358491, places=5)
        self.assertAlmostEqual(tint[3], 1.0039216, places=5)

    def test_noise_separate_axes_constants_and_yz_curves(self):
        raw_strength = {
            "minMaxState": 0,
            "scalar": 2.0,
        }
        noise = {
            "enabled": True,
            "strength": raw_strength,
            "strengthY": {"minMaxState": 0, "scalar": 0.0},
            "strengthZ": {"minMaxState": 0, "scalar": 3.0},
            "frequency": 0.5,
            "positionAmount": {"minMaxState": 0, "scalar": 1.0},
            "separateAxes": True,
        }
        nc = self._build(self._raw(NoiseModule=noise))["model"]["noise"]
        self.assertTrue(nc["separateAxes"])
        self.assertEqual(nc["strengthY"], 0.0)
        self.assertEqual(nc["strengthZ"], 3.0)
        # Equal Y/Z constants stay omitted (runtime falls back to strength).
        same = dict(noise)
        same["strengthY"] = {"minMaxState": 0, "scalar": 2.0}
        same["strengthZ"] = {"minMaxState": 0, "scalar": 2.0}
        nc_same = self._build(self._raw(NoiseModule=same))["model"]["noise"]
        self.assertNotIn("strengthY", nc_same)
        self.assertNotIn("strengthZ", nc_same)
        # separateAxes=false ignores strengthY/Z constants and curves.
        off = dict(noise)
        off["separateAxes"] = False
        off["strengthY"] = {
            "minMaxState": 1,
            "scalar": 1.0,
            "maxCurve": {
                "m_Curve": [
                    {"time": 0.0, "value": 1.0, "inSlope": 0.0, "outSlope": 0.0},
                    {"time": 1.0, "value": 1.0, "inSlope": 0.0, "outSlope": 0.0},
                ],
                "m_PreInfinity": 2,
                "m_PostInfinity": 2,
            },
        }
        nc_off = self._build(self._raw(NoiseModule=off))["model"]["noise"]
        self.assertNotIn("separateAxes", nc_off)
        self.assertNotIn("strengthY", nc_off)
        self.assertNotIn("strengthYCurve", nc_off)
        # separateAxes=true keeps Y/Z curves even without strengthCurve.
        yz = {
            "enabled": True,
            "strength": {"minMaxState": 0, "scalar": 1.0},
            "strengthY": {
                "minMaxState": 1,
                "scalar": 1.0,
                "maxCurve": {
                    "m_Curve": [
                        {"time": 0.0, "value": 0.0, "inSlope": 0.0, "outSlope": 0.0},
                        {"time": 1.0, "value": 1.0, "inSlope": 0.0, "outSlope": 0.0},
                    ],
                    "m_PreInfinity": 2,
                    "m_PostInfinity": 2,
                },
            },
            "strengthZ": {"minMaxState": 0, "scalar": 0.5},
            "frequency": 0.5,
            "positionAmount": {"minMaxState": 0, "scalar": 1.0},
            "separateAxes": True,
        }
        nc_yz = self._build(self._raw(NoiseModule=yz))["model"]["noise"]
        self.assertEqual(nc_yz["strengthYCurve"]["mode"], 1)
        self.assertEqual(nc_yz["strengthYCurve"]["keysA"], [[0.0, 0.0], [1.0, 1.0]])
        self.assertEqual(nc_yz["strengthZ"], 0.5)

    def test_dissolve_texture_wrap_decoded(self):
        dissolve = {
            "texture": {
                "name": "FX_ZC_Noise01",
                "scale": [0.5, 0.5],
                "offset": [0.0, 0.0],
                "wrap": "repeat",
            },
            "rongjie": 0.0,
            "edge_width": -0.08,
            "ruanying": 1.0,
            "alpha": 1.0,
            "main_color": [2, 2, 2, 1],
            "edge_color": [1, 1, 1, 1],
            "uv_scale": [0.5, 0.5],
            "uv_offset": [0.0, 0.0],
            "wrap": "repeat",
        }
        mat = self._mat(dissolve=dissolve)
        raw = self._raw()
        raw["uv"] = {"wrap": "clamp"}
        built = self._build(raw, mat)
        self.assertEqual(built["model"]["dissolveWrap"], "repeat")
        # No explicit wrap override => runtime falls back to legacy uv.wrap.
        dissolve2 = dict(dissolve)
        dissolve2["wrap"] = None
        built2 = self._build(raw, self._mat(dissolve=dissolve2))
        self.assertNotIn("dissolveWrap", built2["model"])

    def test_trail_material_mask02_and_raodong_fields(self):
        mat = self._mat(
            main_tex={"name": "FX_by_trail09_a", "scale": [1.0, 1.0], "offset": [0, 0]},
            mask_tex={"name": "FX_mask", "scale": [1.0, 1.0], "offset": [0, 0]},
            mask02_tex={
                "name": "FX_noise02",
                "scale": [0.5, 3.0],
                "offset": [0.25, -0.5],
                "wrap": "repeat",
            },
            mask02_drift_x=-1.0,
            mask02_drift_y=0.25,
            raodong={
                "texture": {"name": "FX_rd", "bundle": "x.ab", "pid": 7},
                "uv_scale": [0.2, 1.3],
                "uv_offset": [0.0, 0.0],
                "drift": [0.0, -0.03],
                "strength": 0.1,
                "rotater": 0.5,
                "mask_strength": 1.0,
                "quse": 0.0,
                "power": 1.0,
                "texture_is_main": False,
            },
            additive=True,
        )
        fields, meta_tex, _meta_info = _trail_material_fields(mat, True)
        self.assertEqual(fields["mask02FileName"], "FX_noise02.png")
        self.assertEqual(fields["mask02UvScale"], [0.5, 3.0])
        self.assertEqual(fields["mask02UvOffset"], [0.25, -0.5])
        self.assertEqual(fields["mask02Wrap"], "repeat")
        self.assertAlmostEqual(fields["mask02DriftX"], -1.0)
        self.assertAlmostEqual(fields["mask02DriftY"], 0.25)
        self.assertEqual(fields["raodong"]["textureFileName"], "FX_rd.png")
        self.assertAlmostEqual(fields["raodong"]["drift"][1], -0.03)
        self.assertEqual(meta_tex["trail_mask02_texture"]["name"], "FX_noise02")
        self.assertEqual(meta_tex["trail_raodong_texture"]["name"], "FX_rd")


class ParticleP1GeometryRenderDecoderTest(unittest.TestCase):
    """P1 geometry/render decode fields (2026-12-29)."""

    def _raw(self, **ps_over):
        ps = {
            "scalingMode": 0,
            "lengthInSec": 1.0,
            "InitialModule": {
                "enabled": True,
                "maxNumParticles": 4,
                "startLifetime": {"minMaxState": 0, "scalar": 1.0},
                "startSpeed": {"minMaxState": 0, "scalar": 0.0},
                "startSize": {"minMaxState": 0, "scalar": 1.0},
                "startColor": {
                    "minMaxState": 0,
                    "maxColor": {"r": 1, "g": 1, "b": 1, "a": 1},
                },
            },
            "EmissionModule": {
                "enabled": True,
                "rateOverTime": {"minMaxState": 0, "scalar": 0.0},
            },
        }
        ps.update(ps_over)
        return {
            "node_name": "p",
            "ui_x": 0.0,
            "ui_y": 0.0,
            "ui_wz": 0.0,
            "lq": (0, 0, 0, 1),
            "wq": (0, 0, 0, 1),
            "scale": 1.0,
            "local_scale": [1.0, 1.0, 1.0],
            "ps": ps,
            "renderer": {"m_RenderMode": 0},
            "materials": [{"m_FileID": 0, "m_PathID": 1}],
        }

    def _mat(self, **over):
        mat = {
            "name": "m",
            "main_tex": {"name": "T"},
            "mask_tex": None,
            "additive": False,
            "alphe": 1.0,
            "drift_x": 0.0,
            "drift_y": 0.0,
            "uv_t_declared": False,
            "tint": None,
        }
        mat.update(over)
        return mat

    def _build(self, raw, mat=None, **kw):
        warnings = []
        with mock.patch(
            "spine_particle_decoder.particle.describe_material",
            return_value=mat or self._mat(),
        ):
            return build_particle_model(
                mock.Mock(), raw, [], warnings=warnings, **kw
            ), warnings

    def test_force_z_decoded_only_when_nonzero(self):
        force = {
            "enabled": True,
            "x": {"minMaxState": 0, "scalar": 0.0},
            "y": {"minMaxState": 0, "scalar": 0.0},
            "z": {"minMaxState": 3, "scalar": 2.0, "minScalar": 0.8},
        }
        model = self._build(self._raw(ForceModule=force))[0]["model"]
        fz = model["force"]["z"]
        self.assertEqual(fz["mode"], 3)
        self.assertAlmostEqual(fz["a"], 2.0)
        self.assertAlmostEqual(fz["b"], 0.8)
        # zero z / disabled module keep legacy key set
        zero = dict(force, z={"minMaxState": 0, "scalar": 0.0})
        self.assertNotIn(
            "z", self._build(self._raw(ForceModule=zero))[0]["model"]["force"]
        )
        disabled = dict(force, enabled=False)
        self.assertNotIn(
            "force", self._build(self._raw(ForceModule=disabled))[0]["model"]
        )

    def test_box_boxz_emitted_and_other_shapes_when_nonunit(self):
        def shape(**over):
            sh = {
                "enabled": True,
                "type": 5,
                "m_Scale": {"x": 10.0, "y": 2.0, "z": 0.5},
            }
            sh.update(over)
            return self._build(self._raw(ShapeModule=sh))[0]["model"]["shape"]

        # Box(5) always emits boxZ (runtime uses its presence for 3D volume)
        self.assertAlmostEqual(shape()["boxZ"], 0.5)
        self.assertAlmostEqual(shape(m_Scale={"x": 10.0, "y": 2.0})["boxZ"], 1.0)
        # Sphere/Cone emit boxZ only when m_Scale.z != 1; Circle is flat.
        self.assertNotIn(
            "boxZ",
            shape(type=0, m_Scale={"x": 2.0, "y": 2.0, "z": 1.0}),
        )
        self.assertAlmostEqual(
            shape(type=0, m_Scale={"x": 2.0, "y": 2.0, "z": 3.0})["boxZ"], 3.0
        )
        self.assertAlmostEqual(
            shape(type=4, m_Scale={"x": 1.0, "y": 1.0, "z": 2.5})["boxZ"], 2.5
        )
        self.assertNotIn(
            "boxZ",
            shape(type=10, m_Scale={"x": 1.0, "y": 1.0, "z": 2.5}),
        )

    def test_renderer_min_max_allow_roll_decoded(self):
        from spine_particle_decoder.particle import describe_particle_renderer

        psr = {
            "m_RenderMode": 0,
            "m_RenderAlignment": 2,
            "m_Pivot": {"x": 0.0, "y": 0.0, "z": 0.0},
            "m_SortingFudge": -1.0,
            "m_Flip": {"x": 0.0, "y": 0.0, "z": 0.0},
            "m_MinParticleSize": 0.1,
            "m_MaxParticleSize": 0.5,
            "m_AllowRoll": False,
        }
        rd = describe_particle_renderer(psr)
        self.assertAlmostEqual(rd["minParticleSize"], 0.1)
        self.assertAlmostEqual(rd["maxParticleSize"], 0.5)
        self.assertIs(rd["allowRoll"], False)
        # prefab defaults 0 / 10 / 9999 / true stay omitted (byte-identical)
        default = dict(
            psr,
            m_MinParticleSize=0.0,
            m_MaxParticleSize=10.0,
            m_AllowRoll=True,
        )
        rd2 = describe_particle_renderer(default)
        self.assertNotIn("minParticleSize", rd2)
        self.assertNotIn("maxParticleSize", rd2)
        self.assertNotIn("allowRoll", rd2)
        rd3 = describe_particle_renderer(dict(default, m_MaxParticleSize=9999.0))
        self.assertNotIn("maxParticleSize", rd3)

    def test_render_mode4_without_mesh_warns(self):
        raw = self._raw()
        raw["psr"] = {"m_RenderMode": 4}
        raw["mesh"] = None
        model, warnings = self._build(raw)
        self.assertEqual(model["model"]["renderer"]["renderMode"], 4)
        self.assertNotIn("mesh", model["model"]["renderer"])
        self.assertTrue(any("renderMode=4" in w and "mesh" in w for w in warnings))

    def test_mesh_3d_z_normals_tangents_decoded(self):
        from spine_particle_decoder import particle as particle_mod
        from spine_particle_decoder.particle import _parse_mesh

        verts = [
            (0.0, 0.0, 0.1, 0.0, 0.0, 1.0, 1.0, 0.0, 0.0, 1.0, 0.0, 0.0),
            (1.0, 0.0, 0.2, 0.0, 1.0, 0.0, 0.0, 1.0, 0.0, 0.0, 1.0, 0.0),
            (1.0, 1.0, -0.3, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 1.0),
        ]
        import struct

        data = bytearray()
        for v in verts:
            # stride 48: pos xyz @0, normal xyz @12, tangent xyzw @24, uv @40
            data.extend(struct.pack("<3f", v[0], v[1], v[2]))
            data.extend(struct.pack("<3f", v[3], v[4], v[5]))
            data.extend(struct.pack("<4f", v[6], v[7], v[8], v[9]))
            data.extend(struct.pack("<2f", v[10], v[11]))
        tt = {
            "m_Name": "wing",
            "m_VertexData": {
                "m_VertexCount": 3,
                "m_DataSize": bytes(data),
                "m_Channels": [
                    {"stream": 0, "offset": 0, "dimension": 3},
                    {"stream": 0, "offset": 12, "dimension": 3},
                    {"stream": 0, "offset": 24, "dimension": 4},
                    {"stream": 0, "offset": 40, "dimension": 2},
                    {"stream": 0, "offset": 40, "dimension": 2},
                ],
            },
            "m_IndexBuffer": struct.pack("<3H", 0, 1, 2),
            "m_SubMeshes": [{"indexCount": 3}],
        }
        obj = mock.Mock()
        obj.type.name = "Mesh"
        obj.peek_name.return_value = "wing"
        with mock.patch.object(
            particle_mod, "resolve_pptr", return_value=(obj, "x.ab", object())
        ), mock.patch.object(particle_mod, "read_typetree", return_value=tt):
            mesh = _parse_mesh(
                mock.Mock(), "x.ab", object(), {"fid": 0, "pid": 1}, []
            )
        self.assertIsNotNone(mesh)
        self.assertEqual(mesh["name"], "wing")
        self.assertEqual(mesh["positions"], [0.0, 0.0, 1.0, 0.0, 1.0, 1.0])
        self.assertEqual(mesh["positionsZ"], [0.1, 0.2, -0.3])
        self.assertEqual(len(mesh["normals"]), 9)
        self.assertEqual(mesh["normals"][0:3], [0.0, 0.0, 1.0])
        self.assertEqual(len(mesh["tangents"]), 12)
        self.assertEqual(mesh["tangents"][0:4], [1.0, 0.0, 0.0, 1.0])
        self.assertEqual(mesh["uv0"], [0.0, 0.0, 1.0, 0.0, 0.0, 1.0])
        self.assertEqual(mesh["indices"], [0, 1, 2])

    def test_arc_speed_spread_and_fractional_cycles(self):
        shape = {
            "enabled": True,
            "type": 10,
            "arc": {"value": 180.0, "mode": 2, "spread": 0.25,
                    "speed": {"scalar": 0.5}},
            "radius": {"value": 1.0},
        }
        model = self._build(
            self._raw(ShapeModule=shape, UVModule={
                "enabled": True, "tilesX": 1, "tilesY": 2, "cycles": 0.5,
                "timeMode": 0, "frameOverTime": {"minMaxState": 0, "scalar": 0.0},
            })
        )[0]["model"]
        sh = model["shape"]
        self.assertEqual(sh["arcMode"], 2)
        self.assertAlmostEqual(sh["arcSpeed"], 0.5)
        self.assertAlmostEqual(sh["arcSpread"], 0.25)
        self.assertAlmostEqual(model["uv"]["cycles"], 0.5)
        # defaults stay omitted
        shape2 = dict(shape, arc={"value": 180.0, "mode": 0, "spread": 0.0,
                                  "speed": {"scalar": 1.0}})
        sh2 = self._build(self._raw(ShapeModule=shape2))[0]["model"]["shape"]
        self.assertNotIn("arcSpeed", sh2)
        self.assertNotIn("arcSpread", sh2)

    def test_action_looping_true_preserved_without_warning(self):
        raw = self._raw(looping=True)
        built, warnings = self._build(raw, is_action_effect=True)
        model = built["model"]
        self.assertIs(model["looping"], True)
        self.assertIs(model["autoplay"], False)
        self.assertFalse(any("prefab loops" in w for w in warnings))
        raw_false = self._raw(looping=False)
        built2, _ = self._build(raw_false, is_action_effect=True)
        self.assertIs(built2["model"]["looping"], False)


class ParticleNonUniformScaleAndTimeScaleTest(unittest.TestCase):
    def test_skeleton_time_scale_sanitization(self):
        self.assertEqual(_skeleton_time_scale({}), 1.0)
        self.assertEqual(_skeleton_time_scale({"timeScale": None}), 1.0)
        self.assertEqual(_skeleton_time_scale({"timeScale": True}), 1.0)
        self.assertEqual(_skeleton_time_scale({"timeScale": 0}), 1.0)
        self.assertEqual(_skeleton_time_scale({"timeScale": -2}), 1.0)
        self.assertEqual(_skeleton_time_scale({"timeScale": float("nan")}), 1.0)
        self.assertEqual(_skeleton_time_scale({"timeScale": 1.0}), 1.0)
        self.assertEqual(_skeleton_time_scale({"timeScale": 0.004999999888241291}), 0.005)
        self.assertEqual(_skeleton_time_scale({"timeScale": 0.6299999952316284}), 0.63)
        self.assertEqual(_skeleton_time_scale({"timeScale": 1.5}), 1.5)

    def test_resolve_local_scale_y_modes(self):
        # Hierarchy: uses world Y scale wsy, not wsx (LightCloud_S2 shui = 62.89 / 15.21)
        self.assertAlmostEqual(
            resolve_local_scale_y({"wsx": 62.89, "wsy": 15.21}, {"scalingMode": 0}), 15.21
        )
        # Local: uses own local_scale[1] * ui_canvas_inverse_scale
        self.assertAlmostEqual(
            resolve_local_scale_y(
                {"wsx": 1, "local_scale": [62.89, 15.21, 32.34]}, {"scalingMode": 1}, 37.5
            ),
            15.21 * 37.5,
        )
        # Local scalar fallback: Y uses scalar own scale
        self.assertAlmostEqual(
            resolve_local_scale_y({"local_scale": 2.5}, {"scalingMode": 1}, 10.0), 25.0
        )

    def _build_with_scale(self, wsx, wsy):
        raw = {
            "node_name": "shui",
            "path": "Root/shui",
            "lq": (0, 0, 0, 1),
            "wq": (0, 0, 0, 1),
            "wsx": wsx,
            "wsy": wsy,
            "scale": 1.0,
            "local_scale": [wsx, wsy, 1.0],
            "ps": {
                "scalingMode": 0,
                "lengthInSec": 1.0,
                "InitialModule": {
                    "maxNumParticles": 2,
                    "startLifetime": {"minMaxState": 0, "scalar": 2.0},
                    "startSpeed": {"minMaxState": 0, "scalar": 0.0},
                    "startSize": {"minMaxState": 0, "scalar": 1.0},
                    "startColor": {
                        "minMaxState": 0,
                        "maxColor": {"r": 1, "g": 1, "b": 1, "a": 1},
                    },
                },
                "EmissionModule": {
                    "enabled": True,
                    "rateOverTime": {"minMaxState": 0, "scalar": 10.0},
                },
            },
            "renderer": {"m_RenderMode": 0},
            "materials": [{"m_FileID": 0, "m_PathID": 1}],
        }
        mat = {
            "name": "m",
            "main_tex": {"name": "T"},
            "mask_tex": None,
            "additive": False,
            "alphe": 1.0,
            "drift_x": 0.0,
            "drift_y": 0.0,
            "uv_t_declared": False,
            "tint": None,
        }
        with mock.patch(
            "spine_particle_decoder.particle.describe_material", return_value=mat
        ):
            built = build_particle_model(
                mock.Mock(), raw, [], extended=False, ui_canvas_inverse_scale=37.5
            )
        return built["model"]

    def test_model_emits_local_scale_y_only_for_non_uniform(self):
        m_non = self._build_with_scale(62.89, 15.21)
        self.assertAlmostEqual(m_non["localScale"], 62.89)
        self.assertAlmostEqual(m_non["localScaleY"], 15.21)
        m_uni = self._build_with_scale(30.0, 30.0)
        self.assertAlmostEqual(m_uni["localScale"], 30.0)
        self.assertNotIn("localScaleY", m_uni)


if __name__ == "__main__":
    unittest.main()
