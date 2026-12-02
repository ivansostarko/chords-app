import type { TrackingSettings } from '../../../shared/types';
import type { Handler } from '../../../server/env';
import { handle, json, readJson } from '../../../server/http';
import { getTrackingSettings, updateTrackingSettings } from '../../../server/repo';
import { validateTrackingSettings } from '../../../server/validate';

export const onRequestGet: Handler = handle(async ({ env }) => json(await getTrackingSettings(env.DB)));

export const onRequestPut: Handler = handle(async ({ env, request }) => {
  const settings = validateTrackingSettings(await readJson<TrackingSettings>(request));
  return json(await updateTrackingSettings(env.DB, settings));
});
