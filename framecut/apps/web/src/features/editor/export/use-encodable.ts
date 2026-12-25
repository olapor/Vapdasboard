import { useEffect, useState } from 'react';
import { findVideoEncoding } from '@framecut/engine';
import type { ExportSettings } from '@framecut/core';

type VideoSettings = Pick<ExportSettings, 'width' | 'height' | 'frameRate' | 'videoBitrate'>;

/** Si este dispositivo puede codificar cada combinación. `undefined` mientras lo averigua. */
export function useEncodable(list: readonly VideoSettings[]): readonly boolean[] | undefined {
  const key = JSON.stringify(list);
  const [answer, setAnswer] = useState<{ key: string; encodable: boolean[] }>();
  useEffect(() => {
    let current = true;
    const settings = JSON.parse(key) as VideoSettings[];
    void Promise.all(settings.map(findVideoEncoding)).then((found) => {
      if (current) setAnswer({ key, encodable: found.map((item) => item !== undefined) });
    });
    return () => {
      current = false;
    };
  }, [key]);
  return answer?.key === key ? answer.encodable : undefined;
}
