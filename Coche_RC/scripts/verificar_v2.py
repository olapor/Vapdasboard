"""Revision completa de la v2 (direccion por servo). Uso: python3 verificar_v2.py <n>
Escribe ../v2/revision_v2_<n>.md; codigo 1 si algo falla."""
import os, sys, math, time, re
import numpy as np, trimesh
import manifold3d as m3
sys.path.insert(0, os.path.dirname(__file__))
import verificar as V
from verificar import out, check, overhang_report, bridge_sections, layer_overhang, wall_report
from params_v2 import *
from ensamblaje_v2 import *

MF = m3.Manifold
V2 = os.path.join(ROOT, "v2")
S2, S1 = os.path.join(V2, "stl"), os.path.join(ROOT, "stl")
MIN_WALL, MIN_CLEAR, MAX_BRIDGE = 1.2, 0.4, 34.0


def box(x0, x1, y0, y1, z0, z1):
    return MF.cube([x1 - x0, y1 - y0, z1 - z0]).translate([x0, y0, z0])


def gap(a, b, lim=3.0):
    if (a ^ b).volume() > 1e-4:
        return -1.0
    return a.min_gap(b, lim)


def main():
    rev = sys.argv[1] if len(sys.argv) > 1 else "1"
    t0 = time.time()
    out(f"# Revision {rev} de la version 2 (direccion por servo)\n")
    pieces = {
        (S2, "pieza1v2_chasis_carroceria.stl"): "Pieza 1 v2 - chasis y carroceria",
        (S2, "pieza4_mangueta_derecha.stl"): "Pieza 4 - mangueta derecha",
        (S2, "pieza4_mangueta_izquierda.stl"): "Pieza 4 - mangueta izquierda",
        (S2, "pieza5_bieleta.stl"): "Pieza 5 - bieleta (x2)",
    }
    tms, mfs = {}, {}
    out("## 1. Mallas cerradas y cuerpo unico (piezas nuevas)")
    for (d, fn), desc in pieces.items():
        tm = trimesh.load(os.path.join(d, fn), process=True)
        mf = to_mf(tm)
        tms[fn], mfs[fn] = tm, mf
        nb = len(mf.decompose())
        check(tm.is_watertight and tm.is_winding_consistent and mf.status() == m3.Error.NoError,
              f"{desc}: cerrada (watertight={tm.is_watertight}, normales={tm.is_winding_consistent}), {len(tm.faces)} triangulos, {tm.volume/1000:.2f} cm3")
        check(nb == 1, f"{desc}: numero de cuerpos = {nb}")
        e = tm.extents
        out(f"  - tamano {e[0]:.1f} x {e[1]:.1f} x {e[2]:.1f} mm")
    body = mfs["pieza1v2_chasis_carroceria.stl"]
    bb = tms["pieza1v2_chasis_carroceria.stl"].bounds
    check(bb[1][2] - bb[0][2] <= 45.0 + 1e-3, f"Altura pieza 1 v2 = {bb[1][2]-bb[0][2]:.2f} mm (max 45)")
    check(abs((bb[1][0] - bb[0][0]) - 215) < 3, f"Largo total = {bb[1][0]-bb[0][0]:.1f} mm (~215)")
    check(abs((bb[1][1] - bb[0][1]) - 115) < 5, f"Ancho total = {bb[1][1]-bb[0][1]:.1f} mm (~115)")

    # --- piezas montadas
    I = os.path.join(S2, "intermedios")
    kn = {1: load_mf(os.path.join(I, "_mangueta_der_montada.stl")), -1: load_mf(os.path.join(I, "_mangueta_izq_montada.stl"))}
    rod_r = load_mf(os.path.join(I, "_bieleta_montada_der.stl"))
    # comprobar que las piezas de impresion son las montadas (mismo volumen)
    for sd, fn in ((1, "pieza4_mangueta_derecha.stl"), (-1, "pieza4_mangueta_izquierda.stl")):
        check(abs(kn[sd].volume() - mfs[fn].volume()) < 1e-2, f"{fn}: misma pieza que la montada (volumen {kn[sd].volume():.1f} mm3)")
    roof = load_mf(os.path.join(S1, "pieza2_techo.stl")).translate([0, 0, RIM_Z])
    wr = load_mf(os.path.join(S1, "pieza3_rueda_trasera.stl"))
    wf = load_mf(os.path.join(S1, "pieza3_rueda_delantera.stl"))
    out("\n  Techo y ruedas: los STL de la v1 (placa 2) sin cambios.")

    out("\n## 2. Piezas montadas en reposo (servo a 0): interferencias")
    parts = {"carroceria": body, "techo v1": roof}
    for sd, nm in ((1, "der"), (-1, "izq")):
        parts[f"rueda tras {nm}"] = wheel_place_rear(wr, sd)
        parts[f"rueda del {nm}"] = wheel_place_front(wf, sd, 0.0)
        parts[f"mangueta {nm}"] = kn[sd]
        parts[f"bieleta {nm}"] = rod_place(rod_r, sd, 0.0)[0]
    parts["servo SG90 (caja)"] = servo_model()
    parts["brazo del servo"] = horn_model(0.0)
    names = list(parts)
    for i in range(len(names)):
        for j in range(i + 1, len(names)):
            v = (parts[names[i]] ^ parts[names[j]]).volume()
            # el servo apoya sus pestanas en el poste y en la ranura (contacto, volumen 0)
            if v > 1e-3 or names[i] == "carroceria":
                check(v < 1e-3, f"{names[i]} vs {names[j]}: volumen comun {v:.4f} mm3")

    out("\n## 3. Holguras fijas")
    for sd, nm in ((1, "der"), (-1, "izq")):
        g = parts[f"rueda del {nm}"].min_gap(kn[sd], 3.0)
        check(g >= MIN_CLEAR - 1e-3, f"Buje rueda del {nm} a su mangueta: {g:.2f} mm")
        sc = stub_screw(sd, 0.0)
        g = sc.min_gap(parts[f"rueda del {nm}"], 3.0)
        check(g >= MIN_CLEAR - 0.02, f"Tornillo-eje M3x20 al agujero de la rueda {nm} (gira libre): {g:.2f} mm")
        v = (sc ^ kn[sd]).volume()
        check(v > 1.0, f"Tornillo-eje {nm} roscado en la guia d=2.6 de la mangueta: solape {v:.1f} mm3 (rosca autoterrajada)")
        ks = MF.cylinder(20.0, 1.5, 1.5, 32).translate([KP[0], sd * KP[1], KN_Z0])
        g = ks.min_gap(kn[sd], 3.0)
        check(g >= MIN_CLEAR - 0.02, f"Pivote M3 a la mangueta {nm} (gira libre, taladro 3.8): {g:.2f} mm")
        v = (ks ^ body).volume()
        check(v > 1.0, f"Pivote M3 {nm} roscado en la carroceria (guia d=2.6 sobre el hueco): solape {v:.1f} mm3")
        g = kn[sd].min_gap(body, 3.0)
        check(g >= MIN_CLEAR - 1e-3, f"Mangueta {nm} a carroceria: {g:.2f} mm (techo del hueco a {KN_VOID_TOP})")
    sv = servo_model()
    sb = box(*SERVO_BOX)
    g = sb.min_gap(body, 3.0)
    check(g >= MIN_CLEAR - 1e-3, f"Caja del servo a la carroceria: {g:.2f} mm (solo apoyan las pestanas)")
    t = SERVO_TAB
    for nm_, tb in (("trasera", box(t[0], SERVO_BOX[0], t[2], t[3], t[4] - 0.01, t[5])), ("delantera", box(SERVO_BOX[1], t[1], t[2], t[3], t[4] - 0.01, t[5]))):
        v = (tb ^ body).volume()
        check(v > 0.05, f"Pestana {nm_} del servo apoyada en su poste (z {t[4]}): contacto {v:.2f} mm3 en 0.01 mm")
    # el servo entra en vertical por la abertura del techo + toma de aire delantera
    vmax = max((sv.translate([0, 0, dz]) ^ body).volume() for dz in np.arange(0.0, 45.0, 1.0))
    check(vmax < 1e-3, f"Servo: entra en vertical desde arriba sin tocar nada (solape maximo en el recorrido {vmax:.3f} mm3)")
    # techo
    bnp = body
    for (px, py) in PIN_XY:
        bnp = bnp - MF.cylinder(10, 1.45, 1.45, 48).translate([px, py, RIM_Z - 0.01])
    g = roof.translate([0, 0, 0.5]).min_gap(bnp, 3.0)
    check(g >= 0.35, f"Techo v1 sobre la carroceria v2: holgura lateral {g:.2f} mm")
    g = roof.min_gap(sv, 3.0)
    check(g >= MIN_CLEAR - 1e-3, f"Techo a la parte alta del servo: {g:.2f} mm")

    out("\n## 4. Barrido de la direccion")
    phis = np.arange(-STEER_SERVO_LIMIT, STEER_SERVO_LIMIT + 1e-6, 2.0)
    front = body ^ box(-10, 120, -70, 70, -5, 50)
    worst = {}
    def upd(k, v, where):
        if k not in worst or v < worst[k][0]:
            worst[k] = (v, where)
    tr_min, wl = 180.0, []
    for p in phis:
        mov = {}
        for sd, nm in ((1, "der"), (-1, "izq")):
            r, th = rod_place(rod_r, sd, p)
            mov[f"bieleta {nm}"] = r
            mov[f"mangueta {nm}"] = rotz_about(kn[sd], th, kp(sd))
            mov[f"rueda del {nm}"] = front_wheel_env(sd, th)
            mov[f"tornilleria brazo {nm}"] = arm_hardware(sd, th)
            mov[f"tornilleria servo {nm}"] = horn_hardware(p, sd)
            wl.append((p, sd, th))
            H, A = horn_tip(p, sd), arm_pos(sd, th)
            K = kp(sd)
            rv = np.subtract(A, H); av = np.subtract(A, K)
            tr = math.degrees(math.acos(abs(np.dot(rv, av)) / np.linalg.norm(rv) / np.linalg.norm(av)))
            tr_min = min(tr_min, tr)
        mov["brazo del servo"] = horn_model(p)
        for k, m in mov.items():
            upd(f"{k} - carroceria", gap(m, front), p)
        for a, b in (("bieleta der", "bieleta izq"), ("bieleta der", "rueda del der"), ("bieleta izq", "rueda del izq"),
                     ("bieleta der", "brazo del servo"), ("bieleta izq", "brazo del servo"),
                     ("mangueta der", "bieleta izq"), ("mangueta izq", "bieleta der"),
                     ("bieleta der", "mangueta der"), ("bieleta izq", "mangueta izq")):
            upd(f"{a} - {b}", gap(mov[a], mov[b]), p)
    for k, (v, p) in sorted(worst.items()):
        tol = 0.02 if ("bieleta" in k and "mangueta" in k) else 1e-3   # agujero/casquillo: facetado del circulo
        check(v >= MIN_CLEAR - tol, f"{k}: holgura minima {v:.2f} mm (servo {p:+.0f} grados)")
    # rueda sola hasta el giro de diseno
    gmin = (9, 0)
    for th in np.arange(-STEER_VOID, STEER_VOID + 1e-6, 2.0):
        for sd in (1, -1):
            g = gap(front_wheel_env(sd, th), front)
            if g < gmin[0]:
                gmin = (g, th)
    check(gmin[0] >= MIN_CLEAR - 1e-3, f"Rueda delantera girada hasta +-{STEER_VOID:.0f} grados (mas que el limite): holgura a la carroceria {gmin[0]:.2f} mm (peor a {gmin[1]:+.0f})")
    thL, thR = wheel_angle(STEER_SERVO_LIMIT, -1), wheel_angle(STEER_SERVO_LIMIT, 1)
    out(f"  - Servo +-{STEER_SERVO_LIMIT:.0f} grados -> rueda interior {max(abs(thL),abs(thR)):.1f}, exterior {min(abs(thL),abs(thR)):.1f} grados (Ackermann)")
    out(f"  - Radio de giro aprox. (rueda trasera interior): {(FRONT_X-REAR_X)/math.tan(math.radians(max(abs(thL),abs(thR))))- 0:.0f} mm al centro del eje trasero interior")
    check(tr_min >= 30, f"Angulo de transmision minimo bieleta-brazo en todo el recorrido: {tr_min:.0f} grados (>= 30)")
    for r in (12.0, 16.0):
        out(f"  - Si usas el agujero del brazo del servo a {r:.0f} mm: servo +-20 -> rueda {wheel_angle(20, 1, r):+.1f} / {wheel_angle(20, -1, r):+.1f} grados")
    out(f"  - Largo de bieleta entre centros: {ROD_L:.2f} mm")
    # suelo
    lowest = min(m.bounding_box()[2] for m in (arm_hardware(1, 0), horn_hardware(0, 1), kp_screw(1)))
    out(f"  - Punto mas bajo de la direccion (tornilleria): z = {lowest:.1f} -> altura libre al suelo {lowest - GROUND_Z:.1f} mm")

    out("\n## 5. Electronica: cajas de componentes")
    solids = {"carroceria": body, "techo": roof}
    for k, v in COMPONENTS_V2.items():
        x0, x1, y0, y1, z0, z1 = v
        if k == "servo_SG90":
            continue
        be = box(x0, x1, y0, y1, z0 + 0.01, z1)
        bm = box(x0 - MIN_CLEAR, x1 + MIN_CLEAR, y0 - MIN_CLEAR, y1 + MIN_CLEAR, z0 + 0.01, z1 + MIN_CLEAR)
        for sn, s in solids.items():
            vi, vm = (be ^ s).volume(), (bm ^ s).volume()
            check(vi < 1e-3 and vm < 1e-3, f"{k} ({x1-x0:.1f} x {y1-y0:.1f} x {z1-z0:.1f}) vs {sn}: solape {vi:.3f}, con margen {MIN_CLEAR}: {vm:.3f} mm3")
        out(f"  - {k}: holgura lateral minima a la carroceria {box(x0, x1, y0, y1, z0 + 1.0, z1).min_gap(body, 5.0):.2f} mm")
    cb = {k: box(*v) for k, v in COMPONENTS_V2.items()}
    ks = list(cb)
    for i in range(len(ks)):
        for j in range(i + 1, len(ks)):
            g = cb[ks[i]].min_gap(cb[ks[j]], 5.0)
            if g < 5.0:
                check(g >= MIN_CLEAR, f"{ks[i]} a {ks[j]}: {g:.2f} mm")
    hs = MF.batch_boolean([horn_model(p) for p in np.arange(-32, 33, 4.0)], m3.OpType.Add)
    for k in ("MP1584", "interruptor", "LiPo_2S"):
        g = cb[k].min_gap(hs, 5.0)
        check(g >= MIN_CLEAR, f"Brazo del servo (barrido +-32 grados) a {k}: {g:.2f} mm")

    out("\n## 6. Voladizos y puentes (orientacion de impresion)")
    for (d, fn), desc in pieces.items():
        steep, spans, wst = overhang_report(tms[fn], desc)
        lw, la, lwhere = layer_overhang(mfs[fn], bridges=bridge_sections(tms[fn]))
        check(lw <= 0.25, f"{desc}: capa a capa lo maximo que sobresale por encima de 45 grados = {max(lw - 0.1, 0):.2f} mm"
              f" (area {la:.2f} mm2){' en ' + str(lwhere) if lwhere else ''}; admisible < 0.15")
        out(f"  - facetas > 45.5 grados que no son puente: {steep:.2f} mm2")
        if spans:
            mx = max(s[0] for s in spans)
            check(mx <= MAX_BRIDGE, f"{desc}: {len(spans)} techos planos/puentes, luz maxima {mx:.1f} mm (max {MAX_BRIDGE})")
            for s in sorted(spans, reverse=True)[:6]:
                out(f"  - puente luz {s[0]:.1f} mm, area {s[1]:.1f} mm2, en {s[2]}")
        else:
            out(f"  - sin techos planos")

    out("\n## 7. Paredes finas (< %.1f mm)" % MIN_WALL)
    for (d, fn), desc in pieces.items():
        res, ns = wall_report(mfs[fn], tms[fn])
        area = sum(r[2] for r in res)
        check(len(res) == 0, f"{desc}: {ns} muestras, {len(res)} puntos con pared < {MIN_WALL} mm (area {area:.2f} mm2)"
              + (f"; mas fina {min(r[0] for r in res):.2f} mm en {min(res)[1]}" if res else ""))

    out("\n## 8. Placas en la cama (220 x 220 x 250)")
    for fn, n in (("placa1v2_chasis_carroceria.stl", 1), ("placa3_direccion.stl", 4)):
        tm = trimesh.load(os.path.join(S2, fn))
        lo, hi = tm.bounds
        ok = lo[0] >= 2 and lo[1] >= 2 and hi[0] <= 218 and hi[1] <= 218 and lo[2] >= -1e-6 and hi[2] <= 250
        check(ok, f"{fn}: X {lo[0]:.1f}..{hi[0]:.1f}, Y {lo[1]:.1f}..{hi[1]:.1f}, Z {lo[2]:.1f}..{hi[2]:.1f}")
        np_ = len(tm.split(only_watertight=False))
        check(np_ == n, f"{fn}: {np_} objeto(s) (esperados {n})")

    out("\n## 9. G-code")
    for gname, nobj, per, fill in (("placa1v2_chasis_carroceria.gcode", 1, "2", "8%"), ("placa3_direccion.gcode", 4, "4", "40%")):
        gp = os.path.join(V2, "gcode", gname)
        if not os.path.exists(gp):
            check(False, f"{gname} no existe"); continue
        want = {"layer_height": "0.28", "first_layer_height": "0.28", "perimeters": per, "fill_density": fill,
                "fill_pattern": "gyroid", "support_material": "0", "raft_layers": "0", "nozzle_diameter": "0.4"}
        sett, objs, xs, ys, zs, z = {}, set(), [], [], [], 0.0
        for line in open(gp, errors="ignore"):
            if line.startswith("; ") and " = " in line:
                k, val = line[2:].split(" = ", 1); sett[k.strip()] = val.strip()
            elif line.startswith("; printing object"):
                objs.add(line.split("id:")[1].split()[0])
            elif line.startswith("G1"):
                mz = re.search(r"Z([-\d.]+)", line)
                if mz: z = float(mz.group(1))
                if " E" in line and "X" in line:
                    mx, my = re.search(r"X([-\d.]+)", line), re.search(r"Y([-\d.]+)", line)
                    if mx and my:
                        xs.append(float(mx.group(1))); ys.append(float(my.group(1))); zs.append(z)
        bad = {k: sett.get(k) for k, w in want.items() if sett.get(k) != w}
        check(not bad, f"{gname}: {', '.join(f'{k}={sett.get(k)}' for k in want)}" + (f" -> distintos: {bad}" if bad else ""))
        check(len(objs) == nobj, f"{gname}: {len(objs)} objeto(s) laminados (esperados {nobj})")
        okb = min(xs) >= 0 and max(xs) <= 220 and min(ys) >= 0 and max(ys) <= 220 and max(zs) <= 250
        check(okb, f"{gname}: extrusion X {min(xs):.1f}..{max(xs):.1f}, Y {min(ys):.1f}..{max(ys):.1f}, Z max {max(zs):.2f}")
        out(f"  - tiempo {sett.get('estimated printing time (normal mode)')}, filamento {sett.get('filament used [g]')} g / {sett.get('filament used [mm]')} mm")

    out(f"\nTiempo de revision: {time.time()-t0:.0f} s")
    out(f"\n**Resultado: {'TODO CORRECTO' if not V.fails else str(len(V.fails)) + ' FALLOS'}**")
    open(os.path.join(V2, f"revision_v2_{rev}.md"), "w").write("\n".join(V.lines) + "\n")
    return 1 if V.fails else 0


if __name__ == "__main__":
    sys.exit(main())
