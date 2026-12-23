import json
import unittest
from pathlib import Path
from unittest import mock

from spine_particle_decoder.particle import (
    _trail_config,
    _trail_material_fields,
    build_particle_model,
)
from spine_particle_decoder.material import _material_alphe, _is_grab_pass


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


if __name__ == "__main__":
    unittest.main()
