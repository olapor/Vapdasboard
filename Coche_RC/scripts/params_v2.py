"""Parametros de la version 2 (direccion por servo). Hereda todo lo de la v1 y cambia
solo lo que hace falta. El techo y las ruedas son los de la v1 (placa 2)."""
import math
from params import *          # noqa: F401,F403

# --- Eje delantero y pivotes (kingpin vertical) ---
FRONT_X = 72.0                      # eje delantero (v1: 68) -> batalla 142
KP = (77.0, 29.0)                   # pivote derecho (el izquierdo es simetrico en Y)
KN_Z0, KN_Z1 = 3.4, 16.5            # mangueta: de z 3.4 a 16.5
KN_VOID_TOP = 17.5                  # techo plano del hueco de la mangueta (1.0 de holgura: margen si el puente cede)
KN_OUT_Y = 32.6                     # cara exterior de la mangueta (buje de la rueda en y=33)
KP_BORE_D = 3.8                     # pivote M3 con 0.4 de holgura
STEER_VOID = 26.0                   # giro de rueda que deja libre la carroceria (grados)
STEER_SERVO_LIMIT = 20.0            # limite de software del servo (+-grados) -> rueda interior 22
# --- Brazo de direccion ---
ARM_LEN = 14.0
ARM_ALPHA = 12.0                    # inclinacion hacia atras (Ackermann)
SPIGOT_D, ROD_HOLE_A = 5.2, 6.0     # casquillo del brazo / agujero de la bieleta
SPIGOT_Z0 = 0.6
# --- Servo SG90 / MG90S, invertido, eje hacia abajo, eje largo segun X ---
SERVO_S = (33.8, 0.0)               # eje de salida
SERVO_FACE_Z = 12.6                 # cara de la caja del lado del eje
SERVO_BOX = (SERVO_S[0] - 16.7, SERVO_S[0] + 6.1, -6.1, 6.1, SERVO_FACE_Z, SERVO_FACE_Z + 22.7)
SERVO_TAB = (SERVO_S[0] - 21.4, SERVO_S[0] + 10.8, -6.1, 6.1, SERVO_FACE_Z + 22.7 - 18.4, SERVO_FACE_Z + 22.7 - 15.9)
HORN_R = 14.0                       # agujero del brazo del servo usado (radio)
HORN_REACH = 17.5                   # punta del brazo doble del servo
# --- Bieletas ---
ROD_Z = (1.0, 3.0)
ROD_HOLE_H = 2.8                    # M2 con 0.4 de holgura

# --- Cavidad v2: la zona media se acorta para dejar sitio a las ruedas giradas ---
CAVITY_V2 = [(-84.0, -40.0, WALL_IN_Y), (-40.0, 34.0, 43.0), (34.0, 40.4, 24.0)]

COMPONENTS_V2 = dict(COMPONENTS)
COMPONENTS_V2["MP1584"] = (12.9, 32.9, -42.1, -18.1, 2.0, 9.0)
COMPONENTS_V2["interruptor"] = (14.0, 33.0, 24.5, 37.5, 2.0, 17.0)
COMPONENTS_V2["servo_SG90"] = SERVO_BOX


def arm_end(side=1):
    a = math.radians(ARM_ALPHA)
    return (KP[0] - ARM_LEN * math.sin(a), side * (KP[1] - ARM_LEN * math.cos(a)))


def horn_tip(phi_deg, side=1, r=HORN_R):
    p = math.radians(phi_deg)
    return (SERVO_S[0] - side * r * math.sin(p), SERVO_S[1] + side * r * math.cos(p))


def kp(side=1):
    return (KP[0], side * KP[1])


ROD_L = math.dist(arm_end(1), horn_tip(0, 1))


def wheel_angle(phi_deg, side=1, r=HORN_R):
    """Angulo de la rueda (grados, + = giro a la izquierda, CCW visto desde arriba) para un angulo de servo."""
    H = horn_tip(phi_deg, side, r)
    K = kp(side)
    A0 = arm_end(side)
    a0 = (A0[0] - K[0], A0[1] - K[1])
    L = math.dist(A0, horn_tip(0, side, r))
    best, bt = 1e9, None
    t = -60.0
    while t <= 60.0:
        c, s = math.cos(math.radians(t)), math.sin(math.radians(t))
        A = (K[0] + c * a0[0] - s * a0[1], K[1] + s * a0[0] + c * a0[1])
        e = abs(math.dist(A, H) - L)
        if e < best - 1e-12 or (abs(e - best) < 1e-9 and abs(t) < abs(bt)):
            best, bt = e, t
        t += 0.01
    # refinar
    return bt


def servo_for_wheel(theta, side=1):
    """Angulo de servo que da ese giro en la rueda de ese lado (biseccion)."""
    lo, hi = -45.0, 45.0
    f = lambda p: wheel_angle(p, side) - theta
    flo = f(lo)
    for _ in range(40):
        mid = (lo + hi) / 2
        fm = f(mid)
        if (fm > 0) == (flo > 0):
            lo, flo = mid, fm
        else:
            hi = mid
    return (lo + hi) / 2
