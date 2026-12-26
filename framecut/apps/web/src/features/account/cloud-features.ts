'use client';

import { createContext, use } from 'react';

/** Partes de la nube encendidas en esta instalación. Sin claves, ninguna. */
export interface CloudFeatures {
  accounts: boolean;
  projects: boolean;
  billing: boolean;
}

export const CloudFeaturesContext = createContext<CloudFeatures>({
  accounts: false,
  projects: false,
  billing: false,
});

export const useCloudFeatures = () => use(CloudFeaturesContext);
