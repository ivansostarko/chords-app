import type { Handler } from '../../server/env';
import { handle, publicJson } from '../../server/http';
import { listTags } from '../../server/repo';

export const onRequestGet: Handler = handle(async ({ env }) => publicJson(await listTags(env.DB), 120));
