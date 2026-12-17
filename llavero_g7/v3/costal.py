"""Sustituye la bola de cuadros por un costal de Semana Santa en relieve (sobre el mapa de alturas)."""
import numpy as np, cv2
from scipy import ndimage as ndi
h = np.load('alturas_v3.npy'); mb = np.load('mb_v3.npy'); mp = np.load('mp_v3.npy')
CEL = 0.07; Z_MIN, Z_MAXM = 2.2, 3.98
CX, CY, RX, RY = 20.0, 61.4, 6.5, 6.7           # zona de la antigua bola + perlas (mm)
ny, nx = h.shape
X, Y = np.meshgrid(np.arange(nx)*CEL, np.arange(ny)*CEL)
u, v = (X-CX)/RX, (Y-CY)/RY; r2 = u**2 + v**2
zona = r2 <= 1.0
# cabeza envuelta en tela (cúpula)
dome = 2.45 + 1.05*np.sqrt(np.clip(1 - r2, 0, 1))
rng = np.random.default_rng(7)
ruido = ndi.gaussian_filter(rng.standard_normal(u.shape), 18); ruido /= np.abs(ruido).max()
# arrugas de la tela: recogidas arriba y envolviendo la cabeza en diagonal
ang = np.arctan2(v - 1.35, u)
arr1 = np.sin(9*ang + 2.5*ruido)
arr2 = np.sin(2*np.pi*(1.6*(0.8*u + 0.6*v)) + 3*ruido)
arr3 = np.sin(2*np.pi*(1.6*(-0.8*u + 0.6*v)) + 3*ruido)
pliegues = (0.32*arr1*np.clip((v + 0.05)/0.5, 0, 1) + 0.16*(arr2 + arr3)*np.clip((v + 0.15)/0.4, 0, 1)) * (v > -0.15)
rayas = -0.12*(np.abs(np.sin(np.pi*(u*4.2 + 0.25*arr1))) > 0.95)          # rayas finas de la tela
# tela por debajo de la morcilla
caida = 0.28*np.sin(11*u + 0.8*v) * np.clip((-0.62 - v)/0.2, 0, 1)
# morcilla: rollo grueso retorcido en la frente
VM, T = -0.36, 0.36
t = (v - VM)/T
perfil = np.sqrt(np.clip(1 - t**2, 0, 1))
torsion = np.cos(2*np.pi*(u*2.4 + t*0.55))
morcilla_h = 3.0 + 1.44*perfil*(0.82 + 0.18*np.clip(torsion, -1, 1))
morcilla_h -= 0.45*(torsion < -0.8)*perfil                                # surcos de las vueltas
en_morcilla = (np.abs(t) < 1) & (np.abs(u) < np.sqrt(np.clip(1 - VM**2, 0, 1))*0.99)
hc = dome + pliegues + rayas + caida
hc = np.where(en_morcilla, morcilla_h, hc)
# remate (nudo) de la morcilla en el lado derecho
nudo = np.sqrt(np.clip(1 - ((u-0.72)/0.26)**2 - ((v-VM)/0.26)**2, 0, 1))
hc = np.where(nudo > 0, np.maximum(hc, 3.2 + 1.24*nudo), hc)
# surco que separa el costal del manto
borde = (r2 > 0.86) & zona
hc = np.where(borde, Z_MIN + 0.15, hc)
hc = np.clip(hc, Z_MIN, np.where(en_morcilla | (nudo > 0), 4.44, Z_MAXM))
suave = ndi.gaussian_filter(hc, 0.6)
h2 = np.where(zona & mp & ~mb, suave, h)
# faldón del costal (antes: cono de cuadros)
FY0, FY1, FW = 52.6, 46.3, 3.3
w = FW*np.clip((Y - FY1)/(FY0 - FY1), 0, 1)
falda = (Y > FY1) & (Y < FY0) & (np.abs(X - CX) < w) & mp & ~mb
xf = (X - CX)/np.maximum(w, 0.3)
hf = 2.6 + 0.9*np.sqrt(np.clip(1 - xf**2, 0, 1)) + 0.3*np.sin(np.pi*xf*3.5)
hf = np.clip(ndi.gaussian_filter(hf, 0.6), Z_MIN, Z_MAXM)
a = ndi.gaussian_filter(falda.astype(float), 3.0)*falda
h2 = np.where(falda, a*hf + (1-a)*h2, h2)
blanco_z = np.where(mb, 3.56 + (h2 - 4.04)*(1.68/2.16), 0)
h2 = np.where(mb, blanco_z, np.where(mp, np.clip(h2 - 1.0, 1.2, 3.44), 0))
np.save('alturas_costal.npy', h2)

# ---- render ----
hs = ndi.gaussian_filter(h2, 0.7)
gy, gx = np.gradient(hs, CEL); n = np.dstack([-gx, -gy, np.ones_like(hs)]); n /= np.linalg.norm(n, axis=2, keepdims=True)
L = np.array([-0.45, 0.55, 0.70]); L /= np.linalg.norm(L); dif = np.clip(n @ L, 0, 1)
R = 2*(n @ L)[..., None]*n - L; spec = np.clip(R[..., 2], 0, 1)**25
base = np.where((h2 > 3.5)[..., None], np.array([250, 250, 250])/255, np.array([215, 30, 130])/255)
col = np.clip(base*(0.28 + 0.8*dif[..., None]) + 0.35*spec[..., None], 0, 1); col[~mp] = 1
img = (col[::-1]*255).astype(np.uint8)
img = cv2.resize(img, None, fx=1.6, fy=1.6, interpolation=cv2.INTER_CUBIC)
img = cv2.copyMakeBorder(img, 40, 40, 40, 40, cv2.BORDER_CONSTANT, value=(255, 255, 255))
cv2.imwrite('vista_previa_costal.png', img)
zoom = img[40:int(40+ (80-55)/80*img.shape[0]*0.95), :]
cv2.imwrite('zoom_costal.png', img[40:520, 150:750])
