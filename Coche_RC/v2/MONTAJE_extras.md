# Extras (placa 4): parachoques con faros, ruedas con banda y bocina

| Archivo para la SD | Contiene | Tiempo* | Filamento* |
|---|---|---|---|
| `v2/gcode/placa4_extras.gcode` | 4 ruedas con canal, parachoques con faros y bocina de servo (3 perímetros, relleno al 20 %) | 7 h 17 min | 83 g |

*Estimación de PrusaSlicer 2.7.2. Con las placas 1 v2, 2 y 3, el coche completo gasta unos 323 g de PLA.

Las ruedas nuevas sustituyen a las de la placa 2. La placa 2 sigue haciendo falta por el techo; sus ruedas quedan de repuesto.

## Lista de la compra (extra)
- 2 tornillos **M3 × 12** para el parachoques.
- 2 **LED de 5 mm** blancos y 2 **resistencias de 150 Ω**, más unos 60 cm de cable fino.
- Para la banda de las ruedas, una **cámara de bici de montaña** vieja (26 o 29 pulgadas, de 1,9 a 2,3). Si no tienes, valen **gomas elásticas anchas**.
- Brocas de 2,5 mm y 4 mm, cinta americana y una gota de cianoacrilato.

## Ruedas con banda
1. Corta 4 anillos de cámara de **14 mm de ancho**.
2. Estíralos y mételos en el canal de cada rueda: quedan entre los dos labios y no se salen.
3. Monta las ruedas igual que las de la v1. Las traseras van con el agujero en D y las delanteras con un M3 × 20 en la mangueta.

Con la goma puesta, la rueda mide lo mismo que la de la v1, así que no roza al girar.

## Bocina de servo impresa
- Los agujeros ya están a 14 mm y miden 2,2 mm, así que el M2 pasa sin taladrar.
- Con el servo en el centro (90°), encaja el buje en el eje del servo **apretando fuerte**. Está hecho justo para que las estrías se marquen en el plástico.
  - Si no entra, calienta el buje 20 s con un secador.
  - Si queda flojo, pon una gota de cianoacrilato.
- Ponla con los brazos a lo ancho del coche y sujétala con el tornillo central del servo.

## Parachoques con faros
1. **LED**: mete cada LED por detrás de la barra hasta que el aro haga tope. Dobla las patas hacia abajo: detrás del parachoques quedan 4,4 mm libres hasta el morro.
2. **Taladros en la carrocería**: presenta el parachoques con la pestaña bajo el morro y la barra delante. Los nervios tocan la cara del morro. Marca con un punzón por los 2 agujeros de la pestaña y quita el parachoques.
3. Taladra con la broca de **2,5 mm y 10 mm de profundidad**. Debajo es todo macizo; está comprobado. Echa una gota de cianoacrilato fluido en cada agujero y deja secar 5 minutos para que la rosca agarre mejor en el relleno.
4. Atornilla el parachoques con los 2 M3 × 12 desde abajo, sin pasarte de fuerza.
5. **Agujeros para los cables**: taladra 2 agujeros de **4 mm** en el suelo, uno a cada lado. Están en la foto `extras_abajo_cables.png`, en rosa.
   - Mirando el coche por debajo, quedan a 2,2 cm a cada lado del eje del servo y 3 mm por delante de él, por fuera de donde se mueven las puntas de la bocina.
   - Solo atraviesan el suelo, de 2 mm, y salen a la cavidad, junto al servo.
6. **Cables**: llévalos por debajo del coche como en la foto.
   - Desde el LED, por fuera de la pestaña.
   - Después hacia el centro, por delante de los brazos de las manguetas, y hacia atrás por el centro.
   - Al final, en diagonal hasta el agujero.

   Pégalos planos con cinta americana. Por ese camino nada en movimiento se acerca a menos de 2,9 mm, ni las ruedas giradas ni los tornillos de la dirección.

## Conexión de los faros (encendido desde el móvil)
- Cada LED se conecta así:
  - pata larga → resistencia de 150 Ω → **5 V** (salida del MP1584);
  - pata corta → un **GPIO libre** del ESP32‑C3, por ejemplo el GPIO 5 para un faro y el GPIO 6 para el otro.
- En el programa, con el GPIO en `LOW` el faro se enciende y con `HIGH` se apaga. Cada faro consume unos 13 mA, dentro de lo que aguanta un pin.
- Para que vayan siempre encendidos sin usar pines, lleva la pata corta a GND en vez de al GPIO.

## Revisión
`v2/revision_extras.md`: resultado TODO CORRECTO.
