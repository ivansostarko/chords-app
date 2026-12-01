import { siteInfo, type Handler } from '../../server/env';
import { publicJson } from '../../server/http';

export const onRequestGet: Handler = async ({ env, request }) => publicJson(siteInfo(env, request), 300);
