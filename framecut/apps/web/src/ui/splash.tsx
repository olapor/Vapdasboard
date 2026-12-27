'use client';

import { useEffect, useState } from 'react';
import { useMessages } from '@/i18n';
import './splash.css';

const SHOWN = 'framecut-portada';
/** Lo que tarda en montarse el logotipo: antes, el corte de salida se vería a medias. */
const BUILD_MS = 1500;
const LEAVE_MS = 650;

/**
 * Pantalla de carga. Llega en el HTML y se anima solo con CSS: se ve antes de que se descargue la aplicación.
 * Se despide partiéndose por el corte del logotipo. Entera, una vez cada vez que se abre.
 */
export function Splash() {
  const t = useMessages();
  const [stage, setStage] = useState<'building' | 'leaving' | 'gone'>('building');
  useEffect(() => {
    let shown = false;
    try {
      shown = sessionStorage.getItem(SHOWN) !== null;
      sessionStorage.setItem(SHOWN, '1');
    } catch {
      // Se enseña cada vez.
    }
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const wait = shown || calm ? 0 : Math.max(0, BUILD_MS - performance.now());
    const leave = setTimeout(() => setStage('leaving'), wait);
    const end = setTimeout(() => setStage('gone'), wait + (shown || calm ? 0 : LEAVE_MS));
    return () => {
      clearTimeout(leave);
      clearTimeout(end);
    };
  }, []);
  if (stage === 'gone') return null;
  return (
    <div aria-hidden="true" className="splash" data-leaving={stage === 'leaving' || undefined}>
      <div className="splash-half splash-half-a" />
      <div className="splash-half splash-half-b" />
      <div className="splash-content">
        <svg viewBox="0 0 24 24" className="splash-mark">
          <path className="splash-a" d="M3 3.5h11L9.5 16.5H3z" />
          <path className="splash-b" d="M14.6 7.5H21v13H10.1z" />
          <path className="splash-cut" pathLength="1" d="M17.5 -4.6L6.6 27.8" />
        </svg>
        <span className="splash-word">FRAMECUT</span>
        <span className="splash-foot">
          <span className="splash-bar" />
          {t.loading}
        </span>
      </div>
    </div>
  );
}
