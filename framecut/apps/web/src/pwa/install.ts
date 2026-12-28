import { useSyncExternalStore } from 'react';

interface InstallPrompt extends Event {
  prompt: () => Promise<unknown>;
}

type InstallState = 'unavailable' | 'ready' | 'manual-ios';

let deferred: InstallPrompt | undefined;
const listeners = new Set<() => void>();
const update = (prompt: InstallPrompt | undefined) => {
  deferred = prompt;
  for (const listener of listeners) listener();
};

// Puede llegar antes de que se monte ningún componente.
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    update(event as InstallPrompt);
  });
  window.addEventListener('appinstalled', () => update(undefined));
}

/** En iPhone y iPad no hay forma de pedirlo: se hace a mano desde Safari. */
function isInstallableIos(): boolean {
  const { userAgent, maxTouchPoints, platform } = navigator;
  const ios = /iphone|ipad/i.test(userAgent) || (platform === 'MacIntel' && maxTouchPoints > 1);
  return ios && !window.matchMedia('(display-mode: standalone)').matches;
}

export function useInstall(): { state: InstallState; install: () => void } {
  const state = useSyncExternalStore<InstallState>(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => (deferred ? 'ready' : isInstallableIos() ? 'manual-ios' : 'unavailable'),
    () => 'unavailable',
  );
  return {
    state,
    install: () => {
      const prompt = deferred;
      update(undefined); // Cada aviso solo se puede usar una vez.
      prompt?.prompt().catch(console.error);
    },
  };
}
