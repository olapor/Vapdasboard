import { useSyncExternalStore } from 'react';
import type { AccountErrorCode } from './auth-error';
import {
  finishPasskeyRegistration,
  finishPasskeySignIn,
  startPasskeyRegistration,
  startPasskeySignIn,
} from './passkey-actions';
import type { Challenge, Outcome } from './passkey-actions';

/** En este dispositivo se ha entrado alguna vez con la cara o la huella. */
const DEVICE = 'framecut-llave';
/** Ya se ha entrado desde que se abrió la aplicación. */
const OPENED = 'framecut-abierta';
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

const read = (store: () => Storage, key: string): string | null => {
  try {
    return store().getItem(key);
  } catch {
    return null;
  }
};
const write = (store: () => Storage, key: string, value: string | null) => {
  try {
    if (value === null) store().removeItem(key);
    else store().setItem(key, value);
  } catch {
    // Sin almacenamiento no se recuerda, y se entra con la contraseña.
  }
  changed();
};
const local = () => localStorage;
const session = () => sessionStorage;

/** Desde iOS 18.4, Chrome 129 y Firefox 119. En los anteriores se entra con la contraseña. */
const supported = () =>
  typeof PublicKeyCredential !== 'undefined' &&
  'parseRequestOptionsFromJSON' in PublicKeyCredential &&
  'toJSON' in PublicKeyCredential.prototype;

export const usePasskeySupport = () => useSyncExternalStore(subscribe, supported, () => false);
export const usePasskeyOnDevice = () =>
  useSyncExternalStore(
    subscribe,
    () => read(local, DEVICE) !== null,
    () => false,
  );

/** Se acaba de entrar: no hay que volver a pedirlo hasta que se cierre la aplicación. */
export const markOpened = () => write(session, OPENED, '1');
export const forgetDevice = () => write(local, DEVICE, null);

/**
 * Al abrir la aplicación en un dispositivo con llave se vuelve a pedir la cara o la huella. Sin conexión no hay a quién
 * preguntar, y se deja trabajar con lo que está guardado ahí.
 */
export const useLocked = () =>
  useSyncExternalStore(
    subscribe,
    () =>
      supported() &&
      navigator.onLine &&
      read(local, DEVICE) !== null &&
      read(session, OPENED) === null,
    () => false,
  );

/** `cancelled` no es un error: la persona ha cerrado la ventana de su teléfono. */
export type PasskeyResult = { error?: AccountErrorCode; cancelled?: boolean };

async function ceremony(
  start: () => Promise<Challenge>,
  ask: (options: object) => Promise<Credential | null>,
  finish: (answer: unknown) => Promise<Outcome>,
): Promise<PasskeyResult> {
  try {
    const challenge = await start();
    if ('error' in challenge) return challenge;
    const credential = await ask(challenge.options);
    if (!credential) return { cancelled: true };
    const answer = (credential as PublicKeyCredential).toJSON() as object;
    const outcome = await finish({ id: challenge.id, credential: answer });
    if (outcome.error) return outcome;
    write(local, DEVICE, '1');
    markOpened();
    return {};
  } catch (error) {
    if (error instanceof DOMException) {
      if (error.name === 'NotAllowedError' || error.name === 'AbortError')
        return { cancelled: true };
      // Este teléfono ya tiene la llave de esta cuenta.
      if (error.name === 'InvalidStateError') {
        write(local, DEVICE, '1');
        return {};
      }
    }
    console.error(error);
    return { error: 'passkey' };
  }
}

export const signInWithPasskey = () =>
  ceremony(
    startPasskeySignIn,
    (options) =>
      navigator.credentials.get({
        publicKey: {
          ...PublicKeyCredential.parseRequestOptionsFromJSON(
            options as PublicKeyCredentialRequestOptionsJSON,
          ),
          userVerification: 'required',
        },
      }),
    finishPasskeySignIn,
  );

export const registerPasskey = () =>
  ceremony(
    startPasskeyRegistration,
    (options) => {
      const publicKey = PublicKeyCredential.parseCreationOptionsFromJSON(
        options as PublicKeyCredentialCreationOptionsJSON,
      );
      return navigator.credentials.create({
        publicKey: {
          ...publicKey,
          authenticatorSelection: {
            ...publicKey.authenticatorSelection,
            // La del propio teléfono: sin esto, también ofrece llaves USB y otros móviles.
            authenticatorAttachment: 'platform',
            residentKey: 'required',
            userVerification: 'required',
          },
        },
      });
    },
    finishPasskeyRegistration,
  );
