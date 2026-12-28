import { Logo } from '@/ui/logo';

/** Nombre provisional: solo está escrito aquí. */
export const AUTOMATION_NAME = 'Ráfaga';

/** Las dos marcas juntas: el editor y quien lo hace trabajar solo. */
export function JointLogo() {
  return (
    <span className="flex items-center gap-2.5 max-sm:[zoom:0.8]">
      <Logo />
      <span aria-hidden="true" className="text-lg leading-none text-muted">
        ×
      </span>
      <span className="flex items-center gap-1.5">
        {/* El fotograma del logotipo, repetido: uno entra y salen varios. */}
        <svg viewBox="0 0 24 24" aria-hidden="true" className="size-6 shrink-0">
          <path className="fill-edge" d="M4.6 5.5H10v13H.1z" />
          <path className="fill-edge" opacity=".6" d="M11.9 5.5h4.4l-4.5 13H7.4z" />
          <path className="fill-edge" opacity=".3" d="M18.6 5.5H23l-4.5 13h-4.4z" />
        </svg>
        <span className="text-[15px] font-bold tracking-wide uppercase [font-stretch:125%]">
          {AUTOMATION_NAME}
        </span>
      </span>
    </span>
  );
}
