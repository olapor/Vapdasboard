"""Planos de montaje de la placa 3 (direccion), vistas despiezadas con el coche boca arriba
-> ../v2/render/montaje_direccion_*.png"""
import os, sys, numpy as np
import manifold3d as m3
sys.path.insert(0, os.path.dirname(__file__))
from render import render
from renders import label
from ensamblaje_v2 import *
from generar_extras import HORN_Z0
from PIL import Image, ImageDraw, ImageFont

R = os.path.join(ROOT, "v2", "render"); I = os.path.join(ROOT, "v2", "stl", "intermedios")
WHITE, KNC, RODC, HORNC, SERVOC, SCREW, NUT, WHEEL = (238, 238, 234), (205, 85, 60), (60, 110, 200), (235, 190, 40), (40, 70, 150), (70, 70, 75), (175, 178, 185), (150, 150, 150)
FLIP = lambda m: m.rotate([180, 0, 0])          # coche boca arriba
SD = -1                                          # lado que se despieza (queda hacia la camara)


def mesh(m, c):
    t = FLIP(m).to_mesh(); return (np.asarray(t.vert_properties)[:, :3], np.asarray(t.tri_verts), c)


def dz(m, d):
    return m.translate([0, 0, d])


def font(n):
    try:
        return ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", n)
    except Exception:
        return ImageFont.load_default()


def panel(parts, title, lines, az=40, el=38):
    img = render(parts, az, el, size=(1400, 1000))
    img = label(img, title)
    d = ImageDraw.Draw(img); f = font(26)
    y = 1000 - 40 * len(lines) - 20
    for col, txt in lines:
        d.rectangle([30, y + 4, 58, y + 30], fill=col, outline=(40, 40, 40))
        d.text((72, y), txt, fill=(30, 30, 30), font=f); y += 40
    return img


def main():
    body = load_mf(os.path.join(ROOT, "v2", "stl", "pieza1v2_chasis_carroceria.stl")) ^ MF.cube([110, 140, 60]).translate([12, -70, -5])
    kn = {1: load_mf(os.path.join(I, "_mangueta_der_montada.stl")), -1: load_mf(os.path.join(I, "_mangueta_izq_montada.stl"))}
    rod = load_mf(os.path.join(I, "_bieleta_montada_der.stl"))
    horn = load_mf(os.path.join(I, "_extra_bocina.stl")).translate([SERVO_S[0], SERVO_S[1], HORN_Z0])
    wf = load_mf(os.path.join(I, "_extra_rueda_banda_delantera.stl"))
    servo = servo_model()
    B = [mesh(body, WHITE)]
    rods = {s: rod_place(rod, s, 0)[0] for s in (1, -1)}

    p1 = panel(B + [mesh(servo, SERVOC), mesh(kn[-SD], KNC), mesh(kp_screw(-SD), SCREW),
                    mesh(dz(kn[SD], -16), KNC), mesh(dz(kp_screw(SD), -42), SCREW)],
               "Paso 1 - Manguetas (coche boca arriba)",
               [(KNC, "Mangueta: en su hueco, brazo hacia dentro y hacia atrás"),
                (SCREW, "M3 x 20 por abajo: atraviesa la mangueta y se rosca en la carrocería"),
                (WHITE, "Aprieta hasta que gire suave y sin holgura arriba-abajo")])
    # subconjunto bocina + bieletas (en la mesa, orientacion del coche: bocina arriba)
    def tip_screw(sd, ex=0.0):
        hx, hy = horn_tip(0, sd); top = HORN_Z0 + 2.4
        return (MF.cylinder(1.6, 1.9, 1.9, 24).translate([hx, hy, top + ex]) +
                MF.cylinder(top - (ROD_Z[0] - 2.6), 1.0, 1.0, 16).translate([hx, hy, ROD_Z[0] - 2.6 + ex]))
    def tip_nut(sd, ex=0.0):
        hx, hy = horn_tip(0, sd); return MF.cylinder(2.4, 2.3, 2.3, 6).translate([hx, hy, ROD_Z[0] - 2.4 + ex])
    def plain(m, c):
        t = m.to_mesh(); return (np.asarray(t.vert_properties)[:, :3], np.asarray(t.tri_verts), c)
    p2 = panel([plain(horn, HORNC)] + [plain(dz(rods[s], -7), RODC) for s in (1, -1)] +
               [plain(tip_screw(s, 9), SCREW) for s in (1, -1)] + [plain(tip_nut(s, -16), NUT) for s in (1, -1)],
               "Paso 2 - En la mesa: bieletas a la bocina",
               [(HORNC, "Bocina con el buje hacia arriba (la cara que va hacia el servo)"),
                (RODC, "Bieletas DEBAJO de la bocina, con el agujero PEQUEÑO en cada punta"),
                (SCREW, "M2 x 10 desde arriba: bocina y bieleta"),
                (NUT, "Tuerca nyloc M2 debajo: aprieta hasta quitar el juego sin frenar")], az=20, el=30)
    sub = MF.batch_boolean([horn, rods[1], rods[-1], tip_screw(1), tip_screw(-1), tip_nut(1), tip_nut(-1)], m3.OpType.Add)
    p3 = panel(B + [mesh(servo, SERVOC), mesh(kn[1], KNC), mesh(kn[-1], KNC), mesh(kp_screw(1), SCREW), mesh(kp_screw(-1), SCREW),
                    mesh(dz(sub, -14), RODC), mesh(dz(horn, -14), HORNC)],
               "Paso 3 - El conjunto bocina + bieletas al servo",
               [(SERVOC, "Servo ya colocado por el capó y centrado a 90 grados"),
                (HORNC, "Bocina a lo ancho del coche: apriétala fuerte en el eje del servo"),
                (SCREW, "Pon el tornillo central del servo por el agujero del centro")])
    p4 = panel(B + [mesh(servo, SERVOC), mesh(kn[1], KNC), mesh(kn[-1], KNC), mesh(sub, RODC), mesh(horn, HORNC),
                    mesh(arm_hardware(-SD, 0), SCREW), mesh(dz(arm_hardware(SD, 0), -20), SCREW)],
               "Paso 4 - Bieleta al brazo de la mangueta",
               [(RODC, "El agujero GRANDE (6 mm) de la bieleta entra en el pivote del brazo"),
                (SCREW, "M3 x 8 cabeza redonda + arandela: la bieleta queda sujeta y gira libre")])
    wsd = wheel_place_front(wf, SD, 0).translate([0, SD * 22, 0])
    ssd = stub_screw(SD, 0).translate([0, SD * 48, 0])
    p5 = panel(B + [mesh(servo, SERVOC), mesh(kn[1], KNC), mesh(kn[-1], KNC), mesh(sub, RODC), mesh(horn, HORNC),
                    mesh(wheel_place_front(wf, -SD, 0), WHEEL), mesh(stub_screw(-SD, 0), SCREW), mesh(wsd, WHEEL), mesh(ssd, SCREW)],
               "Paso 5 - Ruedas delanteras",
               [(WHEEL, "Rueda: el buje hacia el coche"),
                (SCREW, "M3 x 20 desde fuera, se rosca en el agujero de la mangueta"),
                (WHITE, "Deja la rueda girando con un poco de juego; gota de cianoacrilato")], az=60, el=30)
    for i, p in enumerate((p1, p2, p3, p4, p5), 1):
        p.save(os.path.join(R, f"montaje_direccion_{i}.png"))
    print("ok")


if __name__ == "__main__":
    main()
