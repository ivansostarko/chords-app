import type { CategoryInput } from '../../../../shared/types';
import type { Handler } from '../../../../server/env';
import { handle, idParam, json, readJson } from '../../../../server/http';
import { deleteCategory, updateCategory } from '../../../../server/repo';
import { validateCategory } from '../../../../server/validate';

export const onRequestPut: Handler = handle(async ({ env, request, params }) => {
  const input = validateCategory(await readJson<CategoryInput>(request));
  return json(await updateCategory(env.DB, idParam(params.id), input));
});

export const onRequestDelete: Handler = handle(async ({ env, params }) => {
  await deleteCategory(env.DB, idParam(params.id));
  return new Response(null, { status: 204 });
});
