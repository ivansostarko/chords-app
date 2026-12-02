import type { Handler } from '../../../server/env';
import { handle, json } from '../../../server/http';
import { listArtists } from '../../../server/repo';

export const onRequestGet: Handler = handle(async ({ env }) => json(await listArtists(env.DB, true)));
