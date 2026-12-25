import { json } from '@sveltejs/kit';
import { getCurrentPublishedSnapshot, getLeaderboardSettings } from '$lib/server/leaderboard';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals }) => {
	if (!locals.db) {
		return json({ ok: false, error: 'Database unavailable.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
	}
	const settings = await getLeaderboardSettings(locals.db);
	if (!settings.isVisible && locals.user?.role !== 'admin') {
		return json({ ok: false, error: 'Leaderboard is hidden.' }, { status: 403, headers: { 'Cache-Control': 'no-store' } });
	}
	const snapshot = await getCurrentPublishedSnapshot(locals.db);
	if (!snapshot) {
		return json({ ok: true, published: false, rankings: [] }, { status: 200, headers: { 'Cache-Control': 'no-store' } });
	}
	return json(
		{
			ok: true,
			published: true,
			title: settings.title,
			version: snapshot.version,
			publishedAt: snapshot.publishedAt,
			checksumSha256: snapshot.checksumSha256,
			rankings: snapshot.rankingsSnapshot
		},
		{ status: 200, headers: { 'Cache-Control': 'no-store' } }
	);
};

