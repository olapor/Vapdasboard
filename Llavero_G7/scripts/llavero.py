"""Llavero "Soy del G7" v2: silueta de Virgen con manto, texto y rosario en relieve.

Dos colores con una sola boquilla: la base (azul) llega a z = BASE y todo lo que hay encima
(relieve, en blanco) empieza en la capa siguiente; el G-code lleva un M600 (cambio de filamento)
justo en ese punto.

Medidas en mm. Ejes: X ancho, Y alto (el aro arriba), Z grosor.
Salida: ../stl/llavero_g7_base.stl, ../stl/llavero_g7_relieve.stl, ../stl/llavero_g7.stl
"""
import os, sys
import numpy as np
import shapely
from shapely.geometry import Polygon, MultiPolygon, Point, LineString, box
from shapely.ops import unary_union
from shapely.affinity import translate, scale
from matplotlib.textpath import TextPath
from matplotlib.font_manager import FontProperties
from matplotlib.path import Path
import manifold3d as m3
import trimesh

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, ".."))
FONT = FontProperties(fname=os.path.join(ROOT, "fuentes", "Pacifico-Regular.ttf"))
FONT_G7 = FontProperties(fname=os.path.join(ROOT, "fuentes", os.environ.get("G7_FONT", "KaushanScript-Regular.ttf")))

# ------------------------------------------------------------------ medidas
BASE = 3.08          # grosor de la base: 0.20 + 18 x 0.16
RELIEF = 1.60        # altura del relieve: 10 capas de 0.16
RIM_W = 1.6          # marco blanco alrededor
MIN_STROKE = 1.0     # trazo minimo del relieve (2,5 lineas de 0,4)

HEAD_C, HEAD_R = (0.0, 56.0), 12.0
LOOP_C, LOOP_R, LOOP_HOLE = (0.0, 69.5), 5.5, 2.25      # agujero de 4,5 mm para la anilla
MANTLE_TOP, MANTLE_BOT = 47.0, 0.0
MANTLE_HW_TOP, MANTLE_HW_BOT = 10.5, 24.0


def mantle():
    """Manto acampanado: lados ligeramente convexos y esquinas de abajo redondeadas."""
    ys = np.linspace(MANTLE_BOT, MANTLE_TOP, 40)
    t = (ys - MANTLE_BOT) / (MANTLE_TOP - MANTLE_BOT)
    hw = MANTLE_HW_BOT + (MANTLE_HW_TOP - MANTLE_HW_BOT) * t + 2.2 * np.sin(np.pi * t)
    pts = [(-w, y) for w, y in zip(hw, ys)][::-1] + [(w, y) for w, y in zip(hw, ys)]
    p = Polygon(pts)
    return p.buffer(-3.0, join_style="round").buffer(3.0, join_style="round")


def silhouette():
    head = Point(HEAD_C).buffer(HEAD_R, 128)
    loop = Point(LOOP_C).buffer(LOOP_R, 96)
    neck = box(-7.0, MANTLE_TOP - 4, 7.0, HEAD_C[1])
    s = unary_union([mantle(), head, loop, neck])
    s = s.buffer(1.5, join_style="round").buffer(-1.5, join_style="round")     # cuello suave
    return s.difference(Point(LOOP_C).buffer(LOOP_HOLE, 64))


def text_poly(txt, height, center, bold=0.0, font=None):
    """Texto en Pacifico como poligonos de shapely, alto de mayuscula = height, centrado en center."""
    tp = TextPath((0, 0), txt, size=10, prop=font or FONT)
    contours, cur = [], []
    for seg, code in tp.iter_bezier():              # curvas de Bezier muestreadas finas (12 tramos)
        if code == Path.MOVETO:
            if len(cur) >= 3: contours.append(cur)
            cur = [tuple(seg.control_points[0])]
        elif code == Path.CLOSEPOLY:
            if len(cur) >= 3: contours.append(cur)
            cur = []
        else:
            pts = seg(np.linspace(0, 1, 13)[1:])
            cur += [tuple(q) for q in np.atleast_2d(pts)]
    if len(cur) >= 3: contours.append(cur)
    fills, holes = [], []
    for c in contours:
        c = np.asarray(c)
        a = 0.5 * np.sum(c[:-1, 0] * c[1:, 1] - c[1:, 0] * c[:-1, 1]) + 0.5 * (c[-1, 0] * c[0, 1] - c[0, 0] * c[-1, 1])
        (fills if a < 0 else holes).append(Polygon(c).buffer(0))   # TrueType: exterior en sentido horario
    g = unary_union(fills).difference(unary_union(holes)) if holes else unary_union(fills)
    b = g.bounds
    k = height / (b[3] - b[1])
    g = scale(g, k, k, origin=(0, 0))
    b = g.bounds
    g = g.buffer(bold, join_style="round") if bold else g
    b = g.bounds
    return translate(g, center[0] - (b[0] + b[2]) / 2, center[1] - (b[1] + b[3]) / 2)


def stroke(points, w):
    return LineString(points).buffer(w / 2, cap_style="round", join_style="round")


def relief_shapes(sil):
    inner = sil.buffer(-RIM_W)
    rim = sil.difference(inner)
    face = Point(HEAD_C).buffer(HEAD_R - 3.6, 96)
    face_ring = face.buffer(1.2).difference(face)                           # contorno de la cara
    # cuello del manto en V (como en el original), dos lineas
    collar = unary_union([stroke([(-8.0, 44.6), (0, 40.0), (8.0, 44.6)], 1.4),
                          stroke([(-6.0, 41.4), (0, 37.2), (6.0, 41.4)], 1.3)])
    crown = unary_union([Polygon([(-4.6, 59.0), (4.6, 59.0), (5.2, 63.2), (2.6, 61.0), (0, 64.0), (-2.6, 61.0), (-5.2, 63.2)]),
                         box(-4.6, 58.0, 4.6, 59.6)])
    soy = text_poly("Soy del", 10.0, (-4.0, 30.4), bold=0.3)
    g7 = text_poly("G7", 19.5, (-4.0, 13.6), bold=0.3, font=FONT_G7)
    # rosario: cuentas por el lado derecho y cruz abajo
    beads = []
    # el rosario sigue el borde derecho del manto, a 2 mm del marco
    track = sil.buffer(-(RIM_W + 0.6 + 1.4 + 0.6), join_style="round").exterior.coords
    pts = sorted([(x, y) for x, y in track if x > 5 and 14.5 < y < 37.0], key=lambda q: -q[1])
    path = LineString(pts)
    for d in np.linspace(0, path.length, 9):
        q = path.interpolate(d); beads.append(Point(q.x, q.y).buffer(1.4, 32))
    cord = stroke(list(path.coords), 1.0)
    cx, cy = pts[-1][0] - 0.5, 8.4
    cross = unary_union([box(cx - 0.9, cy - 4.6, cx + 0.9, cy + 4.6), box(cx - 3.0, cy + 0.8, cx + 3.0, cy + 2.6)])
    deco = unary_union([face_ring, crown, collar, soy, g7, cord] + beads + [cross]).intersection(inner.buffer(-0.6))
    return rim, deco


def to_cs(geom):
    geom = shapely.geometry.polygon.orient(geom) if isinstance(geom, Polygon) else geom
    parts = [geom] if isinstance(geom, Polygon) else list(geom.geoms)
    contours = []
    for p in parts:
        p = shapely.geometry.polygon.orient(p)
        contours.append(np.asarray(p.exterior.coords)[:-1])
        for h in p.interiors:
            contours.append(np.asarray(h.coords)[:-1])
    return m3.CrossSection(contours)      # exterior CCW, agujeros CW (regla Positive)


def to_tm(man):
    m = man.to_mesh()
    return trimesh.Trimesh(np.asarray(m.vert_properties)[:, :3], np.asarray(m.tri_verts), process=True)


def build():
    sil = silhouette()
    rim, deco = relief_shapes(sil)
    top = unary_union([rim, deco])
    top = top.buffer(-0.45, join_style="round").buffer(0.45, join_style="round")   # quita restos < 0,9 mm
    # comprobar trazos minimos: lo que desaparece al erosionar MIN_STROKE/2 es demasiado fino
    thin = top.difference(top.buffer(-MIN_STROKE / 2).buffer(MIN_STROKE / 2 + 0.02))
    base = to_cs(sil).extrude(BASE)
    rel = to_cs(top).extrude(RELIEF).translate([0, 0, BASE])
    return sil, top, thin, base, rel


if __name__ == "__main__":
    sil, top, thin, base, rel = build()
    S = os.path.join(ROOT, "stl"); os.makedirs(S, exist_ok=True)
    for man, n in ((base, "llavero_g7_base.stl"), (rel, "llavero_g7_relieve.stl"), (base + rel, "llavero_g7.stl")):
        tm = to_tm(man); tm.export(os.path.join(S, n))
        print(n, "watertight", tm.is_watertight, "bbox", np.round(tm.bounds, 2).tolist(), "cuerpos", len(man.decompose()))
    b = sil.bounds
    print(f"tamano {b[2]-b[0]:.1f} x {b[3]-b[1]:.1f} mm, grosor {BASE+RELIEF:.2f} (base {BASE}, relieve {RELIEF})")
    print(f"zonas de relieve mas finas que {MIN_STROKE} mm: {thin.area:.2f} mm2 de {top.area:.0f} mm2")
