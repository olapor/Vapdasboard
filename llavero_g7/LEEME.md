# Llavero "Soy del G7" (morado + blanco)

**Archivo para imprimir:** `llavero_SoyDelG7_morado_blanco_M600.gcode`
Ender 3 V2 Neo · PLA · 205 °C / cama 60 °C · 1.ª capa 0,20 mm y resto 0,12 mm (41 capas) · unos 46 min + la pausa

Medidas: 50 × 25,6 × 5 mm (la cruz del rosario sobresale 0,6 mm del borde, como en la foto). Anilla con agujero de Ø3,1 mm.
Filamento: morado ≈ 11 g (incluye la línea de purga), blanco ≈ 5 g.

| Zona | Capas | Altura |
|---|---|---|
| Morado: placa con la anilla | 1 – 24 | 0 – 2,96 mm |
| Morado: relieve (borde, bola de discoteca con rejilla, perlas, cuello, pliegues del manto, corazón, cadena del rosario y base de las letras) | 25 – 29 | 2,96 – 3,56 mm |
| **CAMBIO (M600): morado → blanco** | **al empezar la capa 30** | **Z = 3,68 mm** (la pausa ocurre con 3,56 mm impresos) |
| Blanco: "Soy del", "G7", cuentas del rosario y cruz | 30 – 41 | 3,56 – 5,00 mm |

Las letras blancas van sobre una base morada de 0,6 mm. Así quedan por encima de todo el relieve morado y ningún detalle morado se imprime en blanco.

## En la pausa
1. No toques la pieza. La cabeza se aparca delante a la izquierda y sube 10 mm.
2. Saca el morado: lo descarga solo. Si se queda a medias, aprieta la palanca del extrusor y tira despacio.
3. Corta la punta del blanco en diagonal y métela hasta que llegue a la boquilla. Pulsa cuando la pantalla lo pida.
4. **Purga 100–150 mm**, hasta que salga **blanco puro, sin vetas moradas**. Si pregunta, elige "Purgar más" y luego "Continuar".
5. Quita el hilo purgado con pinzas, sin tocar la boquilla, y pulsa Continuar.

## Riesgos
* **Las letras son pequeñas** (trazos de unos 0,9–1,2 mm) y la boquilla es de 0,4 mm. Salen bien a 0,12 mm, pero los bordes quedan algo redondeados. Para más nitidez: boquilla de 0,2 mm.
* **Si purgas poco, el blanco sale rosado.** Es el riesgo principal.
* La 1.ª capa es pequeña: limpia la cama con alcohol para que se pegue bien.
* Lleva planchado (ironing) en las caras de arriba para que queden lisas.
* No he podido probar M600 en tu impresora. Usa `../tapa_am6/PRUEBA_M600.gcode` si no lo has probado ya.

## Regenerar
```
python3 modelo_llavero.py llavero_G7.stl
prusa-slicer --export-gcode --load ender3v2neo_pla_012_detalle.ini --center 110,110 -o base.gcode llavero_G7.stl
python3 insertar_cambio.py base.gcode llavero_SoyDelG7_morado_blanco_M600.gcode
```
Fuente: Pacifico (SIL Open Font License).
