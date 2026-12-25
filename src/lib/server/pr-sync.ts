import type { Pool } from 'pg';
import { slugifyTeamName } from '../ranking';

export const DEFAULT_MONITORED_REPOS = [
	'Mantrastra/RWOC',
	'Mantrastra/ERP',
	'mantrastra-567/shoppulse-ecommerce',
	'mantrastra-567/skillforge-lms',
	'mantrastra-567/staynest-booking',
	'mantrastra-567/medislot-clinic',
	'mantrastra-567/hireflow-jobs'
];

export function getMonitoredRepos(): string[] {
	const raw = process.env.GITHUB_MONITORED_REPOS?.trim();
	if (!raw) return DEFAULT_MONITORED_REPOS;
	return raw
		.split(',')
		.map((s) => s.trim())
		.filter((s) => /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(s));
}

export type TeamRow = { id: string; name: string; slug: string; leader_name: string };

export function extractIssueKeyFromPr(text: string): string | null {
	const m1 = /\bissue[-_ ]?(\d{1,3})\b/i.exec(text);
	if (m1) return `issue-${Number(m1[1])}`;
	const m2 = /\b([FBDARC]0[1-6])\b/.exec(text);
	if (m2) return m2[1].toUpperCase();
	return null;
}

/**
 * Categorizes a PR into a team using:
 *  1. Explicit "Team: <name>" / "Team Name: <name>" label inside PR body or title.
 *  2. Exact known team name match from `jp_teams` inside body, title, or fork repo description.
 *  3. Fork repository description when concise (e.g., "Stack Overflowers").
 *  4. Fallback to `@<author_login>`.
 */
export function categorizeTeamFromPr(input: {
	title: string;
	body: string;
	headRepoDescription: string;
	authorLogin: string;
	knownTeams: TeamRow[];
}): { teamId: string | null; teamName: string; source: string } {
	const combined = `${input.title}\n${input.body}`;

	// 1. Explicit "Team:" / "Team Name:" line in PR description or title
	const labelMatch = /^\s*(?:[-*#]+\s*)?(?:team(?:\s+name)?)\s*[:\-–]\s*([^\r\n#*`]{2,80})/im.exec(
		combined
	);
	if (labelMatch) {
		const candidate = labelMatch[1].trim().replace(/[.!]+$/, '').trim();
		const lower = candidate.toLowerCase();
		const known = input.knownTeams.find(
			(t) => t.name.toLowerCase() === lower || t.slug === slugifyTeamName(candidate)
		);
		return {
			teamId: known?.id ?? null,
			teamName: known?.name ?? candidate,
			source: known ? 'body_label_matched' : 'body_label'
		};
	}

	// 2. Exact known team match in PR description, title, or fork repo description
	// Sort longest first so "Team Apex" matches before shorter substrings.
	const sortedTeams = [...input.knownTeams].sort((a, b) => b.name.length - a.name.length);
	const haystack = `${input.headRepoDescription}\n${input.title}\n${input.body}`.toLowerCase();
	for (const team of sortedTeams) {
		const nameLower = team.name.trim().toLowerCase();
		if (nameLower.length < 3) continue;
		const escaped = nameLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
		const wordRe = new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i');
		if (wordRe.test(haystack)) {
			return { teamId: team.id, teamName: team.name, source: 'known_team_match' };
		}
	}

	// 3. Concise fork repository description (skip long default challenge repo descriptions)
	const forkDesc = input.headRepoDescription.trim();
	if (
		forkDesc.length >= 2 &&
		forkDesc.length <= 45 &&
		!/full-stack|round 2|debugging challenges|platform with/i.test(forkDesc)
	) {
		const known = input.knownTeams.find(
			(t) => t.name.toLowerCase() === forkDesc.toLowerCase() || t.slug === slugifyTeamName(forkDesc)
		);
		return {
			teamId: known?.id ?? null,
			teamName: known?.name ?? forkDesc,
			source: known ? 'fork_desc_matched' : 'fork_description'
		};
	}

	// 4. Fallback to GitHub username so PRs remain grouped per author until reassigned
	const author = input.authorLogin.trim() || 'unknown';
	return {
		teamId: null,
		teamName: `@${author}`,
		source: 'author_fallback'
	};
}

type GitHubPullItem = {
	number: number;
	title?: string;
	body?: string | null;
	html_url: string;
	state?: string;
	merged_at?: string | null;
	created_at?: string;
	user?: { login?: string } | null;
	head?: {
		sha?: string;
		ref?: string;
		repo?: { full_name?: string; description?: string | null } | null;
	} | null;
};

export async function upsertPulledPr(
	db: Pool,
	repoFullName: string,
	pr: GitHubPullItem,
	knownTeams: TeamRow[]
): Promise<{ teamName: string; teamMatchSource: string }> {
	const title = String(pr.title ?? '');
	const body = String(pr.body ?? '').slice(0, 8_000);
	const authorLogin = String(pr.user?.login ?? '');
	const headRepoDesc = String(pr.head?.repo?.description ?? '');

	const cat = categorizeTeamFromPr({
		title,
		body,
		headRepoDescription: headRepoDesc,
		authorLogin,
		knownTeams
	});

	let teamId = cat.teamId;
	if (!teamId && cat.source !== 'author_fallback') {
		const slug = slugifyTeamName(cat.teamName);
		const created = await db.query<TeamRow>(
			`INSERT INTO jp_teams (name, slug, leader_name)
			 VALUES ($1, $2, '')
			 ON CONFLICT (slug) DO UPDATE SET updated_at = jp_teams.updated_at
			 RETURNING id::text, name, slug, leader_name`,
			[cat.teamName, slug]
		);
		teamId = created.rows[0]?.id ?? null;
		if (created.rows[0] && !knownTeams.some((t) => t.id === created.rows[0].id)) {
			knownTeams.push(created.rows[0]);
		}
	}

	const issueKey = extractIssueKeyFromPr(`${title}\n${body}`);

	// Preserve manual team assignments if a judge already assigned team_match_source = 'manual'
	await db.query(
		`INSERT INTO jp_pull_requests (
			repo_full_name, pr_number, pr_url, title, body, author_login,
			head_sha, head_ref, head_repo_full_name, head_repo_description,
			state, merged, team_id, detected_team_name, team_match_source,
			issue_key, created_at_gh, synced_at
		) VALUES (
			$1, $2, $3, $4, $5, $6,
			$7, $8, $9, $10,
			$11, $12, $13, $14, $15,
			$16, $17, now()
		)
		ON CONFLICT (pr_url) DO UPDATE SET
			title = EXCLUDED.title,
			body = EXCLUDED.body,
			head_sha = EXCLUDED.head_sha,
			state = EXCLUDED.state,
			merged = EXCLUDED.merged,
			head_repo_description = EXCLUDED.head_repo_description,
			issue_key = COALESCE(EXCLUDED.issue_key, jp_pull_requests.issue_key),
			team_id = CASE WHEN jp_pull_requests.team_match_source = 'manual' THEN jp_pull_requests.team_id ELSE EXCLUDED.team_id END,
			detected_team_name = CASE WHEN jp_pull_requests.team_match_source = 'manual' THEN jp_pull_requests.detected_team_name ELSE EXCLUDED.detected_team_name END,
			team_match_source = CASE WHEN jp_pull_requests.team_match_source = 'manual' THEN 'manual' ELSE EXCLUDED.team_match_source END,
			synced_at = now()`,
		[
			repoFullName.toLowerCase(),
			pr.number,
			pr.html_url,
			title,
			body,
			authorLogin,
			pr.head?.sha ?? null,
			pr.head?.ref ?? null,
			pr.head?.repo?.full_name ?? null,
			headRepoDesc,
			pr.state ?? 'open',
			Boolean(pr.merged_at),
			teamId,
			cat.teamName,
			cat.source,
			issueKey,
			pr.created_at ? new Date(pr.created_at) : null
		]
	);

	return { teamName: cat.teamName, teamMatchSource: cat.source };
}

export async function syncAllMonitoredRepos(db: Pool, repos = getMonitoredRepos()) {
	const token = process.env.GITHUB_TOKEN?.trim();
	const headers: Record<string, string> = {
		Accept: 'application/vnd.github+json',
		'User-Agent': 'mantrastra-judge-leaderboard',
		...(token ? { Authorization: `Bearer ${token}` } : {})
	};

	const knownRes = await db.query<TeamRow>(
		`SELECT id::text, name, slug, leader_name FROM jp_teams ORDER BY lower(name) ASC`
	);
	const knownTeams = [...knownRes.rows];

	const perRepo: Array<{ repo: string; fetched: number; error?: string }> = [];
	let totalFetched = 0;

	for (const repo of repos) {
		try {
			let page = 1;
			let repoCount = 0;
			while (page <= 5) {
				const res = await fetch(
					`https://api.github.com/repos/${repo}/pulls?state=all&per_page=100&page=${page}`,
					{ headers, signal: AbortSignal.timeout(15_000) }
				);
				if (!res.ok) {
					perRepo.push({ repo, fetched: repoCount, error: `HTTP ${res.status}` });
					break;
				}
				const items = (await res.json()) as GitHubPullItem[];
				if (!Array.isArray(items) || items.length === 0) break;
				for (const pr of items) {
					await upsertPulledPr(db, repo, pr, knownTeams);
					repoCount++;
					totalFetched++;
				}
				if (items.length < 100) break;
				page++;
			}
			if (!perRepo.some((p) => p.repo === repo)) {
				perRepo.push({ repo, fetched: repoCount });
			}
		} catch (err) {
			perRepo.push({
				repo,
				fetched: 0,
				error: err instanceof Error ? err.message.slice(0, 120) : 'FETCH_ERROR'
			});
		}
	}

	return { totalFetched, reposScanned: repos.length, perRepo };
}

export type PrRepoCount = {
	repoFullName: string;
	prCount: number;
};

export type PrTeamLeaderboardEntry = {
	rank: number;
	teamName: string;
	leaderName: string;
	prCount: number;
	repos: string[];
	approvedScore: number;
	evaluationCount: number;
};

/**
 * Computes leaderboard ordered by NUMBER OF PRs per team (descending),
 * with pure competition ranking ("1224" / 1, 1, 3) on equal PR counts.
 */
export async function getPrLeaderboardStats(db: Pool): Promise<{
	totalPrs: number;
	perRepo: PrRepoCount[];
	rankings: PrTeamLeaderboardEntry[];
}> {
	const [repoRes, teamRes] = await Promise.all([
		db.query<{ repo_full_name: string; pr_count: number }>(`
			SELECT repo_full_name, COUNT(*)::int AS pr_count
			FROM jp_pull_requests
			GROUP BY repo_full_name
			ORDER BY COUNT(*) DESC, repo_full_name ASC
		`),
		db.query<{
			team_label: string;
			leader_name: string;
			pr_count: number;
			repos: string[];
			approved_score: string;
			eval_count: number;
		}>(`
			SELECT
				COALESCE(t.name, pr.detected_team_name, CONCAT('@', pr.author_login)) AS team_label,
				COALESCE(t.leader_name, '') AS leader_name,
				COUNT(DISTINCT pr.pr_url)::int AS pr_count,
				ARRAY_AGG(DISTINCT pr.repo_full_name ORDER BY pr.repo_full_name) AS repos,
				COALESCE(ev.approved_score, 0)::text AS approved_score,
				COALESCE(ev.eval_count, 0)::int AS eval_count
			FROM jp_pull_requests pr
			LEFT JOIN jp_teams t ON t.id = pr.team_id
			LEFT JOIN (
				SELECT team_id, SUM(total_score) AS approved_score, COUNT(*)::int AS eval_count
				FROM jp_evaluations
				WHERE status = 'approved'
				GROUP BY team_id
			) ev ON ev.team_id = pr.team_id
			GROUP BY
				COALESCE(t.name, pr.detected_team_name, CONCAT('@', pr.author_login)),
				COALESCE(t.leader_name, ''),
				ev.approved_score,
				ev.eval_count
			ORDER BY COUNT(DISTINCT pr.pr_url) DESC, COALESCE(ev.approved_score, 0) DESC, team_label ASC
		`)
	]);

	let currentRank = 0;
	let lastCount: number | null = null;
	const rankings: PrTeamLeaderboardEntry[] = teamRes.rows.map((row, idx) => {
		if (lastCount === null || row.pr_count !== lastCount) {
			currentRank = idx + 1;
			lastCount = row.pr_count;
		}
		return {
			rank: currentRank,
			teamName: row.team_label,
			leaderName: row.leader_name,
			prCount: row.pr_count,
			repos: row.repos ?? [],
			approvedScore: Number(Number(row.approved_score).toFixed(2)),
			evaluationCount: row.eval_count
		};
	});

	const perRepo = repoRes.rows.map((r) => ({ repoFullName: r.repo_full_name, prCount: r.pr_count }));
	const totalPrs = perRepo.reduce((sum, r) => sum + r.prCount, 0);
	return { totalPrs, perRepo, rankings };
}
