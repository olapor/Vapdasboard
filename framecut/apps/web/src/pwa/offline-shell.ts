/**
 * Página del editor que se guarda para abrir cualquier proyecto sin conexión. El servidor no conoce los
 * proyectos: solo cambia el identificador, y ese se lee de la dirección.
 */
export const OFFLINE_SHELL = 'sin-conexion';

export const resolveProjectId = (projectId: string): string =>
  projectId === OFFLINE_SHELL
    ? decodeURIComponent(window.location.pathname.split('/').at(-1) ?? '')
    : projectId;
