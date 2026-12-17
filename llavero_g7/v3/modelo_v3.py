"""Llavero G7 v3: 80 x 40 mm, relieve en escalones calcado de la foto, letras blancas altas."""
import cv2, numpy as np, trimesh, sys
from scipy import ndimage as ndi
from skimage.morphology import remove_small_holes, remove_small_objects, disk
from shapely.geometry import Polygon, MultiPolygon
from shapely.ops import unary_union
from shapely.geometry.polygon import orient
from shapely import affinity
from manifold3d import CrossSection

ALTO, ANCHO = 80.0, 40.0
# alturas alineadas a capas: 1.ª 0,20 + 0,12*k
Z_SURCO, Z_FONDO, Z_ALTO, Z_TOP = 2.36, 3.08, 4.04, 6.20
U_SURCO, U_ALTO = -9.0, 6.0          # umbrales del mapa de detalle

im = cv2.imread('foto.png'); hsv = cv2.cvtColor(im, cv2.COLOR_BGR2HSV)
H, S, V = [hsv[..., i].astype(np.float32) for i in range(3)]
morado = (S > 70) & (H > 125) & (H < 160) & (V > 30)
lab, n = ndi.label(morado); pieza = lab == (np.argmax(ndi.sum(morado, lab, range(1, n+1))) + 1)
ys, xs = np.where(pieza); y0, y1, x0, x1 = ys.min(), ys.max(), xs.min(), xs.max()
pxmm = (y1 - y0) / ALTO
relleno = ndi.binary_fill_holes(pieza)
blanco = relleno & ~ndi.binary_dilation(morado, iterations=1)
lb, nb = ndi.label(blanco); keep = np.zeros_like(blanco)
for i in range(1, nb+1):
    comp = lb == i; a = comp.sum(); cy = np.where(comp)[0].mean()
    if cy < y0 + 0.10*(y1-y0) and a > 2000: relleno &= ~comp; continue
    if a > 600 and cy > y0 + 0.36*(y1-y0): keep |= comp
blanco = remove_small_holes(keep, 80) & relleno

det = V - cv2.GaussianBlur(V, (0, 0), 12); det = cv2.GaussianBlur(det, (0, 0), 1.5)
r = lambda mm: max(1, int(round(mm * pxmm)))      # mm -> px
interior = ndi.binary_erosion(relleno, structure=disk(r(1.0)))
surco = (det < U_SURCO) & interior
surco = ndi.binary_opening(surco, structure=disk(r(0.15)))
surco = ndi.binary_dilation(surco, structure=disk(r(0.12)))
surco = remove_small_objects(surco, r(0.6)**2*4)
alto = (det > U_ALTO) & relleno & ~surco
alto = ndi.binary_closing(alto, structure=disk(r(0.25)))
alto = ndi.binary_opening(alto, structure=disk(r(0.3)))
alto = remove_small_objects(alto, r(0.7)**2*3)
alto = remove_small_holes(alto, r(0.5)**2*3)
borde = relleno & ~ndi.binary_erosion(relleno, structure=disk(r(1.3)))   # borde levantado
alto = (alto | borde) & ~surco
# separación alrededor de las letras (las letras destacan sobre el fondo)
halo = ndi.binary_dilation(blanco, structure=disk(r(0.6))) & ~blanco
alto &= ~halo; surco &= ~blanco
np.save('mascaras.npy', np.stack([relleno, surco, alto, blanco]))

def poligonos(mask, simplif=0.04):
    m = mask.astype(np.uint8)*255
    cs, hier = cv2.findContours(m, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)
    polys = []
    if hier is None: return Polygon()
    hier = hier[0]
    for i, c in enumerate(cs):
        if hier[i][3] != -1 or len(c) < 3: continue
        ext = c[:, 0, :].astype(float)
        holes = []; j = hier[i][2]
        while j != -1:
            if len(cs[j]) >= 3: holes.append(cs[j][:, 0, :].astype(float))
            j = hier[j][0]
        p = Polygon(ext, holes).buffer(0)
        if not p.is_empty: polys.append(p)
    g = unary_union(polys)
    # px -> mm (y hacia arriba), ancho escalado a ANCHO
    sx = ANCHO / (x1 - x0); sy = ALTO / (y1 - y0)
    g = affinity.affine_transform(g, [sx, 0, 0, -sy, -x0*sx, y1*sy])
    return g.simplify(simplif).buffer(0)

def prisma(g, z0, z1):
    ps = [g] if isinstance(g, Polygon) else [p for p in getattr(g, 'geoms', []) if isinstance(p, Polygon)]
    loops = []
    for p in ps:
        if p.is_empty or p.area < 0.01: continue
        p = orient(p, 1.0); loops.append(np.array(p.exterior.coords[:-1]))
        loops += [np.array(h.coords[:-1]) for h in p.interiors]
    return CrossSection(loops).extrude(z1 - z0).translate((0, 0, z0))

P_sil = poligonos(relleno); P_sur = poligonos(surco); P_alt = poligonos(alto); P_bla = poligonos(blanco, 0.03)
pieza3d = prisma(P_sil, 0, Z_SURCO) + prisma(P_sil.difference(P_sur), Z_SURCO, Z_FONDO) \
        + prisma(P_alt.union(P_bla).intersection(P_sil), Z_FONDO, Z_ALTO) + prisma(P_bla, Z_ALTO, Z_TOP)
m = pieza3d.to_mesh(); tm = trimesh.Trimesh(m.vert_properties[:, :3], m.tri_verts)
tm.export(sys.argv[1] if len(sys.argv) > 1 else 'llavero_G7_v3.stl')
b = tm.bounds; print('medidas', (b[1]-b[0]).round(2), 'estanco', tm.is_watertight, 'caras', len(tm.faces))
import pickle; pickle.dump(dict(sil=P_sil, sur=P_sur, alt=P_alt, bla=P_bla), open('poligonos.pkl', 'wb'))
