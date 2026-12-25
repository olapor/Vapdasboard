export const es = {
  languageName: 'Español',
  language: 'Idioma',
  metaDescription: 'Editor de vídeo en el navegador.',
  close: 'Cerrar',
  cancel: 'Cancelar',
  retry: 'Volver a intentarlo',
  reload: 'Recargar',
  goToProjects: 'Ir a Proyectos',
  nameRequired: 'El nombre no puede quedar vacío.',
  fps: (value: string) => `${value} fps`,

  notFound: {
    title: 'Esta página no existe',
    body: 'Comprueba la dirección o vuelve a tus proyectos.',
  },
  crash: {
    title: 'Algo ha fallado en esta pantalla',
    body: 'Lo que ya estaba guardado sigue en este navegador.',
  },

  formats: {
    hd: 'Horizontal HD',
    uhd: 'Horizontal 4K',
    vertical: 'Vertical',
    square: 'Cuadrado',
    portrait: 'Retrato',
    custom: 'Personalizado',
  },

  projects: {
    title: 'Proyectos',
    create: 'Nuevo proyecto',
    loading: 'Cargando proyectos…',
    storageBlocked:
      'Este navegador no permite acceder a su almacenamiento, así que no se pueden mostrar ni guardar proyectos. Suele ocurrir en ventanas privadas.',
    emptyTitle: 'Crea tu primer proyecto',
    emptyBody:
      'Elige el formato y los fotogramas por segundo. Podrás cambiarlos después desde el editor.',
    localOnly: 'Los proyectos se guardan solo en este navegador. Si borras sus datos, se pierden.',
    modified: 'Modificado el',
    options: (name: string) => `Opciones de ${name}`,
    rename: 'Cambiar nombre',
    duplicate: 'Duplicar',
    remove: 'Eliminar',
    copySuffix: ' (copia)',
    renameFailed: (name: string) => `No se pudo cambiar el nombre de «${name}».`,
    duplicateFailed: (name: string) => `No se pudo duplicar «${name}».`,
    removeFailed: (name: string) => `No se pudo eliminar «${name}».`,
    confirmTitle: (name: string) => `¿Eliminar «${name}»?`,
    confirmBody: 'Se borrará de este navegador y no se podrá recuperar.',
    confirmAction: 'Eliminar proyecto',
  },

  form: {
    name: 'Nombre',
    saveName: 'Guardar nombre',
    untitled: 'Proyecto sin título',
    format: 'Formato',
    frameRate: 'Fotogramas por segundo',
    nameMissing: 'Escribe un nombre para el proyecto.',
    createFailed: 'No se pudo guardar el proyecto en este navegador. Comprueba el espacio libre.',
    creating: 'Creando…',
    submit: 'Crear proyecto',
  },

  editor: {
    title: 'Editor',
    opening: 'Abriendo proyecto…',
    backToProjects: 'Volver a Proyectos',
    projectName: 'Nombre del proyecto',
    missingTitle: 'Este proyecto no está en este navegador',
    missingBody:
      'Puede que se haya eliminado, o que se creara en otro dispositivo. Los proyectos se guardan solo donde se crean.',
    invalidTitle: 'No se puede abrir este proyecto',
    invalidBody: 'Sus datos están dañados. No se ha modificado nada.',
    newerTitle: 'Este proyecto se guardó con una versión más nueva',
    newerBody: 'Recarga la página para actualizar FRAMECUT y poder abrirlo.',
    storageTitle: 'No se puede acceder al almacenamiento',
    storageBody:
      'Este navegador no permite leer los proyectos guardados. Suele ocurrir en ventanas privadas.',
    save: { saved: 'Guardado', saving: 'Guardando…', unsaved: 'Sin guardar' },
    conflict:
      'Este proyecto cambió o se eliminó en otra pestaña. Lo que edites aquí no se guardará.',
    loadSaved: 'Cargar la versión guardada',
    saveFailed:
      'Tus últimos cambios no se han podido guardar. Libera espacio y vuelve a intentarlo.',
    undo: 'Deshacer',
    redo: 'Rehacer',
    historyAction: (action: string, command: string) => `${action}: ${command}`,
    commands: {
      'project.rename': 'cambiar nombre',
      'project.updateSettings': 'cambiar ajustes del proyecto',
      'assets.add': 'importar medios',
      'assets.remove': 'quitar medio',
    },
    panels: 'Paneles',
    resetLayout: 'Restablecer distribución',
    resize: {
      timeline: 'Cambiar alto de la timeline',
      media: 'Cambiar ancho de Medios',
      inspector: 'Cambiar ancho del Inspector',
    },
  },

  shortcuts: {
    title: 'Atajos de teclado',
    or: ' o ',
    shiftKey: 'Mayús',
    labels: {
      undo: 'Deshacer',
      redo: 'Rehacer',
      'toggle-media': 'Mostrar u ocultar Medios',
      'toggle-inspector': 'Mostrar u ocultar Inspector',
      'toggle-timeline': 'Mostrar u ocultar Timeline',
      'next-panel': 'Ir al panel siguiente',
      'previous-panel': 'Ir al panel anterior',
      help: 'Ver atajos de teclado',
    },
  },

  media: {
    title: 'Medios',
    empty: 'Este proyecto no tiene medios',
    emptyHint: 'Importa vídeo, audio o imágenes, o arrástralos hasta aquí.',
    import: 'Importar',
    dropHint: 'Suelta los archivos para importarlos',
    list: 'Archivos del proyecto',
    kinds: { video: 'Vídeo', audio: 'Audio', image: 'Imagen' },
    missing: 'Archivo no disponible',
    importing: (name: string) => `Importando ${name}`,
    cancelImport: (name: string) => `Cancelar la importación de ${name}`,
    dismiss: (name: string) => `Descartar el aviso de ${name}`,
    noAudio: (codec: string) =>
      `Importado sin sonido: este navegador no puede leer su audio (${codec}).`,
    errors: {
      'unsupported-file': () => 'No es un archivo de vídeo, audio o imagen compatible.',
      'unsupported-codec': (codec: string) =>
        `Este navegador no puede leer ${codec}. Conviértelo a H.264 o prueba con otro navegador.`,
      damaged: () => 'El archivo está dañado o incompleto.',
      'too-large': () => 'Es demasiado grande: el máximo son 4 GB, o 16 384 píxeles por lado.',
      'too-long': () => 'Dura demasiado: el máximo son 6 horas.',
      'storage-full': () => 'No queda espacio en este navegador para guardarlo.',
    },
    remove: 'Quitar del proyecto',
    details: {
      type: 'Tipo',
      duration: 'Duración',
      size: 'Tamaño',
      dimensions: 'Dimensiones',
      frameRate: 'Fotogramas por segundo',
      videoCodec: 'Códec de vídeo',
      audio: 'Audio',
      none: 'Sin audio',
      channels: { 1: 'mono', 2: 'estéreo' } as Record<number, string>,
      manyChannels: (count: number) => `${count} canales`,
    },
  },

  monitor: {
    title: 'Monitor',
    emptyFrame: (width: number, height: number, color: string) =>
      `Fotograma vacío de ${width} por ${height} píxeles, con fondo ${color}`,
  },

  timeline: {
    title: 'Timeline',
    tracks: 'Pistas',
    kinds: { video: 'Vídeo', audio: 'Audio', text: 'Texto' },
    empty: 'Las pistas están vacías. Esta versión todavía no permite añadir clips.',
  },

  inspector: {
    title: 'Inspector',
    projectSettings: 'Ajustes del proyecto',
    width: 'Ancho (px)',
    height: 'Alto (px)',
    background: 'Color de fondo',
    dimensionError: (min: number, max: number) => `Usa un número par entre ${min} y ${max}.`,
  },
};

/** El español define la forma: si a otro idioma le falta un texto, no compila. */
export type Messages = typeof es;
