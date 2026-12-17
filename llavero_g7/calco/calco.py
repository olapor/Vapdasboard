"""Calca la foto del llavero y genera un modelo 3D por mapa de alturas (morado + blanco)."""
import cv2, numpy as np, trimesh, sys
from scipy import ndimage as ndi
from skimage import measure

ALTO_MM, ANCHO_MM = 50.0, 25.0
CEL = 0.06                     # tamaño de celda del mapa (mm)
Z_PLACA, Z_MORADO_MAX, Z_BLANCO_MIN, Z_TOP = 1.6, 3.56, 4.2, 5.0

im = cv2.imread('foto.png'); hsv = cv2.cvtColor(im, cv2.COLOR_BGR2HSV)
H, S, V = [hsv[..., i].astype(np.float32) for i in range(3)]
morado = (S > 70) & (H > 125) & (H < 160) & (V > 30)
lab, n = ndi.label(morado); big = np.argmax(ndi.sum(morado, lab, range(1, n+1))) + 1
pieza = lab == big
ys, xs = np.where(pieza); y0, y1, x0, x1 = ys.min(), ys.max(), xs.min(), xs.max()
relleno = ndi.binary_fill_holes(pieza)
# agujero de la anilla = hueco blanco cerca del tope
blanco = relleno & ~ndi.binary_dilation(morado, iterations=1)
lb, nb = ndi.label(blanco)
keep = np.zeros_like(blanco)
for i in range(1, nb+1):
    comp = lb == i; a = comp.sum(); cy = np.where(comp)[0].mean()
    if cy < y0 + 0.10*(y1-y0) and a > 2000:           # agujero de la anilla
        relleno &= ~comp; continue
    if a > 600 and cy > y0 + 0.36*(y1-y0):  # letras / rosario (descarta brillos de la bola)
        keep |= comp
from skimage.morphology import remove_small_holes
blanco = remove_small_holes(keep, 80) & relleno

# --- remuestreo a la rejilla en mm ---
sx, sy = (x1-x0)/ANCHO_MM, (y1-y0)/ALTO_MM            # px por mm
nx, ny = int(ANCHO_MM/CEL)+1, int(ALTO_MM/CEL)+1
gx = x0 + np.arange(nx)*CEL*sx; gy = y1 - np.arange(ny)*CEL*sy   # y hacia arriba
GX, GY = np.meshgrid(gx, gy)
def muestra(img, order=1): return ndi.map_coordinates(img.astype(np.float32), [GY, GX], order=order, mode='constant')
m_pieza = muestra(relleno) > 0.5
m_blanco = muestra(blanco) > 0.5
v = muestra(cv2.GaussianBlur(V, (0, 0), 2.0))          # luminosidad suavizada del morado
# en zonas blancas el V no sirve: rellena con el morado cercano
idx = ndi.distance_transform_edt(m_blanco, return_distances=False, return_indices=True)
v = v[tuple(idx)]
vin = v[m_pieza & ~m_blanco]; lo, hi = np.percentile(vin, 2), np.percentile(vin, 99)
rel = np.clip((v-lo)/(hi-lo), 0, 1) ** 0.9
h_morado = Z_PLACA + 0.25 + (Z_MORADO_MAX-0.08-Z_PLACA-0.25)*rel
# borde redondeado de la silueta (como en la foto)
d_borde = ndi.distance_transform_edt(m_pieza)*CEL
h_morado = np.minimum(h_morado, Z_PLACA + 0.2 + 1.2*np.sqrt(np.clip(d_borde/0.9, 0, 1)))
# anilla: placa plana algo más fina
anilla = (np.arange(ny)[:, None]*CEL) > ALTO_MM - 6.2

# letras blancas "abombadas"
d_bl = ndi.distance_transform_edt(m_blanco)*CEL
h_blanco = Z_BLANCO_MIN + (Z_TOP-Z_BLANCO_MIN)*np.sqrt(np.clip(d_bl/0.55, 0, 1))
h = np.where(m_blanco, h_blanco, h_morado)
h = np.where(m_pieza, h, 0)
np.save('alturas.npy', h); np.save('m_blanco_g.npy', m_blanco); np.save('m_pieza_g.npy', m_pieza)

# --- malla estanca por marching cubes ---
dz = 0.04; nz = int((Z_TOP+0.3)/dz)
sd = (ndi.distance_transform_edt(m_pieza) - ndi.distance_transform_edt(~m_pieza))*CEL   # distancia firmada XY
sd = ndi.gaussian_filter(sd, 0.7)
hs = ndi.gaussian_filter(h, 0.6); hs = np.where(m_blanco, np.maximum(hs, Z_MORADO_MAX+0.01), hs)
zz = (np.arange(nz)*dz)[None, None, :] - dz
f = np.minimum(np.minimum(sd[..., None], (hs[..., None]-zz)), zz)   # >0 dentro
f = np.pad(f, 1, constant_values=-1)
verts, faces, _, _ = measure.marching_cubes(f, 0.0, spacing=(CEL, CEL, dz))
verts -= np.array([CEL, CEL, dz]); verts[:, 2] -= dz
import fast_simplification
v2, f2 = fast_simplification.simplify(verts[:, [1, 0, 2]].astype(np.float32), faces[:, [0, 2, 1]].astype(np.int32), target_reduction=0.85)
tm = trimesh.Trimesh(v2, f2, process=True)
tm.merge_vertices(); tm.update_faces(tm.nondegenerate_faces()); tm.remove_unreferenced_vertices()
trimesh.repair.fix_normals(tm); trimesh.repair.fill_holes(tm)
tm = max(tm.split(only_watertight=False), key=lambda p: len(p.faces))
tm.apply_translation([0, 0, -tm.bounds[0][2]])
if tm.volume < 0: tm.invert()
tm.export(sys.argv[1] if len(sys.argv) > 1 else 'llavero_G7_calco.stl')
b = tm.bounds; print("bounds", b.round(2).tolist(), "estanco", tm.is_watertight, "caras", len(tm.faces), "vol cm3", round(tm.volume/1000, 2))
