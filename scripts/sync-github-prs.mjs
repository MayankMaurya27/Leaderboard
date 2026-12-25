/**
 * CLI sync script: fetches PRs across all monitored GitHub repos into `jp_pull_requests`
 * and categorizes each PR into its team from description / fork description / known teams.
 */
import pg from 'pg';

const dbUrl = process.env.DATABASE_URL;
if (!dbUrl) {
	console.error('Missing DATABASE_URL.');
	process.exit(1);
}

const repos = (
	process.env.GITHUB_MONITORED_REPOS?.trim() ||
	'Mantrastra/RWOC,Mantrastra/ERP,mantrastra-567/shoppulse-ecommerce,mantrastra-567/skillforge-lms,mantrastra-567/staynest-booking,mantrastra-567/medislot-clinic,mantrastra-567/hireflow-jobs'
)
	.split(',')
	.map((s) => s.trim())
	.filter(Boolean);

const token = process.env.GITHUB_TOKEN?.trim();
const headers = {
	Accept: 'application/vnd.github+json',
	'User-Agent': 'mantrastra-judge-leaderboard',
	...(token ? { Authorization: `Bearer ${token}` } : {})
};

function slugify(name) {
	return name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'team';
}

function extractIssueKey(text) {
	const m1 = /\bissue[-_ ]?(\d{1,3})\b/i.exec(text);
	if (m1) return `issue-${Number(m1[1])}`;
	const m2 = /\b([FBDARC]0[1-6])\b/.exec(text);
	if (m2) return m2[1].toUpperCase();
	return null;
}

function categorize(pr, knownTeams) {
	const title = String(pr.title ?? '');
	const body = String(pr.body ?? '');
	const forkDesc = String(pr.head?.repo?.description ?? '').trim();
	const combined = `${title}\n${body}`;

	const lbl = /^\s*(?:[-*#]+\s*)?(?:team(?:\s+name)?)\s*[:\-–]\s*([^\r\n#*`]{2,80})/im.exec(combined);
	if (lbl) {
		const cand = lbl[1].trim().replace(/[.!]+$/, '').trim();
		const known = knownTeams.find((t) => t.name.toLowerCase() === cand.toLowerCase() || t.slug === slugify(cand));
		return { teamId: known?.id ?? null, teamName: known?.name ?? cand, source: known ? 'body_label_matched' : 'body_label' };
	}

	const haystack = `${forkDesc}\n${title}\n${body}`.toLowerCase();
	for (const team of [...knownTeams].sort((a, b) => b.name.length - a.name.length)) {
		if (team.name.length < 3) continue;
		const re = new RegExp(`(?:^|[^a-z0-9])${team.name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|[^a-z0-9])`, 'i');
		if (re.test(haystack)) {
			return { teamId: team.id, teamName: team.name, source: 'known_team_match' };
		}
	}

	if (forkDesc.length >= 2 && forkDesc.length <= 45 && !/full-stack|round 2|debugging challenges|platform with/i.test(forkDesc)) {
		const known = knownTeams.find((t) => t.name.toLowerCase() === forkDesc.toLowerCase() || t.slug === slugify(forkDesc));
		return { teamId: known?.id ?? null, teamName: known?.name ?? forkDesc, source: known ? 'fork_desc_matched' : 'fork_description' };
	}

	return { teamId: null, teamName: `@${pr.user?.login ?? 'unknown'}`, source: 'author_fallback' };
}

const client = new pg.Client({ connectionString: dbUrl });
await client.connect();
try {
	const knownTeams = (await client.query(`SELECT id::text, name, slug FROM jp_teams`)).rows;
	let total = 0;
	for (const repo of repos) {
		const res = await fetch(`https://api.github.com/repos/${repo}/pulls?state=all&per_page=100`, { headers });
		if (!res.ok) {
			console.log(`${repo}: HTTP ${res.status}`);
			continue;
		}
		const items = await res.json();
		console.log(`${repo}: ${items.length} PR(s)`);
		for (const pr of items) {
			const cat = categorize(pr, knownTeams);
			let teamId = cat.teamId;
			if (!teamId && cat.source !== 'author_fallback') {
				const ins = await client.query(
					`INSERT INTO jp_teams (name, slug, leader_name) VALUES ($1, $2, '')
					 ON CONFLICT (slug) DO UPDATE SET updated_at = jp_teams.updated_at
					 RETURNING id::text, name, slug`,
					[cat.teamName, slugify(cat.teamName)]
				);
				teamId = ins.rows[0].id;
				if (!knownTeams.some((t) => t.id === teamId)) knownTeams.push(ins.rows[0]);
			}
			await client.query(
				`INSERT INTO jp_pull_requests (
					repo_full_name, pr_number, pr_url, title, body, author_login,
					head_sha, head_ref, head_repo_full_name, head_repo_description,
					state, merged, team_id, detected_team_name, team_match_source, issue_key, created_at_gh, synced_at
				) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,now())
				ON CONFLICT (pr_url) DO UPDATE SET
					title = EXCLUDED.title, body = EXCLUDED.body, head_sha = EXCLUDED.head_sha,
					state = EXCLUDED.state, merged = EXCLUDED.merged, synced_at = now()`,
				[
					repo.toLowerCase(), pr.number, pr.html_url, pr.title ?? '', (pr.body ?? '').slice(0, 8000),
					pr.user?.login ?? '', pr.head?.sha ?? null, pr.head?.ref ?? null,
					pr.head?.repo?.full_name ?? null, pr.head?.repo?.description ?? '',
					pr.state ?? 'open', Boolean(pr.merged_at), teamId, cat.teamName, cat.source,
					extractIssueKey(`${pr.title ?? ''}\n${pr.body ?? ''}`),
					pr.created_at ? new Date(pr.created_at) : null
				]
			);
			total++;
		}
	}
	console.log(`Synced ${total} total PR(s) across ${repos.length} repositories.`);
} finally {
	await client.end();
}
