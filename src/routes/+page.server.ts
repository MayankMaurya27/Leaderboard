import { getCurrentPublishedSnapshot, getLeaderboardSettings } from '$lib/server/leaderboard';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, setHeaders }) => {
	setHeaders({ 'Cache-Control': 'no-store' });
	if (!locals.db) {
		return {
			dbConfigured: false,
			settings: null,
			leaderboard: null
		};
	}

	const settings = await getLeaderboardSettings(locals.db);
	// Strictly enforce visibility server-side: never send scores to unauthenticated browsers when hidden.
	const canViewHidden = locals.user?.role === 'admin';
	if (!settings.isVisible && !canViewHidden) {
		return {
			dbConfigured: true,
			settings: {
				title: settings.title,
				isVisible: false,
				showLeaderName: settings.showLeaderName
			},
			leaderboard: null
		};
	}

	const leaderboard = await getCurrentPublishedSnapshot(locals.db);
	return {
		dbConfigured: true,
		settings: {
			title: settings.title,
			isVisible: settings.isVisible,
			showLeaderName: settings.showLeaderName
		},
		leaderboard
	};
};

