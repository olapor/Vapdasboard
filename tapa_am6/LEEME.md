# Tapa de encendido AM6 (Rieju MRT 50 2020) en 3 colores

**Archivo para imprimir:** `tapa_encendido_AM6_MRT50_3colores_M600.gcode`
(un solo archivo con la pieza entera, sin partes)

Impresora: Ender 3 V2 Neo, firmware de serie · PLA · capa 0,20 mm · boquilla 205 °C (210 °C en la 1.ª capa) · cama 60 °C

## Medidas usadas

No hay planos oficiales publicados. He usado las cotas que publican las tiendas para tapas AM6 de recambio, que montan en el mismo sitio que la original:

| Medida | Valor | Origen |
|---|---|---|
| Diámetro del cuerpo redondo | 142 mm | Publicado (50factory) |
| Alto total (círculo + lóbulo) | 180 mm (sale 182 mm con las orejas) | Publicado (50factory) |
| Agujeros de fijación | 5 × Ø5,5 mm (para tornillos Allen M5×20) | Publicado: 5 tornillos de 5 mm |
| **Posición de los agujeros** | **Estimada a partir de la foto** | No está publicada |
| **Hueco interior (volante)** | **Ø112 × 10 mm, estimado** | No está publicado |
| Altura total de la pieza | 17,6 mm | Diseño propio |

Pieza: 160 × 182 × 17,6 mm. **Cabe en la cama de 220 × 220.**

## Capas y cambios de color (capa de 0,20 mm, 88 capas en total)

| Zona | Capas | Altura |
|---|---|---|
| Negro: placa, orejas con torretas y cuerpo | 1 – 70 | 0 – 14,0 mm |
| **CAMBIO 1 (M600): negro → azul** | **al empezar la capa 71** | **Z = 14,2 mm** (la pausa ocurre con 14,0 mm impresos) |
| Azul: aro + tapa central (surco, 8 óvalos, 4 tornillos y panal rebajados) | 71 – 82 | 14,0 – 16,4 mm |
| **CAMBIO 2 (M600): azul → blanco** | **al empezar la capa 83** | **Z = 16,6 mm** (la pausa ocurre con 16,4 mm impresos) |
| Blanco: nombre + 2 barras en relieve sobre la tapa azul | 83 – 88 | 16,4 – 17,6 mm |

Filamento aproximado: negro ≈ 100 g (incluye soportes y la línea de purga), azul ≈ 55 g, blanco ≈ 5 g. Tiempo estimado: **7 h 15 min**, más las pausas.

## Comandos usados en cada cambio

```
M104 S205 / M140 S60     mantiene boquilla y cama calientes
M400                     espera a que terminen los movimientos
M300 S1000 P500          pitido
M600 B5 X5 Y200 Z10      cambio de filamento: aparca en X5 Y200, sube Z 10 mm, retrae y descarga
M104 S205 + M109 S205    al reanudar, recalienta y espera a 205 °C
```

## Avisos de diseño

* **El emblema blanco de la parte de abajo (lóbulo negro) del original no se puede hacer.** Está en la misma altura que la base negra, así que saldría negro. Por eso todo lo blanco está **encima de la tapa azul elevada**.
* El aro y la tapa central azules tienen **la misma altura** y se distinguen por un surco. Si el aro fuera más alto que la tapa, su parte de arriba saldría blanca, porque el color cambia en toda la capa a la vez. Por eso los óvalos, los "tornillos" y el panal son **rebajes** en vez de relieves.

## Riesgos

1. **Encaje en la moto (lo más importante).** La posición de los agujeros y la profundidad del hueco interior son estimadas. **Imprime antes `PLANTILLA_comprobar_agujeros_AM6.gcode`** (unos 50 min, 1,2 mm, un solo color) y ponla sobre el motor. Si los agujeros no coinciden o el volante roza, pásame las medidas y regenero el archivo.
2. **Puente/techo del hueco interior.** El techo de 112 mm de diámetro, entre 10 y 14 mm de altura, se imprime con **soportes solo desde la cama**, dentro del hueco. Es la cara oculta que apoya en el motor, no la visible. Al terminar, quita los soportes con unos alicates. La cara de abajo del techo puede quedar algo rugosa, y no se ve.
3. **Cambio 1 (capa 71).** La capa azul empieza sobre el relleno negro. Si purgas poco, los primeros milímetros pueden salir azul oscuro o grisáceo. Purga hasta que salga azul limpio.
4. **Cambio 2 (capa 83).** Las letras son finas (1,2 mm de alto, 6 capas). Si queda azul dentro de la boquilla, las letras salen azuladas. **Del azul al blanco hay que purgar mucho más.**
5. **PLA y calor.** El PLA se ablanda a unos 55–60 °C. Montada en el motor se puede deformar cerca de los tornillos. Para lucirla va perfecto. Para montarla y usarla, mejor imprimirla en PETG.
6. **Firmware de serie y M600.** El firmware de la V2 Neo suele aceptar M600, pero no lo he podido probar en tu máquina. Haz la prueba de 2 minutos con `PRUEBA_M600.gcode` (más abajo).
7. **Apagado por espera.** Si tardas mucho en la pausa, Marlin puede apagar la boquilla para protegerla (la cama sigue caliente). La pantalla te pedirá recalentar: pulsa el botón y espera. El G-code además vuelve a esperar a 205 °C antes de seguir.
8. Si la impresora **no hace nada** al llegar al M600 (sigue imprimiendo), es que tu firmware no lo acepta. **Para la impresión, no sigas**, y pídeme la versión con pausa manual (aparcado + subida de Z + retracción + M0/M25).

## Antes de imprimir

1. Imprime `PRUEBA_M600.gcode`. Calienta, hace home y lanza un M600. Si la cabeza se va a la esquina delantera izquierda, sube y la pantalla pide cambiar el filamento, el M600 funciona. Sigue los pasos y vuelve a meter el mismo filamento.
2. Imprime `PLANTILLA_comprobar_agujeros_AM6.gcode` y comprueba en la moto que los 5 agujeros coinciden.
3. Pon el filamento **negro** e imprime `tapa_encendido_AM6_MRT50_3colores_M600.gcode`.

## Paso a paso en cada pausa (para principiantes)

Cuando la impresora pite y en la pantalla salga el cambio de filamento:

1. **No toques la pieza ni la cama.** La cabeza se aparca sola delante a la izquierda y sube 10 mm. La pieza tiene que quedarse pegada a la cama, igual que estaba.
2. **Sacar el filamento viejo.** El firmware lo retrae y lo descarga solo. Si se queda a medias, aprieta la palanca del extrusor (la pieza con muelle junto al motor del extrusor) y tira del filamento hacia atrás con suavidad hasta sacarlo entero. Sujeta la punta del carrete para que no se desenrolle.
3. **Preparar el nuevo.** Corta la punta del filamento nuevo en diagonal (45°) con unos alicates, para que entre recta.
4. **Meter el nuevo.** Aprieta la palanca del extrusor y empuja el filamento por el agujero hasta el tubo PTFE. Sigue empujando hasta notar que llega a la boquilla (unos 35–40 cm de tubo en la V2 Neo). Si la pantalla dice "Insertar filamento y pulsar", hazlo y pulsa el botón: la impresora lo carga sola.
5. **Purgar.** Saldrá un hilo de plástico de la boquilla:
   * **Negro → azul:** purga unos **60–80 mm**, hasta que salga **azul limpio, sin vetas oscuras**.
   * **Azul → blanco:** purga unos **100–150 mm**, hasta que salga **blanco puro**. Mejor purgar de más que de menos.
   * Si la pantalla pregunta "¿Purgar más?", elige **Purgar más** hasta que el color esté limpio, y luego **Continuar**.
6. **Limpiar la boquilla.** Quita el hilo purgado con unas pinzas, **sin tocar la boquilla con los dedos** (está a 205 °C).
7. **Reanudar.** Pulsa **Continuar/Reanudar** en la pantalla. La cabeza vuelve sola a la pieza. Mira la primera capa del nuevo color unos segundos para comprobar que se pega bien.

Cambio 1: capa **71**, Z **14,2 mm**, negro → azul.
Cambio 2: capa **83**, Z **16,6 mm**, azul → blanco.

## Regenerar con otro nombre o con medidas reales

```
python3 modelo_tapa.py "NOMBRE" tapa_am6.stl
prusa-slicer --export-gcode --load ender3v2neo_pla_020.ini --center 110,110 -o base.gcode tapa_am6.stl
python3 insertar_cambios.py base.gcode tapa_encendido_AM6_<NOMBRE>_3colores_M600.gcode
```

Las medidas (agujeros, hueco, alturas) están en el bloque `PARAMETROS` de `modelo_tapa.py`.
