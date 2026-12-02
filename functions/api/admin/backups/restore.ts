import type { Handler } from '../../../../server/env';
import { restoreBackup } from '../../../../server/backups';
import { handle, HttpError, json, readJson } from '../../../../server/http';

export const onRequestPost: Handler = handle(async ({ env, request }) => {
  const body = await readJson<{ id?: unknown }>(request);
  if (typeof body.id !== 'string') throw new HttpError(422, 'Validation failed', { id: 'Backup ID is required' });
  await restoreBackup(env, body.id);
  return json({ ok: true });
});
