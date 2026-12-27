import { useEffect, useRef } from 'react';
import { useMessages } from '@/i18n';
import { countWords, scrollOffset, scrollSpeed } from './prompt';
import type { PromptSettings } from './prompt';

interface ScrollingScriptProps {
  text: string;
  settings: PromptSettings;
  moving: boolean;
  /** Al tocar el texto. */
  onTap: () => void;
}

/** El guion, arriba del todo para que la mirada quede cerca del objetivo. Siempre se puede deslizar a mano. */
export function ScrollingScript({ text, settings, moving, onTap }: ScrollingScriptProps) {
  const t = useMessages().teleprompter;
  const box = useRef<HTMLDivElement>(null);
  const script = useRef<HTMLParagraphElement>(null);
  const touching = useRef(false);

  useEffect(() => {
    const [frame, words] = [box.current, script.current];
    if (!moving || !frame || !words) return;
    const total = countWords(text);
    let offset = frame.scrollTop;
    let last = performance.now();
    let request = 0;
    const step = (now: number) => {
      // Si alguien lo ha deslizado, se sigue desde donde lo deje.
      if (touching.current || Math.abs(frame.scrollTop - offset) > 2) offset = frame.scrollTop;
      if (!touching.current) {
        const speed = scrollSpeed(words.offsetHeight, total, settings.speed);
        const max = frame.scrollHeight - frame.clientHeight;
        offset = scrollOffset(offset, now - last, speed, max);
        const whole = Math.floor(offset);
        frame.scrollTop = whole;
        // Safari redondea el desplazamiento a píxeles enteros y se vería a tirones.
        words.style.transform = `translateY(${whole - offset}px)`;
      }
      last = now;
      request = requestAnimationFrame(step);
    };
    request = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(request);
      words.style.transform = '';
    };
  }, [moving, text, settings.speed]);

  return (
    <div
      ref={box}
      role="region"
      aria-label={t.readHere}
      tabIndex={0}
      onClick={onTap}
      onTouchStart={() => {
        touching.current = true;
      }}
      onTouchEnd={() => {
        touching.current = false;
      }}
      onTouchCancel={() => {
        touching.current = false;
      }}
      className="h-[36dvh] overflow-y-auto overscroll-contain px-5 pt-2 pb-[28dvh]"
    >
      <p
        ref={script}
        className="leading-snug font-semibold break-words whitespace-pre-wrap"
        style={{ fontSize: settings.size }}
      >
        {text}
      </p>
    </div>
  );
}
