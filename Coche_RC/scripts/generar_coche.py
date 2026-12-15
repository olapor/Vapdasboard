"""Genera las piezas del coche RC.

Carroceria y techo: campos de distancia (SDF) + marching cubes.
Huecos, encajes y agujeros: CSG exacto con manifold3d.
Voladizos: tras construir el SDF se aplica una "propagacion conica" de arriba
abajo (cada capa contiene la capa superior erosionada 0.9*dz), que convierte
cualquier voladizo en un chaflan de <=42 grados.

Salida: ../stl/*.stl
"""
import os, sys, math, time
import numpy as np
from skimage.measure import marching_cubes
import manifold3d as m3
import trimesh

sys.path.insert(0, os.path.dirname(__file__))
from params import *

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "stl", "intermedios")
os.makedirs(OUT, exist_ok=True)
CS, MF, JT = m3.CrossSection, m3.Manifold, m3.JoinType

# ------------------------------------------------------------------ SDF utils
def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0.0, 1.0)
    return b + (a - b) * h - k * h * (1.0 - h)

def smax(a, b, k):
    return -smin(-a, -b, k)

def sd_rrect2(x, y, x0, x1, hy, r):
    cx, hx = (x0 + x1) / 2, (x1 - x0) / 2
    qx = np.abs(x - cx) - (hx - r)
    qy = np.abs(y) - (hy - r)
    return np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r

def sd_superellipsoid(x, y, z, c, rad, n=4.0):
    dx, dy, dz = (x - c[0]) / rad[0], (y - c[1]) / rad[1], (z - c[2]) / rad[2]
    v = (np.abs(dx) ** n + np.abs(dy) ** n + np.abs(dz) ** n) ** (1.0 / n)
    return (v - 1.0) * min(rad)

def overhang_fix(f, dz, c=0.9):
    """g(z) = min(f(z), g(z+dz) + c*dz): cada capa soporta la de encima (<=atan(c)).
    Antes se normaliza el campo para que sea una distancia horizontal (|grad_xy| = 1)."""
    gx, gy = np.gradient(f, dz, axis=(0, 1))
    gm = np.sqrt(gx * gx + gy * gy)
    g = (f / np.clip(gm, 0.05, None)).astype(np.float32)
    g = np.clip(g, -30, 30)
    for k in range(g.shape[2] - 2, -1, -1):
        np.minimum(g[:, :, k], g[:, :, k + 1] + c * dz, out=g[:, :, k])
    return g

def mc_to_manifold(f, origin, h):
    f = np.where(np.abs(f) < 1e-4, np.float32(1e-4), f)
    v, t, _, _ = marching_cubes(f, 0.0, spacing=(h, h, h), allow_degenerate=False)
    v = v + np.array(origin)
    tm = trimesh.Trimesh(vertices=v, faces=t, process=True)
    tm.update_faces(tm.nondegenerate_faces())
    tm.remove_unreferenced_vertices()
    tm.merge_vertices()
    print('    MC watertight:', tm.is_watertight, 'winding', tm.is_winding_consistent)
    if tm.volume < 0:
        tm.invert()
    mesh = m3.Mesh(vert_properties=np.asarray(tm.vertices, np.float32), tri_verts=np.asarray(tm.faces, np.uint32))
    man = MF(mesh)
    assert man.status() == m3.Error.NoError, man.status()
    return man

def grid(x0, x1, y0, y1, z0, z1, h):
    xs = np.arange(x0, x1 + h, h, dtype=np.float32)
    ys = np.arange(y0, y1 + h, h, dtype=np.float32)
    zs = np.arange(z0, z1 + h, h, dtype=np.float32)
    X, Y, Z = np.meshgrid(xs, ys, zs, indexing="ij")
    return X, Y, Z, (xs[0], ys[0], zs[0])

# ------------------------------------------------------------- CSG helpers
def rrect_cs(x0, x1, y0, y1, r=0.0):
    if r <= 0:
        return CS.square([x1 - x0, y1 - y0]).translate([x0, y0])
    s = CS.square([x1 - x0 - 2 * r, y1 - y0 - 2 * r]).translate([x0 + r, y0 + r])
    return s.offset(r, JT.Round, quality=32)

def prism_z(cs, z0, z1):
    return cs.extrude(z1 - z0).translate([0, 0, z0])

def prism_y(cs_xz, y0, y1):
    """Perfil en (x, z) extruido a lo largo de Y entre y0 e y1."""
    return cs_xz.extrude(y1 - y0).rotate([90, 0, 0]).translate([0, y1, 0])

def box(x0, x1, y0, y1, z0, z1):
    return MF.cube([x1 - x0, y1 - y0, z1 - z0]).translate([x0, y0, z0])

def teardrop_y(cx, cz, r, y0, y1, top=None):
    pts = [(cx + u, cz + v) for (u, v) in teardrop_pts(r, top=None if top is None else top - cz)]
    return prism_y(CS([pts]), y0, y1)

def cyl_z(cx, cy, r, z0, z1, n=48):
    return MF.cylinder(z1 - z0, r, r, n).translate([cx, cy, z0])

def footprint_cs(off=0.0):
    a = rrect_cs(ROOF_A[0], ROOF_A[1], -ROOF_A[2], ROOF_A[2], 6.0)
    b = rrect_cs(ROOF_B[0], ROOF_B[1], -ROOF_B[2], ROOF_B[2], 4.0)
    fp = a + b
    if off:
        fp = fp.offset(off, JT.Round, quality=32)
    return fp

def cavity_cs():
    cs = None
    for (x0, x1, hy) in CAVITY:
        r = rrect_cs(x0, x1, -hy, hy, 0.0)
        cs = r if cs is None else cs + r
    # redondear esquinas verticales de la cavidad (r=1.5) sin cambiar su tamano
    return cs.offset(-1.5, JT.Round).offset(1.5, JT.Round, quality=24)

# ================================================================ CARROCERIA
def body_sdf(h=0.4):
    X, Y, Z, org = grid(-HALF_L - 2, HALF_L + 2, -62, 62, -1.2, BODY_H + 1.2, h)
    ay = np.abs(Y)
    # Habitaculo / pontones (cintura plana a RIM_Z, bordes r=3)
    mid = sd_rrect2(X, Y, -95.0, 44.0, 53.0, 10.0)
    f_mid = smax(mid, Z - RIM_Z, 3.0)
    # Capo largo y bajo, con bombeo
    H_hood = RIM_Z - 0.12 * np.maximum(X - 40.0, 0) - 0.0011 * Y ** 2
    f_hood = smax(sd_rrect2(X, Y, 28.0, HALF_L - 1.5, 50.0, 16.0), Z - H_hood, 4.0)
    # Paragolpes delantero
    f_bump = smax(sd_rrect2(X, Y, 80.0, HALF_L, 49.0, 13.0), Z - 17.0, 3.0)
    # Zaga con aleron integrado en cuna maciza
    T = 37.0 + 0.0 * X
    f_tail = smax(sd_rrect2(X, Y, -HALF_L, -80.0, 54.0, 6.0), Z - T, 2.0)
    # cuna del aleron (mas ancha que la zaga, labio superior marcado)
    Tw = 37.0 + 1.0 * np.maximum(-92.0 - X, 0)
    f_wing = np.maximum(np.maximum(sd_rrect2(X, Y, -HALF_L, -90.0, 56.5, 3.0), Z - Tw), 20.0 - Z)
    f_tail = smin(f_tail, f_wing, 1.5)
    # Aletas abombadas (superelipsoides)
    f = smin(f_mid, f_hood, 6.0)
    f = smin(f, f_bump, 4.0)
    f = smin(f, f_tail, 4.0)
    for ax in (REAR_X, FRONT_X):
        for sy in (1, -1):
            fe = sd_superellipsoid(X, Y, Z, (ax, sy * 42.3, 31.0), (37.0, 15.0, 12.0), 4.0)
            f = smin(f, fe, 6.0)

    # ---- detalles (rebajes poco profundos; el soporte conico los hace imprimibles)
    def cut(f, region):
        return np.maximum(f, -region)
    # Entradas de aire en el capo (3 ranuras por lado, nervios de 1.4 mm)
    for (y0, y1) in [(14.0, 18.2), (19.6, 23.8), (25.2, 29.4)]:
        for sy in (1, -1):
            yy = sy * Y
            reg = np.maximum.reduce([np.maximum(78.0 - X, X - 96.0), np.maximum(y0 - yy, yy - y1),
                                     (H_hood - 1.8) - Z])
            f = cut(f, reg)
    # Rebajes de profundidad constante siguiendo la superficie (campo f0 sin detalles)
    f0 = f.copy()
    def recess(f, window, depth):
        return np.maximum(f, -np.maximum(window, -(f0 + depth)))
    # Rejilla frontal (5 ranuras verticales)
    for i in range(5):
        yc = -20.0 + i * 10.0
        win = np.maximum.reduce([np.abs(Y - yc) - 3.2, np.maximum(5.0 - Z, Z - 14.0), 95.0 - X])
        f = recess(f, win, 2.0)
    # Faros (rasgados)
    for sy in (1, -1):
        yy = sy * Y
        win = np.maximum.reduce([np.maximum(24.0 - yy, yy - 37.0), np.maximum(18.5 - Z, Z - (22.5 + 0.15 * (yy - 24.0))), 95.0 - X])
        f = recess(f, win, 1.6)
    # Pilotos traseros
    for sy in (1, -1):
        yy = sy * Y
        win = np.maximum.reduce([np.maximum(30.0 - yy, yy - 46.0), np.maximum(26.0 - Z, Z - 31.0), X + 100.0])
        f = recess(f, win, 1.6)
    # Difusor trasero (3 ranuras)
    for i in range(3):
        yc = -16.0 + i * 16.0
        win = np.maximum.reduce([np.abs(Y - yc) - 4.0, Z - 9.0, X + 100.0])
        f = recess(f, win, 2.5)

    # Limites duros: fondo plano z>=0, altura <=45
    f = np.maximum(f, -Z)
    f = np.maximum(f, Z - BODY_H)
    f = np.maximum(f, np.abs(X) - HALF_L)
    f = smax(f, (ay - (44.0 + 0.9 * Z)) / math.hypot(1, 0.9), 2.0)
    f = smax(f, (np.abs(X) - (HALF_L - 7.0 + 0.9 * Z)) / math.hypot(1, 0.9), 2.0)
    f = overhang_fix(f, h, 0.75)
    from scipy.ndimage import gaussian_filter
    f = gaussian_filter(f, 0.9).astype(np.float32)   # redondea aristas en cuna
    f = np.maximum(f, (ay - (44.0 + 0.9 * Z)) / math.hypot(1, 0.9))
    f = np.maximum(f, -Z)
    return f, org, h

def build_body():
    t = time.time()
    f, org, h = body_sdf()
    shell = mc_to_manifold(f, org, h)
    print(f"  carroceria MC: {shell.num_tri()} tri ({time.time()-t:.1f}s)")
    body = shell

    # Asiento del techo (todo lo que hay dentro de la huella+0.4 por encima del plano)
    body = body - prism_z(footprint_cs(ROOF_CLEAR), RIM_Z, 100)
    # Cavidad de electronica (paredes verticales, suelo 2 mm)
    body = body - prism_z(cavity_cs(), FLOOR_T, 100)
    # Pasos de rueda: gota truncada (techo plano = puente de 23 mm)
    for ax in (REAR_X, FRONT_X):
        body = body - teardrop_y(ax, AXLE_Z, WELL_R, WALL_OUT_Y, 80, top=WELL_TOP)
        body = body - teardrop_y(ax, AXLE_Z, WELL_R, -80, -WALL_OUT_Y, top=WELL_TOP)

    # --- Cunas de los motores N20
    px0 = (MOTOR_BOX_X[0] + MOTOR_BOX_X[1]) / 2 - MOTOR_POCKET_W / 2
    px1 = px0 + MOTOR_POCKET_W
    cradle = box(px0 - 4.5, px1 + 4.5, -WALL_IN_Y - 0.5, WALL_IN_Y + 0.5, 0, 13.0)
    cradle = cradle - box(px0, px1, 2.0, WALL_IN_Y + 1, 5.0, 20)      # bolsillo der.
    cradle = cradle - box(px0, px1, -WALL_IN_Y - 1, -2.0, 5.0, 20)    # bolsillo izq.
    for sy in (1, -1):
        for xs in (px0 - 2.9, px1 + 1.3):          # ranuras de brida (1.6 x 4)
            cradle = cradle - box(xs, xs + 1.6, sy * 16.0 - 2.0, sy * 16.0 + 2.0, -1, 20)
    body = body + cradle
    # Agujero del eje del motor (gota d=4.6) a traves de la pared
    for sy in (1, -1):
        y0, y1 = (WALL_IN_Y - 1.0, WALL_OUT_Y + 1.0) if sy > 0 else (-WALL_OUT_Y - 1.0, -WALL_IN_Y + 1.0)
        body = body - teardrop_y(REAR_X, AXLE_Z, 2.3, y0, y1)
    # Agujero guia para tornillo M3x20 de las ruedas delanteras (gota d=2.6, 9 mm)
    for sy in (1, -1):
        y0, y1 = (WALL_OUT_Y - 9.0, WALL_OUT_Y + 1.0) if sy > 0 else (-WALL_OUT_Y - 1.0, -WALL_OUT_Y + 9.0)
        body = body - teardrop_y(FRONT_X, AXLE_Z, 1.3, y0, y1)

    # --- Bandeja de la bateria (pared 1.6, alto 6) y ranuras de brida en el suelo
    bx0, bx1, by0, by1, bz0, _ = COMPONENTS["LiPo_2S"]
    tray = box(bx0 - 2.2, bx1 + 2.2, by0 - 2.2, by1 + 2.2, 0, FLOOR_T + 6.0) - \
        box(bx0 - 0.6, bx1 + 0.6, by0 - 0.6, by1 + 0.6, FLOOR_T, 50)
    body = body + tray
    for sy in (1, -1):
        for xc in (-20.0, 0.0):
            body = body - box(xc - 2.0, xc + 2.0, sy * 40.6 - 0.8, sy * 40.6 + 0.8, -1, FLOOR_T + 1)

    # --- Marcos de posicionamiento de placas (2.5 mm de alto, margen 0.5)
    for name in ("driver_TB6612FNG", "ESP32_C3_SuperMini", "MP1584"):
        x0, x1, y0, y1, z0, _ = COMPONENTS[name]
        fr = box(x0 - 1.7, x1 + 1.7, y0 - 1.7, y1 + 1.7, 0, FLOOR_T + 2.5) - \
            box(x0 - 0.5, x1 + 0.5, y0 - 0.5, y1 + 0.5, FLOOR_T, 50)
        body = body + fr
    # --- Interruptor basculante (hueco 13 x 19 en el suelo, accionado por debajo)
    x0, x1, y0, y1, _, _ = COMPONENTS["interruptor"]
    body = body - box(x0, x1, y0, y1, -1, FLOOR_T + 1)

    # --- Pasadores del techo (d=2.6, 5 mm, punta achaflanada)
    for (px, py) in PIN_XY:
        pin = cyl_z(px, py, PIN_D / 2, RIM_Z - 1.0, RIM_Z + PIN_H - 0.5) + \
            MF.cylinder(0.5, PIN_D / 2, PIN_D / 2 - 0.4, 48).translate([px, py, RIM_Z + PIN_H - 0.5])
        body = body + pin
    return body

# ===================================================================== TECHO
def build_roof(h=0.35):
    x0, x1 = ROOF_B[0] - 2, ROOF_A[1] + 2
    X, Y, Z, org = grid(x0, x1, -ROOF_A[2] - 2, ROOF_A[2] + 2, RIM_Z - 1.0, 60.0, h)
    ay = np.abs(Y)
    n1 = math.hypot(1, 0.55)
    n2 = math.hypot(1, 0.5)
    n3 = math.hypot(1, 0.6)
    wind = ((Z - 42.0) - (40.0 - X) * 0.55) / n1           # parabrisas inclinado
    crown = Z - (58.0 - 0.0035 * Y ** 2)                    # techo abombado
    rear = ((Z - 58.0) + (-16.0 - X) * 0.5) / n2           # luneta inclinada
    side = (ay - (ROOF_A[2] - (Z - 41.0) * 0.6)) / n3       # caida lateral (tumblehome)
    g = smax(wind, crown, 6.0)
    g = smax(g, rear, 6.0)
    g = smax(g, side, 4.0)
    deck = np.maximum(sd_rrect2(X, Y, ROOF_B[0], ROOF_B[1] + 4, ROOF_B[2], 4.0), Z - 39.5)
    g = smin(g, deck, 2.0)
    g = np.maximum(g, RIM_Z - 0.5 - Z)
    g = np.maximum.reduce([g, ay - ROOF_A[2] - 0.6, X - ROOF_A[1] - 0.6, ROOF_B[0] - 0.6 - X])
    shell = mc_to_manifold(g, org, h)
    roof = shell ^ prism_z(footprint_cs(0.0), RIM_Z, 80)
    for (px, py) in PIN_XY:
        roof = roof - cyl_z(px, py, PIN_HOLE_D / 2, RIM_Z - 1, RIM_Z + PIN_HOLE_DEPTH)
    return roof

# ===================================================================== RUEDAS
def build_wheel(front=False):
    """Rueda en coordenadas de impresion: w=0 cara exterior (en la cama), eje Z."""
    n_lug = 18
    tire = cyl_z(0, 0, WHEEL_BASE_R, 0, WHEEL_W, 128) - cyl_z(0, 0, 16.0, 3.0, WHEEL_W + 1, 96)
    # chaflan superior del borde (aspecto + sin rebabas)
    tire = tire - (cyl_z(0, 0, 40, WHEEL_W - 1.0, WHEEL_W + 1, 128) -
                   MF.cylinder(1.0, WHEEL_BASE_R, WHEEL_BASE_R - 1.0, 128).translate([0, 0, WHEEL_W - 1.0]))
    lugs = []
    pitch = 360.0 / n_lug
    half_w_ang = pitch * 0.27
    for i in range(n_lug):
        # Fila A (cara exterior, w 0..11): bloque recto, sin voladizo
        a = math.radians(i * pitch)
        pa = []
        for zz in (0.0, WHEEL_W / 2):
            for s_ in (-1, 1):
                for r in (WHEEL_BASE_R - 0.5, WHEEL_R):
                    aa = a + s_ * math.radians(half_w_ang)
                    pa.append((r * math.cos(aa), r * math.sin(aa), zz))
        lugs.append(MF.hull_points(pa))
        # Fila B (w 11..22, desfasada media division): cara inferior a 45 grados
        b = a + math.radians(pitch / 2)
        pts = []
        for zz, rr in ((WHEEL_W / 2, WHEEL_BASE_R - 0.3), (WHEEL_W / 2 + 2.4, WHEEL_R), (WHEEL_W - 1.0, WHEEL_R), (WHEEL_W, WHEEL_R - 0.8)):
            for s in (-1, 1):
                for r in (WHEEL_BASE_R - 0.5, rr):
                    aa = b + s * math.radians(half_w_ang)
                    pts.append((r * math.cos(aa), r * math.sin(aa), zz))
        lugs.append(MF.hull_points(pts))
    wheel = tire + MF.batch_boolean(lugs, m3.OpType.Add)
    # Disco con ventanas (radios)
    hub = cyl_z(0, 0, 5.5, 0, WHEEL_W + HUB_EXT, 64)
    wheel = wheel + hub
    for i in range(6):
        win = rrect_cs(7.8, 13.8, -2.6, 2.6, 2.0).rotate(i * 60.0 + 30.0)
        wheel = wheel - prism_z(win, -1, 4)
    if front:
        wheel = wheel - cyl_z(0, 0, 3.8 / 2, -1, 40, 48)          # giro libre sobre M3 (holgura 0.4)
        wheel = wheel - cyl_z(0, 0, 6.5 / 2, -1, 12.0, 48)        # alojamiento cabeza M3
    else:
        # agujero en D: d=3.2, plano a 1.1 del centro (eje D 3 mm, plano 2.5)
        d = CS.circle(1.6, 48) ^ CS.square([1.1 + 2.0, 4.0]).translate([-2.0, -2.0])
        wheel = wheel - prism_z(d, -1, 40)
    return wheel

# ============================================================== ensamblaje
def wheel_to_car(w_man, ax, side):
    """side=+1 lado derecho (+Y). La rueda de impresion tiene w=0 en la cara exterior."""
    # w (z de impresion) -> y_car = WHEEL_OUT_Y - w ; rotar para que el eje sea Y
    m = w_man.rotate([90, 0, 0])            # z -> -y
    m = m.translate([ax, WHEEL_OUT_Y, AXLE_Z])
    if side < 0:
        m = m.mirror([0, 1, 0])
    return m

def roof_assembled(roof):
    return roof  # el techo se modela ya en su posicion montada

def save(man, name):
    mesh = man.to_mesh()
    tm = trimesh.Trimesh(vertices=np.asarray(mesh.vert_properties)[:, :3], faces=np.asarray(mesh.tri_verts), process=True)
    path = os.path.join(OUT, name)
    tm.export(path)
    return path, tm

if __name__ == "__main__":
    t0 = time.time()
    print("Carroceria...")
    body = build_body()
    print("Techo...")
    roof = build_roof()
    print("Ruedas...")
    wr = build_wheel(False)
    wf = build_wheel(True)
    for man, name in ((body, "_body.stl"), (roof, "_roof_montado.stl"), (wr, "_rueda_trasera.stl"), (wf, "_rueda_delantera.stl")):
        p, tm = save(man, name)
        print(name, tm.faces.shape[0], "tri; watertight", tm.is_watertight, "bbox", np.round(tm.bounds, 2).tolist())
    print(f"total {time.time()-t0:.1f}s")
