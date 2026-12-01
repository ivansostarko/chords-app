import type { CategoryInput } from '../../../../shared/types';
import type { Handler } from '../../../../server/env';
import { handle, json, readJson } from '../../../../server/http';
import { createCategory, listCategories } from '../../../../server/repo';
import { validateCategory } from '../../../../server/validate';

export const onRequestGet: Handler = handle(async ({ env }) =>
  json(await listCategories(env.DB, { publishedCountsOnly: false })),
);

export const onRequestPost: Handler = handle(async ({ env, request }) => {
  const input = validateCategory(await readJson<CategoryInput>(request));
  return json(await createCategory(env.DB, input), { status: 201 });
});
