"""Renders de los extras -> ../v2/render/extras_*.png"""
import os, sys, numpy as np, trimesh
sys.path.insert(0, os.path.dirname(__file__))
from render import render
from renders import label
from ensamblaje_v2 import *
from generar_extras import BUMP_BAR, LED_Y, LED_Z, HORN_Z0

R = os.path.join(ROOT, "v2", "render"); I = os.path.join(ROOT, "v2", "stl", "intermedios")
WHITE, ROOFC, TIRE, KNC, RODC, HORNC, SERVOC = (238, 238, 234), (222, 226, 232), (55, 57, 62), (205, 85, 60), (60, 110, 200), (235, 190, 40), (40, 70, 150)
BUMPC, LEDC, BANDC, WIREC, HOLEC = (90, 95, 105), (255, 245, 170), (30, 30, 30), (220, 40, 40), (230, 30, 160)
WIRE_HOLES = [(37.0, 22.0), (37.0, -22.0)]


def mesh(m, c):
    t = m.to_mesh(); return (np.asarray(t.vert_properties)[:, :3], np.asarray(t.tri_verts), c)


def seg(a, b, z=-0.8, r=0.7):
    a, b = np.array(a, float), np.array(b, float); d = b - a; L = float(np.linalg.norm(d))
    c = MF.cylinder(L, r, r, 12).rotate([0, 90, 0]).rotate([0, 0, float(np.degrees(np.arctan2(d[1], d[0])))])
    return c.translate([a[0], a[1], z])


def main():
    body = load_mf(os.path.join(ROOT, "v2", "stl", "pieza1v2_chasis_carroceria.stl"))
    roof = load_mf(os.path.join(ROOT, "stl", "pieza2_techo.stl")).translate([0, 0, RIM_Z])
    kn = {1: load_mf(os.path.join(I, "_mangueta_der_montada.stl")), -1: load_mf(os.path.join(I, "_mangueta_izq_montada.stl"))}
    rod = load_mf(os.path.join(I, "_bieleta_montada_der.stl"))
    wf = load_mf(os.path.join(I, "_extra_rueda_banda_delantera.stl")); wr = load_mf(os.path.join(I, "_extra_rueda_banda_trasera.stl"))
    band = MF.cylinder(14.0, 25.8, 25.8, 96).translate([0, 0, 3.0]) - MF.cylinder(16, 24.7, 24.7, 96).translate([0, 0, 2])
    bump = load_mf(os.path.join(I, "_extra_parachoques_montado.stl"))
    horn = load_mf(os.path.join(I, "_extra_bocina.stl")).translate([SERVO_S[0], SERVO_S[1], HORN_Z0])
    leds = [MF.cylinder(5.6, 2.5, 2.5, 24).rotate([0, 90, 0]).translate([BUMP_BAR[0] + 1, s * LED_Y, LED_Z]) +
            MF.sphere(2.5, 24).translate([BUMP_BAR[0] + 6.6, s * LED_Y, LED_Z]) for s in (1, -1)]

    def car(phi, with_roof=True, wires=False):
        parts = [mesh(body, WHITE), mesh(bump, BUMPC)] + [mesh(l, LEDC) for l in leds]
        if with_roof:
            parts.append(mesh(roof, ROOFC))
        for sd in (1, -1):
            r, th = rod_place(rod, sd, phi)
            parts += [mesh(rotz_about(kn[sd], th, kp(sd)), KNC), mesh(r, RODC),
                      mesh(wheel_place_front(wf, sd, th), WHITE), mesh(wheel_place_front(band, sd, th), BANDC),
                      mesh(wheel_place_rear(wr, sd), WHITE), mesh(wheel_place_rear(band, sd), BANDC)]
        parts += [mesh(rotz_about(horn, phi, SERVO_S), HORNC), mesh(servo_model(), SERVOC)]
        if wires:
            for s in (1, -1):
                pts = [(110.5, s * LED_Y), (107, s * 23.5), (91, s * 23.5), (87, s * 8), (55, s * 8), (37, s * 22)]
                for a, b in zip(pts[:-1], pts[1:]):
                    parts.append(mesh(seg(a, b), WIREC))
                parts.append(mesh(MF.cylinder(1.0, 2.6, 2.6, 24).translate([37, s * 22, -1.2]), HOLEC))
        return parts
    S = (1600, 1100)
    label(render(car(0), 30, 18, size=S), "Extras montados: parachoques con faros LED y ruedas con banda (negro)").save(os.path.join(R, "extras_montado_34.png"))
    label(render(car(0, True, True), 0, -89.9, size=S), "Desde abajo: cables de los faros (rojo) y agujeros de 4 mm a taladrar (rosa)").save(os.path.join(R, "extras_abajo_cables.png"))
    p = trimesh.load(os.path.join(ROOT, "v2", "stl", "placa4_extras.stl"))
    bed = trimesh.creation.box(extents=[220, 220, 1.0]); bed.apply_translation([110, 110, -0.5])
    label(render([(np.asarray(bed.vertices), np.asarray(bed.faces), (120, 130, 140)), (p.vertices, p.faces, WHITE)], 300, 50, size=S),
          "Placa 4 (extras) en la cama 220x220: 4 ruedas con canal, parachoques y bocina").save(os.path.join(R, "placa4.png"))
    print("ok")


if __name__ == "__main__":
    main()
