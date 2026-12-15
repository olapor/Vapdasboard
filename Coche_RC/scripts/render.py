"""Renderizador por software (z-buffer, proyeccion ortografica, sombreado Lambert)."""
import numpy as np
from PIL import Image


def _rot(az, el):
    az, el = np.radians(az), np.radians(el)
    # camara mirando hacia el origen desde (az, el); Z arriba
    ca, sa, ce, se = np.cos(az), np.sin(az), np.cos(el), np.sin(el)
    fwd = -np.array([ce * ca, ce * sa, se])          # direccion de vision
    right = np.array([-sa, ca, 0.0])
    up = np.cross(right, fwd)
    return np.stack([right, up, -fwd])                # filas: x pantalla, y pantalla, profundidad (hacia camara)


def render(meshes, az=35, el=25, size=(1400, 1000), margin=0.06, bg=(245, 246, 248), scale=None, center=None):
    R = _rot(az, el)
    allv = np.concatenate([np.asarray(m[0]) for m in meshes])
    pv = allv @ R.T
    lo, hi = pv.min(0), pv.max(0)
    W, H = size
    if scale is None:
        scale = min(W * (1 - 2 * margin) / (hi[0] - lo[0]), H * (1 - 2 * margin) / (hi[1] - lo[1]))
    if center is None:
        center = (lo + hi) / 2
    zbuf = np.full((H, W), -np.inf, dtype=np.float64)
    img = np.zeros((H, W, 3), dtype=np.float64)
    img[:] = np.array(bg) / 255.0
    L1 = np.array([0.4, 0.5, 0.75]); L1 /= np.linalg.norm(L1)
    L2 = np.array([-0.6, -0.3, 0.3]); L2 /= np.linalg.norm(L2)
    for verts, faces, color in meshes:
        v = np.asarray(verts, dtype=np.float64); f = np.asarray(faces)
        p = v @ R.T
        sx = (p[:, 0] - center[0]) * scale + W / 2
        sy = H / 2 - (p[:, 1] - center[1]) * scale
        sz = p[:, 2]
        n = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
        nn = np.linalg.norm(n, axis=1); ok = nn > 1e-12
        n[ok] /= nn[ok, None]
        ncam = n @ R.T
        vis = ncam[:, 2] > -1e-6
        shade = 0.22 + 0.40 * np.clip(n @ L1, 0, 1) + 0.12 * np.clip(n @ L2, 0, 1) + 0.38 * np.clip(n @ R[2], 0, 1)
        col = np.clip(np.outer(shade, np.array(color) / 255.0), 0, 1)
        f = f[vis]; col = col[vis]
        X = np.stack([sx[f[:, 0]], sx[f[:, 1]], sx[f[:, 2]]], 1)
        Y = np.stack([sy[f[:, 0]], sy[f[:, 1]], sy[f[:, 2]]], 1)
        Z = np.stack([sz[f[:, 0]], sz[f[:, 1]], sz[f[:, 2]]], 1)
        x0 = np.floor(X.min(1)).astype(int); x1 = np.ceil(X.max(1)).astype(int)
        y0 = np.floor(Y.min(1)).astype(int); y1 = np.ceil(Y.max(1)).astype(int)
        bw = np.maximum(x1 - x0, y1 - y0)
        for lo_s, hi_s in ((0, 4), (4, 12), (12, 40), (40, 10 ** 6)):
            sel = np.where((bw >= lo_s) & (bw < hi_s))[0]
            if len(sel) == 0:
                continue
            if hi_s <= 40:
                k = hi_s + 1
                for c0 in range(0, len(sel), max(1, 400000 // (k * k))):
                    idx = sel[c0:c0 + max(1, 400000 // (k * k))]
                    gx, gy = np.meshgrid(np.arange(k), np.arange(k), indexing="ij")
                    px = x0[idx, None] + gx.ravel()[None] + 0.5
                    py = y0[idx, None] + gy.ravel()[None] + 0.5
                    _raster(px, py, X[idx], Y[idx], Z[idx], col[idx], zbuf, img)
            else:
                for i in sel:
                    gx, gy = np.meshgrid(np.arange(x0[i], x1[i] + 1), np.arange(y0[i], y1[i] + 1), indexing="ij")
                    px = gx.ravel()[None] + 0.5; py = gy.ravel()[None] + 0.5
                    _raster(px, py, X[i:i + 1], Y[i:i + 1], Z[i:i + 1], col[i:i + 1], zbuf, img)
    # contorno suave
    mask = np.isfinite(zbuf)
    edge = np.zeros_like(mask)
    dz = np.zeros_like(zbuf)
    zz = np.where(mask, zbuf, zbuf[mask].min() - 50 if mask.any() else 0)
    for dy, dx in ((0, 1), (1, 0)):
        d = np.abs(np.roll(zz, dy, 0) - zz) + np.abs(np.roll(zz, dx, 1) - zz)
        dz = np.maximum(dz, d)
    edge = dz > 2.0 / max(scale, 1e-6) * 3
    img[edge] *= 0.35
    return Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8))


def _raster(px, py, X, Y, Z, col, zbuf, img):
    H, W = zbuf.shape
    x0, x1, x2 = X[:, 0:1], X[:, 1:2], X[:, 2:3]
    y0, y1, y2 = Y[:, 0:1], Y[:, 1:2], Y[:, 2:3]
    den = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
    den = np.where(np.abs(den) < 1e-12, 1e-12, den)
    a = ((y1 - y2) * (px - x2) + (x2 - x1) * (py - y2)) / den
    b = ((y2 - y0) * (px - x2) + (x0 - x2) * (py - y2)) / den
    c = 1 - a - b
    inside = (a >= -1e-6) & (b >= -1e-6) & (c >= -1e-6)
    ix = np.floor(px).astype(int); iy = np.floor(py).astype(int)
    inside &= (ix >= 0) & (ix < W) & (iy >= 0) & (iy < H)
    z = a * Z[:, 0:1] + b * Z[:, 1:2] + c * Z[:, 2:3]
    ti, pi = np.nonzero(inside)
    if len(ti) == 0:
        return
    zi = z[ti, pi]; xi = ix[ti, pi]; yi = iy[ti, pi]
    order = np.argsort(zi)              # el mayor z (mas cerca) se escribe el ultimo
    xi, yi, zi, ti = xi[order], yi[order], zi[order], ti[order]
    lin = yi * W + xi
    # quedarnos con el ultimo (mas cercano) por pixel
    _, last = np.unique(lin[::-1], return_index=True)
    last = len(lin) - 1 - last
    xi, yi, zi, ti = xi[last], yi[last], zi[last], ti[last]
    better = zi > zbuf[yi, xi]
    xi, yi, zi, ti = xi[better], yi[better], zi[better], ti[better]
    zbuf[yi, xi] = zi
    img[yi, xi] = col[ti]
