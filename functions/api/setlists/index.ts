import type { Handler } from '../../../server/env';
import { handle, publicJson } from '../../../server/http';
import { listSetlists } from '../../../server/repo';

export const onRequestGet: Handler = handle(async ({ env }) => publicJson(await listSetlists(env.DB), 120));
