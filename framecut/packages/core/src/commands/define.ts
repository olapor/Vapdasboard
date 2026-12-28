import type { Draft } from 'immer';
import type { z } from 'zod';
import type { ProjectDocument } from '../project/schema';

interface CommandDefinition<Schema extends z.ZodType> {
  payload: Schema;
  apply: (draft: Draft<ProjectDocument>, payload: z.output<Schema>) => void;
}

export function define<Schema extends z.ZodType>(definition: CommandDefinition<Schema>) {
  return definition;
}
