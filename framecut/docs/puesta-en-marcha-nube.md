# Poner en marcha la nube de FRAMECUT

Guía para el propietario. No hace falta saber programar.

**Hoy no tienes que hacer nada de esto.** Sin claves, FRAMECUT funciona entero en el dispositivo y no enseña ningún
botón de cuenta. Todo está hecho y esperando: se enciende al poner las claves, sin tocar el código.

Se puede encender por partes, en este orden:

| Parte                    | Qué aparece en la web                                                    | Qué hace falta   |
| ------------------------ | ------------------------------------------------------------------------ | ---------------- |
| 1. Cuentas               | Entrar, crear cuenta, recuperar la contraseña, Tu cuenta y Planes        | Supabase         |
| 2. Proyectos en la nube  | «Subir a la nube» en cada proyecto, y abrirlo en otro dispositivo        | + Cloudflare R2  |
| 3. Suscripciones         | Los precios que pongas en Stripe y el botón para pagarlos                | + Stripe         |
| 4. Funciones con IA      | «Textos y cortos con IA», en Subtítulos. Solo para quien tiene un plan de pago | + API de Claude |

Editar en el dispositivo nunca pide cuenta, tampoco con todo encendido.

## Qué cuesta

| Servicio          | ¿Se puede empezar gratis?                          | Precios vigentes                                                                       |
| ----------------- | -------------------------------------------------- | -------------------------------------------------------------------------------------- |
| **Supabase**      | Tiene plan gratuito                                | [supabase.com/pricing](https://supabase.com/pricing)                                   |
| **Alojamiento**   | Cloudflare Workers tiene plan gratuito | [developers.cloudflare.com/workers/platform/pricing](https://developers.cloudflare.com/workers/platform/pricing/) |
| **Cloudflare R2** | Incluye una cantidad gratuita; puede pedir tarjeta | [developers.cloudflare.com/r2/pricing](https://developers.cloudflare.com/r2/pricing/) |
| **Stripe**        | Tiene modo de prueba, sin dinero real              | [stripe.com/es/pricing](https://stripe.com/es/pricing)                                 |
| **API de Claude** | No: se paga por adelantado y por uso               | [platform.claude.com, precios](https://platform.claude.com/docs/en/about-claude/pricing) |

Esta guía no da cifras a propósito, salvo las del paso 5: cambian. Antes de aceptar un plan de pago, mira la página oficial y pon un **límite
o aviso de gasto** si el servicio lo ofrece. Los nombres de los menús también pueden haber cambiado un poco.

## Tres reglas para no llevarse un susto

1. **Una clave secreta es como la llave de casa.** No la pegues en un chat, en un correo ni en el código. El
   repositorio es público: cualquiera lo lee.
2. **Solo va en un sitio:** **Variables and Secrets** de tu Worker, en Cloudflare, con el tipo **Secret**.
3. **Si se te escapa, no la borres sin más:** genera otra en el mismo panel y anula la antigua.

Activa la verificación en dos pasos en todas las cuentas.

## Paso 1. Supabase (cuentas)

**Crear el proyecto**

1. Entra en [supabase.com](https://supabase.com), crea la cuenta y pulsa **New project**.
2. Elige una región europea si tus usuarios están en Europa. No se cambia después con facilidad.
3. Guarda la contraseña de la base de datos en tu gestor de contraseñas. La web no la usa.

**Crear las tablas**

4. Abre **SQL Editor** y pulsa **New query**.
5. Abre [`supabase/instalar.sql`](../supabase/instalar.sql), copia todo su contenido, pégalo en Supabase y pulsa **Run**.
   Debe decir _Success_.
6. Una sola vez. Si da error, no se ha cambiado nada: pide ayuda antes de seguir.

**Ajustar las cuentas**, en el apartado **Authentication**:

7. En **URL Configuration**, pon en **Site URL** la dirección de tu web, con `https://`. Los enlaces de los correos
   llevan ahí. Si aún no la sabes, vuelve después del paso 2.
8. En **Sign In / Providers**, abre **Email** y deja activado **Confirm email**.
9. En el mismo sitio, deja **desactivado** el acceso anónimo (_anonymous sign-ins_).
10. En **Emails → SMTP Settings**, conecta un servicio de envío de correo. **Es obligatorio para abrir al público:** el correo que
    trae Supabase es de prueba, manda muy pocos por hora y solo a los miembros de tu equipo. Hay servicios con plan
    gratuito; cualquiera que dé datos «SMTP» vale.

**Copiar las claves**

11. En **Settings → API Keys**, ten a mano estos datos. Se pegan en el paso 2:

| En Supabase                          | Variable                   | ¿Secreta? |
| ------------------------------------ | -------------------------- | --------- |
| Project URL (en **Settings → Data API**) | `SUPABASE_URL`         | No        |
| Publishable key (`sb_publishable_…`) | `SUPABASE_PUBLISHABLE_KEY` | No        |
| Secret key (`sb_secret_…`)           | `SUPABASE_SECRET_KEY`      | **Sí**    |

Usa las claves nuevas, no las antiguas `anon` y `service_role`, que Supabase está retirando.

**Google, si lo quieres.** En **Sign In / Providers → Google** Supabase enseña una dirección de vuelta (_callback URL_) y
enlaza a las instrucciones para crear el acceso en Google. Al activarlo, el botón «Continuar con Google» aparece solo en
la web, en unos cinco minutos.

## Paso 2. Alojamiento (publicar la web)

La web está en **Cloudflare Workers**, plan gratuito. Comprueba sus
[límites](https://developers.cloudflare.com/workers/platform/limits/): 100 000 peticiones dinámicas al día y 10 ms de CPU en
cada una.

**Si aún no está publicada.** En el panel, **Workers & Pages → Create application → GitHub**:

| Campo                                    | Valor                                                  |
| ---------------------------------------- | ------------------------------------------------------ |
| Nombre                                   | `framecut`                                             |
| Rama (Settings → Build → Branch control) | `claude/bold-einstein-szeyhr`                          |
| Root directory                           | `framecut`                                             |
| Build command                            | `pnpm --filter @framecut/web build:cloudflare`         |
| Deploy command                           | `pnpm --filter @framecut/web deploy:cloudflare`        |

Si la primera compilación usa otra rama, cámbiala y sube un commit nuevo: «Retry» repite el anterior.

**Encender las cuentas**

1. En el panel de Cloudflare, abre **Workers & Pages → framecut → Settings → Variables and Secrets**. No es lo mismo que las
   variables de **Build**: ahí no sirven.
2. Pulsa **Add** cuatro veces, una por cada fila. Copia el nombre tal cual:

| Nombre                     | Tipo   | Valor                                                                      |
| -------------------------- | ------ | -------------------------------------------------------------------------- |
| `SITE_URL`                 | Text   | La dirección de la web, con `https://` y sin nada detrás de la última letra |
| `SUPABASE_URL`             | Text   | La de Supabase                                                             |
| `SUPABASE_PUBLISHABLE_KEY` | Text   | La que empieza por `sb_publishable_`                                       |
| `SUPABASE_SECRET_KEY`      | Secret | La que empieza por `sb_secret_`                                            |

3. Pulsa **Deploy**. No hace falta volver a compilar.
4. Comprueba que esa misma dirección está en **Site URL** de Supabase (punto 7 del paso 1).

**Si algo falta, no se rompe nada:** las cuentas se quedan apagadas. En el Worker, abre **Logs** y recarga la web: el aviso
empieza por «Configuración de la nube incompleta» y dice qué variable falta o está mal. Nunca escribe su valor.

Ninguna variable empieza por `NEXT_PUBLIC_`, porque esas las ve cualquiera. Si pones ahí una clave secreta, la web deja de
funcionar a propósito y el registro dice cuál es.

**Compruébalo:** abre la web, pulsa **Entrar → Crear cuenta** y usa un correo tuyo. Tiene que llegarte un enlace y, al
abrirlo, verás «Tu cuenta».

## Paso 3. Cloudflare R2 (proyectos en la nube)

**Antes de nada**, ejecuta en el **SQL Editor** de Supabase el contenido de
[`20261226120000_validation_without_hash.sql`](../supabase/migrations/20261226120000_validation_without_hash.sql). Solo lo
necesitas si creaste las tablas con una versión anterior de esta guía. Si da error, ya lo tenías: no ha cambiado nada.

1. Crea la cuenta en [dash.cloudflare.com](https://dash.cloudflare.com) y entra en **R2**.
2. Pulsa **Create bucket.** Pon un nombre sin datos personales y elige la zona donde estén tus usuarios.
3. No actives el acceso público (`r2.dev`) ni un dominio propio en el bucket. Los vídeos se descargan solo con enlaces
   que caducan a los diez minutos.
4. En **Settings → CORS policy** del bucket, pega esto cambiando la dirección por la de tu web. **Sin este paso, las
   subidas fallan siempre:**

   ```json
   [
     {
       "AllowedOrigins": ["https://TU-WEB"],
       "AllowedMethods": ["GET", "PUT"],
       "AllowedHeaders": ["content-type", "range"],
       "ExposeHeaders": ["ETag"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```

5. En la página principal de R2, abre la gestión de **API Tokens** y crea uno con permiso **Object Read & Write**, limitado a **ese
   bucket**. El secreto se enseña una sola vez.
6. Añade estas variables en el mismo sitio que las de Supabase y pulsa **Deploy**:

| En Cloudflare     | Variable               | ¿Secreta?                         |
| ----------------- | ---------------------- | --------------------------------- |
| Account ID        | `R2_ACCOUNT_ID`        | No, pero no hace falta publicarlo |
| Nombre del bucket | `R2_BUCKET`            | No                                |
| Access Key ID     | `R2_ACCESS_KEY_ID`     | **Sí**                            |
| Secret Access Key | `R2_SECRET_ACCESS_KEY` | **Sí**                            |

Si al crear el bucket elegiste una _jurisdicción_ (por ejemplo, la de la Unión Europea), añade también `R2_ENDPOINT` con la
dirección que enseña Cloudflare, del tipo `https://TU-CUENTA.eu.r2.cloudflarestorage.com`.

**Compruébalo:** en Proyectos, pulsa «Subir a la nube» en uno con vídeo. Cuando ponga «Guardado en la nube», entra con la
misma cuenta en otro navegador y pulsa «Traer a este dispositivo».

**Límite conocido del plan gratuito de Cloudflare:** al terminar cada subida, la web comprueba el archivo leyendo solo unos
trozos. Con vídeos cortos apenas gasta; con uno de media hora, o con música larga en MP3, puede pasar de los 10 ms de CPU por visita y
que Cloudflare corte la comprobación. Se reintenta y, tras cinco veces, el archivo se rechaza; el original sigue en el
dispositivo. Si pasa a menudo, hará falta el plan de pago de Workers.

## Paso 4. Stripe (suscripciones)

1. Crea la cuenta en [stripe.com](https://stripe.com) y quédate en **modo de prueba**.
2. En **Product catalog**, crea tres productos (Creator, Pro y Studio) con el precio que decidas para cada uno. Copia el
   identificador de cada **precio** (`price_…`), no el del producto.
3. En **Settings → Billing → Customer portal**, actívalo y permite cancelar y cambiar entre esos tres productos.
4. En **Settings → Billing → Subscriptions and emails**, elige que la suscripción **se cancele** al agotar los
   reintentos de un cobro fallido. Mientras Stripe reintenta, el cliente conserva su plan. Si ves la opción de limitar a
   una suscripción por cliente, actívala.
5. En **Developers → Webhooks**, crea uno hacia `https://TU-WEB/api/stripe/webhook` con estos tres eventos y ninguno
   más: `customer.subscription.created`, `customer.subscription.updated` y `customer.subscription.deleted`.
6. Añade estas variables en el mismo sitio que las de Supabase y pulsa **Deploy**:

| En Stripe                  | Variable                                                              | ¿Secreta? |
| -------------------------- | --------------------------------------------------------------------- | --------- |
| Secret key (`sk_test_…`)   | `STRIPE_SECRET_KEY`                                                   | **Sí**    |
| Signing secret (`whsec_…`) | `STRIPE_WEBHOOK_SECRET`                                               | **Sí**    |
| Precios (`price_…`)        | `STRIPE_PRICES_CREATOR`, `STRIPE_PRICES_PRO`, `STRIPE_PRICES_STUDIO` | No        |

La página Planes enseña el precio que haya en Stripe. Sin Stripe pone «Precio por decidir».

**Compruébalo:** elige un plan y paga con la tarjeta de prueba `4242 4242 4242 4242`, cualquier fecha futura y cualquier
código. En «Tu cuenta» debe cambiar el plan en unos segundos.

El modo real tiene otra clave, otros precios y otro secreto: se cambian todos a la vez, y solo cuando las pruebas estén bien.

## Pedidos, mientras no haya Stripe

Los planes y la tienda se pueden elegir desde el primer día. Sin Stripe no se cobra: se apunta un pedido y se le dice a
la persona que le escribirás. No llega ningún aviso: míralos en el panel, `/panel`.

El panel enseña usuarios, pedidos y denuncias, y deja cambiar planes, dar productos, bloquear, borrar y crear enlaces de
contraseña. Solo lo ve quien esté en `private.admins`; se añade desde el **SQL Editor**, por identificador:

```sql
insert into private.admins (user_id) values ('IDENTIFICADOR DE LA CUENTA');
```

Los pedidos también se pueden atender sin el panel:

```sql
select * from private.pending_orders();
select private.activate_order('IDENTIFICADOR');     -- un plan dura 31 días; un producto, para siempre
select private.activate_order('IDENTIFICADOR', 365); -- un plan durante un año
```

Los de canales (`channel:youtube`) solo se marcan como vistos. Al poner las claves de Stripe o de las redes, los
pedidos dejan paso al pago y a la conexión de verdad. Los precios sin Stripe están en
`apps/web/src/features/orders/items.ts`.

## Paso 5. API de Claude (funciones con IA)

Con esto aparece «Textos y cortos con IA» en el panel Subtítulos: títulos, descripción y etiquetas; corregir o traducir
subtítulos, y buscar los mejores momentos para hacer cortos. Necesita el paso 1; solo lo usa quien tiene un plan de pago, por Stripe o activado a mano.

1. **Actualiza la base de datos.** En el **SQL Editor** de Supabase, ejecuta el contenido de
   [`20261228100000_ai_requests.sql`](../supabase/migrations/20261228100000_ai_requests.sql). Una sola vez, y antes de
   poner la clave. No hace falta si creas las tablas ahora con `instalar.sql`: ya lo trae.
2. Entra en [platform.claude.com](https://platform.claude.com) y compra crédito. **No es lo mismo que una suscripción a
   Claude:** se paga aparte.
3. En los ajustes, pon un **límite de gasto mensual** que puedas pagar y deja **apagada** la recarga automática. Es tu
   seguro si algo falla.
4. En el apartado de modelos de la documentación o de tu cuenta, elige uno y copia el **identificador del modelo de tu
   cuenta**, tal cual. Cuanto más capaz, más caro: empieza por uno económico y sube solo si no te convence.
5. En **API keys**, crea una clave solo para FRAMECUT. Se enseña una sola vez.
6. En Cloudflare, añade estas dos variables en el mismo sitio que las demás y pulsa **Deploy**:

| Nombre              | Tipo       | Valor                                    |
| ------------------- | ---------- | ---------------------------------------- |
| `ANTHROPIC_API_KEY` | **Secret** | La clave                                 |
| `ANTHROPIC_MODEL`   | Text       | El identificador del modelo de tu cuenta |

Si falta una de las dos, no aparece nada y los **Logs** dicen cuál es.

**Compruébalo:** entra con una cuenta que tenga plan (vale uno del modo de prueba de Stripe), abre un proyecto con
subtítulos y pulsa **Subtítulos → Textos y cortos con IA → Escribir los textos**. Repasa la calidad de los tres apartados
con un vídeo tuyo: hasta ahora solo se han probado con respuestas de mentira.

**Cuánto se puede usar.** Cada petición es un uso. Si falla, no se le cuenta a la persona. Se renuevan el día 1 (hora UTC).

| Creator | Pro | Studio | Entre todas las cuentas |
| ------- | --- | ------ | ----------------------- |
| 30      | 100 | 200    | 500                     |

Son provisionales. Se cambian en Supabase, en **Table Editor**: los de cada plan, en `plans`, columna
`ai_requests_per_month`; el de todas, en `ai_limits`, columna `requests_per_month`. Con un 0 en este último, la IA se para al momento.

**El límite de todas las cuentas también corta a quien paga.** Tres clientes de Studio ya podrían gastarlo. Súbelo según
vendas planes, mirando antes la tabla de abajo.

**Cuánto puede costar como máximo.** Cada uso envía hasta unos 60 000 _tokens_ (trozos de palabra) y recibe hasta 12 000.
Con los 500 usos del mes gastados, todos del mayor tamaño posible:

| Precio del modelo por millón (entrada / salida) | Un uso, como máximo | Un mes, como máximo |
| ----------------------------------------------- | ------------------- | ------------------- |
| 0,10 $ / 0,50 $                                 | 0,012 $             | 6 $                 |
| 1 $ / 5 $                                       | 0,12 $              | 60 $                |
| 2 $ / 10 $                                      | 0,24 $              | 120 $               |
| 4 $ / 20 $                                      | 0,48 $              | 240 $               |
| 8 $ / 40 $                                      | 0,96 $              | 480 $               |

Impuestos aparte. Los precios son de la [página oficial](https://platform.claude.com/docs/en/about-claude/pricing), vistos
el 27 de diciembre de 2026: busca en ella el de tu modelo. La cuenta es prudente: supone que cada letra es un _token_ y suele ser una
cada tres o cuatro, y que todos los vídeos duran tres cuartos de hora. Lo normal será bastante menos. Compara la columna
«Un uso» con el precio de tus planes: 200 usos de Studio no deben costar más de lo que cobras.

**Qué se envía.** Solo el texto de los subtítulos y sus tiempos, y solo al pulsar el botón. Nunca el vídeo ni el sonido.
FRAMECUT no guarda ese texto ni lo que contesta la IA: apunta quién, cuándo y qué tipo de petición. Anthropic lo recibe y lo
conserva según sus condiciones: **añádelo a tu política de privacidad** como proveedor antes de abrir al público.

**Para apagarlo**, borra `ANTHROPIC_API_KEY` en Cloudflare y pulsa **Deploy**.

## Qué tienes que decidir

- **Límites y precios de cada plan (D5).** Los que hay son provisionales, para poder probar. Están en la tabla `plans`
  y se cambian ahí, sin tocar el código. Al confirmarlos, pon `provisional` en `false`.

  | Provisional | Proyectos | Espacio | Por archivo | Duración del archivo | Exportación al mes | Resolución |
  | ----------- | --------- | ------- | ----------- | -------------------- | ------------------ | ---------- |
  | Free        | 5         | 2 GiB   | 500 MiB     | 30 min               | 10 min             | 720p       |
  | Creator     | 50        | 50 GiB  | 2 GiB       | 2 h                  | 2 h                | 1080p      |
  | Pro         | 200       | 200 GiB | 4 GiB       | 4 h                  | 10 h               | 4K         |
  | Studio      | 1000      | 1 TiB   | 4 GiB       | 6 h                  | 40 h               | 4K         |

- **Los minutos se renuevan** el día 1 de cada mes (hora UTC), no en la fecha de cobro. Es lo más simple; se puede cambiar.
- **Al bajar de plan no se borra nada.** Quien se pase del límite conserva lo suyo, pero no puede subir ni crear más.
- **Copias de un proyecto:** las diez últimas y una por día durante treinta días.
- **Textos legales:** privacidad, condiciones, cookies y contratos de tratamiento de datos con los proveedores.
  Necesitan asesoría.

## Borrar una cuenta

Cada persona puede borrar la suya desde «Tu cuenta». Si tiene una suscripción, primero hay que cancelarla: la base de datos lo impide,
porque si no se le seguiría cobrando. Los vídeos se borran de R2 a continuación.

## Antes de abrir al público

- [ ] El correo de confirmación llega a direcciones que no son de tu equipo, y no a spam.
- [ ] Dos cuentas de prueba: ninguna ve los proyectos de la otra.
- [ ] Subir, reproducir y borrar un vídeo grande, y comprobar que desaparece de R2.
- [ ] Una compra, una renovación fallida y una cancelación en el modo de prueba de Stripe.
- [ ] Las tres funciones con IA, probadas con vídeos reales en español y en inglés.
- [ ] Copias de seguridad de la base de datos activadas, y una restaurada de verdad.
- [ ] Avisos de gasto puestos en los cinco servicios.
