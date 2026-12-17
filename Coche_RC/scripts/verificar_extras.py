"""Revision de los extras (placa 4). Escribe ../v2/revision_extras.md; codigo 1 si algo falla."""
import os, sys, math, time
import numpy as np, trimesh
import manifold3d as m3
sys.path.insert(0, os.path.dirname(__file__))
import verificar as V
from verificar import out, check, overhang_report, bridge_sections, layer_overhang, wall_report
from ensamblaje_v2 import *
from generar_extras import *

S2 = os.path.join(ROOT, "v2", "stl"); I = os.path.join(S2, "intermedios")


def gap(a, b, lim=5.0):
    v = (a ^ b).volume()
    return (-v if v > 1e-3 else a.min_gap(b, lim))


def main():
    t0 = time.time()
    out("# Revision de los extras (placa 4)\n")
    out("## 1. Mallas")
    pcs = {"pieza6_parachoques_faros.stl": "Parachoques con faros", "pieza7_rueda_banda_trasera.stl": "Rueda con banda trasera",
           "pieza7_rueda_banda_delantera.stl": "Rueda con banda delantera", "pieza8_bocina_servo.stl": "Bocina de servo"}
    tms = {}
    for fn, d in pcs.items():
        tm = trimesh.load(os.path.join(S2, fn), process=True); tms[fn] = tm
        mf = to_mf(tm)
        check(tm.is_watertight and len(mf.decompose()) == 1, f"{d}: cerrada y de un cuerpo; {tm.extents[0]:.1f} x {tm.extents[1]:.1f} x {tm.extents[2]:.1f} mm")

    body = load_mf(os.path.join(S2, "pieza1v2_chasis_carroceria.stl"))
    btm = trimesh.load(os.path.join(S2, "pieza1v2_chasis_carroceria.stl"))
    bump = load_mf(os.path.join(I, "_extra_parachoques_montado.stl"))
    out("\n## 2. Parachoques montado")
    v = (bump ^ body).volume()
    check(v < 0.5, f"Sin interferencia con la carroceria impresa (volumen comun {v:.3f} mm3: solo el contacto de la pestana)")
    ribs = MF.batch_boolean([box(RIB_BACK_X - 0.01, RIB_BACK_X + 2, y - 2, y + 2, 0.5, 12) for y in BUMP_RIBS], m3.OpType.Add) ^ bump
    g = body.min_gap(ribs, 5)
    check(g <= 1.0, f"Nervios contra la cara del morro: holgura {g:.2f} mm (los golpes van al morro, no a los tornillos)")
    zs = np.arange(0.3, 10.0, 0.5)
    for (sx, sy) in BUMP_SCREWS:
        sol = btm.contains(np.array([[sx + dx, sy + dy, z] for z in zs for dx in (-1.3, 0, 1.3) for dy in (-1.3, 0, 1.3)]))
        check(sol.all(), f"Tornillo en ({sx:.0f}, {sy:+.0f}): carroceria maciza los 10 mm del agujero de 2,5 mm")
    gw = 99.0
    for sd in (1, -1):
        for th in np.arange(-26, 26.1, 2.0):
            gw = min(gw, gap(bump, front_wheel_env(sd, th)))
    check(gw >= 1.0, f"Ruedas delanteras giradas +-26 grados: holgura minima al parachoques {gw:.2f} mm")
    for sy in (LED_Y, -LED_Y):
        led = (MF.cylinder(7.6, 2.5, 2.5, 32).rotate([0, 90, 0]).translate([BUMP_BAR[0] + 1.0, sy, LED_Z]) +
               MF.cylinder(1.0, 2.9, 2.9, 32).rotate([0, 90, 0]).translate([BUMP_BAR[0], sy, LED_Z]))
        check(gap(led, bump, 1) >= 0 and gap(led, body, 5) >= 0, f"LED en y={sy:+.0f}: cabe (Ø5 + aro Ø5,8)")
        legs = box(RIB_BACK_X, BUMP_BAR[0], sy - 3, sy + 3, LED_Z - 3, LED_Z + 3)
        gl = gap(legs, body, 1)
        span = BUMP_BAR[0] - float(btm.bounds[1][0])
        check(gl >= 0, f"Espacio detras del LED para doblar las patas: {span:.1f} mm hasta el morro")
    zmin = BUMP_Z0
    out(f"  - Altura libre bajo el parachoques: {zmin - GROUND_Z:.1f} mm (pestana a z {zmin}, suelo a z {GROUND_Z})")
    check(zmin - GROUND_Z >= 10, "Altura libre >= 10 mm")

    from renders_extras import seg, WIRE_HOLES
    gw2 = 99.0
    for sd in (1, -1):
        pts = [(110.5, sd * LED_Y), (107, sd * 23.5), (91, sd * 23.5), (87, sd * 8), (55, sd * 8), (37, sd * 22)]
        w = MF.batch_boolean([seg(a, b) for a, b in zip(pts[:-1], pts[1:])], m3.OpType.Add)
        for s2 in (1, -1):
            for phi in range(-20, 21, 2):
                th = wheel_angle(phi, s2)
                gw2 = min(gw2, w.min_gap(front_wheel_env(s2, th), 5), w.min_gap(arm_hardware(s2, th), 5),
                          w.min_gap(horn_hardware(phi, s2), 5), w.min_gap(kp_screw(s2), 5))
    check(gw2 >= 1.5, f"Cables de los faros pegados bajo el suelo: holgura {gw2:.2f} mm a ruedas, tornillos y tuercas en movimiento")
    for (hx, hy) in WIRE_HOLES:
        ring = [[hx + 2.0 * math.cos(a), hy + 2.0 * math.sin(a), z] for a in np.linspace(0, 6.28, 12) for z in (0.5, 1.5)]
        above = [[hx + 2.0 * math.cos(a), hy + 2.0 * math.sin(a), 6.0] for a in np.linspace(0, 6.28, 12)]
        check(btm.contains(ring).all() and not btm.contains(above).any(),
              f"Agujero de 4 mm en ({hx:.0f}, {hy:+.0f}): atraviesa solo el suelo de 2 mm y sale a la cavidad")
    out("\n## 3. Ruedas con banda")
    for fn in ("pieza7_rueda_banda_trasera.stl", "pieza7_rueda_banda_delantera.stl"):
        tm = tms[fn]; r = np.linalg.norm(tm.vertices[:, :2] - tm.bounds.mean(0)[:2], axis=1).max()
        check(r <= WHEEL_R - 0.3, f"{fn}: radio maximo {r:.2f} mm; con banda de 1 mm, {BAND_R + 1:.1f} mm (v1: {WHEEL_R}) -> las holguras de la revision 2 siguen valiendo")
    old = trimesh.load(os.path.join(ROOT, "stl", "pieza3_rueda_delantera.stl")); new = tms["pieza7_rueda_banda_delantera.stl"]
    check(abs(old.extents[2] - new.extents[2]) < 0.01, f"Mismo ancho y buje que la v1 ({new.extents[2]:.1f} mm)")
    out(f"  - Canal para la banda: {17.0 - 3.0:.0f} mm de ancho a radio {BAND_R} (labios a {LIP_R}); desarrollo {2*math.pi*BAND_R:.0f} mm")

    out("\n## 4. Bocina impresa")
    horn = load_mf(os.path.join(I, "_extra_bocina.stl"))
    gb, gs = 99.0, 99.0
    for phi in np.arange(-STEER_SERVO_LIMIT, STEER_SERVO_LIMIT + 0.1, 2.0):
        hp = rotz_about(horn.translate([SERVO_S[0], SERVO_S[1], HORN_Z0]), phi, SERVO_S)
        gb = min(gb, gap(hp, body)); gs = min(gs, gap(hp, servo_model(), 6))
    check(gb >= 0.4, f"Barrido +-{STEER_SERVO_LIMIT} grados contra la carroceria: holgura {gb:.2f} mm")
    check(gs >= 0.4, f"Buje contra la cara del servo: {gs:.2f} mm (el estriado entra {HORN_HUB_H - HORN_FLOOR:.1f} mm)")
    check(abs(HORN_Z0 - ROD_Z[1]) <= 0.4, f"Brazo a z {HORN_Z0}: apoya sobre las bieletas (z {ROD_Z[1]}) sin escalon")
    check(HORN_R == 14.0, f"Agujeros a {HORN_R:.0f} mm del eje, Ø{HORN_HOLE_D} para M2")

    out("\n## 5. Impresion (orientacion de la placa)")
    for fn, d in pcs.items():
        tm = tms[fn]; mf = to_mf(tm)
        w, area, where = layer_overhang(mf, bridges=bridge_sections(tm))
        check(w <= 0.3, f"{d}: voladizo > 45 grados maximo {w:.2f} mm de ancho ({where})")
        thin, n = wall_report(mf, tm, 40000)
        check(len(thin) == 0, f"{d}: paredes < 1,2 mm: {len(thin)} de {n} muestras")
    pl = trimesh.load(os.path.join(S2, "placa4_extras.stl"))
    b = pl.bounds
    check(b[0][0] >= 5 and b[1][0] <= 215 and b[0][1] >= 0 and b[1][1] <= 220 and b[1][2] <= 250, f"Placa 4 dentro de la cama: X {b[0][0]:.1f}-{b[1][0]:.1f}, Y {b[0][1]:.1f}-{b[1][1]:.1f}, alto {b[1][2]:.1f}")
    import laminar as L
    st = L.stats(os.path.join(ROOT, "v2", "gcode", "placa4_extras.gcode"))
    out(f"  - G-code: {st['estimated printing time (normal mode)']}, {float(st['filament used [g]']):.1f} g; {st['perimeters']} perimetros, {st['fill_density']} {st['fill_pattern']}, soportes {st['support_material']}")
    out(f"\nTiempo de revision: {time.time()-t0:.0f} s")
    out("\n**Resultado: " + ("TODO CORRECTO**" if not V.fails else f"{len(V.fails)} FALLOS**"))
    open(os.path.join(ROOT, "v2", "revision_extras.md"), "w").write("\n".join(V.lines) + "\n")
    return not V.fails


if __name__ == "__main__":
    sys.exit(0 if main() else 1)
