"""Vistas del coche montado, del interior y de las placas -> ../render/*.png"""
import os, sys, numpy as np, trimesh
import manifold3d as m3
sys.path.insert(0, os.path.dirname(__file__))
from params import *
from render import render
import fast_simplification as fs
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
S, R = os.path.join(ROOT, "stl"), os.path.join(ROOT, "render")
os.makedirs(R, exist_ok=True)
WHITE, ROOFC, TIRE = (238, 238, 234), (222, 226, 232), (55, 57, 62)
COLORS = {"motor": (205, 150, 60), "driver": (200, 60, 60), "ESP32": (60, 110, 200),
          "LiPo": (70, 160, 90), "MP1584": (150, 80, 190), "interruptor": (40, 40, 40)}


def load(n):
    t = trimesh.load(os.path.join(S, n))
    return np.asarray(t.vertices), np.asarray(t.faces)


def wheel_car(vf, ax, side):
    v, f = vf
    w = v[:, 2]
    out = np.stack([v[:, 0] + ax, WHEEL_OUT_Y - w, v[:, 1] + AXLE_Z], 1)
    if side < 0:
        out[:, 1] *= -1
        f = f[:, ::-1]
    return out, f


def box_mesh(b):
    x0, x1, y0, y1, z0, z1 = b
    t = trimesh.creation.box(extents=[x1 - x0, y1 - y0, z1 - z0])
    t.apply_translation([(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2])
    return np.asarray(t.vertices), np.asarray(t.faces)


def label(img, text):
    d = ImageDraw.Draw(img)
    try:
        font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 26)
    except Exception:
        font = ImageFont.load_default()
    d.text((24, 18), text, fill=(40, 40, 40), font=font)
    return img


def legend(img):
    d = ImageDraw.Draw(img)
    try:
        font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 20)
    except Exception:
        font = ImageFont.load_default()
    y = img.size[1] - 34 * len(COLORS) - 10
    names = {"motor": "Motores N20", "driver": "TB6612FNG", "ESP32": "ESP32-C3 SuperMini", "LiPo": "LiPo 2S",
             "MP1584": "MP1584", "interruptor": "Interruptor"}
    for k, c in COLORS.items():
        d.rectangle([24, y, 48, y + 22], fill=c)
        d.text((58, y), names[k], fill=(40, 40, 40), font=font)
        y += 34
    return img


def main():
    body, roof = load("pieza1_chasis_carroceria.stl"), load("pieza2_techo.stl")
    roof = (roof[0] + np.array([0, 0, RIM_Z]), roof[1])
    wr, wf = load("pieza3_rueda_trasera.stl"), load("pieza3_rueda_delantera.stl")
    wheels = [(*wheel_car(w, ax, sd), TIRE) for ax, w in ((REAR_X, wr), (FRONT_X, wf)) for sd in (1, -1)]
    comps = []
    for k, b in COMPONENTS.items():
        col = next(c for key, c in COLORS.items() if key in k)
        comps.append((*box_mesh(b), col))
        if k.startswith("motor"):
            sy = 1 if b[2] > 0 else -1
            sh = trimesh.creation.cylinder(radius=SHAFT_D / 2, height=SHAFT_LEN, sections=24)
            sh.apply_transform(trimesh.transformations.rotation_matrix(np.pi / 2, [1, 0, 0]))
            sh.apply_translation([REAR_X, sy * (WALL_IN_Y - 0.6 + SHAFT_LEN / 2), AXLE_Z])
            comps.append((np.asarray(sh.vertices), np.asarray(sh.faces), (150, 150, 150)))
    car = [(*body, WHITE), (*roof, ROOFC)] + wheels
    size = (1600, 1100)
    views = [("montado_34_delantera", 35, 22, "Coche montado - 3/4 delantera"),
             ("montado_34_trasera", 215, 22, "Coche montado - 3/4 trasera"),
             ("montado_lateral", -90, 0, "Coche montado - lateral"),
             ("montado_frontal", 0, 5, "Coche montado - frontal"),
             ("montado_planta", 0, 89.9, "Coche montado - planta")]
    for name, az, el, txt in views:
        label(render(car, az, el, size=size), txt).save(os.path.join(R, name + ".png"))
        print(name)
    inner = [(*body, WHITE)] + wheels + comps
    label(legend(render(inner, 0, 89.9, size=size)), "Interior sin techo - planta (cajas de componentes)").save(os.path.join(R, "interior_planta.png"))
    label(legend(render(inner, 30, 40, size=size)), "Interior sin techo - 3/4").save(os.path.join(R, "interior_34.png"))
    label(legend(render(inner, 210, 45, size=size)), "Interior sin techo - 3/4 trasera").save(os.path.join(R, "interior_34_trasera.png"))
    # corte por el eje trasero (plano x = REAR_X)
    def cut(vf, x):
        tm = trimesh.Trimesh(*vf, process=False)
        sl = trimesh.intersections.slice_mesh_plane(tm, [-1, 0, 0], [x, 0, 0], cap=True)
        return np.asarray(sl.vertices), np.asarray(sl.faces)
    sec = [(*cut(body, REAR_X), WHITE), (*cut(roof, REAR_X), ROOFC)]
    for (v, f, c) in wheels[:2]:
        sec.append((*cut((v, f), REAR_X), c))
    for (v, f, c) in comps:
        if v[:, 0].min() < REAR_X:
            sec.append((*cut((v, f), REAR_X), c))
    label(render(sec, 0, 0, size=size), "Corte por el eje trasero (motores N20, pared 1.6 mm, ruedas)").save(os.path.join(R, "corte_eje_trasero.png"))
    sec = [(*cut(body, FRONT_X), WHITE)] + [(*cut((v, f), FRONT_X), c) for (v, f, c) in wheels[2:]]
    label(render(sec, 0, 0, size=size), "Corte por el eje delantero (tornillo M3x20, buje libre)").save(os.path.join(R, "corte_eje_delantero.png"))
    # placas
    p1 = load("placa1_chasis_carroceria.stl")
    p2 = load("placa2_techo_y_4_ruedas.stl")
    bed = trimesh.creation.box(extents=[220, 220, 1.0]); bed.apply_translation([110, 110, -0.5])
    bedm = (np.asarray(bed.vertices), np.asarray(bed.faces), (120, 130, 140))
    label(render([bedm, (*p1, WHITE)], 300, 50, size=size), "Placa 1 en la cama 220x220 - chasis + carroceria").save(os.path.join(R, "placa1.png"))
    label(render([bedm, (p2[0], p2[1], WHITE)], 300, 50, size=size), "Placa 2 en la cama 220x220 - techo + 4 ruedas").save(os.path.join(R, "placa2.png"))
    print("ok")


if __name__ == "__main__":
    main()
