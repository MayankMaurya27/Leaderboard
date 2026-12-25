import { fail } from '@sveltejs/kit';
import { requireAdminPage } from '$lib/server/auth';
import {
	computeApprovedStandings,
	getLeaderboardSettings,
	hideLeaderboard,
	listSnapshotHistory,
	publishLeaderboardSnapshot
} from '$lib/server/leaderboard';
import { slugifyTeamName } from '$lib/ranking';
import { bulkChallengesJsonSchema, bulkTeamsJsonSchema } from '$lib/validation';
import type { Actions, PageServerLoad } from './$types';

function extractIssueKey(desc: string, order: number, explicit?: string): string {
	if (explicit?.trim()) return explicit.trim();
	const m = /Include the issue key\s+([a-zA-Z0-9][a-zA-Z0-9_.-]*)/i.exec(desc);
	return m ? m[1] : `issue-${order}`;
}

export const load: PageServerLoad = async ({ locals, setHeaders }) => {
	requireAdminPage(locals, '/admin');
	setHeaders({ 'Cache-Control': 'no-store' });
	if (!locals.db) {
		return { dbConfigured: false, settings: null, preview: [], snapshots: [] };
	}
	const [settings, preview, snapshots] = await Promise.all([
		getLeaderboardSettings(locals.db),
		computeApprovedStandings(locals.db),
		listSnapshotHistory(locals.db)
	]);
	return { dbConfigured: true, settings, preview, snapshots };
};

export const actions: Actions = {
	publish: async ({ locals }) => {
		const admin = requireAdminPage(locals, '/admin');
		if (!locals.db) return fail(503, { error: 'Database not configured.' });
		const snap = await publishLeaderboardSnapshot(locals.db, admin.label);
		return { success: `Published Snapshot v${snap.version} (${snap.rankingsSnapshot.length} teams). Leaderboard is now VISIBLE.` };
	},
	hide: async ({ locals }) => {
		const admin = requireAdminPage(locals, '/admin');
		if (!locals.db) return fail(503, { error: 'Database not configured.' });
		await hideLeaderboard(locals.db, admin.label);
		return { success: 'Leaderboard is now HIDDEN from the public.' };
	},
	importTeams: async ({ request, locals }) => {
		requireAdminPage(locals, '/admin');
		if (!locals.db) return fail(503, { error: 'Database not configured.' });
		const raw = String((await request.formData()).get('teamsJson') ?? '');
		let parsedJson: unknown;
		try {
			parsedJson = JSON.parse(raw);
		} catch {
			return fail(400, { error: 'Invalid JSON syntax for teams.' });
		}
		const parsed = bulkTeamsJsonSchema.safeParse(parsedJson);
		if (!parsed.success) return fail(400, { error: parsed.error.issues[0]?.message ?? 'Invalid teams schema.' });
		for (const t of parsed.data) {
			await locals.db.query(
				`INSERT INTO jp_teams (name, slug, leader_name, updated_at)
				 VALUES ($1, $2, $3, now())
				 ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, leader_name = EXCLUDED.leader_name, updated_at = now()`,
				[t.name, slugifyTeamName(t.name), t.leaderName]
			);
		}
		return { success: `Imported ${parsed.data.length} teams.` };
	},
	importChallenges: async ({ request, locals }) => {
		requireAdminPage(locals, '/admin');
		if (!locals.db) return fail(503, { error: 'Database not configured.' });
		const raw = String((await request.formData()).get('challengesJson') ?? '');
		let parsedJson: unknown;
		try {
			parsedJson = JSON.parse(raw);
		} catch {
			return fail(400, { error: 'Invalid JSON syntax for challenges.' });
		}
		const parsed = bulkChallengesJsonSchema.safeParse(parsedJson);
		if (!parsed.success) return fail(400, { error: parsed.error.issues[0]?.message ?? 'Invalid challenges schema.' });
		for (const ch of parsed.data) {
			const issueKey = extractIssueKey(ch.description, ch.order, ch.issueKey);
			await locals.db.query(
				`INSERT INTO jp_challenges (order_index, issue_key, title, repo_url, description, max_points, updated_at)
				 VALUES ($1, $2, $3, $4, $5, $6, now())
				 ON CONFLICT (order_index) DO UPDATE SET
				   issue_key = EXCLUDED.issue_key,
				   title = EXCLUDED.title,
				   repo_url = EXCLUDED.repo_url,
				   description = EXCLUDED.description,
				   max_points = EXCLUDED.max_points,
				   updated_at = now()`,
				[ch.order, issueKey, ch.title, ch.repositoryUrl ?? null, ch.description, ch.maxPoints]
			);
		}
		return { success: `Imported ${parsed.data.length} challenges.` };
	}
};

