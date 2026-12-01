import type { Handler } from '../../server/env';
import { handle, publicJson } from '../../server/http';
import { listArtists } from '../../server/repo';

export const onRequestGet: Handler = handle(async ({ env }) => publicJson(await listArtists(env.DB), 120));
