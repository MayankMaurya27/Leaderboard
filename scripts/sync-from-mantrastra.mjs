/**
 * Read-only sync from MANTRASTRA production/staging DB into the separate Vercel judge DB (`jp_*`).
 *
 * Strictly READ-ONLY against MANTRASTRA_READONLY_DATABASE_URL (never writes to source tables).
 * Copies ONLY: team name, slug, leader full name, challenge metadata, and optional submitted PR rows.
 * Never copies passwords, emails, phone numbers, session tokens, or private secrets.
 */
import pg from 'pg';

const sourceUrl = process.env.MANTRASTRA_READONLY_DATABASE_URL;
const targetUrl = process.env.DATABASE_URL;

if (!sourceUrl || !targetUrl) {
	console.error('Set both MANTRASTRA_READONLY_DATABASE_URL and DATABASE_URL.');
	process.exit(1);
}

function extractIssueKey(description, orderIndex) {
	const m = /Include the issue key\s+([a-zA-Z0-9][a-zA-Z0-9_.-]*)/i.exec(description ?? '');
	return m ? m[1] : `issue-${orderIndex}`;
}

const src = new pg.Client({ connectionString: sourceUrl });
const dst = new pg.Client({ connectionString: targetUrl });

await src.connect();
await dst.connect();

try {
	const teamsRes = await src.query(`
		SELECT
			t.id::text AS source_team_id,
			t.name,
			t.slug,
			COALESCE(u.full_name, '') AS leader_name
		FROM public.teams t
		LEFT JOIN public.team_members tm ON tm.team_id = t.id AND tm.is_captain = true
		LEFT JOIN public.users u ON u.id = tm.user_id
		ORDER BY lower(t.name) ASC
	`);

	const chRes = await src.query(`
		SELECT order_index, title, description, repo_url
		FROM public.challenges
		ORDER BY order_index ASC
	`);

	await dst.query('BEGIN');

	for (const t of teamsRes.rows) {
		await dst.query(
			`INSERT INTO jp_teams (name, slug, leader_name, source_team_id, updated_at)
			 VALUES ($1, $2, $3, $4, now())
			 ON CONFLICT (slug) DO UPDATE SET
			   name = EXCLUDED.name,
			   leader_name = EXCLUDED.leader_name,
			   source_team_id = COALESCE(EXCLUDED.source_team_id, jp_teams.source_team_id),
			   updated_at = now()`,
			[t.name, t.slug, t.leader_name, t.source_team_id]
		);
	}

	for (const ch of chRes.rows) {
		const issueKey = extractIssueKey(ch.description, ch.order_index);
		await dst.query(
			`INSERT INTO jp_challenges (order_index, issue_key, title, repo_url, description, max_points, updated_at)
			 VALUES ($1, $2, $3, $4, $5, 100.00, now())
			 ON CONFLICT (order_index) DO UPDATE SET
			   issue_key = EXCLUDED.issue_key,
			   title = EXCLUDED.title,
			   repo_url = EXCLUDED.repo_url,
			   description = EXCLUDED.description,
			   updated_at = now()`,
			[ch.order_index, issueKey, ch.title, ch.repo_url, ch.description]
		);
	}

	await dst.query('COMMIT');
	console.log(`Synced ${teamsRes.rows.length} teams (with leader names) and ${chRes.rows.length} challenges into jp_* tables.`);
} catch (err) {
	await dst.query('ROLLBACK').catch(() => {});
	console.error('Sync failed:', err.message);
	process.exitCode = 1;
} finally {
	await src.end();
	await dst.end();
}

