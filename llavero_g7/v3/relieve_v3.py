"""Llavero G7 v3b: 80x40 mm. Relieve continuo a partir del contraste local de la foto (crestas y surcos marcados)."""
import cv2, numpy as np, trimesh, sys
from scipy import ndimage as ndi
from skimage import measure
from skimage.morphology import disk
m = np.load('mascaras.npy'); relleno, blanco = m[0], m[3]
im = cv2.imread('foto.png'); V = cv2.cvtColor(im, cv2.COLOR_BGR2HSV)[..., 2].astype(np.float32)
ys, xs = np.where(relleno); y0, y1, x0, x1 = ys.min(), ys.max(), xs.min(), xs.max()
ALTO, ANCHO, CEL, DZ = 80.0, 40.0, 0.07, 0.05
Z_MIN, Z_MAXM, Z_BL0, Z_TOP = 2.2, 3.98, 4.04, 6.2
det = V - cv2.GaussianBlur(V, (0, 0), 14)
det = cv2.GaussianBlur(det, (0, 0), 2.2)
nx, ny = int(ANCHO/CEL)+1, int(ALTO/CEL)+1
GX, GY = np.meshgrid(x0 + np.arange(nx)*CEL*(x1-x0)/ANCHO, y1 - np.arange(ny)*CEL*(y1-y0)/ALTO)
mues = lambda a: ndi.map_coordinates(a.astype(np.float32), [GY, GX], order=1)
mp = mues(relleno) > 0.5; mb = mues(blanco) > 0.5; d = mues(det)
mid = (Z_MIN + Z_MAXM)/2; amp = (Z_MAXM - Z_MIN)/2
h = mid + amp*np.tanh(d/14.0)
db = ndi.distance_transform_edt(mp)*CEL                       # borde redondeado y levantado
h = np.where(db < 1.4, np.maximum(h, Z_MAXM - 0.35*(db/1.4)**2 - 0.05), h)
h = np.minimum(h, Z_MIN + 1.5 + 2*db)                          # canto exterior suave
h = np.clip(h, Z_MIN, Z_MAXM)
dl = ndi.distance_transform_edt(mb)*CEL
h = np.where(mb, Z_BL0 + 0.3 + (Z_TOP - Z_BL0 - 0.3)*np.sqrt(np.clip(dl/0.45, 0, 1)), h)
h[~mp] = 0
np.save('alturas_v3.npy', h); np.save('mb_v3.npy', mb); np.save('mp_v3.npy', mp)
sd = ndi.gaussian_filter((ndi.distance_transform_edt(mp) - ndi.distance_transform_edt(~mp))*CEL, 0.6).astype(np.float32)
hs = ndi.gaussian_filter(h, 0.5).astype(np.float32); hs = np.where(mb, np.maximum(hs, Z_BL0+0.02), np.minimum(hs, np.where(ndi.binary_dilation(mb, iterations=1), hs, Z_MAXM)))
nz = int((Z_TOP+0.2)/DZ)
zz = (np.arange(nz, dtype=np.float32)*DZ - DZ)
f = np.minimum(np.minimum(sd[..., None], hs[..., None] - zz[None, None, :]), zz[None, None, :])
f = np.pad(f, 1, constant_values=-1)
v, fa, _, _ = measure.marching_cubes(f, 0.0, spacing=(CEL, CEL, DZ)); del f
v -= np.array([CEL, CEL, 2*DZ])
import fast_simplification
v2, f2 = fast_simplification.simplify(v[:, [1, 0, 2]].astype(np.float32), fa[:, [0, 2, 1]].astype(np.int32), target_reduction=0.8)
tm = trimesh.Trimesh(v2, f2, process=True); tm.update_faces(tm.nondegenerate_faces()); tm.remove_unreferenced_vertices()
tm = max(tm.split(only_watertight=False), key=lambda p: len(p.faces)); trimesh.repair.fix_normals(tm)
tm.apply_translation([0, 0, -tm.bounds[0][2]])
tm.export(sys.argv[1]); print('medidas', (tm.bounds[1]-tm.bounds[0]).round(2), 'estanco', tm.is_watertight, 'caras', len(tm.faces))
