import type { Metadata } from 'next';
import { Notice } from '@/ui/notice';
import { ButtonLink } from '@/ui/button';

export const metadata: Metadata = { title: 'Página no encontrada' };

export default function NotFound() {
  return (
    <Notice title="Esta página no existe" action={<ButtonLink href="/">Ir a Proyectos</ButtonLink>}>
      Comprueba la dirección o vuelve a tus proyectos.
    </Notice>
  );
}
