import { siteInfo, type Handler } from '../../server/env';
import { handle, json } from '../../server/http';
import { getTrackingSettings } from '../../server/repo';

export const onRequestGet: Handler = handle(async ({ env, request }) =>
  json({ ...siteInfo(env, request), ...(await getTrackingSettings(env.DB)) }),
);
