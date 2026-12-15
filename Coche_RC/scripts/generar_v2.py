"""Version 2: carroceria con direccion por servo + manguetas + bieletas.
Reutiliza las funciones de la v1 (generar_coche.py). Techo y ruedas: los de la v1.
Salida: ../v2/stl/intermedios/"""
import os, sys, math, time
import numpy as np
from scipy.ndimage import gaussian_filter
import manifold3d as m3

sys.path.insert(0, os.path.dirname(__file__))
import generar_coche as g1
from params_v2 import *
from generar_coche import (CS, MF, JT, rrect_cs, prism_z, prism_y, box, teardrop_y, cyl_z,
                           footprint_cs, mc_to_manifold, grid, save)

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "v2", "stl", "intermedios")
os.makedirs(OUT, exist_ok=True)
g1.OUT = OUT
g1.FRONT_X = FRONT_X            # las aletas delanteras de body_sdf se centran en el nuevo eje


def circ(c, r, n=48):
    return CS.circle(r, n).translate([c[0], c[1]])


def hull2(*css):
    return CS.batch_hull(list(css))


def rot2(cs, deg, c):
    return cs.translate([-c[0], -c[1]]).rotate(deg).translate([c[0], c[1]])


def mirror_y(man):
    return man.mirror([0, 1, 0])


# ------------------------------------------------------------ perfiles 2D (lado derecho)
def knuckle_cs():
    blk = rrect_cs(67.5, 81.0, 21.8, KN_OUT_Y, 1.5)
    arm = hull2(circ(KP, 4.5), circ(arm_end(1), 4.4))
    return (blk + arm) ^ rrect_cs(50.0, 100.0, 0.0, KN_OUT_Y)


def rod_cs(H, A):
    return circ(H, 3.2) + circ(A, 4.6) + hull2(circ(H, 2.5), circ(A, 2.5))


def horn_cs(phi):
    S = SERVO_S
    arm = hull2(circ((S[0], S[1] - 15.0), 2.5), circ((S[0], S[1] + 15.0), 2.5), circ(S, 3.6))
    return rot2(arm, phi, S)


def sweep(fn, angles, off):
    parts = [fn(a) for a in angles]
    u = CS.batch_boolean(parts, m3.OpType.Add)
    return u.offset(off, JT.Round, quality=24) if off else u


def sd2d(cs, X2, Y2, h):
    """Distancia con signo (aprox. por transformada de distancia) a un CrossSection en una rejilla."""
    from matplotlib.path import Path
    from scipy.ndimage import distance_transform_edt
    pts = np.stack([X2.ravel(), Y2.ravel()], 1)
    inside = np.zeros(len(pts), bool)
    for poly in cs.to_polygons():
        inside ^= Path(np.asarray(poly)).contains_points(pts)
    inside = inside.reshape(X2.shape)
    return ((distance_transform_edt(~inside) - distance_transform_edt(inside)) * h).astype(np.float32)


def knuckle_void_cs():
    ang_w = np.arange(-STEER_VOID, STEER_VOID + 1e-6, 1.0)
    def kn_out(a):
        k = rot2(knuckle_cs(), a, KP)
        return CS.batch_boolean([k.translate([0, dy]) for dy in np.arange(0.0, 26.0, 0.5)], m3.OpType.Add)
    return sweep(kn_out, ang_w, 0.6)


# ------------------------------------------------------------ hueco de la rueda girada
def wheel_void(side=1, h=0.4):
    """Campo del volumen que barre la rueda delantera (con 1.5 mm de margen) al girar
    +-STEER_VOID alrededor del pivote. Despues: abierto hacia fuera (+Y) y con techo
    imprimible (cada capa del hueco contiene la de debajo erosionada 0.75*dz), tope plano a 38."""
    X, Y, Z, org = grid(30.0, 112.0, 8.0, 72.0, -1.2, 41.0, h)
    kx, ky = KP
    du, dv = X - kx, Y - ky
    wc = (FRONT_X - kx, AXLE_Z)               # centro de la rueda en coords locales (u, z)
    f = np.full(X.shape, 1e3, np.float32)
    for t in np.arange(-STEER_VOID, STEER_VOID + 1e-6, 0.5):
        c, s = math.cos(math.radians(t)), math.sin(math.radians(t))
        u = c * du + s * dv                    # punto pasado a coords de la rueda (rotacion -t)
        v = -s * du + c * dv
        rr = np.hypot(u - wc[0], Z - wc[1])
        tire = np.maximum(rr - (WHEEL_R + 1.5), np.maximum(5.5 - v, v - (WHEEL_OUT_Y - ky + 1.0)))
        hub = np.maximum(rr - 6.1, np.maximum(3.6 - v, v - 6.6))
        np.minimum(f, np.minimum(tire, hub), out=f)
    # abierto hacia fuera
    f = np.minimum.accumulate(f, axis=1)
    # por debajo de z 17.5 el paso de rueda se abre hacia delante (esquinas del paragolpes sin laminas finas)
    yi = int(round((34.0 - org[1]) / h)); zi = int(round((17.5 - org[2]) / h))
    f[:, yi:, :zi] = np.minimum.accumulate(f[:, yi:, :zi], axis=0)
    f = gaussian_filter(f, 0.6).astype(np.float32)
    # techo imprimible: el hueco solo puede estrecharse 0.75*dz por capa al subir
    gx, gy = np.gradient(f, h, axis=(0, 1))
    gm = np.sqrt(gx * gx + gy * gy)
    g = np.clip(f / np.clip(gm, 0.05, None), -30, 30).astype(np.float32)
    for k in range(1, g.shape[2]):
        np.minimum(g[:, :, k], g[:, :, k - 1] + 0.75 * h, out=g[:, :, k])
    g = np.maximum(g, Z - WELL_TOP)
    # se une con el hueco de la mangueta (techo plano a 16.9) con un "smin" de 2.5 mm:
    # cualquier tabique de menos de ~1.2 mm entre los dos huecos desaparece
    kn2 = sd2d(knuckle_void_cs(), X[:, :, 0], Y[:, :, 0], h)
    # techo del hueco de la mangueta: plano a 16.9 hasta y = 32.6 y, hacia la rueda, sube con pendiente
    # 1.3:1 (voladizo de 38 grados) para que el borde exterior no sea un puente sin apoyo
    ceil = KN_VOID_TOP + 1.3 * np.maximum(Y - KN_OUT_Y, 0.0)
    fk = np.maximum(kn2[:, :, None] - 0.4, Z - ceil)   # 0.4 mas grande que el prisma exacto: lo envuelve
    g = np.minimum(g, np.maximum(smin(g, fk, 2.5), Z - ceil)).astype(np.float32)
    g = np.maximum.reduce([g, 30.8 - X, X - 111.2, 8.8 - Y, Y - 71.2, -0.8 - Z, Z - WELL_TOP])
    man = mc_to_manifold(g, org, h)
    return man if side > 0 else mirror_y(man)


# ============================================================== CARROCERIA v2
INTAKES_V2 = [(5.6, 9.8), (11.2, 15.4), (16.8, 21.0)]
FENDER_F_C = lambda sy: (FRONT_X, sy * 39.5, 31.0)
FENDER_F_R = (40.0, 17.8, 13.0)   # entradas de aire mas centradas (la rueda girada sube por fuera)

from generar_coche import smin, smax, sd_rrect2, sd_superellipsoid, overhang_fix
def body_sdf_v2(h=0.4):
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
    for sy in (1, -1):
        fe = sd_superellipsoid(X, Y, Z, (REAR_X, sy * 42.3, 31.0), (37.0, 15.0, 12.0), 4.0)
        f = smin(f, fe, 6.0)
        # aleta delantera mas grande: cubre la rueda girada (llega por dentro hasta y = 21.7)
        fe = sd_superellipsoid(X, Y, Z, FENDER_F_C(sy), FENDER_F_R, 4.0)
        f = smin(f, fe, 6.0)

    # ---- detalles (rebajes poco profundos; el soporte conico los hace imprimibles)
    def cut(f, region):
        return np.maximum(f, -region)
    # Entradas de aire en el capo (3 ranuras por lado, nervios de 1.4 mm)
    for (y0, y1) in INTAKES_V2:
        for sy in (1, -1):
            yy = sy * Y
            reg = np.maximum.reduce([np.maximum(80.0 - X, X - 96.0), np.maximum(y0 - yy, yy - y1),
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

def cavity_cs_v2():
    cs = None
    for (x0, x1, hy) in CAVITY_V2:
        r = rrect_cs(x0, x1, -hy, hy, 0.0)
        cs = r if cs is None else cs + r
    return cs.offset(-1.5, JT.Round).offset(1.5, JT.Round, quality=24)


STEER_CS = None


def steering_voids():
    """Prismas que dejan libre el movimiento de manguetas, bieletas y brazo del servo."""
    ang_w = np.arange(-STEER_VOID, STEER_VOID + 1e-6, 1.0)
    kn = knuckle_void_cs()
    phis = np.arange(-32.0, 32.01, 1.0)
    rods = []
    for side in (1, -1):
        def rodpos(p, side=side):
            H = horn_tip(p, side)
            th = wheel_angle(p, side)
            K = kp(side); A0 = arm_end(side)
            c, s = math.cos(math.radians(th)), math.sin(math.radians(th))
            A = (K[0] + c * (A0[0] - K[0]) - s * (A0[1] - K[1]), K[1] + s * (A0[0] - K[0]) + c * (A0[1] - K[1]))
            return rod_cs(H, A)
        r = sweep(rodpos, phis, 1.0)
        # delante de la cavidad, el canal de la bieleta se abre hacia fuera hasta el paso de rueda
        r_out = CS.batch_boolean([r.translate([0, side * dy]) for dy in np.arange(0.0, 14.0, 0.5)], m3.OpType.Add)
        r = r + (r_out ^ rrect_cs(42.0, 120.0, -80.0, 80.0))
        rods.append(r)
    horn = sweep(horn_cs, phis, 1.0)
    global STEER_CS
    STEER_CS = rods[0] + rods[1] + horn
    v = prism_z(kn, -1.0, KN_VOID_TOP)
    v = v + prism_z(kn.mirror([0, 1]), -1.0, KN_VOID_TOP)
    v = v + prism_z(rods[0] + rods[1], -1.0, ROD_Z[1] + 1.4)
    # junto al brazo del servo el canal sube a la altura de su hueco: sin escalon apoyado en un puente
    v = v + prism_z((rods[0] + rods[1]) ^ rrect_cs(-50.0, 52.0, -80.0, 80.0), -1.0, SERVO_FACE_Z)
    v = v + prism_z(horn, -1.0, SERVO_FACE_Z)
    return v


def build_body_v2():
    t = time.time()
    f, org, h = body_sdf_v2()
    shell = mc_to_manifold(f, org, h)
    print(f"  carroceria MC: {shell.num_tri()} tri ({time.time()-t:.1f}s)")
    body = shell
    body = body - prism_z(footprint_cs(ROOF_CLEAR), RIM_Z, 100)
    body = body - prism_z(cavity_cs_v2(), FLOOR_T, 100)
    # paso de rueda trasero (igual que la v1)
    body = body - teardrop_y(REAR_X, AXLE_Z, WELL_R, WALL_OUT_Y, 80, top=WELL_TOP)
    body = body - teardrop_y(REAR_X, AXLE_Z, WELL_R, -80, -WALL_OUT_Y, top=WELL_TOP)

    # --- cunas de los motores N20 (igual que la v1)
    px0 = (MOTOR_BOX_X[0] + MOTOR_BOX_X[1]) / 2 - MOTOR_POCKET_W / 2
    px1 = px0 + MOTOR_POCKET_W
    cradle = box(px0 - 4.5, px1 + 4.5, -WALL_IN_Y - 0.5, WALL_IN_Y + 0.5, 0, 13.0)
    cradle = cradle - box(px0, px1, 2.0, WALL_IN_Y + 1, 5.0, 20)
    cradle = cradle - box(px0, px1, -WALL_IN_Y - 1, -2.0, 5.0, 20)
    for sy in (1, -1):
        for xs in (px0 - 2.9, px1 + 1.3):
            cradle = cradle - box(xs, xs + 1.6, sy * 16.0 - 2.0, sy * 16.0 + 2.0, -1, 20)
    body = body + cradle
    for sy in (1, -1):
        y0, y1 = (WALL_IN_Y - 1.0, WALL_OUT_Y + 1.0) if sy > 0 else (-WALL_OUT_Y - 1.0, -WALL_IN_Y + 1.0)
        body = body - teardrop_y(REAR_X, AXLE_Z, 2.3, y0, y1)

    # --- bandeja de bateria
    bx0, bx1, by0, by1, bz0, _ = COMPONENTS_V2["LiPo_2S"]
    tray = box(bx0 - 2.2, bx1 + 2.2, by0 - 2.2, by1 + 2.2, 0, FLOOR_T + 6.0) - \
        box(bx0 - 0.6, bx1 + 0.6, by0 - 0.6, by1 + 0.6, FLOOR_T, 50)
    body = body + tray
    for sy in (1, -1):
        for xc in (-20.0, 0.0):
            body = body - box(xc - 2.0, xc + 2.0, sy * 40.6 - 0.8, sy * 40.6 + 0.8, -1, FLOOR_T + 1)
    # --- marcos de placas
    sv = steering_voids()
    for name in ("driver_TB6612FNG", "ESP32_C3_SuperMini", "MP1584"):
        x0, x1, y0, y1, z0, _ = COMPONENTS_V2[name]
        fr = box(x0 - 1.7, x1 + 1.7, y0 - 1.7, y1 + 1.7, 0, FLOOR_T + 2.5) - \
            box(x0 - 0.5, x1 + 0.5, y0 - 0.5, y1 + 0.5, FLOOR_T, 50)
        fr = fr - prism_z(STEER_CS.offset(1.5, JT.Round, quality=24), -1, 20)   # sin restos finos junto a los huecos
        if name == "MP1584":
            fr = fr - box(x0 - 2.0, x1 + 2.0, y1 + 0.4, y1 + 2.0, -1, 10)       # lado hacia la direccion abierto
        body = body + fr
    # --- interruptor
    x0, x1, y0, y1, _, _ = COMPONENTS_V2["interruptor"]
    body = body - box(x0, x1, y0, y1, -1, FLOOR_T + 1)

    # --- servo: poste bajo cada pestana (tornillo desde arriba). La pestana delantera queda bajo el capo:
    #     se abre encima una toma de aire tipo "cowl" (5 x 13 mm) delante del parabrisas para meter el
    #     servo en vertical y llegar al tornillo.
    tx0, tx1, ty0, ty1, tz0, tz1 = SERVO_TAB
    sx0, sx1 = SERVO_BOX[0], SERVO_BOX[1]
    body = body + box(bx1 + 2.2 - 0.5, sx0 - 0.5, -4.0, 4.0, 0, tz0)              # poste trasero
    body = body + box(sx1 + 0.5, tx1 + 0.6, -4.0, 4.0, 0, tz0)                    # poste delantero
    for xh in (tx0 + 2.0, tx1 - 2.0):
        body = body - cyl_z(xh, 0.0, 0.8, tz0 - 8.0, tz0 + 1, 24)                 # guias d=1.6 (tornillos del servo)
    body = body - box(sx0 - 0.5, sx1 + 0.5, -6.6, 6.6, SERVO_FACE_Z - 0.5, SERVO_BOX[5] + 0.5)
    body = body - box(sx1 + 0.5 - 1e-3, tx1 + 0.6, ty0 - 0.5, ty1 + 0.5, tz0, 80)     # cowl
    # --- huecos de la direccion
    print("  hueco ruedas delanteras...")
    for sd in (1, -1):
        body = body - wheel_void(sd)
    body = body - sv
    # guias de los pivotes (M3 autorroscante desde abajo)
    for sd in (1, -1):
        body = body - cyl_z(KP[0], sd * KP[1], 1.3, KN_VOID_TOP - 1.0, KN_VOID_TOP + 7.6, 32)

    # --- pasadores del techo
    for (px, py) in PIN_XY:
        pin = cyl_z(px, py, PIN_D / 2, RIM_Z - 1.0, RIM_Z + PIN_H - 0.5) + \
            MF.cylinder(0.5, PIN_D / 2, PIN_D / 2 - 0.4, 48).translate([px, py, RIM_Z + PIN_H - 0.5])
        body = body + pin
    print(f"  carroceria v2 lista ({time.time()-t:.1f}s), cuerpos: {len(body.decompose())}")
    return body


# ============================================================== MANGUETA y BIELETA
def build_knuckle(side=1):
    """Mangueta en coordenadas del coche (lado derecho si side=1)."""
    k = prism_z(knuckle_cs(), KN_Z0, KN_Z1)
    k = k + cyl_z(*arm_end(1), SPIGOT_D / 2, SPIGOT_Z0, KN_Z0 + 0.5, 48)
    k = k - cyl_z(KP[0], KP[1], KP_BORE_D / 2, KN_Z0 - 1, KN_Z1 + 1, 48)
    k = k - cyl_z(*arm_end(1), 1.3, SPIGOT_Z0 - 1, 12.0, 32)
    # guia del tornillo-eje M3x20 de la rueda (gota con el vertice hacia -z: al imprimirse boca abajo queda arriba)
    td = teardrop_y(FRONT_X, AXLE_Z, 1.3, 23.0, KN_OUT_Y + 1.0).mirror([0, 0, 1]).translate([0, 0, 2 * AXLE_Z])
    k = k - td
    return k if side > 0 else mirror_y(k)


def knuckle_print(k):
    """Boca abajo: la cara superior (z 16.5) sobre la cama."""
    m = k.mirror([0, 0, 1])
    b = m.bounding_box()
    return m.translate([-b[0], -b[1], -b[2]])


def build_rod():
    H, A = horn_tip(0, 1), arm_end(1)
    cs = rod_cs(H, A) - circ(H, ROD_HOLE_H / 2) - circ(A, ROD_HOLE_A / 2)
    return prism_z(cs, ROD_Z[0], ROD_Z[1])


if __name__ == "__main__":
    t0 = time.time()
    print("Carroceria v2...")
    body = build_body_v2()
    kr, kl = build_knuckle(1), build_knuckle(-1)
    rod = build_rod()
    for man, name in ((body, "_body_v2.stl"), (kr, "_mangueta_der_montada.stl"), (kl, "_mangueta_izq_montada.stl"),
                      (rod, "_bieleta_montada_der.stl")):
        p, tm = save(man, name)
        print(name, tm.faces.shape[0], "tri; watertight", tm.is_watertight, "bbox", np.round(tm.bounds, 2).tolist())
    print(f"total {time.time()-t0:.1f}s")
