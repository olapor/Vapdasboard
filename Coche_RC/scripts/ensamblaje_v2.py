"""Posiciones de las piezas moviles de la v2 para un angulo de servo dado (manifold3d)."""
import os, sys, math
import numpy as np, trimesh
import manifold3d as m3
sys.path.insert(0, os.path.dirname(__file__))
from params_v2 import *

MF = m3.Manifold
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))


def to_mf(tm):
    return MF(m3.Mesh(vert_properties=np.asarray(tm.vertices, np.float32), tri_verts=np.asarray(tm.faces, np.uint32)))


def load_mf(path):
    return to_mf(trimesh.load(path, process=True))


def rotz_about(man, deg, c):
    return man.translate([-c[0], -c[1], 0]).rotate([0, 0, deg]).translate([c[0], c[1], 0])


def wheel_place_front(w, side, theta):
    """Rueda delantera v1 (coords de impresion, w=0 cara exterior) montada y girada theta grados."""
    m = w.rotate([90, 0, 0]).translate([FRONT_X, WHEEL_OUT_Y, AXLE_Z])
    if side < 0:
        m = m.mirror([0, 1, 0])
    return rotz_about(m, theta, kp(side))


def wheel_place_rear(w, side):
    m = w.rotate([90, 0, 0]).translate([REAR_X, WHEEL_OUT_Y, AXLE_Z])
    return m.mirror([0, 1, 0]) if side < 0 else m


def front_wheel_env(side, theta):
    env = MF.cylinder(WHEEL_W, WHEEL_R, WHEEL_R, 96) + MF.cylinder(WHEEL_W + HUB_EXT, 5.5, 5.5, 48)
    return wheel_place_front(env, side, theta)


def stub_screw(side, theta):
    """Tornillo M3x20 (eje de la rueda): cabeza en el alojamiento (w=12), punta en y=23.5."""
    s = MF.cylinder(20.0, 1.5, 1.5, 32).rotate([-90, 0, 0]).translate([FRONT_X, WHEEL_OUT_Y - 12.0 - 20.0, AXLE_Z])
    if side < 0:
        s = s.mirror([0, 1, 0])
    return rotz_about(s, theta, kp(side))


def kp_screw(side):
    """Pivote M3x20 de cabeza Allen desde abajo: cabeza z 0.4..3.4, rosca hasta z 23.4."""
    x, y = kp(side)
    return MF.cylinder(20.0, 1.5, 1.5, 32).translate([x, y, KN_Z0]) + MF.cylinder(3.0, 2.75, 2.75, 32).translate([x, y, KN_Z0 - 3.0])


def horn_model(phi):
    """Brazo doble del servo (aprox. SG90): placa de 2 mm a la altura mas baja posible (peor caso)."""
    S = SERVO_S
    cs = m3.CrossSection.batch_hull([m3.CrossSection.circle(2.5, 32).translate([S[0], S[1] - 15.0]),
                                     m3.CrossSection.circle(2.5, 32).translate([S[0], S[1] + 15.0]),
                                     m3.CrossSection.circle(3.6, 32).translate([S[0], S[1]])])
    cs = cs.translate([-S[0], -S[1]]).rotate(phi).translate([S[0], S[1]])
    z0 = SERVO_FACE_Z - 9.2
    plate = cs.extrude(2.0).translate([0, 0, z0])
    hub = MF.cylinder(SERVO_FACE_Z - z0, 3.6, 3.6, 32).translate([S[0], S[1], z0])
    return plate + hub


def horn_hardware(phi, side):
    """Tornillo M2 de la bieleta en el brazo del servo + tuerca autoblocante bajo la bieleta."""
    hx, hy = horn_tip(phi, side)
    scr = MF.cylinder(SERVO_FACE_Z - 9.2 + 2.0 + 1.3 - (ROD_Z[0] - 4.0), 1.0, 1.0, 24).translate([hx, hy, ROD_Z[0] - 4.0])
    nut = MF.cylinder(2.4, 2.3, 2.3, 6).translate([hx, hy, ROD_Z[0] - 2.4])
    return scr + nut


def arm_pos(side, theta):
    K, A0 = kp(side), arm_end(side)
    c, s = math.cos(math.radians(theta)), math.sin(math.radians(theta))
    return (K[0] + c * (A0[0] - K[0]) - s * (A0[1] - K[1]), K[1] + s * (A0[0] - K[0]) + c * (A0[1] - K[1]))


def rod_place(rod_r, side, phi):
    """rod_r: bieleta derecha en posicion neutra (montada). Se coloca entre la punta del servo y el brazo."""
    th = wheel_angle(phi, side)
    H, A = horn_tip(phi, side), arm_pos(side, th)
    H0, A0 = horn_tip(0, 1), arm_end(1)
    m = rod_r if side > 0 else rod_r.mirror([0, 1, 0])
    if side < 0:
        H0, A0 = (H0[0], -H0[1]), (A0[0], -A0[1])
    a0 = math.atan2(A0[1] - H0[1], A0[0] - H0[0]); a1 = math.atan2(A[1] - H[1], A[0] - H[0])
    m = m.translate([-H0[0], -H0[1], 0]).rotate([0, 0, math.degrees(a1 - a0)]).translate([H[0], H[1], 0])
    return m, th


def arm_hardware(side, theta):
    """Tornillo M3 de cabeza abombada + arandela bajo el casquillo del brazo."""
    ax, ay = arm_pos(side, theta)
    w = MF.cylinder(0.5, 3.5, 3.5, 32).translate([ax, ay, SPIGOT_Z0 - 0.5])
    h = MF.cylinder(1.65, 2.85, 2.85, 32).translate([ax, ay, SPIGOT_Z0 - 0.5 - 1.65])
    return w + h


def servo_model():
    b = SERVO_BOX; t = SERVO_TAB
    body = MF.cube([b[1] - b[0], b[3] - b[2], b[5] - b[4]]).translate([b[0], b[2], b[4]])
    tab = MF.cube([t[1] - t[0], t[3] - t[2], t[5] - t[4]]).translate([t[0], t[2], t[4]])
    return body + tab
