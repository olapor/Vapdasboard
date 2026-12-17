"""Lamina el llavero (Ender-3 V2 Neo, PLA, 0,16 mm) e inserta el cambio de filamento (M600)
al empezar la primera capa del relieve."""
import os, re, sys, subprocess
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, ".."))
sys.path.insert(0, os.path.join(ROOT, "..", "Coche_RC", "scripts"))
import laminar as L
from llavero import BASE

L.PRINT = "print:0.16 mm OPTIMAL (0.4 mm nozzle) @CREALITY"
L.OVERRIDES = {
    "bed_shape": "0x0,220x0,220x220,0x220",
    "layer_height": "0.16", "first_layer_height": "0.2",
    "perimeters": "3", "fill_density": "20%", "fill_pattern": "gyroid",
    "top_solid_layers": "5", "bottom_solid_layers": "4",
    "support_material": "0", "support_material_auto": "0", "raft_layers": "0", "brim_width": "0",
    "skirts": "1", "skirt_distance": "4",
    # contra los hilos entre las letras
    "avoid_crossing_perimeters": "1", "temperature": "200", "first_layer_temperature": "205",
    "retract_length": "5", "retract_speed": "45", "wipe": "1", "travel_speed": "150",
    # superficie de arriba lisa (cara azul y cara del relieve)
    "ironing": "1", "ironing_type": "top", "ironing_flowrate": "15%", "ironing_spacing": "0.1",
    "filament_colour": "#1F4FBF", "remaining_times": "1",
}


def main():
    cfg = os.path.join(ROOT, "perfil_ender3v2neo_PLA_0.16_llavero.ini")
    L.build_config(cfg)
    stl = os.path.join(ROOT, "stl", "llavero_g7_centrado.stl")
    import trimesh
    m = trimesh.load(os.path.join(ROOT, "stl", "llavero_g7.stl"))
    m.apply_translation([110 - m.bounds.mean(0)[0], 110 - m.bounds.mean(0)[1], -m.bounds[0][2]])
    m.export(stl)
    g = os.path.join(ROOT, "gcode", "llavero_g7_azul_blanco.gcode")
    L.slice_plate(cfg, [stl], g)
    lines = open(g).read().split("\n")
    zs = []
    out, done, t_at = [], False, None
    for i, ln in enumerate(lines):
        out.append(ln)
        m_ = re.match(r";Z:([\d.]+)", ln)
        if m_ and not done and float(m_.group(1)) > BASE + 0.01:
            out.append(";COLOR_CHANGE: cambia al filamento del relieve (blanco)")
            out.append("M600")
            done = True
            zc = float(m_.group(1))
            for prev in reversed(out):
                r = re.match(r"M73 P(\d+) R(\d+)", prev)
                if r:
                    t_at = int(r.group(2)); break
    assert done
    open(g, "w").write("\n".join(out))
    st = L.stats(g)
    print("cambio de color en z", zc, "minutos restantes en ese momento:", t_at)
    for k, v in st.items():
        print(f"   {k}: {v}")


if __name__ == "__main__":
    main()
