import { projectDocumentSchema, SCHEMA_VERSION } from './schema';
import type { ProjectDocument, ProjectSettings } from './schema';

export const DEFAULT_SETTINGS: ProjectSettings = {
  width: 1920,
  height: 1080,
  frameRate: { num: 25, den: 1 },
  sampleRate: 48000,
  background: '#000000',
};

/** El núcleo no accede al reloj ni a fuentes aleatorias: se los proporciona quien lo usa. */
export interface CreationContext {
  createId: () => string;
  now: Date;
}

export interface CreateProjectInput {
  name: string;
  settings?: Partial<ProjectSettings>;
}

export function createProject(input: CreateProjectInput, ctx: CreationContext): ProjectDocument {
  const track = (kind: 'video' | 'audio', name: string) => ({
    id: ctx.createId(),
    kind,
    name,
    muted: false,
    hidden: false,
    locked: false,
    clips: [],
    transitions: [],
  });
  return projectDocumentSchema.parse({
    schemaVersion: SCHEMA_VERSION,
    id: ctx.createId(),
    name: input.name,
    createdAt: ctx.now.toISOString(),
    settings: { ...DEFAULT_SETTINGS, ...input.settings },
    assets: {},
    tracks: [track('audio', 'A1'), track('video', 'V1')],
    markers: [],
  });
}

export function duplicateProject(
  source: ProjectDocument,
  name: string,
  ctx: CreationContext,
): ProjectDocument {
  return projectDocumentSchema.parse({
    ...source,
    id: ctx.createId(),
    name,
    createdAt: ctx.now.toISOString(),
  });
}
