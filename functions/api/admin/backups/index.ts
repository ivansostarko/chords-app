import type { Handler } from '../../../../server/env';
import { createBackup, listBackups } from '../../../../server/backups';
import { handle, json } from '../../../../server/http';

export const onRequestGet: Handler = handle(async ({ env }) => json(await listBackups(env)));

export const onRequestPost: Handler = handle(async ({ env }) => json(await createBackup(env), { status: 201 }));
