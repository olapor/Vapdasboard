"""Construye el perfil Ender-3 V2 Neo + PLA desde el paquete oficial de PrusaSlicer y lamina las dos placas."""
import os, re, subprocess, sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
S, G = os.path.join(ROOT, "stl"), os.path.join(ROOT, "gcode")
BUNDLE = "/usr/share/PrusaSlicer/profiles/Creality.ini"
PRINTER = "printer:Creality Ender-3 V2 Neo (0.4 mm nozzle)"
PRINT = "print:0.28 mm SUPERDRAFT (0.4 mm nozzle) @CREALITY"
FILAMENT = "filament:Generic PLA @CREALITY"

OVERRIDES = {
    # cama tal como la indica el usuario (Creality: 220 x 220 x 250). El perfil de PrusaSlicer usa X 5..215.
    "bed_shape": "0x0,220x0,220x220,0x220",
    "layer_height": "0.28",
    "first_layer_height": "0.28",
    "perimeters": "2",
    "fill_density": "8%",
    "fill_pattern": "gyroid",
    "support_material": "0",
    "support_material_auto": "0",
    "raft_layers": "0",
    "skirts": "0",
    "brim_width": "0",
    "filament_colour": "#FFFFFF",
}


def parse_bundle(path):
    secs, cur = {}, None
    for line in open(path, encoding="utf-8"):
        line = line.rstrip("\n")
        m = re.match(r"^\[(.+)\]\s*$", line)
        if m:
            cur = m.group(1); secs[cur] = {}
            continue
        if cur is None or not line.strip() or line.lstrip().startswith("#"):
            continue
        if "=" in line:
            k, v = line.split("=", 1)
            secs[cur][k.strip()] = v.strip()
    return secs


def resolve(secs, name, kind):
    s = secs[name]
    out = {}
    if "inherits" in s and s["inherits"]:
        for parent in [p.strip() for p in s["inherits"].split(";") if p.strip()]:
            out.update(resolve(secs, f"{kind}:{parent}", kind))
    out.update({k: v for k, v in s.items() if k != "inherits"})
    return out


def build_config(path):
    secs = parse_bundle(BUNDLE)
    cfg = {}
    for name, kind in ((PRINTER, "printer"), (PRINT, "print"), (FILAMENT, "filament")):
        cfg.update(resolve(secs, name, kind))
    # quitar claves solo de interfaz/compatibilidad que la CLI no necesita
    for k in list(cfg):
        if k in ("compatible_printers", "compatible_printers_condition", "compatible_prints",
                 "compatible_prints_condition", "renamed_from", "alias", "printer_model",
                 "printer_variant", "default_print_profile", "default_filament_profile", "thumbnails"):
            cfg.pop(k)
    cfg.update(OVERRIDES)
    with open(path, "w") as f:
        f.write(f"# Generado desde {BUNDLE}\n# {PRINTER} | {PRINT} | {FILAMENT}\n")
        for k in sorted(cfg):
            f.write(f"{k} = {cfg[k]}\n")
    return cfg


def slice_plate(cfg_path, stls, out):
    cmd = ["prusa-slicer", "--export-gcode", "--load", cfg_path, "--dont-arrange"] + (["--merge"] if len(stls) > 1 else []) + ["--output", out] + stls
    print(" ".join(cmd))
    r = subprocess.run(cmd, capture_output=True, text=True)
    print(r.stdout[-3000:], r.stderr[-3000:])
    if r.returncode != 0:
        sys.exit(r.returncode)


def stats(gcode):
    info = {}
    for line in open(gcode, errors="ignore"):
        if line.startswith("; estimated printing time (normal mode)") or line.startswith("; filament used [g]") \
                or line.startswith("; filament used [mm]") or line.startswith("; filament used [cm3]") \
                or line.startswith("; total filament used [g]") or line.startswith("; layer_height =") \
                or line.startswith("; perimeters =") or line.startswith("; fill_density =") \
                or line.startswith("; fill_pattern =") or line.startswith("; support_material =") \
                or line.startswith("; raft_layers =") or line.startswith("; nozzle_diameter =") \
                or line.startswith("; printer_settings_id") or line.startswith("; bed_shape ="):
            k, v = line[2:].split("=", 1)
            info[k.strip()] = v.strip()
    return info


if __name__ == "__main__":
    os.makedirs(G, exist_ok=True)
    cfg_path = os.path.join(ROOT, "perfil_ender3v2neo_PLA_0.28.ini")
    build_config(cfg_path)
    g1 = os.path.join(G, "placa1_chasis_carroceria.gcode")
    g2 = os.path.join(G, "placa2_techo_y_4_ruedas.gcode")
    slice_plate(cfg_path, [os.path.join(S, "placa1_chasis_carroceria.stl")], g1)
    slice_plate(cfg_path, [os.path.join(S, "intermedios", f"_placa2_obj{i}.stl") for i in range(5)], g2)
    for g in (g1, g2):
        print("==", os.path.basename(g))
        for k, v in stats(g).items():
            print(f"   {k}: {v}")
