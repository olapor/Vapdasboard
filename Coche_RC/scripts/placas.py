"""Coloca las piezas en las dos placas de impresion (cama 220 x 220) y exporta los STL finales."""
import os, sys, numpy as np, trimesh
sys.path.insert(0, os.path.dirname(__file__))
from params import *

S = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "stl")
I = os.path.join(S, "intermedios")
BED = 220.0


def load(n):
    return trimesh.load(os.path.join(I, n), process=True)


def main():
    body = load("_body.stl")
    roof = load("_roof_montado.stl")
    wr = load("_rueda_trasera.stl")
    wf = load("_rueda_delantera.stl")

    # --- piezas sueltas en orientacion de impresion (apoyadas en z=0)
    roof_p = roof.copy(); roof_p.apply_translation([0, 0, -RIM_Z])
    body.export(os.path.join(S, "pieza1_chasis_carroceria.stl"))
    roof_p.export(os.path.join(S, "pieza2_techo.stl"))
    wr.export(os.path.join(S, "pieza3_rueda_trasera.stl"))
    wf.export(os.path.join(S, "pieza3_rueda_delantera.stl"))

    # --- placa 1: carroceria centrada en la cama
    p1 = body.copy(); p1.apply_translation([BED / 2, BED / 2, 0])
    p1.export(os.path.join(S, "placa1_chasis_carroceria.stl"))

    # --- placa 2: techo + 4 ruedas
    parts = []
    r = roof_p.copy()
    b = r.bounds
    r.apply_translation([-b[0][0], -b[0][1], 0])          # esquina en (0,0)
    parts.append(r)
    rw = WHEEL_R
    centers = [(128 + 8 + rw, rw, wr), (128 + 8 + rw, 2 * rw + 8 + rw, wr),
               (rw + 6, 99.2 + 8 + rw, wf), (3 * rw + 14, 99.2 + 8 + rw, wf)]
    for (cx, cy, w) in centers:
        ww = w.copy(); ww.apply_translation([cx, cy, 0]); parts.append(ww)
    plate = trimesh.util.concatenate(parts)
    lo, hi = plate.bounds
    off = np.array([BED / 2, BED / 2, 0]) - np.array([(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, 0])
    plate.apply_translation(off)
    plate.export(os.path.join(S, "placa2_techo_y_4_ruedas.stl"))
    # tambien cada objeto por separado (posiciones de placa) para el laminador
    for i, p in enumerate(parts):
        q = p.copy(); q.apply_translation(off)
        q.export(os.path.join(I, f"_placa2_obj{i}.stl"))
    print("placa1 bounds", np.round(p1.bounds, 2).tolist())
    print("placa2 bounds", np.round(plate.bounds, 2).tolist())


if __name__ == "__main__":
    main()
