/** Cuentas y nube. Solo se ven si esta instalación tiene las claves puestas. */
export const cloudEs = {
  account: {
    title: 'Tu cuenta',
    open: 'Cuenta',
    signIn: 'Entrar',
    signUp: 'Crear cuenta',
    signOut: 'Cerrar sesión',
    email: 'Correo',
    password: 'Contraseña',
    passwordHint: (min: number) => `Al menos ${min} caracteres.`,
    signInTitle: 'Entrar en FRAMECUT',
    signUpTitle: 'Crear una cuenta',
    optional: 'Tus vídeos y proyectos se quedan en tu dispositivo. La cuenta es gratis.',
    noAccount: '¿No tienes cuenta?',
    haveAccount: '¿Ya tienes cuenta?',
    google: 'Continuar con Google',
    or: 'o con tu correo',
    forgot: 'He olvidado la contraseña',
    working: 'Un momento…',
    checkMailTitle: 'Revisa tu correo',
    signUpSent: (email: string) =>
      `Si ${email} se puede registrar, te hemos enviado un enlace para confirmarlo. Si no llega en unos minutos, mira en la carpeta de spam. Hay un máximo de correos por hora: si tampoco está ahí, vuelve a crear la cuenta más tarde. Si ya tenías cuenta, entra con ella.`,
    recoverySent: (email: string) =>
      `Si ${email} tiene cuenta, te hemos enviado un enlace para cambiar la contraseña. Ábrelo en este mismo navegador. Si no llega en unos minutos, mira en la carpeta de spam. Hay un máximo de correos por hora: si tampoco está ahí, pídelo más tarde.`,
    resend: 'Enviar otra vez el enlace de confirmación',
    recoverTitle: 'Recuperar la contraseña',
    recoverBody: 'Escribe tu correo y te enviaremos un enlace para elegir otra.',
    recoverAction: 'Enviar enlace',
    newPasswordTitle: 'Elige una contraseña nueva',
    newPassword: 'Contraseña nueva',
    savePassword: 'Guardar contraseña',
    changePassword: 'Cambiar contraseña',
    currentPassword: 'Contraseña actual',
    passwordChanged: 'Contraseña cambiada. Se ha cerrado la sesión en los demás dispositivos.',
    back: 'Volver a Entrar',
    name: 'Nombre',
    saveName: 'Guardar nombre',
    nameSaved: 'Nombre guardado.',
    profile: 'Tus datos',
    security: 'Seguridad',
    googleOnly: 'Entras con Google, así que aquí no hay contraseña.',
    plan: 'Plan',
    planNames: { free: 'Free', creator: 'Creator', pro: 'Pro', studio: 'Studio' },
    usage: 'Consumo',
    usageOf: (used: string, limit: string) => `${used} de ${limit}`,
    usageProjects: 'Proyectos en la nube',
    usageStorage: 'Espacio en la nube',
    usageRender: 'Exportación en el servidor este mes',
    renderSoon: 'Todavía no está disponible. Exportar en tu dispositivo no gasta minutos.',
    projects: 'Tus proyectos',
    projectsOnDevice:
      'Se guardan en este dispositivo, tengas la sesión abierta o no. La cuenta todavía no los lleva a otros: para eso, usa «Guardar copia».',
    overLimit: 'Has superado el límite de tu plan. No se borra nada, pero no puedes subir más.',
    deleteTitle: 'Borrar la cuenta',
    deleteBody:
      'Se borran tu cuenta y todo lo que tengas en la nube, y no se puede recuperar. Los proyectos guardados en este dispositivo no se tocan.',
    deleteStart: 'Quiero borrar mi cuenta',
    deleteWithPassword: 'Para confirmarlo, escribe tu contraseña',
    deleteWithEmail: (email: string) => `Para confirmarlo, escribe tu correo: ${email}`,
    deleteAction: 'Borrar mi cuenta para siempre',
    offTitle: 'FRAMECUT funciona sin cuenta',
    offBody:
      'En esta instalación no hay cuentas. No las necesitas: los proyectos se guardan en tu dispositivo.',
    notices: {
      confirmado: 'Correo confirmado. Ya puedes entrar.',
      contrasena: 'Contraseña cambiada. Se ha cerrado la sesión en los demás dispositivos.',
      pago: 'Estamos esperando la confirmación de Stripe. Tu plan cambiará en cuanto llegue; recarga la página en unos segundos.',
      'ya-suscrito': 'Ya tienes una suscripción. Puedes cambiarla aquí.',
      borrada: 'Tu cuenta se ha borrado. Los proyectos de este dispositivo siguen aquí.',
    },
    warnings: {
      caducado: 'Ese enlace ha caducado o ya se había usado. Pide otro.',
      'otro-navegador': 'Abre el enlace en el mismo navegador donde lo pediste, o pide otro aquí.',
      'pago-no-disponible': 'No se pudo abrir la página de pago. No se ha cobrado nada.',
      google: 'No se pudo entrar con Google. Inténtalo otra vez o usa tu correo.',
    },
    errors: {
      credentials: 'El correo o la contraseña no son correctos.',
      unconfirmed: 'Falta confirmar tu correo con el enlace que te enviamos.',
      weakPassword:
        'Elige una contraseña más larga o menos común. Tiene que tener entre 8 y 72 caracteres.',
      samePassword: 'La contraseña nueva es igual que la actual.',
      currentPassword: 'La contraseña actual no es correcta.',
      confirmEmail: 'Ese no es el correo de esta cuenta.',
      subscription:
        'Tienes una suscripción activa. Cancélala primero: así dejas de pagar antes de borrar la cuenta.',
      tooMany: 'Demasiados intentos seguidos. Espera unos minutos.',
      email: 'Escribe un correo válido.',
      name: 'Escribe un nombre de hasta 80 caracteres.',
      signupClosed: 'Ahora mismo no se pueden crear cuentas.',
      mailNotReady: 'Todavía no se pueden enviar correos a esa dirección. Inténtalo más adelante.',
      unavailable: 'El servicio de cuentas no responde. Tus proyectos locales siguen funcionando.',
      unknown: 'No se ha podido completar. Vuelve a intentarlo.',
    },
  },
  plans: {
    title: 'Planes',
    open: 'Ver planes',
    intro:
      'Los planes solo cambian lo que cabe en la nube. Editar y exportar en tu dispositivo es gratis.',
    cloudOff:
      'La nube todavía no está disponible: de momento, los proyectos se guardan en tu dispositivo.',
    provisional: 'Estos límites son provisionales y pueden cambiar.',
    localIsFree:
      'Sin cuenta, los proyectos se guardan en tu dispositivo: tantos como quepan en él.',
    current: 'Tu plan',
    free: 'Gratis',
    pricePending: 'Precio por decidir',
    per: {
      day: (price: string, count: number) =>
        count === 1 ? `${price} al día` : `${price} cada ${count} días`,
      week: (price: string, count: number) =>
        count === 1 ? `${price} a la semana` : `${price} cada ${count} semanas`,
      month: (price: string, count: number) =>
        count === 1 ? `${price} al mes` : `${price} cada ${count} meses`,
      year: (price: string, count: number) =>
        count === 1 ? `${price} al año` : `${price} cada ${count} años`,
    },
    choose: (plan: string) => `Elegir ${plan}`,
    chooseAt: (plan: string, price: string) => `Elegir ${plan}: ${price}`,
    signInToChoose: 'Entrar para elegirlo',
    changeInAccount: 'Ya tienes una suscripción. Para cambiarla o cancelarla, ve a Tu cuenta.',
    projects: 'Proyectos en la nube',
    storage: 'Espacio en la nube',
    fileSize: 'Tamaño por archivo',
    mediaLength: 'Duración por archivo',
    manage: 'Gestionar la suscripción',
    renews: (date: string) => `Se renueva el ${date}.`,
    ends: (date: string) => `Termina el ${date}. No se volverá a cobrar.`,
    paymentProblem: 'Hay un cobro pendiente. Revisa la forma de pago.',
  },
  cloud: {
    upload: 'Subir a la nube',
    pull: 'Traer los cambios',
    keepBoth: 'Conservar las dos versiones',
    retry: 'Volver a intentarlo',
    remove: 'Quitar de la nube',
    removeTitle: (name: string) => `¿Quitar «${name}» de la nube?`,
    removeBody:
      'Se borrará de la nube y dejará de estar disponible en otros dispositivos. En este sigue igual.',
    removeAction: 'Quitar de la nube',
    deviceCopy: ' (este dispositivo)',
    keptBoth: (name: string) =>
      `Lo que tenías aquí se ha guardado como «${name}». El original tiene ahora la versión de la nube.`,
    onlyTitle: 'En la nube, no en este dispositivo',
    openHere: 'Traer a este dispositivo',
    openHereNamed: (name: string) => `Traer a este dispositivo: ${name}`,
    deleteKeepsCloud: 'Se borrará de este navegador. La copia de la nube se conserva.',
    where:
      'Los proyectos se guardan en este dispositivo. En la nube solo están los que subas tú, y se actualizan solos mientras tengas la sesión abierta.',
    uploading: (percent: number) => `Subiendo… ${percent} %`,
    downloading: (percent: number) => `Descargando… ${percent} %`,
    rejected: (names: string) =>
      `La nube no admite estos archivos, que siguen solo aquí: ${names}.`,
    missing: (names: string) =>
      `Faltan estos archivos, que no están ni aquí ni en la nube: ${names}.`,
    status: {
      local: 'Solo en este dispositivo',
      synced: 'Guardado en la nube',
      pending: 'Cambios por subir',
      checking: 'Subido. Comprobando los archivos…',
      newer: 'Hay una versión más nueva en la nube',
      conflict: 'Ha cambiado aquí y en otro dispositivo. No se ha tocado ninguna de las dos.',
    },
    errors: {
      offline: 'Sin conexión. Se subirá cuando vuelva.',
      not_authenticated: 'La sesión ha caducado. Vuelve a entrar para seguir subiendo.',
      project_limit_reached: 'Has llegado al número de proyectos de tu plan.',
      storage_quota_exceeded: 'No queda espacio en tu plan para los archivos de este proyecto.',
      file_too_large: 'Un archivo de este proyecto supera el tamaño que admite tu plan.',
      too_many_uploads: 'Hay demasiadas subidas a medias. Espera a que terminen.',
      document_too_large: 'El proyecto es demasiado grande para la nube.',
      device_full: 'No queda espacio en este dispositivo.',
      unavailable: 'La nube no responde. Tu proyecto está a salvo en este dispositivo.',
      unknown: 'No se ha podido sincronizar. Tu proyecto está a salvo en este dispositivo.',
    },
  },
  landing: {
    link: 'Qué es FRAMECUT',
    title: 'Edita vídeo en el navegador, con tus archivos en tu dispositivo',
    intro:
      'FRAMECUT es un editor multipista que funciona en una pestaña. Lee, compone y exporta en tu propio equipo: no hay que subir los vídeos a ninguna parte para trabajar con ellos.',
    start: 'Empezar a editar',
    startNote: 'Gratis, con tu cuenta.',
    open: 'Abrir el editor',
    capture: 'Captura de la aplicación',
    editorAlt:
      'El editor con un proyecto abierto: archivos a la izquierda, la imagen en el centro, los ajustes del texto a la derecha y la timeline con vídeo, texto y sonido debajo.',
    exportAlt:
      'La ventana de exportar, con la resolución, la calidad y el tamaño estimado del vídeo.',
    phoneAlt: 'El mismo editor en un teléfono, con la imagen arriba y la timeline debajo.',
    edit: {
      title: 'Montaje con precisión de fotograma',
      items: [
        {
          name: 'Cortar y mover',
          body: 'Divide, recorta y ordena clips en varias pistas, con imán y atajos de teclado.',
        },
        {
          name: 'Texto',
          body: 'Títulos y subtítulos con tipo de letra, tamaño, color, alineación y caja de fondo.',
        },
        {
          name: 'Transiciones',
          body: 'Fundido encadenado, a negro, cortinilla y deslizamiento, con la duración que elijas.',
        },
        {
          name: 'Color y efectos',
          body: 'Exposición, contraste, saturación, temperatura y matiz. Desenfoque, viñeta, grano y blanco y negro.',
        },
        {
          name: 'Movimiento',
          body: 'Anima posición, escala, giro, opacidad y volumen con keyframes, en línea recta o con curva suave.',
        },
        {
          name: 'Sonido',
          body: 'Volumen por clip, fundidos de entrada y salida, y fundido cruzado entre clips.',
        },
      ],
    },
    export: {
      title: 'Exporta a MP4 sin pasar por un servidor',
      points: [
        'Vídeo H.264 con sonido AAC, creado en tu equipo.',
        'Eliges resolución y calidad, y ves el tamaño aproximado antes de empezar.',
        'Puedes seguir editando mientras se exporta.',
      ],
    },
    device: {
      title: 'En el ordenador, la tableta y el teléfono',
      points: [
        'La distribución cambia con la pantalla; las herramientas son las mismas.',
        'Se puede instalar y, una vez abierta, también funciona sin conexión.',
        'Cada cambio se guarda solo en el navegador. Con «Guardar copia» te llevas el proyecto y sus vídeos en un archivo.',
      ],
    },
    needs: {
      title: 'Lo que conviene saber',
      points: [
        'Está probado en Chrome. En Safari y Firefox todavía no lo hemos comprobado a fondo.',
        'La fluidez y el tiempo de exportación dependen de tu equipo.',
        'Cada archivo puede tener hasta 4 GB y 6 horas.',
        'Los proyectos viven en el navegador: si borras sus datos sin guardar una copia, se pierden.',
      ],
    },
    account: {
      title: 'Entras con tu cuenta',
      body: 'Crear una cuenta es gratis. Tus vídeos y proyectos se quedan en tu dispositivo.',
      withCloud:
        'Con una cuenta puedes subir a la nube los proyectos que tú elijas y abrirlos en otro dispositivo. Lo que no subas se queda en el tuyo.',
      create: 'Crear cuenta',
      plans: 'Ver planes',
    },
    closing: 'Ábrelo y prueba con un vídeo tuyo.',
  },
};
