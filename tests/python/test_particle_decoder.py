import json
import unittest
from pathlib import Path
from unittest import mock

from spine_particle_decoder.particle import (
    _trail_config,
    _trail_material_fields,
    build_particle_model,
    resolve_local_scale,
)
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


if __name__ == "__main__":
    unittest.main()
