# Llavero "Soy del G7": versión calcada de la foto (prueba, 1 unidad)

**Archivo:** `llavero_SoyDelG7_CALCO_prueba_M600.gcode`
Ender 3 V2 Neo · PLA 205 °C / cama 60 °C · 1.ª capa 0,20 mm, resto 0,12 mm · 41 capas · unos 55 min + la pausa
Medidas: 50 × 25 × 5 mm · Filamento: morado ≈ 0,93 m (2,8 g) · blanco ≈ 0,10 m (0,3 g)

| Color | Capas | Altura |
|---|---|---|
| Morado: placa, anilla y relieve calcado (bola, perlas, cuello, pliegues) + base bajo las letras | 1 – 29 | 0 – 3,56 mm |
| **M600: morado → blanco** | **al empezar la capa 30** | **Z = 3,68 mm** |
| Blanco: "Soydel", "G7", cuentas y cruz (abombadas) | 30 – 41 | 3,56 – 5,00 mm |

Comprobado en el G-code: desde la capa 30 solo se imprimen las letras, las cuentas y la cruz.

En la pausa: saca el morado, mete el blanco y **purga 100–150 mm hasta que salga blanco puro**. Después pulsa Continuar.

Regenerar: `python3 calco.py llavero_G7_calco.stl` (con `foto.png` en la carpeta) → PrusaSlicer con `perfil_calco.ini` → `python3 ../insertar_cambio.py base.gcode salida.gcode`.
