import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import { computeCompetitionRankings, type RankingEntry } from '../ranking';

export type LeaderboardSettings = {
	title: string;
	isVisible: boolean;
	showLeaderName: boolean;
	lastPublishedAt: string | null;
	lastPublishedBy: string | null;
	lastHiddenAt: string | null;
	lastHiddenBy: string | null;
};

export type LeaderboardSnapshot = {
	id: string;
	version: number;
	rankingsSnapshot: RankingEntry[];
	checksumSha256: string;
	publishedBy: string;
	publishedAt: string;
};

export async function getLeaderboardSettings(db: Pool): Promise<LeaderboardSettings> {
	const res = await db.query<{
		title: string;
		is_visible: boolean;
		show_leader_name: boolean;
		last_published_at: Date | null;
		last_published_by: string | null;
		last_hidden_at: Date | null;
		last_hidden_by: string | null;
	}>(`SELECT title, is_visible, show_leader_name, last_published_at, last_published_by, last_hidden_at, last_hidden_by FROM jp_leaderboard_settings WHERE id = 1`);
	const row = res.rows[0];
	return {
		title: row?.title ?? process.env.PUBLIC_EVENT_NAME ?? 'Mantrastra Round 2',
		isVisible: Boolean(row?.is_visible),
		showLeaderName: row ? Boolean(row.show_leader_name) : true,
		lastPublishedAt: row?.last_published_at?.toISOString() ?? null,
		lastPublishedBy: row?.last_published_by ?? null,
		lastHiddenAt: row?.last_hidden_at?.toISOString() ?? null,
		lastHiddenBy: row?.last_hidden_by ?? null
	};
}

/**
 * Computes live approved standings strictly from `status = 'approved'` evaluations.
 * Provisional and rejected evaluations are NEVER included.
 */
export async function computeApprovedStandings(db: Pool): Promise<RankingEntry[]> {
	const res = await db.query<{
		team_id: string;
		team_name: string;
		leader_name: string;
		total_score: string;
		eval_count: number;
	}>(`
		SELECT
			t.id::text AS team_id,
			t.name AS team_name,
			t.leader_name,
			COALESCE(SUM(e.total_score), 0)::text AS total_score,
			COUNT(e.id)::int AS eval_count
		FROM jp_teams t
		LEFT JOIN jp_evaluations e ON e.team_id = t.id AND e.status = 'approved'
		WHERE t.is_active = true
		GROUP BY t.id, t.name, t.leader_name
		HAVING COUNT(e.id) > 0
	`);

	return computeCompetitionRankings(
		res.rows.map((r) => ({
			teamId: r.team_id,
			teamName: r.team_name,
			leaderName: r.leader_name,
			finalScore: Number(r.total_score),
			evaluationCount: r.eval_count
		}))
	);
}

export async function getCurrentPublishedSnapshot(db: Pool): Promise<LeaderboardSnapshot | null> {
	const res = await db.query<{
		id: string;
		version: number;
		rankings_snapshot: RankingEntry[];
		checksum_sha256: string;
		published_by: string;
		published_at: Date;
	}>(`
		SELECT id::text, version, rankings_snapshot, checksum_sha256, published_by, published_at
		FROM jp_leaderboard_snapshots
		WHERE is_current = true
		LIMIT 1
	`);
	const row = res.rows[0];
	if (!row) return null;
	return {
		id: row.id,
		version: row.version,
		rankingsSnapshot: row.rankings_snapshot,
		checksumSha256: row.checksum_sha256,
		publishedBy: row.published_by,
		publishedAt: row.published_at.toISOString()
	};
}

export async function listSnapshotHistory(db: Pool) {
	const res = await db.query<{
		id: string;
		version: number;
		is_current: boolean;
		checksum_sha256: string;
		published_by: string;
		published_at: Date;
		team_count: number;
	}>(`
		SELECT
			id::text,
			version,
			is_current,
			checksum_sha256,
			published_by,
			published_at,
			jsonb_array_length(rankings_snapshot)::int AS team_count
		FROM jp_leaderboard_snapshots
		ORDER BY version DESC
		LIMIT 20
	`);
	return res.rows.map((r) => ({
		id: r.id,
		version: r.version,
		isCurrent: r.is_current,
		checksumSha256: r.checksum_sha256,
		publishedBy: r.published_by,
		publishedAt: r.published_at.toISOString(),
		teamCount: r.team_count
	}));
}

export async function publishLeaderboardSnapshot(db: Pool, actorLabel: string): Promise<LeaderboardSnapshot> {
	const client = await db.connect();
	try {
		await client.query('BEGIN');
		// Serialize concurrent publications with a transaction-level advisory lock.
		await client.query('SELECT pg_advisory_xact_lock(727042)');

		const standingsRes = await client.query<{
			team_id: string;
			team_name: string;
			leader_name: string;
			total_score: string;
			eval_count: number;
		}>(`
			SELECT
				t.id::text AS team_id,
				t.name AS team_name,
				t.leader_name,
				COALESCE(SUM(e.total_score), 0)::text AS total_score,
				COUNT(e.id)::int AS eval_count
			FROM jp_teams t
			LEFT JOIN jp_evaluations e ON e.team_id = t.id AND e.status = 'approved'
			WHERE t.is_active = true
			GROUP BY t.id, t.name, t.leader_name
			HAVING COUNT(e.id) > 0
		`);

		const rankings = computeCompetitionRankings(
			standingsRes.rows.map((r) => ({
				teamId: r.team_id,
				teamName: r.team_name,
				leaderName: r.leader_name,
				finalScore: Number(r.total_score),
				evaluationCount: r.eval_count
			}))
		);

		const verRes = await client.query<{ next_ver: number }>(
			`SELECT COALESCE(MAX(version), 0)::int + 1 AS next_ver FROM jp_leaderboard_snapshots`
		);
		const version = verRes.rows[0].next_ver;
		const checksum = createHash('sha256').update(JSON.stringify(rankings)).digest('hex');

		await client.query(`UPDATE jp_leaderboard_snapshots SET is_current = false WHERE is_current = true`);

		const insRes = await client.query<{ id: string; published_at: Date }>(
			`INSERT INTO jp_leaderboard_snapshots (version, is_current, rankings_snapshot, checksum_sha256, published_by)
			 VALUES ($1, true, $2::jsonb, $3, $4)
			 RETURNING id::text, published_at`,
			[version, JSON.stringify(rankings), checksum, actorLabel]
		);

		await client.query(
			`UPDATE jp_leaderboard_settings
			 SET is_visible = true, last_published_at = now(), last_published_by = $1, updated_at = now()
			 WHERE id = 1`,
			[actorLabel]
		);

		await client.query('COMMIT');
		return {
			id: insRes.rows[0].id,
			version,
			rankingsSnapshot: rankings,
			checksumSha256: checksum,
			publishedBy: actorLabel,
			publishedAt: insRes.rows[0].published_at.toISOString()
		};
	} catch (err) {
		await client.query('ROLLBACK').catch(() => {});
		throw err;
	} finally {
		client.release();
	}
}

export async function hideLeaderboard(db: Pool, actorLabel: string): Promise<void> {
	await db.query(
		`UPDATE jp_leaderboard_settings
		 SET is_visible = false, last_hidden_at = now(), last_hidden_by = $1, updated_at = now()
		 WHERE id = 1`,
		[actorLabel]
	);
}

