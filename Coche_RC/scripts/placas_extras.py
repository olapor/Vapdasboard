"""Placa 4 (extras): parachoques con faros, 4 ruedas con canal para banda y bocina de servo.
Exporta piezas sueltas y la placa centrada en la cama, y la lamina con el perfil reforzado
de la placa 3 rebajado a 3 perimetros y 20 % giroide (la bocina sale maciza igualmente)."""
import os, sys, numpy as np, trimesh
sys.path.insert(0, os.path.dirname(__file__))
import laminar as L

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
S = os.path.join(ROOT, "v2", "stl"); I = os.path.join(S, "intermedios"); G = os.path.join(ROOT, "v2", "gcode")
BED = 220.0


def load(n):
    return trimesh.load(os.path.join(I, n), process=True)


def to_bed(t):
    t = t.copy(); t.apply_translation(-t.bounds[0]); return t


def main():
    bump = to_bed(load("_extra_parachoques_montado.stl"))       # orientacion del coche: pestana en la cama
    wr, wf, horn = load("_extra_rueda_banda_trasera.stl"), load("_extra_rueda_banda_delantera.stl"), load("_extra_bocina.stl")
    bump.export(os.path.join(S, "pieza6_parachoques_faros.stl"))
    to_bed(wr).export(os.path.join(S, "pieza7_rueda_banda_trasera.stl"))
    to_bed(wf).export(os.path.join(S, "pieza7_rueda_banda_delantera.stl"))
    to_bed(horn).export(os.path.join(S, "pieza8_bocina_servo.stl"))

    objs = []
    p = 51.2 + 6.0
    for (cx, cy, w) in ((0, 0, wr), (p, 0, wr), (0, p, wf), (p, p, wf)):
        q = to_bed(w); q.apply_translation([cx, cy, 0]); objs.append(q)
    b = bump.copy()
    b = to_bed(b); b.apply_translation([2 * p - 6.0 + 8.0, (2 * p - 6.0 - b.extents[1]) / 2, 0]); objs.append(b)
    h = to_bed(horn); h.apply_translation([b.bounds[1][0] + 8.0, (2 * p - 6.0 - h.extents[1]) / 2, 0]); objs.append(h)
    plate = trimesh.util.concatenate(objs)
    lo, hi = plate.bounds
    off = np.array([BED / 2 - (lo[0] + hi[0]) / 2, BED / 2 - (lo[1] + hi[1]) / 2, 0])
    for i, o in enumerate(objs):
        o.apply_translation(off); o.export(os.path.join(I, f"_placa4_obj{i}.stl"))
    plate.apply_translation(off)
    plate.export(os.path.join(S, "placa4_extras.stl"))
    print("placa4 bounds", np.round(plate.bounds, 2).tolist())

    os.makedirs(G, exist_ok=True)
    strong = os.path.join(ROOT, "v2", "perfil_ender3v2neo_PLA_0.28_extras.ini")
    rep = {"perimeters": "3", "fill_density": "20%"}
    txt = open(os.path.join(ROOT, "v2", "perfil_ender3v2neo_PLA_0.28_direccion.ini")).read().splitlines()
    open(strong, "w").write("\n".join(f"{l.split(' = ')[0]} = {rep[l.split(' = ')[0]]}" if l.split(" = ")[0] in rep else l for l in txt) + "\n")
    g = os.path.join(G, "placa4_extras.gcode")
    L.slice_plate(strong, [os.path.join(I, f"_placa4_obj{i}.stl") for i in range(len(objs))], g)
    for k, v in L.stats(g).items():
        print(f"   {k}: {v}")


if __name__ == "__main__":
    main()
