import { getCurrentPublishedSnapshot, getLeaderboardSettings } from '$lib/server/leaderboard';
import { getPrLeaderboardStats } from '$lib/server/pr-sync';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, setHeaders }) => {
	setHeaders({ 'Cache-Control': 'no-store' });
	if (!locals.db) {
		return {
			dbConfigured: false,
			settings: null,
			leaderboard: null,
			prStats: { totalPrs: 0, perRepo: [], rankings: [] }
		};
	}

	const settings = await getLeaderboardSettings(locals.db);
	// Strictly enforce visibility server-side: never send scores/PR stats to public browsers when hidden.
	const canViewHidden = locals.user?.role === 'admin' || locals.user?.role === 'judge';
	if (!settings.isVisible && !canViewHidden) {
		return {
			dbConfigured: true,
			settings: {
				title: settings.title,
				isVisible: false,
				showLeaderName: settings.showLeaderName
			},
			leaderboard: null,
			prStats: { totalPrs: 0, perRepo: [], rankings: [] }
		};
	}

	const [leaderboard, prStats] = await Promise.all([
		getCurrentPublishedSnapshot(locals.db),
		getPrLeaderboardStats(locals.db)
	]);

	return {
		dbConfigured: true,
		settings: {
			title: settings.title,
			isVisible: settings.isVisible,
			showLeaderName: settings.showLeaderName
		},
		leaderboard,
		prStats
	};
};
