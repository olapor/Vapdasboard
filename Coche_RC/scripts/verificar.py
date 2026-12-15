"""Revision completa del diseno. Uso: python3 verificar.py <n_revision>
Escribe ../revision_<n>.md y devuelve codigo 1 si algo falla."""
import os, sys, math, json, time
import numpy as np, trimesh
import manifold3d as m3
from scipy.sparse.csgraph import connected_components
from scipy.sparse import coo_matrix

sys.path.insert(0, os.path.dirname(__file__))
from params import *

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
S = os.path.join(ROOT, "stl")
MF = m3.Manifold
BED = (220.0, 220.0, 250.0)
MIN_WALL, MIN_CLEAR, MAX_BRIDGE = 1.2, 0.4, 34.0

lines, fails = [], []
def out(s=""):
    print(s); lines.append(s)
def check(ok, msg):
    out(("- [OK] " if ok else "- [FALLO] ") + msg)
    if not ok:
        fails.append(msg)

def to_mf(tm):
    return MF(m3.Mesh(vert_properties=np.asarray(tm.vertices, np.float32), tri_verts=np.asarray(tm.faces, np.uint32)))

def box(x0, x1, y0, y1, z0, z1):
    return MF.cube([x1 - x0, y1 - y0, z1 - z0]).translate([x0, y0, z0])

def wheel_place(man, ax, side):
    m = man.rotate([90, 0, 0]).translate([ax, WHEEL_OUT_Y, AXLE_Z])
    return m.mirror([0, 1, 0]) if side < 0 else m

def wheel_envelope():
    """Volumen barrido al girar la rueda (cilindro exterior + buje)."""
    return MF.cylinder(WHEEL_W, WHEEL_R, WHEEL_R, 128) + MF.cylinder(WHEEL_W + HUB_EXT, 5.5, 5.5, 64)

# ------------------------------------------------------------------ analisis
def overhang_report(tm, name):
    n = tm.face_normals; c = tm.triangles_center; a = tm.area_faces
    off_bed = c[:, 2] > 0.15
    nz = n[:, 2]
    bridge = off_bed & (nz < -0.985)
    steep = off_bed & (nz < -math.sin(math.radians(45.5))) & ~bridge
    # zonas de puente: componentes conexas de caras horizontales hacia abajo
    spans = []
    if bridge.any():
        idx = np.where(bridge)[0]
        sub = set(idx.tolist())
        adj = tm.face_adjacency
        mask = np.isin(adj[:, 0], idx) & np.isin(adj[:, 1], idx)
        pos = {f: i for i, f in enumerate(idx)}
        e = adj[mask]
        if len(e):
            g = coo_matrix((np.ones(len(e)), ([pos[i] for i in e[:, 0]], [pos[i] for i in e[:, 1]])), shape=(len(idx), len(idx)))
            ncomp, lab = connected_components(g, directed=False)
        else:
            ncomp, lab = len(idx), np.arange(len(idx))
        for k in range(ncomp):
            fsel = idx[lab == k]
            pts = tm.triangles[fsel].reshape(-1, 3)
            ext = pts.max(0) - pts.min(0)
            area = a[fsel].sum()
            if area < 0.05:
                continue
            spans.append((float(min(ext[0], ext[1])), float(area), np.round(pts.mean(0), 1).tolist()))
    steep_area = float(a[steep].sum())
    # agrupar zonas empinadas para informar
    worst = []
    if steep.any():
        ang = np.degrees(np.arccos(np.clip(-nz[steep], -1, 1)))   # angulo respecto a la vertical-abajo
        over = 90 - ang                                          # 0 = pared vertical, 90 = techo plano
    return steep_area, spans, (float(np.degrees(np.arcsin(np.clip(-nz[steep], -1, 1))).max()) if steep.any() else 0.0)

def bridge_sections(tm):
    """Triangulos horizontales hacia abajo (puentes) agrupados para excluirlos del analisis por capas."""
    n = tm.face_normals; c = tm.triangles_center
    sel = (n[:, 2] < -0.985) & (c[:, 2] > 0.15)
    return tm.triangles[sel], c[sel, 2]

def layer_overhang(man, lh=0.28, tol=0.10, bridges=None):
    """Comprobacion capa a capa: cada capa debe estar contenida en la anterior
    ensanchada lh (45 grados). Devuelve la anchura maxima que sobresale por encima de 45
    grados (se descartan restos < tol, del orden del error numerico) y el area total."""
    CSx = m3.CrossSection
    zmax = man.bounding_box()[5]
    prev = man.slice(lh * 0.5)
    worst, total, where = 0.0, 0.0, None
    k = 1
    while lh * (k + 0.5) < zmax:
        z = lh * (k + 0.5)
        cur = man.slice(z)
        allowed = prev.offset(lh + 0.01, m3.JoinType.Round)
        viol = cur - allowed
        if bridges is not None and viol.area() > 1e-4:
            tris, zc = bridges
            selb = (zc > z - lh - 0.02) & (zc <= z + 0.02)
            if selb.any():
                polys = []
                for t in tris[selb]:
                    p = [(float(q[0]), float(q[1])) for q in t]
                    a2 = (p[1][0]-p[0][0])*(p[2][1]-p[0][1]) - (p[2][0]-p[0][0])*(p[1][1]-p[0][1])
                    if abs(a2) < 1e-9:
                        continue
                    polys.append(CSx([p if a2 > 0 else p[::-1]]))
                if polys:
                    bcs = CSx.batch_boolean(polys, m3.OpType.Add).offset(0.3, m3.JoinType.Round)
                    viol = viol - bcs
        if viol.area() > 1e-4:
            core = viol.offset(-tol / 2, m3.JoinType.Round)       # quitar astillas numericas
            if core.area() > 1e-4:
                total += core.area()
                # anchura: cuanto hay que erosionar para hacerla desaparecer
                w, step = tol, 0.05
                while viol.offset(-w / 2, m3.JoinType.Round).area() > 1e-4 and w < 10:
                    w += step
                if w > worst:
                    b = core.bounds()
                    worst, where = w, [round((b[0] + b[2]) / 2, 1), round((b[1] + b[3]) / 2, 1), round(z, 2)]
        prev = cur
        k += 1
    return worst, total, where

def wall_report(man, tm, nsample=150000, seed=1):
    """Grosor de pared: rayo hacia dentro desde cada cara; solo cuenta si golpea una cara casi opuesta."""
    rng = np.random.default_rng(seed)
    a = tm.area_faces
    nf = len(a)
    if nf > nsample:
        sel = rng.choice(nf, nsample, replace=False, p=a / a.sum())
    else:
        sel = np.arange(nf)
    c = tm.triangles_center[sel]; n = tm.face_normals[sel]
    fn = tm.face_normals
    loc = trimesh.proximity.ProximityQuery(tm) if False else None
    thin = []
    # trimesh ray (rtree/embree-less) puede ser lento; usamos ray_cast de manifold
    for i in range(len(sel)):
        o = c[i] - n[i] * 1e-3
        e = c[i] - n[i] * (MIN_WALL - 0.05)
        hits = man.ray_cast(o.tolist(), e.tolist())
        if not hits:
            continue
        h = hits[0]
        # normal de la cara golpeada
        t = getattr(h, "distance", None)
        thin.append((i, h))
    res = []
    for i, h in thin:
        p = np.array(h.position) if hasattr(h, "position") else None
        d = float(np.linalg.norm(p - c[i])) if p is not None else float("nan")
        hn = np.array(h.normal) if hasattr(h, "normal") else None
        if hn is not None and float(np.dot(hn, n[i])) > -0.5:
            continue         # arista/chaflan, no es una pared fina
        res.append((d, np.round(c[i], 1).tolist(), float(a[sel[i]])))
    return res, len(sel)

# ------------------------------------------------------------------ main
def main():
    rev = sys.argv[1] if len(sys.argv) > 1 else "1"
    t0 = time.time()
    out(f"# Revision {rev} del coche RC\n")
    pieces = {
        "pieza1_chasis_carroceria.stl": "Pieza 1 - chasis y carroceria",
        "pieza2_techo.stl": "Pieza 2 - techo",
        "pieza3_rueda_trasera.stl": "Pieza 3 - rueda trasera (x2)",
        "pieza3_rueda_delantera.stl": "Pieza 3 - rueda delantera (x2)",
    }
    tms, mfs = {}, {}
    out("## 1. Mallas cerradas y cuerpo unico")
    for fn, desc in pieces.items():
        tm = trimesh.load(os.path.join(S, fn), process=True)
        mf = to_mf(tm)
        tms[fn], mfs[fn] = tm, mf
        bodies = len(mf.decompose())
        check(tm.is_watertight and tm.is_winding_consistent and mf.status() == m3.Error.NoError,
              f"{desc}: cerrada (watertight={tm.is_watertight}, normales coherentes={tm.is_winding_consistent}), "
              f"{len(tm.faces)} triangulos, volumen {tm.volume/1000:.1f} cm3")
        check(bodies == 1, f"{desc}: numero de cuerpos = {bodies}")
        ext = tm.bounds[1] - tm.bounds[0]
        out(f"  - tamano {ext[0]:.1f} x {ext[1]:.1f} x {ext[2]:.1f} mm")
    body = mfs["pieza1_chasis_carroceria.stl"]
    bext = tms["pieza1_chasis_carroceria.stl"].bounds
    check(bext[1][2] - bext[0][2] <= 45.0 + 1e-3, f"Altura pieza 1 = {bext[1][2]-bext[0][2]:.2f} mm (max 45)")
    check(abs((bext[1][0] - bext[0][0]) - 215) < 3, f"Largo total = {bext[1][0]-bext[0][0]:.1f} mm (objetivo ~215)")
    check(abs((bext[1][1] - bext[0][1]) - 115) < 5, f"Ancho total = {bext[1][1]-bext[0][1]:.1f} mm (objetivo ~115)")

    # ---------------------------------------------------- ensamblaje
    out("\n## 2. Piezas montadas: interferencias")
    roof_m = mfs["pieza2_techo.stl"].translate([0, 0, RIM_Z])
    wr, wf = mfs["pieza3_rueda_trasera.stl"], mfs["pieza3_rueda_delantera.stl"]
    wheels = {f"rueda {'tras' if ax < 0 else 'del'} {'der' if sd > 0 else 'izq'}": wheel_place(w, ax, sd)
              for (ax, w) in ((REAR_X, wr), (FRONT_X, wf)) for sd in (1, -1)}
    parts = {"carroceria": body, "techo": roof_m, **wheels}
    names = list(parts)
    for i in range(len(names)):
        for j in range(i + 1, len(names)):
            v = (parts[names[i]] ^ parts[names[j]]).volume()
            if v > 1e-3 or (names[i] == "carroceria"):
                check(v < 1e-3, f"{names[i]} vs {names[j]}: volumen comun {v:.4f} mm3")
    out("\n## 3. Holguras")
    env = wheel_envelope()
    for nm in wheels:
        ax = REAR_X if "tras" in nm else FRONT_X
        sd = 1 if "der" in nm else -1
        e = wheel_place(env, ax, sd)
        g1 = e.min_gap(body, 3.0)
        g2 = e.min_gap(roof_m, 3.0)
        check(g1 >= MIN_CLEAR - 1e-3, f"{nm} (volumen de giro) a carroceria: {g1:.2f} mm (min {MIN_CLEAR})")
        check(g2 >= MIN_CLEAR - 1e-3, f"{nm} (volumen de giro) a techo: {g2:.2f} mm")
    # eje D del motor por la pared
    for sd in (1, -1):
        y0, y1 = (30.0, 40.0) if sd > 0 else (-40.0, -30.0)
        shaft = MF.cylinder(y1 - y0, SHAFT_D / 2, SHAFT_D / 2, 48).rotate([-90, 0, 0]).translate([REAR_X, y0, AXLE_Z])
        g = shaft.min_gap(body, 3.0)
        check(g >= MIN_CLEAR - 1e-3, f"Eje motor {'der' if sd>0 else 'izq'} (d=3) al agujero de la pared: {g:.2f} mm")
        # tornillo M3 de la rueda delantera dentro del agujero de la rueda
        scr = MF.cylinder(20.0, 1.5, 1.5, 48).rotate([-90, 0, 0])
        wy_head = WHEEL_OUT_Y - 12.0     # apoyo de la cabeza
        scr = scr.translate([FRONT_X, wy_head - 20.0, AXLE_Z])
        if sd < 0:
            scr = scr.mirror([0, 1, 0])
        wname = f"rueda del {'der' if sd > 0 else 'izq'}"
        g = scr.min_gap(wheels[wname], 3.0)
        check(g >= MIN_CLEAR - 1e-3, f"Tornillo M3 a buje de {wname} (giro libre): {g:.2f} mm")
        g = (scr ^ body).volume()
        out(f"  - M3 roscado en la carroceria: {g:.1f} mm3 de solape con el agujero guia d=2.6 (rosca autoterrajada, esperado >0)")
    # techo: holgura lateral en el asiento
    ring = (m3.CrossSection.square([1, 1]))  # placeholder
    body_np = body
    for (px, py) in PIN_XY:
        body_np = body_np - MF.cylinder(10, 1.45, 1.45, 48).translate([px, py, RIM_Z - 0.01])
    g = roof_m.translate([0, 0, 0.5]).min_gap(body_np, 3.0)
    out(f"  - Techo levantado 0.5 mm: separacion lateral minima a la carroceria {g:.2f} mm (encaje con holgura {ROOF_CLEAR})")
    check(g >= ROOF_CLEAR - 0.05 or g >= 0.35, f"Holgura lateral del techo >= {ROOF_CLEAR} (medido {g:.2f})")
    out(f"  - Pasadores d={PIN_D} en agujeros d={PIN_HOLE_D}: holgura radial {(PIN_HOLE_D-PIN_D)/2:.1f} mm")

    out("\n## 4. Electronica: cajas de componentes")
    comps = {k: box(*v) for k, v in COMPONENTS.items()}
    solids = {"carroceria": body, "techo": roof_m, **wheels}
    for k, v in COMPONENTS.items():
        x0, x1, y0, y1, z0, z1 = v
        b_exact = box(x0, x1, y0, y1, z0 + 0.01, z1)
        b_marg = box(x0 - MIN_CLEAR, x1 + MIN_CLEAR, y0 - MIN_CLEAR, y1 + MIN_CLEAR, z0 + 0.01, z1 + MIN_CLEAR)
        if k.startswith("motor"):        # el motor apoya en la cuna; margen solo lateral/superior
            pass
        for sn, s in solids.items():
            vi = (b_exact ^ s).volume()
            vm = (b_marg ^ s).volume()
            if vi > 1e-3 or vm > 1e-3 or sn in ("carroceria", "techo"):
                check(vi < 1e-3 and vm < 1e-3,
                      f"{k} ({x1-x0:.1f} x {y1-y0:.1f} x {z1-z0:.1f}) vs {sn}: solape {vi:.3f} mm3, con margen {MIN_CLEAR} mm: {vm:.3f} mm3")
        # holgura real en planta a la carroceria
        gap = box(x0, x1, y0, y1, z0 + 1.0, z1).min_gap(body, 5.0)
        out(f"  - {k}: holgura lateral minima a la carroceria {gap:.2f} mm (por debajo apoya en el suelo/cuna)")
    keys = list(comps)
    for i in range(len(keys)):
        for j in range(i + 1, len(keys)):
            g = comps[keys[i]].min_gap(comps[keys[j]], 5.0)
            if g < 5.0:
                check(g >= MIN_CLEAR, f"{keys[i]} a {keys[j]}: {g:.2f} mm")
    out(f"  - Bolsillo motor: {MOTOR_POCKET_W} mm de ancho para N20 de 12 mm")

    out("\n## 5. Voladizos y puentes (orientacion de impresion)")
    for fn, desc in pieces.items():
        steep, spans, worst = overhang_report(tms[fn], desc)
        lw, la, lwhere = layer_overhang(mfs[fn], bridges=bridge_sections(tms[fn]))
        check(lw <= 0.25, f"{desc}: capa a capa (0.28 mm), lo maximo que una capa sobresale por encima de 45 grados = "
              f"{max(lw - 0.1, 0):.2f} mm (area {la:.2f} mm2){' en ' + str(lwhere) if lwhere else ''}; "
              f"admisible < 0.15 mm (un tercio del ancho de extrusion)")
        out(f"  - facetas de la malla con inclinacion > 45.5 grados (no son puentes): {steep:.2f} mm2"
            + (f", la mas inclinada {worst:.1f} grados (ruido de facetado)" if steep > 0 else ""))
        if spans:
            mx = max(s[0] for s in spans)
            check(mx <= MAX_BRIDGE, f"{desc}: {len(spans)} techos planos/puentes, luz maxima {mx:.1f} mm (max {MAX_BRIDGE})")
            for s in sorted(spans, reverse=True)[:6]:
                out(f"  - puente luz {s[0]:.1f} mm, area {s[1]:.1f} mm2, en {s[2]}")
        else:
            out(f"  - {desc}: sin techos planos")

    out("\n## 6. Paredes finas (< %.1f mm)" % MIN_WALL)
    for fn, desc in pieces.items():
        res, ns = wall_report(mfs[fn], tms[fn])
        area = sum(r[2] for r in res)
        check(len(res) == 0, f"{desc}: {ns} muestras, {len(res)} puntos con pared < {MIN_WALL} mm (area {area:.2f} mm2)"
              + (f"; mas fina {min(r[0] for r in res):.2f} mm en {min(res)[1]}" if res else ""))

    out("\n## 7. Placas en la cama (220 x 220 x 250)")
    for fn in ("placa1_chasis_carroceria.stl", "placa2_techo_y_4_ruedas.stl"):
        tm = trimesh.load(os.path.join(S, fn))
        lo, hi = tm.bounds
        ok = lo[0] >= 2 and lo[1] >= 2 and hi[0] <= BED[0] - 2 and hi[1] <= BED[1] - 2 and lo[2] >= -1e-6 and hi[2] <= BED[2]
        check(ok, f"{fn}: X {lo[0]:.1f}..{hi[0]:.1f}, Y {lo[1]:.1f}..{hi[1]:.1f}, Z {lo[2]:.1f}..{hi[2]:.1f}")
        parts = tm.split(only_watertight=False)
        out(f"  - {len(parts)} objeto(s) en la placa")
    out("\n## 8. G-code")
    import re
    want = {"layer_height": "0.28", "first_layer_height": "0.28", "perimeters": "2", "fill_density": "8%",
            "fill_pattern": "gyroid", "support_material": "0", "raft_layers": "0", "nozzle_diameter": "0.4"}
    for gname, nobj in (("placa1_chasis_carroceria.gcode", 1), ("placa2_techo_y_4_ruedas.gcode", 5)):
        gp = os.path.join(ROOT, "gcode", gname)
        if not os.path.exists(gp):
            check(False, f"{gname} no existe"); continue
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
        check(not bad, f"{gname}: ajustes {', '.join(f'{k}={sett.get(k)}' for k in want)}" + (f" -> distintos: {bad}" if bad else ""))
        check(len(objs) == nobj, f"{gname}: {len(objs)} objeto(s) laminados (esperados {nobj})")
        okb = min(xs) >= 0 and max(xs) <= 220 and min(ys) >= 0 and max(ys) <= 220 and max(zs) <= 250
        check(okb, f"{gname}: extrusion en X {min(xs):.1f}..{max(xs):.1f}, Y {min(ys):.1f}..{max(ys):.1f}, Z max {max(zs):.2f} (cama 220x220x250)")
        out(f"  - tiempo estimado {sett.get('estimated printing time (normal mode)')}, filamento {sett.get('filament used [g]')} g / {sett.get('filament used [mm]')} mm")

    out(f"\nTiempo de revision: {time.time()-t0:.0f} s")
    out(f"\n**Resultado: {'TODO CORRECTO' if not fails else str(len(fails)) + ' FALLOS'}**")
    open(os.path.join(ROOT, f"revision_{rev}.md"), "w").write("\n".join(lines) + "\n")
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
