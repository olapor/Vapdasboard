import { parseSettings } from './prompt';
import type { PromptSettings } from './prompt';

const SCRIPT = 'framecut-guion';
const SETTINGS = 'framecut-guion-ajustes';

const read = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

const write = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Sin almacenamiento, el guion dura lo que dure la página.
  }
};

export const loadScript = (): string => read(SCRIPT) ?? '';
export const saveScript = (text: string): void => write(SCRIPT, text);

export function loadSettings(): PromptSettings {
  try {
    return parseSettings(JSON.parse(read(SETTINGS) ?? 'null'));
  } catch {
    return parseSettings(null);
  }
}
export const saveSettings = (settings: PromptSettings): void =>
  write(SETTINGS, JSON.stringify(settings));
