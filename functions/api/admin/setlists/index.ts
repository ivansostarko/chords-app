import type { SetlistInput } from '../../../../shared/types';
import type { Handler } from '../../../../server/env';
import { handle, json, readJson } from '../../../../server/http';
import { createSetlist, listSetlists } from '../../../../server/repo';
import { validateSetlist } from '../../../../server/validate';

export const onRequestGet: Handler = handle(async ({ env }) => json(await listSetlists(env.DB, true)));

export const onRequestPost: Handler = handle(async ({ env, request }) => {
  const input = validateSetlist(await readJson<SetlistInput>(request));
  return json(await createSetlist(env.DB, input), { status: 201 });
});
