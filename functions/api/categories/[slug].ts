import type { Handler } from '../../../server/env';
import { HttpError, handle, publicJson } from '../../../server/http';
import { getCategoryBySlug } from '../../../server/repo';

export const onRequestGet: Handler = handle(async ({ env, params }) => {
  const category = await getCategoryBySlug(env.DB, String(params.slug));
  if (!category) throw new HttpError(404, 'Category not found');
  return publicJson(category);
});
