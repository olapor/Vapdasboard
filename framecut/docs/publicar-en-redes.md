# Publicar en YouTube y TikTok

Guía para el propietario. Sin estas claves, la web funciona igual y ofrece «Compartir» en cada vídeo.

Antes de empezar: las cuentas tienen que estar encendidas ([guía](./puesta-en-marcha-nube.md)) y la web, publicada.

## 1. Base de datos

En Supabase, **SQL Editor**, ejecuta una vez cada uno de estos archivos, en este orden:

1. `supabase/migrations/20261227120000_social_connections.sql`
2. `supabase/migrations/20261227130000_community.sql`

Si la instalación es nueva, basta con `supabase/instalar.sql`, que ya los incluye.

## 2. Google (YouTube)

1. En Google Cloud, crea un proyecto y activa **YouTube Data API v3**.
2. Configura la pantalla de consentimiento con el permiso `https://www.googleapis.com/auth/youtube.force-ssl`.
3. Crea unas credenciales **OAuth, aplicación web**, con esta dirección de vuelta:
   `https://TU-WEB/api/redes/volver/youtube`
4. Copia el identificador y el secreto.

Hasta que YouTube revise la aplicación, **todo lo que se suba queda en privado**. La revisión se pide con el formulario
«YouTube API Services: Audit and Quota Extension». Google también revisa las aplicaciones que piden este permiso.

## 3. TikTok

1. En TikTok for Developers, crea una aplicación con **Login Kit** y **Content Posting API** (Direct Post).
2. Permisos: `user.info.basic` y `video.publish`. Dirección de vuelta: `https://TU-WEB/api/redes/volver/tiktok`
3. Copia la clave y el secreto.

Hasta que TikTok la revise, solo deja publicar a cinco personas al día, en cuentas privadas y para «Solo yo».

## 4. Claves

En el Worker, **Settings → Variables and Secrets**: `SOCIAL_SECRET`, `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET`,
`TIKTOK_CLIENT_KEY` y `TIKTOK_CLIENT_SECRET`. Los que acaban en `SECRET`, de tipo **Secret**. No las pegues en un chat.

## 5. Moderar la comunidad

Lo que reciba tres denuncias se oculta solo. Para revisarlo, en el **SQL Editor**:

```sql
select * from community_review_queue();
select community_review('poll', 'IDENTIFICADOR', true); -- true lo conserva, false lo borra
```
