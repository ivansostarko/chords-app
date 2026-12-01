import type { Handler } from '../../../server/env';
import { HttpError, handle, json } from '../../../server/http';

export const onRequestGet: Handler = handle(async ({ data }) => {
  if (!data.user) throw new HttpError(401, 'Not authenticated');
  return json(data.user);
});
