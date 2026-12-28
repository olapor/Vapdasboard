'use client';

import { createContext, use } from 'react';
import type { NetworkId } from '@/data/social-types';

/** Partes de la nube encendidas en esta instalación. Sin claves, ninguna. */
export interface CloudFeatures {
  accounts: boolean;
  projects: boolean;
  billing: boolean;
  /** Redes en las que se puede publicar. */
  networks: NetworkId[];
  ai: boolean;
}

export const CloudFeaturesContext = createContext<CloudFeatures>({
  accounts: false,
  projects: false,
  billing: false,
  networks: [],
  ai: false,
});

export const useCloudFeatures = () => use(CloudFeaturesContext);
