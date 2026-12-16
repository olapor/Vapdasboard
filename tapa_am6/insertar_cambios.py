import re, sys
src, dst = sys.argv[1], sys.argv[2]
CAMBIOS = {"14.2": ("NEGRO", "AZUL", 71), "16.6": ("AZUL", "BLANCO", 83)}
def bloque(de, a, capa, z):
    return f""";================================================================
; CAMBIO DE FILAMENTO {de} -> {a}  | capa {capa} de 88 | Z = {z} mm
;================================================================
M117 Capa {capa}: cambia a {a}
M104 S205          ; boquilla caliente (PLA)
M140 S60           ; cama caliente
M400               ; termina movimientos pendientes
M300 S1000 P500    ; pitido
M600 B5 X5 Y200 Z10 ; aparca en X5 Y200, sube 10 mm, retrae y descarga
M104 S205          ; por si el firmware la bajo durante la espera
M109 S205          ; espera a que vuelva a 205 C antes de seguir
M117 Imprimiendo {a}...
"""
out, e_tot, e_last, color, uso = [], 0.0, 0.0, "NEGRO", {"NEGRO":0,"AZUL":0,"BLANCO":0}
for line in open(src):
    m = re.match(r";CAPA_INICIO Z=([\d.]+)", line)
    if m and m.group(1) in CAMBIOS:
        de, a, capa = CAMBIOS[m.group(1)]
        out.append(line); out.append(bloque(de, a, capa, m.group(1))); color = a; continue
    if line.startswith("G92") and " E" in line: e_last = float(re.search(r"E([-\d.]+)", line).group(1))
    elif line.startswith(("G1 ", "G0 ")) and " E" in line:
        e = float(re.search(r"E([-\d.]+)", line).group(1))
        if e > e_last: uso[color] += e - e_last
        e_last = e
    out.append(line)
open(dst, "w").write("".join(out))
for c, mm in uso.items(): print(f"{c}: {mm/1000:.1f} m  ~{mm/1000*2.98:.0f} g")
