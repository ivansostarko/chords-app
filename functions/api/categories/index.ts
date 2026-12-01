import type { Handler } from '../../../server/env';
import { handle, publicJson } from '../../../server/http';
import { listCategories } from '../../../server/repo';

export const onRequestGet: Handler = handle(async ({ env }) =>
  publicJson(await listCategories(env.DB, { publishedCountsOnly: true })),
);
