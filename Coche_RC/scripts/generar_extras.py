"""Extras para la v2 (placa 4): parachoques con faros LED, 4 ruedas con canal para banda
de goma y bocina de servo impresa.

- Parachoques: se atornilla por debajo del morro (2 x M3x12 en agujeros de 2,5 mm que se
  taladran en la carroceria ya impresa). Los golpes los recogen 3 nervios que apoyan en
  la cara del morro, no los tornillos. Dos LED de 5 mm entran por detras de la barra.
- Ruedas: mismo buje, disco y agujeros que las de la v1; la banda de rodadura es un canal
  de 14 mm entre dos labios para un anillo de camara de bici o gomas anchas. Radio maximo
  25,6 (< 26 de la v1): con una banda de 1 mm de grosor no cambia ninguna holgura.
- Bocina: doble brazo con agujeros a 14 mm (los de la geometria de la direccion), buje
  para el estriado del SG90/MG90S y tornillo central.

Salida: ../v2/stl/intermedios/_extra_*.stl (coordenadas del coche o de impresion, ver abajo).
"""
import os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(__file__))
from generar_coche import CS, MF, JT, rrect_cs, prism_z, prism_y, box, cyl_z, save, OUT, teardrop_pts
from params_v2 import *

OUT2 = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "v2", "stl", "intermedios")
os.makedirs(OUT2, exist_ok=True)

# ---------------------------------------------------------------- parachoques
BUMP_Z0 = -3.0            # cara inferior de la pestana (bajo el suelo)
BUMP_TAB = (90.0, 113.0, 20.0)      # x0, x1, semiancho de la pestana
BUMP_BAR = (112.0, 117.5, 40.0, 13.0)  # x atras, x delante, semiancho, z arriba
BUMP_SCREWS = [(98.0, 12.0), (98.0, -12.0)]
BUMP_RIBS = [0.0, 13.0, -13.0]
RIB_BACK_X = 107.9        # el morro llega a x 107.6
LED_Y, LED_Z = 28.0, 6.5
LED_D, LED_RIM_D, LED_RIM_DEPTH = 5.2, 6.2, 1.2


def teardrop_x(cy, cz, r, x0, x1):
    """Agujero horizontal a lo largo de X con el vertice hacia arriba."""
    pts = [(cy + u, cz + v) for (u, v) in teardrop_pts(r)]
    m = CS([pts]).extrude(x1 - x0)                 # perfil en (y, z), extruido en z
    return m.rotate([90, 0, 90]).translate([x0, 0, 0])


def build_bumper():
    x0, x1, hw = BUMP_TAB
    tab = prism_z(rrect_cs(x0, x1, -hw, hw, 3.0), BUMP_Z0, 0.0)
    bx0, bx1, bhw, btop = BUMP_BAR
    prof = CS([[(bx0, BUMP_Z0), (bx1, BUMP_Z0), (bx1, btop - 2.5), (bx1 - 2.5, btop), (bx0, btop)]])
    bar = prism_y(prof, -bhw, bhw) ^ prism_z(rrect_cs(bx0 - 10, bx1, -bhw, bhw, 3.0), BUMP_Z0 - 1, btop + 1)
    ribs = [box(RIB_BACK_X, bx0 + 0.5, y - 2.0, y + 2.0, 0.0, 12.0) for y in BUMP_RIBS]
    b = MF.batch_boolean([tab, bar] + ribs, m3_add())
    for (sx, sy) in BUMP_SCREWS:
        b = b - cyl_z(sx, sy, 3.4 / 2, BUMP_Z0 - 1, 1.0, 40)
    for sy in (LED_Y, -LED_Y):
        b = b - teardrop_x(sy, LED_Z, LED_D / 2, bx0 - 1, bx1 + 1)
        b = b - teardrop_x(sy, LED_Z, LED_RIM_D / 2, bx0 - 1, bx0 + LED_RIM_DEPTH)
    return b


def m3_add():
    import manifold3d as m3
    return m3.OpType.Add


# ---------------------------------------------------------------- ruedas
BAND_R, LIP_R = 24.8, 25.6


def build_wheel_band(front=False):
    """Rueda en coordenadas de impresion (w=0 cara exterior en la cama, eje Z)."""
    prof = CS([[(0.0, 0.0), (25.0, 0.0), (LIP_R, 0.6), (LIP_R, 2.2), (BAND_R, 3.0), (BAND_R, 17.0),
                (LIP_R, 17.8), (LIP_R, 19.0), (LIP_R - 1.0, WHEEL_W), (0.0, WHEEL_W)]])
    tire = prof.revolve(160) - cyl_z(0, 0, 16.0, 3.0, WHEEL_W + 1, 96)
    wheel = tire + cyl_z(0, 0, 5.5, 0, WHEEL_W + HUB_EXT, 64)
    for i in range(6):
        win = rrect_cs(7.8, 13.8, -2.6, 2.6, 2.0).rotate(i * 60.0 + 30.0)
        wheel = wheel - prism_z(win, -1, 4)
    if front:
        wheel = wheel - cyl_z(0, 0, 3.8 / 2, -1, 40, 48)
        wheel = wheel - cyl_z(0, 0, 6.5 / 2, -1, 12.0, 48)
    else:
        d = CS.circle(1.6, 48) ^ CS.square([1.1 + 2.0, 4.0]).translate([-2.0, -2.0])
        wheel = wheel - prism_z(d, -1, 40)
    return wheel


# ---------------------------------------------------------------- bocina
HORN_PLATE_T, HORN_HUB_R, HORN_HUB_H = 2.4, 3.9, 4.6
HORN_BORE_D, HORN_FLOOR = 4.8, 1.2
HORN_TIP_R, HORN_HOLE_D = 3.0, 2.2
HORN_Z0 = 3.1             # cara inferior montada (las bieletas llegan a z 3.0)


def build_horn():
    """Coordenadas de impresion = montada salvo traslacion: placa abajo, buje hacia el servo."""
    cs = CS.batch_hull([CS.circle(4.0, 48), CS.circle(HORN_TIP_R, 40).translate([0, HORN_R]),
                        CS.circle(HORN_TIP_R, 40).translate([0, -HORN_R])])
    h = prism_z(cs, 0, HORN_PLATE_T) + cyl_z(0, 0, HORN_HUB_R, 0, HORN_HUB_H, 64)
    h = h - cyl_z(0, 0, HORN_BORE_D / 2, HORN_FLOOR, HORN_HUB_H + 1, 48)
    h = h - cyl_z(0, 0, 2.3 / 2, -1, HORN_FLOOR + 0.5, 24)
    for s in (1, -1):
        h = h - cyl_z(0, s * HORN_R, HORN_HOLE_D / 2, -1, HORN_PLATE_T + 1, 24)
    return h


if __name__ == "__main__":
    for man, name in ((build_bumper(), "_extra_parachoques_montado.stl"),
                      (build_wheel_band(False), "_extra_rueda_banda_trasera.stl"),
                      (build_wheel_band(True), "_extra_rueda_banda_delantera.stl"),
                      (build_horn(), "_extra_bocina.stl")):
        mesh = man.to_mesh()
        import trimesh
        tm = trimesh.Trimesh(np.asarray(mesh.vert_properties)[:, :3], np.asarray(mesh.tri_verts), process=True)
        tm.export(os.path.join(OUT2, name))
        print(name, "watertight", tm.is_watertight, "vol", round(tm.volume, 1), "bbox", np.round(tm.bounds, 2).tolist(),
              "genus", man.genus(), "piezas", len(man.decompose()))
