import 'server-only';
import { readCloudConfig } from '@framecut/cloud';
import type { AccountsConfig, CloudConfig } from '@framecut/cloud';
import type { CloudFeatures } from '@/features/account/cloud-features';

let config: CloudConfig | undefined;

/** Se lee al recibir la primera petición y no al compilar: las claves pueden ponerse después. */
export function cloudConfig(): CloudConfig {
  config ??= readCloudConfig(process.env);
  return config;
}

/** Lo que la interfaz necesita saber. No dice nada de quién ha entrado, así que se puede guardar. */
export function cloudFeatures(): CloudFeatures {
  const { accounts, storage, billing, ai } = cloudConfig();
  return {
    accounts: accounts !== undefined,
    projects: storage !== undefined,
    billing: billing !== undefined,
    ai: ai !== undefined,
  };
}

export function requireAccounts(): AccountsConfig {
  const { accounts } = cloudConfig();
  if (!accounts) throw new Error('Esta instalación no tiene cuentas configuradas');
  return accounts;
}
