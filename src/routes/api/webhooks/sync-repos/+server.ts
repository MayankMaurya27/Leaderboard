import { json } from '@sveltejs/kit';
import { verifySecretEqual } from '$lib/server/auth';
import { syncAllMonitoredRepos } from '$lib/server/pr-sync';
import type { RequestHandler } from './$types';

/**
 * Triggerable backend sync hook for pulling all PRs across monitored GitHub repos,
 * categorizing teams from PR description / fork description, and updating `jp_pull_requests`.
 * Auth: Admin/Judge session cookie OR `Authorization: Bearer <SYNC_WEBHOOK_SECRET>`.
 */
export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.db) {
		return json({ ok: false, error: 'Database unavailable.' }, { status: 503 });
	}

	const syncSecret = process.env.SYNC_WEBHOOK_SECRET?.trim() ?? '';
	const authHdr = request.headers.get('authorization') ?? '';
	const bearerOk =
		syncSecret && authHdr.startsWith('Bearer ')
			? verifySecretEqual(authHdr.slice(7).trim(), syncSecret)
			: false;

	if (!locals.user && !bearerOk) {
		return json({ ok: false, error: 'Unauthorized sync trigger.' }, { status: 401 });
	}

	const result = await syncAllMonitoredRepos(locals.db);
	return json({ ok: true, ...result }, { status: 200, headers: { 'Cache-Control': 'no-store' } });
};
