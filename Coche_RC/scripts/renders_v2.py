"""Renders de la v2 -> ../v2/render/*.png"""
import os, sys, numpy as np, trimesh
sys.path.insert(0, os.path.dirname(__file__))
from render import render
from renders import label, box_mesh, COLORS
from ensamblaje_v2 import *
from PIL import ImageDraw, ImageFont

R = os.path.join(ROOT, "v2", "render"); os.makedirs(R, exist_ok=True)
I = os.path.join(ROOT, "v2", "stl", "intermedios")
WHITE, ROOFC, TIRE, KNC, RODC, HORNC, SERVOC = (238, 238, 234), (222, 226, 232), (55, 57, 62), (205, 85, 60), (60, 110, 200), (235, 190, 40), (40, 70, 150)


def mesh(m, c):
    t = m.to_mesh(); return (np.asarray(t.vert_properties)[:, :3], np.asarray(t.tri_verts), c)


def main():
    body = load_mf(os.path.join(ROOT, "v2", "stl", "pieza1v2_chasis_carroceria.stl"))
    roof = load_mf(os.path.join(ROOT, "stl", "pieza2_techo.stl")).translate([0, 0, RIM_Z])
    kn = {1: load_mf(os.path.join(I, "_mangueta_der_montada.stl")), -1: load_mf(os.path.join(I, "_mangueta_izq_montada.stl"))}
    rod = load_mf(os.path.join(I, "_bieleta_montada_der.stl"))
    wf = load_mf(os.path.join(ROOT, "stl", "pieza3_rueda_delantera.stl")); wr = load_mf(os.path.join(ROOT, "stl", "pieza3_rueda_trasera.stl"))

    def car(phi, with_roof=True, comps=False):
        parts = [mesh(body, WHITE)]
        if with_roof:
            parts.append(mesh(roof, ROOFC))
        for sd in (1, -1):
            r, th = rod_place(rod, sd, phi)
            parts += [mesh(rotz_about(kn[sd], th, kp(sd)), KNC), mesh(r, RODC),
                      mesh(wheel_place_front(wf, sd, th), TIRE), mesh(wheel_place_rear(wr, sd), TIRE)]
        parts += [mesh(horn_model(phi), HORNC), mesh(servo_model(), SERVOC)]
        if comps:
            for k, b in COMPONENTS_V2.items():
                if k == "servo_SG90":
                    continue
                col = next(c for key, c in COLORS.items() if key in k)
                parts.append((*box_mesh(b), col))
        return parts
    S = (1600, 1100)
    label(render(car(0), 35, 22, size=S), "v2 montado - 3/4 delantera (techo y ruedas de la v1)").save(os.path.join(R, "v2_montado_34.png"))
    label(render(car(-20), 35, 22, size=S), "v2 - ruedas giradas (servo -20 grados)").save(os.path.join(R, "v2_girando_34.png"))
    label(render(car(-20), 0, 89.9, size=S), "v2 - planta, girando a la izquierda").save(os.path.join(R, "v2_girando_planta.png"))
    label(render(car(20), 0, -89.9, size=S), "v2 - vista desde abajo: servo, bieletas (azul) y manguetas (rojo)").save(os.path.join(R, "v2_abajo_direccion.png"))
    label(render(car(0, False, True), 0, 89.9, size=S), "v2 - interior sin techo: servo (azul oscuro) y electronica").save(os.path.join(R, "v2_interior_planta.png"))
    label(render(car(0, False, True), 30, 40, size=S), "v2 - interior sin techo, 3/4").save(os.path.join(R, "v2_interior_34.png"))
    p1 = trimesh.load(os.path.join(ROOT, "v2", "stl", "placa1v2_chasis_carroceria.stl"))
    bed = trimesh.creation.box(extents=[220, 220, 1.0]); bed.apply_translation([110, 110, -0.5])
    bedm = (np.asarray(bed.vertices), np.asarray(bed.faces), (120, 130, 140))
    label(render([bedm, (p1.vertices, p1.faces, WHITE)], 300, 50, size=S), "Placa 1 v2 en la cama 220x220 - carroceria").save(os.path.join(R, "placa1v2.png"))
    print("ok")


if __name__ == "__main__":
    main()
