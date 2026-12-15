"""Parametros comunes del coche RC (mm). Ejes: X = largo (+X delante), Y = ancho, Z = alto.
Coordenadas de la carroceria: Z=0 es la cara de la cama (fondo del chasis)."""
import math

# --- Dimensiones generales ---
L = 215.0               # largo total
HALF_L = L / 2
BODY_H = 44.8           # altura maxima pieza 1 (160 capas de 0.28; limite 45)
RIM_Z = 36.0            # plano de apoyo del techo (linea de cintura)
FLOOR_T = 2.0           # suelo

# --- Ruedas / ejes ---
WHEEL_R = 26.0          # radio exterior con tacos
WHEEL_BASE_R = 24.0     # radio del fondo de la banda
WHEEL_W = 20.0          # ancho banda
HUB_EXT = 2.5           # el buje sobresale hacia el coche
WHEEL_OUT_Y = 55.5      # cara exterior de la rueda
AXLE_Z = 10.0           # altura del eje (coords. carroceria)
GROUND_Z = AXLE_Z - WHEEL_R   # suelo real = -16 -> altura libre 16 mm
REAR_X = -70.0
FRONT_X = 68.0
WELL_R = 28.0           # radio paso de rueda (2 mm de holgura a los tacos)
WELL_TOP = AXLE_Z + WELL_R    # techo plano del paso de rueda (puente)
WALL_OUT_Y = 32.2       # cara exterior de la pared junto a la rueda
WALL_IN_Y = 30.6        # cara interior (pared 1.6)

# --- Techo ---
ROOF_CLEAR = 0.4
ROOF_A = (-42.0, 40.0, 49.6)    # x0, x1, semiancho (cabina)
ROOF_B = (-88.0, -40.0, 31.8)   # x0, x1, semiancho (tapa trasera)
PIN_D = 2.6
PIN_HOLE_D = 3.0
PIN_H = 4.5
PIN_HOLE_DEPTH = 5.5
PIN_XY = [(-34.0, 45.0), (-34.0, -45.0), (28.0, 45.0), (28.0, -45.0)]

# --- Cavidad interior (prismas verticales) ---
CAVITY = [(-84.0, -40.0, WALL_IN_Y), (-40.0, 32.0, 42.0), (32.0, 36.0, WALL_IN_Y)]

# --- Electronica: cajas (x0,x1,y0,y1,z0,z1) ---
MOTOR_BOX_X = (-76.0, -64.0)
MOTOR_POCKET_W = 13.4
MOTOR_LEN = 27.0
COMPONENTS = {
    "motor_N20_izq": (-76.0, -64.0, -30.0, -3.0, 5.0, 15.0),
    "motor_N20_der": (-76.0, -64.0, 3.0, 30.0, 5.0, 15.0),
    "driver_TB6612FNG": (-57.5, -34.9, -28.5, -5.9, 2.0, 12.0),
    "ESP32_C3_SuperMini": (-57.0, -33.0, 1.0, 29.0, 2.0, 10.0),
    "LiPo_2S": (-30.0, 10.0, -37.0, 37.0, 2.0, 22.0),
    "MP1584": (14.0, 34.0, -28.0, -4.0, 2.0, 9.0),
    "interruptor": (18.5, 31.5, 7.0, 26.0, 2.0, 17.0),
}
SHAFT_D = 3.0
SHAFT_LEN = 10.0

def teardrop_pts(r, n=72, top=None):
    """Perfil de gota (vertice hacia +v) en 2D, CCW. Si top < vertice, se trunca en meseta."""
    pts = []
    for i in range(n + 1):
        a = math.radians(135 + 270 * i / n)   # 135 -> 405 grados pasando por abajo
        pts.append((r * math.cos(a), r * math.sin(a)))
    apex = r * math.sqrt(2)
    if top is None or top >= apex:
        pts.append((0.0, apex))
    else:
        du = apex - top
        pts.append((du, top))
        pts.append((-du, top))
    return pts
