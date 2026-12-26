# Poner en marcha la nube de FRAMECUT

Guía para el propietario. No hace falta saber programar.

**Hoy no tienes que crear ninguna cuenta.** La base de datos y la lógica de servidor están hechas y probadas en
local, pero la aplicación todavía no las usa: faltan las pantallas de acceso y de cuenta, y conectarlas. Usa esta guía
cuando se te pida.

## Qué cuentas harán falta

| Servicio          | Para qué                                                   | Cuándo | ¿Se puede empezar gratis?                          | Precios vigentes                                                                       |
| ----------------- | ---------------------------------------------------------- | ------ | -------------------------------------------------- | -------------------------------------------------------------------------------------- |
| **Supabase**      | Usuarios y base de datos                                   | Fase 7 | Tiene plan gratuito                                | [supabase.com/pricing](https://supabase.com/pricing)                                   |
| **Cloudflare R2** | Guardar los vídeos                                         | Fase 7 | Incluye una cantidad gratuita; puede pedir tarjeta | [developers.cloudflare.com/r2/pricing](https://developers.cloudflare.com/r2/pricing/) |
| **Alojamiento**   | Publicar la web                                            | Fase 7 | Depende de cuál (ver paso 3)                       | [vercel.com/pricing](https://vercel.com/pricing), si se elige Vercel                  |
| **Stripe**        | Cobrar las suscripciones                                   | Fase 8 | Tiene modo de prueba, sin dinero real              | [stripe.com/es/pricing](https://stripe.com/es/pricing)                                 |

Esta guía no da cifras a propósito: cambian. Antes de aceptar un plan de pago, mira la página oficial y pon un **límite
o aviso de gasto** si el servicio lo ofrece.

## Tres reglas para no llevarse un susto

1. **Una clave secreta es como la llave de casa.** No la pegues en un chat, en un correo ni en el código. El
   repositorio es público: cualquiera lo lee.
2. **Solo va en un sitio:** la sección de variables de entorno del alojamiento.
3. **Si se te escapa, no la borres sin más:** genera otra en el mismo panel y anula la antigua.

Activa la verificación en dos pasos en las cuatro cuentas.

## Paso 1. Supabase

1. Entra en [supabase.com](https://supabase.com), crea la cuenta y pulsa **New project**.
2. Elige una región europea si tus usuarios están en Europa. No se cambia después con facilidad.
3. Guarda la contraseña de la base de datos en tu gestor de contraseñas. La web no la usa.
4. Crea las tablas. En **SQL Editor**, pega y ejecuta el contenido de cada archivo de `framecut/supabase/migrations`,
   **en orden, por la fecha con la que empieza el nombre**, y una sola vez cada uno. Si alguno da error, para y pide
   ayuda antes de seguir.
5. En **Authentication**:
   - deja activada la confirmación del correo;
   - deja **desactivado** el acceso anónimo (_anonymous sign-ins_): cada visitante anónimo sería una cuenta con su
     propia cuota gratuita;
   - pon la dirección de tu web como única dirección de vuelta permitida.
6. En **Settings → API Keys**, copia estos datos al alojamiento (paso 3):

| En Supabase                             | Variable                                          | ¿Secreta? |
| --------------------------------------- | ------------------------------------------------- | --------- |
| Project URL                             | `NEXT_PUBLIC_SUPABASE_URL` y también `SUPABASE_URL` | No        |
| Publishable key (`sb_publishable_…`)    | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`            | No        |
| Secret key (`sb_secret_…`)              | `SUPABASE_SECRET_KEY`                             | **Sí**    |

Usa las claves nuevas, no las antiguas `anon` y `service_role`, que Supabase está retirando.

## Paso 2. Cloudflare R2

1. Crea la cuenta en [dash.cloudflare.com](https://dash.cloudflare.com) y entra en **R2**.
2. **Create bucket.** Pon un nombre sin datos personales y elige la zona donde estén tus usuarios. Si eliges una
   _jurisdicción_ (por ejemplo, la de la Unión Europea) avísalo: la dirección del servicio es distinta y hay que adaptar una línea.
3. No actives el acceso público (`r2.dev`) ni un dominio propio en el bucket. Los vídeos se descargan solo con enlaces
   que caducan a los diez minutos.
4. En **Settings → CORS policy** del bucket, pega esto cambiando la dirección por la de tu web:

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

| En Cloudflare         | Variable               | ¿Secreta? |
| --------------------- | ---------------------- | --------- |
| Account ID            | `R2_ACCOUNT_ID`        | No, pero no hace falta publicarlo |
| Nombre del bucket     | `R2_BUCKET`            | No        |
| Access Key ID         | `R2_ACCESS_KEY_ID`     | **Sí**    |
| Secret Access Key     | `R2_SECRET_ACCESS_KEY` | **Sí**    |

## Paso 3. Alojamiento

Hacen falta dos cosas distintas:

- **La web** (Next.js): **Cloudflare Workers**, plan gratuito. Los archivos se sirven sin límite de visitas; comprueba sus
  [límites](https://developers.cloudflare.com/workers/platform/limits/): 100 000 peticiones
  dinámicas al día y 10 ms de CPU en cada una. En el panel, **Workers & Pages → Create application → GitHub**:

  | Campo | Valor |
  | --- | --- |
  | Nombre | `framecut` |
  | Rama (Settings → Build → Branch control) | `claude/bold-einstein-szeyhr` |
  | Root directory | `framecut` |
  | Build command | `pnpm --filter @framecut/web build:cloudflare` |
  | Deploy command | `pnpm --filter @framecut/web deploy:cloudflare` |

  Si la primera compilación usa otra rama, cámbiala y sube un commit nuevo: «Retry» repite el anterior.

  Las variables de la nube se ponen en el propio Worker, en **Settings → Variables and Secrets**.
- **Un servidor de procesos**, en contenedor, que analiza cada archivo subido, borra lo que sobra y exporta vídeos.
  Necesita FFmpeg y minutos de CPU, así que no cabe en un alojamiento de páginas. Está pendiente de decidir (D4 en
  `ARCHITECTURE.md`).

En el panel del alojamiento crea las variables de las tablas de esta guía. La
lista completa, sin valores, está en `framecut/.env.example`. Los nombres que empiezan por `NEXT_PUBLIC_` los ve
cualquiera: no pongas ahí ninguna secreta. Si ocurre, el servidor se niega a arrancar y dice cuál es.

## Paso 4. Stripe (Fase 8)

1. Crea la cuenta en [stripe.com](https://stripe.com) y quédate en **modo de prueba**.
2. Crea tres productos (Creator, Pro y Studio) con sus precios. Copia el identificador de cada **precio** (`price_…`), no
   el del producto.
3. Crea un webhook hacia `https://TU-WEB/api/stripe/webhook` con estos tres eventos y ninguno más:
   `customer.subscription.created`, `customer.subscription.updated` y `customer.subscription.deleted`. La ruta aún no existe; se crea en la Fase 8.
4. En los ajustes de facturación, decide qué pasa cuando un cobro falla: elige que la suscripción **se cancele** al
   agotar los reintentos. Mientras Stripe reintenta, el cliente conserva su plan.

| En Stripe                       | Variable                                                              | ¿Secreta? |
| ------------------------------- | --------------------------------------------------------------------- | --------- |
| Signing secret (`whsec_…`)      | `STRIPE_WEBHOOK_SECRET`                                               | **Sí**    |
| Precios (`price_…`)             | `STRIPE_PRICES_CREATOR`, `STRIPE_PRICES_PRO`, `STRIPE_PRICES_STUDIO` | No        |

El modo real tiene otros precios y otro secreto: se cambian todos a la vez, y solo cuando las pruebas estén bien.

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

Primero se cancela la suscripción en Stripe y después se borra el usuario. Al revés, la base de datos lo impide: si no, se seguiría
cobrando a alguien cuya cuenta ya no existe. Los vídeos se borran de R2 en la siguiente pasada del servidor
de procesos.

## Antes de abrir al público

- [ ] Dos cuentas de prueba: ninguna ve los proyectos de la otra.
- [ ] Subir, reproducir y borrar un vídeo grande, y comprobar que desaparece de R2.
- [ ] Una compra, una renovación fallida y una cancelación en el modo de prueba de Stripe.
- [ ] Copias de seguridad de la base de datos activadas, y una restaurada de verdad.
- [ ] Avisos de gasto puestos en los cuatro servicios.
