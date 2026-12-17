# Llavero "Soy del G7" (v2)

Versión rehecha a partir de la foto de la primera impresión. Es más grande, con relieve de verdad y con trazos gruesos que salen bien con boquilla de 0,4 mm.

| | Antes | Ahora |
|---|---|---|
| Tamaño | pequeño | **47 × 75 mm** |
| Relieve | casi plano | **1,6 mm** (10 capas) sobre una base de 3,1 mm |
| Trazo mínimo | hilos finos | **1 mm o más** en todo el relieve |
| Hilos entre letras | muchos | sin cruzar perímetros, retracción de 5 mm, 200 °C, con *wipe* |
| Cara de arriba | rugosa | planchado (*ironing*) |

## Imprimir (Ender‑3 V2 Neo, PLA)
- Archivo: `gcode/llavero_g7_azul_blanco.gcode`. Tarda 1 h 25 min y gasta 7,6 g. Capas de 0,16 mm, 3 perímetros y relleno al 20 %.
- **Empieza con el filamento azul.** A los 56 min aproximadamente (altura 3,08 mm) la impresora **se para sola (M600)** para que cambies al **blanco**:
  1. La impresora aparca el cabezal y pide cambiar el filamento.
  2. Saca el azul, mete el blanco y purga hasta que salga blanco limpio.
  3. Quita el hilillo de la boquilla y confirma en la pantalla para seguir.
- Si tu firmware no se para con M600, pon la pausa a mano desde la pantalla cuando la altura (Z) llegue a 3,08 mm.
- Para la anilla: agujero de 4,5 mm.

## Archivos
- `stl/llavero_g7.stl` es la pieza entera. `stl/llavero_g7_base.stl` y `stl/llavero_g7_relieve.stl` son las dos partes por separado, por si quieres asignar colores en tu laminador.
- `scripts/llavero.py`: diseño paramétrico (tamaño, relieve, textos y rosario). Luego `scripts/laminar_llavero.py` lo lamina y mete el M600.
- Fuentes: Pacifico ("Soy del") y Kaushan Script ("G7"), ambas con licencia SIL OFL (`fuentes/`).
