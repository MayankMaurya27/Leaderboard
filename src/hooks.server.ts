import { randomUUID } from 'node:crypto';
import type { Handle } from '@sveltejs/kit';
import { getDbPool } from '$lib/server/db';
import { resolveSessionUser } from '$lib/server/auth';

export const handle: Handle = async ({ event, resolve }) => {
	event.locals.requestId = randomUUID();
	event.locals.db = getDbPool();
	event.locals.user = event.locals.db
		? await resolveSessionUser(event.locals.db, event.cookies)
		: null;

	const response = await resolve(event);
	response.headers.set('X-Request-Id', event.locals.requestId);
	response.headers.set('X-Content-Type-Options', 'nosniff');
	response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
	response.headers.set('X-Frame-Options', 'DENY');
	return response;
};

