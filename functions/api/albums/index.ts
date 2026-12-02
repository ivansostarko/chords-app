import type { Handler } from '../../../server/env';
import { handle, publicJson } from '../../../server/http';
import { listAlbums } from '../../../server/repo';

export const onRequestGet: Handler = handle(async ({ env }) => publicJson(await listAlbums(env.DB), 120));
