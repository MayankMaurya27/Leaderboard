import { redirect } from '@sveltejs/kit';
import { revokeSession } from '$lib/server/auth';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ locals, cookies }) => {
	if (locals.db) {
		await revokeSession(locals.db, cookies);
	}
	throw redirect(303, '/');
};

