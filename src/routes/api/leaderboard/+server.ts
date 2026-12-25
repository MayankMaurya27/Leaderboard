import { json } from '@sveltejs/kit';
import { getCurrentPublishedSnapshot, getLeaderboardSettings } from '$lib/server/leaderboard';
import { getPrLeaderboardStats } from '$lib/server/pr-sync';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals }) => {
	if (!locals.db) {
		return json({ ok: false, error: 'Database unavailable.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
	}
	const settings = await getLeaderboardSettings(locals.db);
	const canViewHidden = locals.user?.role === 'admin' || locals.user?.role === 'judge';
	if (!settings.isVisible && !canViewHidden) {
		return json({ ok: false, error: 'Leaderboard is hidden.' }, { status: 403, headers: { 'Cache-Control': 'no-store' } });
	}
	const [snapshot, prStats] = await Promise.all([
		getCurrentPublishedSnapshot(locals.db),
		getPrLeaderboardStats(locals.db)
	]);
	return json(
		{
			ok: true,
			title: settings.title,
			visible: settings.isVisible,
			totalPrs: prStats.totalPrs,
			perRepo: prStats.perRepo,
			rankingsByPrCount: prStats.rankings,
			scoreSnapshot: snapshot
				? {
						version: snapshot.version,
						publishedAt: snapshot.publishedAt,
						checksumSha256: snapshot.checksumSha256,
						rankings: snapshot.rankingsSnapshot
					}
				: null
		},
		{ status: 200, headers: { 'Cache-Control': 'no-store' } }
	);
};
