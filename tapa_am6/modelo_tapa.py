"""Tapa de encendido AM6 (Rieju MRT 50 2020) - modelo paramétrico para impresión en 3 colores.
Unidades: mm. Z=0 es la cara que apoya en el motor (va sobre la cama).
Cambia los valores de PARAMETROS y vuelve a ejecutar para regenerar el STL.
"""
import sys, numpy as np
from manifold3d import Manifold, CrossSection
from shapely.geometry.polygon import orient
from matplotlib.textpath import TextPath
from matplotlib.font_manager import FontProperties
from shapely.geometry import Polygon, MultiPolygon, Point
from shapely.ops import unary_union
from shapely import affinity

# ---------------- PARAMETROS ----------------
NOMBRE      = sys.argv[1] if len(sys.argv) > 1 else "MRT 50"
R_CUERPO    = 71.0    # Ø142 mm publicado
ALTO_TOTAL  = 180.0   # alto total publicado (círculo + lóbulo inferior)
R_AGUJERO   = 2.75    # Ø5,5 mm, paso para tornillo M5
R_OREJA     = 7.0
# 5 agujeros (ángulo en grados desde la derecha, sentido antihorario; radio desde el centro)
AGUJEROS    = [(65, 76), (170, 76), (215, 74), (-20, 76)]
AGUJERO_LOBULO = (6.0, -97.0)   # punta del lóbulo (alto total ≈ 180 mm)
CAPA        = 0.20
Z_PLACA     = 4.0     # placa negra (contorno + orejas)
Z_NEGRO     = 14.0    # fin del negro -> empieza azul (múltiplo de CAPA)
Z_AZUL      = 16.4    # fin del azul  -> empieza blanco
Z_BLANCO    = 17.6    # altura total
R_HUECO     = 56.0    # hueco interior para el volante magnético
PROF_HUECO  = 10.0    # profundidad del hueco (medir en la moto!)
H_OREJA     = 12.0    # altura de las torretas de los tornillos
# --------------------------------------------

def cs(poly):
    polys = [poly] if isinstance(poly, Polygon) else list(poly.geoms)
    loops = []
    for p in polys:
        p = orient(p, 1.0)
        loops.append(np.array(p.exterior.coords[:-1]))
        for h in p.interiors:
            loops.append(np.array(h.coords[:-1]))
    return CrossSection(loops)

def prisma(poly, z0, z1):
    return cs(poly).extrude(z1 - z0).translate((0, 0, z0))

circ = lambda x, y, r: Point(x, y).buffer(r, 128)
pol = lambda a, r: (r*np.cos(np.radians(a)), r*np.sin(np.radians(a)))

hoyos = [pol(a, r) for a, r in AGUJEROS] + [AGUJERO_LOBULO]
lobulo_tip = (AGUJERO_LOBULO[0], AGUJERO_LOBULO[1])
cuerpo = unary_union([circ(0, 0, R_CUERPO), circ(*lobulo_tip, 9.0)]).convex_hull
cuerpo = unary_union([circ(0, 0, R_CUERPO), cuerpo.intersection(circ(0, -40, 75))]).convex_hull
contorno = unary_union([cuerpo] + [circ(x, y, R_OREJA) for x, y in hoyos]).buffer(1.5).buffer(-1.5)
miny, maxy = contorno.bounds[1], contorno.bounds[3]

agujeros = unary_union([circ(x, y, R_AGUJERO) for x, y in hoyos])
cuerpo_alto = cuerpo.buffer(-7)

# --- NEGRO ---
negro = prisma(contorno.difference(agujeros), 0, Z_PLACA)
negro += prisma(cuerpo_alto, Z_PLACA, Z_NEGRO)
for x, y in hoyos:
    negro += prisma(circ(x, y, R_OREJA - 0.5).difference(circ(x, y, R_AGUJERO)), 0, H_OREJA)
negro -= prisma(circ(0, 0, R_HUECO), -1, PROF_HUECO)          # hueco del volante
for x, y in hoyos:                                              # agujeros pasantes
    negro -= prisma(circ(x, y, R_AGUJERO), -1, Z_BLANCO + 1)

# --- AZUL: aro + tapa central, misma altura (ningún azul por encima del cambio a blanco) ---
azul = prisma(circ(0, 0, 60), Z_NEGRO, Z_AZUL)
azul -= prisma(circ(0, 0, 46).difference(circ(0, 0, 44)), Z_AZUL - 1.2, Z_AZUL + 1)  # surco aro/tapa
for i in range(8):                                              # 8 ventilaciones ovaladas (rebaje)
    a = 22.5 + i*45
    ov = affinity.rotate(affinity.scale(circ(0, 0, 1), 6.5, 2.6), a, origin=(0, 0))
    ov = affinity.translate(ov, *pol(a, 53))
    azul -= prisma(ov, Z_AZUL - 1.2, Z_AZUL + 1)
for i in range(4):                                              # 4 "tornillos" del aro (rebaje)
    azul -= prisma(circ(*pol(45 + i*90, 53), 2.4), Z_AZUL - 0.8, Z_AZUL + 1)
# hexágonos decorativos rebajados en la tapa central (zona sin texto)
hexs = []
for i in range(-8, 9):
    for j in range(-8, 9):
        x = i*7.0 + (3.5 if j % 2 else 0); y = j*6.06
        if np.hypot(x, y) < 39 and abs(y) > 13:
            hexs.append(Point(x, y).buffer(3.0, 1).boundary.buffer(0.45) if False else
                        Polygon([(x+3.0*np.cos(np.radians(60*k+30)), y+3.0*np.sin(np.radians(60*k+30))) for k in range(6)]).exterior.buffer(0.4))
if hexs:
    azul -= prisma(unary_union(hexs), Z_AZUL - 0.6, Z_AZUL + 1)

# --- BLANCO: nombre en relieve sobre la tapa azul ---
fp = FontProperties(family="DejaVu Sans", weight="bold")
tp = TextPath((0, 0), NOMBRE, size=10, prop=fp)
polys = []
for p in tp.to_polygons():
    if len(p) >= 3: polys.append(Polygon(p).buffer(0))
glifos = None
for p in sorted(polys, key=lambda p: -p.area):     # contornos exteriores vs. huecos (o, a, e...)
    if glifos is None: glifos = p
    elif glifos.contains(p.representative_point()) and any(q.contains(p) for q in ([glifos] if isinstance(glifos, Polygon) else glifos.geoms)):
        glifos = glifos.difference(p)
    else: glifos = glifos.union(p)
minx, mny, maxx, mxy = glifos.bounds
esc = min(66.0/(maxx-minx), 17.0/(mxy-mny))
glifos = affinity.scale(glifos, esc, esc, origin=(0, 0))
minx, mny, maxx, mxy = glifos.bounds
glifos = affinity.translate(glifos, -(minx+maxx)/2, -(mny+mxy)/2).buffer(0)
blanco = prisma(glifos, Z_AZUL, Z_BLANCO)
# barra fina bajo y sobre el texto (emblema)
for yy in (-12.5, 12.5):
    blanco += prisma(Polygon([(-30, yy-0.9), (30, yy-0.9), (30, yy+0.9), (-30, yy+0.9)]), Z_AZUL, Z_BLANCO)

pieza = negro + azul + blanco
m = pieza.to_mesh()
import trimesh
tm = trimesh.Trimesh(m.vert_properties[:, :3], m.tri_verts)
out = sys.argv[2] if len(sys.argv) > 2 else "tapa_am6.stl"
tm.export(out)
b = tm.bounds
print(f"Texto: {NOMBRE!r}  ancho texto {glifos.bounds[2]-glifos.bounds[0]:.1f} mm")
print(f"Medidas: X {b[1][0]-b[0][0]:.1f}  Y {b[1][1]-b[0][1]:.1f}  Z {b[1][2]-b[0][2]:.2f} mm  estanco={tm.is_watertight}  vol={tm.volume/1000:.1f} cm3")
print("Agujeros (x,y):", [(round(x,1), round(y,1)) for x, y in hoyos])
