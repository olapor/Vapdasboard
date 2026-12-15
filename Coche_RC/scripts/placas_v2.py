"""Placas de la v2: placa 1 v2 (carroceria) y placa 3 (2 manguetas + 2 bieletas).
La placa 2 (techo + 4 ruedas) es la de la v1, sin cambios."""
import os, sys, numpy as np, trimesh
sys.path.insert(0, os.path.dirname(__file__))
from params_v2 import *

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
S = os.path.join(ROOT, "v2", "stl")
I = os.path.join(S, "intermedios")
BED = 220.0


def load(n):
    return trimesh.load(os.path.join(I, n), process=True)


def to_bed(t):
    t = t.copy(); t.apply_translation(-t.bounds[0]); return t


def main():
    body = load("_body_v2.stl")
    body.export(os.path.join(S, "pieza1v2_chasis_carroceria.stl"))
    p1 = body.copy(); p1.apply_translation([BED / 2, BED / 2, 0])
    p1.export(os.path.join(S, "placa1v2_chasis_carroceria.stl"))

    parts = {}
    for side, n in ((1, "der"), (-1, "izq")):
        k = load(f"_mangueta_{n}_montada.stl")
        k.apply_transform(np.diag([1, 1, -1, 1]))            # boca abajo: cara superior en la cama
        k = to_bed(k)
        k.export(os.path.join(S, f"pieza4_mangueta_{'derecha' if side > 0 else 'izquierda'}.stl"))
        parts[n] = k
    rod = to_bed(load("_bieleta_montada_der.stl"))
    rod.export(os.path.join(S, "pieza5_bieleta.stl"))
    # placa 3: todo junto, separado 8 mm, centrado en la cama
    objs = []
    x = 0.0
    for t in (parts["der"], parts["izq"]):
        q = t.copy(); q.apply_translation([x, 0, 0]); objs.append(q); x += q.extents[0] + 8
    ky = max(o.bounds[1][1] for o in objs) + 8
    for i in range(2):
        q = rod.copy(); q.apply_translation([0, ky + i * (rod.extents[1] + 8), 0]); objs.append(q)
    plate = trimesh.util.concatenate(objs)
    lo, hi = plate.bounds
    off = np.array([BED / 2 - (lo[0] + hi[0]) / 2, BED / 2 - (lo[1] + hi[1]) / 2, 0])
    for i, o in enumerate(objs):
        o.apply_translation(off); o.export(os.path.join(I, f"_placa3_obj{i}.stl"))
    plate.apply_translation(off)
    plate.export(os.path.join(S, "placa3_direccion.stl"))
    print("placa1v2", np.round(p1.bounds, 2).tolist())
    print("placa3", np.round(plate.bounds, 2).tolist())


if __name__ == "__main__":
    main()
