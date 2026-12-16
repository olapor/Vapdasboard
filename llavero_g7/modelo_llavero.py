"""Llavero "Soy del G7" - 50 x 25 x 5 mm, 2 colores por capas (morado + blanco).
Unidades mm. Z=0 cara trasera (sobre la cama). Y=0 base del manto, Y=50 tope de la anilla.
Alturas pensadas para capa 1 = 0,20 mm y resto 0,12 mm (Z = 0,20 + 0,12*k).
"""
import sys, numpy as np, trimesh
from manifold3d import CrossSection
from shapely.geometry import Polygon, Point, LineString, MultiPolygon
from shapely.geometry.polygon import orient
from shapely.ops import unary_union
from shapely import affinity
from matplotlib.textpath import TextPath
from matplotlib.font_manager import FontProperties

Z_BASE   = 2.96   # placa morada (capas 1-24)
Z_RELIEVE= 3.56   # relieve morado: borde, bola, cuello, pliegues, pedestal (capas 25-29)
Z_TOP    = 5.00   # blanco: letras, rosario, cruz (capas 30-41)
FUENTE   = FontProperties(fname="Pacifico.ttf")

def cs(g):
    ps = [g] if isinstance(g, Polygon) else [p for p in getattr(g, "geoms", []) if isinstance(p, Polygon)]
    loops = []
    for p in ps:
        if p.is_empty: continue
        p = orient(p, 1.0)
        loops.append(np.array(p.exterior.coords[:-1]))
        loops += [np.array(h.coords[:-1]) for h in p.interiors]
    return CrossSection(loops)
def prisma(g, z0, z1): return cs(g).extrude(z1 - z0).translate((0, 0, z0))
C = lambda x, y, r: Point(x, y).buffer(r, 96)
linea = lambda pts, w: LineString(pts).buffer(w/2, 32)
def curva(pts, n=40):           # spline suave por puntos (Catmull-Rom)
    p = np.array(pts, float); p = np.vstack([p[0], p, p[-1]]); out = []
    for i in range(1, len(p)-2):
        for t in np.linspace(0, 1, n, endpoint=False):
            t2, t3 = t*t, t*t*t
            out.append(0.5*((2*p[i]) + (-p[i-1]+p[i+1])*t + (2*p[i-1]-5*p[i]+4*p[i+1]-p[i+2])*t2 + (-p[i-1]+3*p[i]-3*p[i+1]+p[i+2])*t3))
    out.append(p[-2]); return out
espejo = lambda g: affinity.scale(g, -1, 1, origin=(0, 0))

def texto(s, cx, cy, ancho, alto, libre=False):
    tp = TextPath((0, 0), s, size=10, prop=FUENTE)
    g = Polygon()
    for poly in sorted([Polygon(p).buffer(0) for p in tp.to_polygons() if len(p) > 2], key=lambda p: -p.area):
        g = g.difference(poly) if any(q.contains(poly) for q in getattr(g, "geoms", [g]) if not q.is_empty) else g.union(poly)
    x0, y0, x1, y1 = g.bounds; kx, ky = ancho/(x1-x0), alto/(y1-y0)
    if not libre: kx = ky = min(kx, ky)
    g = affinity.scale(g, kx, ky, origin=(0, 0)); x0, y0, x1, y1 = g.bounds
    return affinity.translate(g, cx-(x0+x1)/2, cy-(y0+y1)/2).buffer(0)

# ---------------- SILUETA ----------------
lado = curva([(12.5, 0), (12.25, 5), (11.7, 11), (10.9, 17), (9.8, 23), (8.6, 29), (7.4, 34), (6.6, 37)], 30)
manto = Polygon([(-x, y) for x, y in reversed(lado)] + lado).buffer(0)
cabeza = C(0, 38.8, 6.8)                                   # capucha / cabeza redonda
cruz = unary_union([Polygon([(10.15, 0.55), (11.35, 0.55), (11.35, 5.9), (10.15, 5.9)]),
                    Polygon([(8.8, 3.55), (12.75, 3.55), (12.75, 4.65), (8.8, 4.65)])])
cuerpo = unary_union([manto, cabeza]).buffer(0.9, 64).buffer(-0.9, 64).buffer(-0.35, 64).buffer(0.35, 64)
cuello = Polygon([(-1.9, 44.4), (1.9, 44.4), (1.9, 46.4), (-1.9, 46.4)])
anilla_c = (0, 47.0); anilla = C(*anilla_c, 3.0); hueco_anilla = C(*anilla_c, 1.55)
silueta = unary_union([cuerpo, cuello, anilla, cruz.buffer(0.4, 32)]).difference(hueco_anilla)

# ---------------- BLANCO ----------------
soydel = texto("Soy del", 0.9, 23.0, 16.8, 6.6, libre=True).buffer(0.13, 32)
g7     = texto("G7", 0.2, 12.3, 16.0, 13.4, libre=True).buffer(0.15, 32)
cuentas_xy = [(7.9, 18.4), (10.0, 17.5), (10.75, 15.7), (10.6, 13.75), (10.45, 11.8), (10.35, 9.85), (10.4, 7.85)]
cuentas = unary_union([C(x, y, 0.72) for x, y in cuentas_xy])
blanco_2d = unary_union([soydel, g7, cuentas, cruz]).buffer(0)

# ---------------- RELIEVE MORADO ----------------
borde = unary_union([cuerpo.difference(cuerpo.buffer(-0.85, 64)), Polygon([(-14, -1), (14, -1), (14, 1.1), (-14, 1.1)]).intersection(cuerpo)])
bola_c, bola_r = (0, 42.0), 3.05
bola = C(*bola_c, bola_r)
surcos = []
for t in np.radians([-50, -22, 0, 22, 50]):                 # meridianos (rejilla esférica)
    x = bola_r*np.sin(t); surcos.append(linea([(x, bola_c[1]-4), (x, bola_c[1]+4)], 0.42))
for t in np.radians([-50, -22, 0, 22, 50]):                 # paralelos
    y = bola_c[1] + bola_r*np.sin(t); surcos.append(linea([(-4, y), (4, y)], 0.42))
bola = bola.difference(unary_union(surcos))
perlas = unary_union([C(4.15*np.cos(a), bola_c[1]+4.15*np.sin(a), 0.55) for a in np.radians(np.arange(-28, 209, 18))])
cuello_manto = C(0, 39.6, 5.9).difference(C(0, 41.6, 4.55)).intersection(Polygon([(-7, 30), (7, 30), (7, 41.2), (-7, 41.2)]))
corazon = Polygon(curva([(0, 28.6), (-1.6, 31.0), (-2.3, 33.0), (-1.2, 34.3), (0, 33.4), (1.2, 34.3), (2.3, 33.0), (1.6, 31.0), (0, 28.6)], 12))
corazon = corazon.buffer(0).exterior.buffer(0.35)
pliegues_izq = [curva([(-1.6, 33.7), (-4.3, 28.0), (-7.4, 20.5), (-10.2, 11.0)]),
                curva([(-4.6, 34.8), (-7.0, 29.0), (-9.3, 21.5)]),
                curva([(-0.5, 1.0), (-4.6, 4.4), (-8.6, 9.2), (-10.8, 14.2)]),
                curva([(-6.2, 0.9), (-9.6, 4.6), (-11.2, 7.8)])]
pliegues = unary_union([linea(p, 0.7) for p in pliegues_izq])
pliegues = unary_union([pliegues, espejo(pliegues.intersection(Polygon([(-20, 20), (0, 20), (0, 40), (-20, 40)]))),
                        linea(curva([(0.5, 1.0), (4.0, 3.6), (7.2, 7.0)]), 0.7)])
cadena = linea(curva(cuentas_xy + [(10.6, 6.6)]), 0.5)      # cadena del rosario (morada)
relieve = unary_union([borde, bola, perlas, cuello_manto, corazon, pliegues, cadena]).intersection(cuerpo)
relieve = unary_union([relieve, blanco_2d.buffer(0.05)])      # pedestal bajo el blanco
relieve = relieve.difference(blanco_2d.buffer(0.45)).union(blanco_2d)   # separa pliegues de las letras

pieza = prisma(silueta, 0, Z_BASE) + prisma(relieve, Z_BASE, Z_RELIEVE) + prisma(blanco_2d, Z_RELIEVE, Z_TOP)
m = pieza.to_mesh(); tm = trimesh.Trimesh(m.vert_properties[:, :3], m.tri_verts)
tm.export(sys.argv[1] if len(sys.argv) > 1 else "llavero_G7.stl")
b = tm.bounds
print(f"X {b[1][0]-b[0][0]:.2f}  Y {b[1][1]-b[0][1]:.2f}  Z {b[1][2]:.2f} mm  estanco={tm.is_watertight}  vol={tm.volume/1000:.2f} cm3")
for n, g in (("Soy del", soydel), ("G7", g7)): print(n, [round(v, 1) for v in g.bounds])
