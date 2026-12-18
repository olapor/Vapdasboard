"""Convierte el mapa de alturas final (costal) en STL estanco de una cara (80 x 40, espalda plana)."""
import numpy as np, trimesh, sys, fast_simplification
from scipy import ndimage as ndi
from skimage import measure
h0 = np.load('alturas_costal.npy'); mb = np.load('mb_v3.npy'); mp = np.load('mp_v3.npy')
# más relieve: morado 1,2-4,76 mm, blanco 4,88-6,56 mm (cara de 6,56 mm; pieza de 13,1 mm)
h = np.where(mb, 4.88 + (h0 - 3.56), np.where(mp, 1.2 + (h0 - 1.2)*1.589, 0))
CEL, DZ, Z_BL0, Z_TOP, Z_MORADO_MAX = 0.07, 0.05, 4.88, 6.56, 4.76
sd = ndi.gaussian_filter((ndi.distance_transform_edt(mp) - ndi.distance_transform_edt(~mp))*CEL, 0.6).astype(np.float32)
hs = ndi.gaussian_filter(h, 0.5)
hs = np.where(mb, np.maximum(hs, Z_BL0 + 0.05), np.minimum(hs, Z_MORADO_MAX)).astype(np.float32)
nz = int((Z_TOP + 0.2)/DZ); zz = np.arange(nz, dtype=np.float32)*DZ - DZ
f = np.minimum(np.minimum(sd[..., None], hs[..., None] - zz[None, None, :]), zz[None, None, :])
f = np.pad(f, 1, constant_values=-1)
v, fa, _, _ = measure.marching_cubes(f, 0.0, spacing=(CEL, CEL, DZ)); del f
v2, f2 = fast_simplification.simplify(v[:, [1, 0, 2]].astype(np.float32), fa[:, [0, 2, 1]].astype(np.int32), target_reduction=0.8)
tm = trimesh.Trimesh(v2, f2, process=True); tm.update_faces(tm.nondegenerate_faces()); tm.remove_unreferenced_vertices()
tm = max(tm.split(only_watertight=False), key=lambda p: len(p.faces)); trimesh.repair.fix_normals(tm)
tm.apply_translation(-tm.bounds[0])
tm.export(sys.argv[1]); print('medidas', (tm.bounds[1]-tm.bounds[0]).round(2), 'estanco', tm.is_watertight, 'caras', len(tm.faces))
