"""Lamina las placas nuevas de la v2 con el mismo perfil Ender-3 V2 Neo + PLA de la v1.
Placa 1 v2: ajustes pedidos (0.28, 2 perimetros, 8% giroide).
Placa 3 (piezas de direccion, pequenas y cargadas): 0.28, 4 perimetros, 40% giroide."""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
import laminar as L

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
S, G = os.path.join(ROOT, "v2", "stl"), os.path.join(ROOT, "v2", "gcode")

if __name__ == "__main__":
    os.makedirs(G, exist_ok=True)
    base = os.path.join(ROOT, "perfil_ender3v2neo_PLA_0.28.ini")
    L.build_config(base)
    strong = os.path.join(ROOT, "v2", "perfil_ender3v2neo_PLA_0.28_direccion.ini")
    txt = open(base).read()
    rep = {"perimeters": "4", "fill_density": "40%", "top_solid_layers": "5", "bottom_solid_layers": "4"}
    out = []
    for line in txt.splitlines():
        k = line.split(" = ")[0]
        out.append(f"{k} = {rep[k]}" if k in rep else line)
    open(strong, "w").write("\n".join(out) + "\n")
    g1 = os.path.join(G, "placa1v2_chasis_carroceria.gcode")
    g3 = os.path.join(G, "placa3_direccion.gcode")
    L.slice_plate(base, [os.path.join(S, "placa1v2_chasis_carroceria.stl")], g1)
    L.slice_plate(strong, [os.path.join(S, "intermedios", f"_placa3_obj{i}.stl") for i in range(4)], g3)
    for g in (g1, g2 := g3):
        print("==", os.path.basename(g))
        for k, v in L.stats(g).items():
            print(f"   {k}: {v}")
