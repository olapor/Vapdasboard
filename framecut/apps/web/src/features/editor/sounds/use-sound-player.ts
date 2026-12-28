import { useEffect, useRef, useState } from 'react';
import { useSession } from '../session/session-context';
import { soundUrl } from './catalog';
import type { SoundId } from './catalog';

/** Escucha previa: un sonido cada vez, y nunca a la vez que el vídeo. */
export function useSoundPlayer(onError: () => void) {
  const session = useSession();
  const [playing, setPlaying] = useState<SoundId | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);

  const stop = () => {
    audio.current?.pause();
    audio.current = null;
    setPlaying(null);
  };

  useEffect(() => {
    const unsubscribe = session.store.subscribe((state, previous) => {
      if (!state.playing || previous.playing) return;
      audio.current?.pause();
      audio.current = null;
      setPlaying(null);
    });
    return () => {
      unsubscribe();
      audio.current?.pause();
      audio.current = null;
    };
  }, [session]);

  const toggle = (id: SoundId) => {
    stop();
    if (playing === id) return;
    session.playback.pause();
    const element = new Audio(soundUrl(id));
    audio.current = element;
    setPlaying(id);
    // Al terminar solo se apaga si no se ha pasado ya a otro.
    const finish = () => {
      if (audio.current === element) stop();
    };
    element.addEventListener('ended', finish);
    element.play().catch(() => {
      if (audio.current !== element) return; // Pararlo antes de que empiece no es un fallo.
      stop();
      onError();
    });
  };

  return { playing, toggle };
}
