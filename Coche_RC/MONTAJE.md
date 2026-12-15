# Coche RC deportivo‑todoterreno: montaje

## Qué imprimir (2 placas, PLA blanco, 0,28 mm, sin soportes)

| Archivo para la SD | Contiene | Tiempo* | Filamento* |
|---|---|---|---|
| `gcode/placa1_chasis_carroceria.gcode` | Pieza 1: chasis + carrocería + alerón | 11 h 03 min | 143,6 g (48,1 m) |
| `gcode/placa2_techo_y_4_ruedas.gcode` | Pieza 2: techo + pieza 3: 4 ruedas | 8 h 18 min | 96,4 g (32,3 m) |

*Estimación de PrusaSlicer 2.7.2. Total: unas 19 h 21 min y 240 g.

## Tornillería y material
- 2 motores N20 con eje en D de 3 mm (de 6 V a 12 V).
- 2 tornillos M3 × 20 (ruedas delanteras) y, si quieres, 2 arandelas M3.
- Bridas de 2,5 mm: 2 para la batería y 2 para los motores.
- Interruptor basculante mini, tipo KCD11 (hueco de 19 × 13 mm).
- ESP32‑C3 SuperMini, TB6612FNG, MP1584, LiPo 2S (hasta 74 × 40 × 20 mm).
- Cinta de doble cara para las placas y una gota de cianoacrilato.

## Pasos
1. **Imprime** las dos placas sin girar nada. La placa 1 ocupa casi todo el largo de la cama (X 2,3–217,6 mm), así que nivela bien. La primera capa solo ocupa X ≈ 9–210 mm.
2. **Motores**: mete cada N20 en su cuna trasera, con la reductora contra la pared lateral, y saca el eje por el agujero en gota. Sujeta cada motor con una brida que pase por las ranuras de la cuna y por debajo del chasis.
3. **Ruedas traseras** (agujero en D): alinea el plano del eje y empuja hasta dejar unos 0,8 mm de hueco con la carrocería. El buje sobresale 2,5 mm por dentro para que no roce.
4. **Ruedas delanteras**: mete el M3 × 20 por la cara exterior. La cabeza queda dentro del alojamiento de 6,5 mm y el tornillo atraviesa el buje (Ø 3,8, gira libre). Atorníllalo en el agujero guía de 2,6 mm de la carrocería, que se rosca solo en el PLA. Para cuando la rueda gire con un poco de juego axial y fija la rosca con una gota de cianoacrilato. Si aprietas a fondo, la rueda queda frenada.
5. **Interruptor**: encájalo desde abajo en el hueco de 13 × 19 mm del suelo, en la parte delantera de la cavidad. Se acciona por debajo del coche.
6. **Batería**: va en la bandeja central, a lo ancho. Pasa una brida por cada par de ranuras del suelo (en Y = ±40,6) y rodea la batería por encima.
7. **Placas**: TB6612FNG y ESP32‑C3 detrás de la batería, MP1584 delante. Cada una tiene su marco de 2,5 mm de alto con 0,5 mm de margen. Pégalas con cinta de doble cara.
8. **Cableado**: LiPo → interruptor → VM del TB6612 (7,4–8,4 V) y entrada del MP1584. Ajusta el MP1584 a 5 V **antes** de conectarlo y llévalo al pin 5V del ESP32. 3V3 del ESP32 → VCC del TB6612. Une todas las masas. Motores → A01/A02 y B01/B02.
9. **Techo**: encaja sus 4 agujeros de 3,0 mm en los 4 pasadores de 2,6 mm del borde. Asienta sobre el plano de cintura con 0,4 mm de holgura en el contorno. Quitándolo se accede a toda la electrónica.
10. **Vinilos**: capó, laterales y techo son superficies lisas y continuas. Las ventanillas pueden hacerse con vinilo negro.

## Notas
- La dirección es diferencial: las ruedas delanteras giran libres y arrastran en las curvas.
- Unos N20 de 6 V con una 2S van sobrevoltados: limita el PWM (por ejemplo, a un 70 %) o usa N20 de 12 V.
- Las ruedas son de PLA y agarran poco. Una goma elástica o una banda de TPU sobre el taco mejora la tracción.
