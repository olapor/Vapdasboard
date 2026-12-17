import cv2, numpy as np
from scipy import ndimage as ndi
im = cv2.imread('foto.png'); hsv = cv2.cvtColor(im, cv2.COLOR_BGR2HSV)
V = hsv[..., 2].astype(np.float32)
pieza = np.load('../../../../../tmp/claude-0/s/179349846826/scratchpad/g7/relleno.npy') if False else None
det = V - cv2.GaussianBlur(V, (0, 0), 12)
det = cv2.GaussianBlur(det, (0, 0), 1.5)
cv2.imwrite('detalle.png', np.clip(128 + det*2, 0, 255).astype(np.uint8)[430:2000, 160:1040])
