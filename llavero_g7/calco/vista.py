import numpy as np, cv2
from scipy import ndimage as ndi
h = np.load('alturas.npy'); mb = np.load('m_blanco_g.npy'); mp = np.load('m_pieza_g.npy')
CEL = 0.06
hs = ndi.gaussian_filter(h, 0.8)
gy, gx = np.gradient(hs, CEL)
n = np.dstack([-gx, -gy, np.ones_like(hs)]); n /= np.linalg.norm(n, axis=2, keepdims=True)
L = np.array([-0.45, 0.55, 0.70]); L /= np.linalg.norm(L)
dif = np.clip(n @ L, 0, 1)
R = 2*(n @ L)[..., None]*n - L; spec = np.clip(R[..., 2], 0, 1)**30
base = np.where(mb[..., None], np.array([250, 250, 250])/255, np.array([125, 25, 215])/255)
col = base*(0.30 + 0.75*dif[..., None]) + 0.45*spec[..., None]*np.where(mb[..., None], 0.4, 1)
col = np.clip(col, 0, 1); col[~mp] = 1
img = (col[::-1]*255).astype(np.uint8)[..., ::-1]
img = cv2.resize(img, None, fx=2, fy=2, interpolation=cv2.INTER_CUBIC)
img = cv2.copyMakeBorder(img, 40, 40, 40, 40, cv2.BORDER_CONSTANT, value=(255, 255, 255))
cv2.imwrite('vista_previa_calco.png', img)
# comparación con la foto
foto = cv2.imread('foto.png')[430:2000, 160:1040]
foto = cv2.resize(foto, (int(foto.shape[1]*img.shape[0]/foto.shape[0]), img.shape[0]))
cv2.imwrite('comparacion.png', np.hstack([foto, np.full((img.shape[0], 30, 3), 255, np.uint8), img]))
