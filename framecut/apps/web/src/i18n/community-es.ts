export const communityEs = {
  community: {
    title: 'Comunidad',
    intro:
      'Pregunta qué título o miniatura funciona mejor, vota los de otros y comparte tus recetas.',
    loading: 'Cargando…',
    off: 'La comunidad necesita cuentas, y en esta instalación están apagadas.',
    soon: 'La comunidad abre pronto. Mientras, tienes todo lo demás en «Crear».',
    signIn: 'Entra en tu cuenta para votar, preguntar y compartir recetas.',
    signInAction: 'Entrar',

    join: {
      title: 'Elige tu alias',
      body: 'Es lo único que verán los demás. Tu correo y tu nombre no se enseñan.',
      alias: 'Alias',
      aliasHint:
        'De 3 a 24 caracteres: letras sin tilde, números, puntos y guiones. No uses tu nombre completo. Después no se puede cambiar.',
      accept: 'He leído las normas y las acepto',
      submit: 'Unirme a la comunidad',
    },
    rulesTitle: 'Normas de la comunidad',
    rules: [
      'Trata a los demás con respeto.',
      'No pidas ni ofrezcas intercambiar suscripciones, visitas o «me gusta».',
      'No publiques datos personales de otras personas.',
      'No subas imágenes de menores sin permiso de su familia.',
      'No copies el contenido de otros.',
    ],
    rulesNote:
      'Lo que denuncian tres personas se oculta hasta que se revisa. No hay mensajes ni comentarios.',

    signedAs: (alias: string) => `Participas como ${alias}.`,
    sections: 'Apartados de la comunidad',
    tabs: { vote: 'Votar', polls: 'Mis votaciones', recipes: 'Recetas' },
    settings: 'Normas y personas bloqueadas',
    blockedTitle: 'Personas bloqueadas',
    noBlocked: 'No has bloqueado a nadie.',
    unblock: 'Desbloquear',
    unblockName: (alias: string) => `Desbloquear a ${alias}`,

    niche: 'Nicho',
    chooseNiche: 'Elige un nicho',
    allNiches: 'Todos los nichos',
    by: (alias: string) => `De ${alias}`,
    option: { a: 'Opción A', b: 'Opción B' },
    votes: (count: number) =>
      count === 0 ? 'Sin votos todavía' : count === 1 ? '1 voto' : `${count} votos`,

    vote: {
      title: '¿Cuál pinchas?',
      hint: 'Toca la que abrirías. El resultado sale después de votar.',
      chosen: { a: 'Has elegido la opción A.', b: 'Has elegido la opción B.' },
      next: 'Siguiente',
      empty: 'No hay votaciones pendientes',
      emptyBody: 'Cuando alguien pregunte algo nuevo, aparecerá aquí. También puedes preguntar tú.',
      emptyNiche: 'No hay votaciones pendientes en este nicho',
      emptyNicheBody: 'Prueba con todos los nichos o vuelve más tarde.',
      ask: 'Crear votación',
      check: 'Volver a mirar',
    },

    polls: {
      create: 'Crear votación',
      empty: 'Aún no has preguntado nada',
      emptyBody: 'Pon dos títulos o dos miniaturas y la comunidad te dirá cuál pincharía.',
      kind: 'Qué comparas',
      kinds: { titles: 'Dos títulos', thumbnails: 'Dos miniaturas' },
      question: 'Pregunta',
      defaultQuestion: '¿Cuál pinchas?',
      titles: { a: 'Título A', b: 'Título B' },
      choose: { a: 'Elegir miniatura A', b: 'Elegir miniatura B' },
      change: { a: 'Cambiar miniatura A', b: 'Cambiar miniatura B' },
      imagesHint:
        'Se reducen en tu dispositivo antes de enviarlas, sin la ubicación ni otros datos de la foto.',
      missingImages: 'Elige las dos miniaturas.',
      publish: 'Publicar votación',
      published: 'Votación publicada.',
      votesNeeded: (count: number) =>
        count === 1
          ? 'Vota una más de otra persona y podrás publicar la tuya.'
          : `Vota ${count} de otras personas y podrás publicar la tuya.`,
      goVote: 'Ir a votar',
    },

    recipes: {
      share: 'Compartir mi receta',
      shareTitle: 'Tu receta actual',
      shareHint: 'Es la que tienes en Automatizar. El titular y tu usuario no se comparten.',
      name: 'Nombre de la receta',
      namePlaceholder: 'Entrevistas en vertical',
      description: 'Para qué sirve',
      descriptionPlaceholder: 'Para charlas largas: quita las pausas y pone subtítulos',
      publish: 'Publicar receta',
      published: 'Receta publicada.',
      empty: 'Todavía no hay recetas compartidas',
      emptyBody: 'Prepara la tuya en Automatizar y compártela para que otros la usen con un toque.',
      use: 'Usar receta',
      useName: (name: string) => `Usar receta: ${name}`,
      mine: 'Tuya',
      uses: (count: number) =>
        count === 0
          ? 'Nadie la ha usado todavía'
          : count === 1
            ? 'La ha usado 1 persona'
            : `La han usado ${count} personas`,
      more: 'Ver más recetas',
    },

    hidden: 'Oculta por denuncias hasta que se revise. Solo la ves tú.',
    postsLeft: 'Has llegado al máximo de 5 publicaciones en 24 horas. Vuelve más tarde.',
    cancel: 'Cancelar',

    options: (name: string) => `Opciones de «${name}»`,
    report: {
      action: 'Denunciar',
      title: 'Denunciar publicación',
      reason: 'Motivo',
      reasons: {
        spam: 'Publicidad o intercambio de suscripciones',
        disrespect: 'Falta al respeto',
        'personal-data': 'Enseña datos personales',
        minors: 'Imágenes de menores sin permiso',
        copied: 'Copia contenido de otra persona',
        other: 'Otra cosa que incumple las normas',
      },
      note: 'Quien la publicó no sabrá quién la ha denunciado.',
      submit: 'Enviar denuncia',
      done: 'Denuncia enviada. Ya no verás esa publicación.',
    },
    block: {
      action: (alias: string) => `Bloquear a ${alias}`,
      title: (alias: string) => `¿Bloquear a ${alias}?`,
      body: 'No verás lo que publique ni verá lo tuyo. No se le avisa, y puedes deshacerlo cuando quieras.',
      confirm: 'Bloquear',
      done: (alias: string) => `Has bloqueado a ${alias}.`,
    },
    remove: {
      action: 'Eliminar',
      title: (name: string) => `¿Eliminar «${name}»?`,
      body: 'Desaparece para todo el mundo y no se puede recuperar.',
      confirm: 'Eliminar publicación',
      done: 'Publicación eliminada.',
    },

    errors: {
      invalid_alias:
        'Ese alias no vale. Usa de 3 a 24 letras sin tilde, números, puntos o guiones.',
      alias_taken: 'Ese alias no está libre. Prueba con otro.',
      alias_is_personal:
        'Ese alias es tu nombre o el de tu correo. Elige otro que no te identifique.',
      rules_not_accepted: 'Para unirte tienes que aceptar las normas.',
      already_member: 'Ya tienes un alias. Recarga la página.',
      votes_needed: 'Antes de publicar otra, vota tres de otras personas.',
      daily_limit: 'Has llegado al máximo de hoy. Vuelve mañana.',
      post_not_found: 'Esa publicación ya no está disponible.',
      member_not_found: 'Esa persona ya no está en la comunidad.',
      invalid_image: 'No se ha podido leer esa imagen. Prueba con una JPG o PNG.',
      image_too_large: 'Esa imagen pesa demasiado. Prueba con otra.',
      invalid_request: 'Revisa los campos: hay algo que falta o es demasiado largo.',
      not_authenticated: 'La sesión ha caducado. Vuelve a entrar.',
      offline: 'No hay conexión.',
      unavailable: 'La comunidad no responde. Prueba en un rato.',
    } as Record<string, string>,
  },
};
