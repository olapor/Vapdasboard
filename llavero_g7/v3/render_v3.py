import pickle, numpy as np, cv2
from shapely.geometry import Polygon
P = pickle.load(open('poligonos.pkl', 'rb'))
CEL = 0.04; W, H = int(40/CEL)+1, int(80/CEL)+1
def rast(g):
    m = np.zeros((H, W), np.uint8)
    for p in getattr(g, 'geoms', [g]):
        if p.is_empty or p.geom_type != 'Polygon': continue
        cv2.fillPoly(m, [np.round(np.array(p.exterior.coords)/CEL).astype(np.int32)], 1)
        for h in p.interiors: cv2.fillPoly(m, [np.round(np.array(h.coords)/CEL).astype(np.int32)], 0)
    return m.astype(bool)
sil, sur, alt, bla = rast(P['sil']), rast(P['sur']), rast(P['alt']), rast(P['bla'])
h = np.where(sil, 2.36, 0.0); h[sil & ~sur] = 3.08; h[sil & (alt | bla)] = 4.04; h[bla] = 6.2
hs = cv2.GaussianBlur(h.astype(np.float32), (0, 0), 0.8)
gy, gx = np.gradient(hs, CEL); n = np.dstack([-gx, -gy, np.ones_like(hs)]); n /= np.linalg.norm(n, axis=2, keepdims=True)
L = np.array([-0.5, 0.6, 0.62]); L /= np.linalg.norm(L); dif = np.clip(n @ L, 0, 1)
base = np.where(bla[..., None], np.array([245, 245, 245])/255, np.array([200, 70, 20])/255)   # BGR: azul (como tu filamento)
col = np.clip(base*(0.35 + 0.75*dif[..., None]), 0, 1); col[~sil] = 1
img = (col[::-1]*255).astype(np.uint8)
img = cv2.copyMakeBorder(img, 30, 30, 30, 30, cv2.BORDER_CONSTANT, value=(255, 255, 255))
cv2.imwrite('vista_previa_v3.png', img)
cv2.imwrite('vista_previa_v3_s.png', cv2.resize(img, None, fx=0.45, fy=0.45, interpolation=cv2.INTER_AREA))
