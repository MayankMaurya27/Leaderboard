import { fail } from '@sveltejs/kit';
import { requireJudgePage } from '$lib/server/auth';
import { evaluatePrAndStoreProvisional } from '$lib/server/evaluator';
import { getPrLeaderboardStats, syncAllMonitoredRepos } from '$lib/server/pr-sync';
import { slugifyTeamName } from '$lib/ranking';
import {
	aiJudgeRequestSchema,
	manualEvaluationSchema,
	parseGitHubPrUrl,
	reviewDecisionSchema,
	teamInputSchema
} from '$lib/validation';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, setHeaders }) => {
	requireJudgePage(locals, '/judge');
	setHeaders({ 'Cache-Control': 'no-store' });
	if (!locals.db) {
		return { dbConfigured: false, teams: [], challenges: [], evaluations: [], pulledPrs: [], prStats: { totalPrs: 0, perRepo: [], rankings: [] } };
	}

	const [teamsRes, challengesRes, evalsRes, pulledRes, prStats] = await Promise.all([
		locals.db.query<{ id: string; name: string; leader_name: string }>(
			`SELECT id::text, name, leader_name FROM jp_teams WHERE is_active = true ORDER BY lower(name) ASC`
		),
		locals.db.query<{ id: string; order_index: number; issue_key: string; title: string; repo_url: string | null }>(
			`SELECT id::text, order_index, issue_key, title, repo_url FROM jp_challenges ORDER BY order_index ASC`
		),
		locals.db.query<{
			id: string;
			team_name: string;
			leader_name: string;
			issue_key: string;
			challenge_title: string;
			pr_url: string | null;
			head_sha: string | null;
			source: string;
			status: 'provisional' | 'approved' | 'rejected';
			correctness_score: string;
			edge_cases_score: string;
			code_quality_score: string;
			total_score: string;
			max_score: string;
			summary: string;
			rationale: string;
			reviewed_by: string | null;
			created_at: Date;
		}>(`
			SELECT
				e.id::text,
				t.name AS team_name,
				t.leader_name,
				e.issue_key,
				e.challenge_title,
				e.pr_url,
				e.head_sha,
				e.source,
				e.status,
				e.correctness_score::text,
				e.edge_cases_score::text,
				e.code_quality_score::text,
				e.total_score::text,
				e.max_score::text,
				e.summary,
				e.rationale,
				e.reviewed_by,
				e.created_at
			FROM jp_evaluations e
			INNER JOIN jp_teams t ON t.id = e.team_id
			ORDER BY
				CASE e.status WHEN 'provisional' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END,
				e.created_at DESC
			LIMIT 200
		`),
		locals.db.query<{
			id: string;
			repo_full_name: string;
			pr_number: number;
			pr_url: string;
			title: string;
			author_login: string;
			state: string;
			team_id: string | null;
			detected_team_name: string;
			team_match_source: string;
			head_repo_description: string;
			issue_key: string | null;
		}>(`
			SELECT
				id::text, repo_full_name, pr_number, pr_url, title, author_login, state,
				team_id::text, detected_team_name, team_match_source, head_repo_description, issue_key
			FROM jp_pull_requests
			ORDER BY created_at_gh DESC NULLS LAST, synced_at DESC
			LIMIT 250
		`),
		getPrLeaderboardStats(locals.db)
	]);

	return {
		dbConfigured: true,
		teams: teamsRes.rows.map((r) => ({ id: r.id, name: r.name, leaderName: r.leader_name })),
		challenges: challengesRes.rows.map((r) => ({
			id: r.id,
			orderIndex: r.order_index,
			issueKey: r.issue_key,
			title: r.title,
			repoUrl: r.repo_url
		})),
		evaluations: evalsRes.rows.map((r) => ({
			id: r.id,
			teamName: r.team_name,
			leaderName: r.leader_name,
			issueKey: r.issue_key,
			challengeTitle: r.challenge_title,
			prUrl: r.pr_url,
			headSha: r.head_sha,
			source: r.source,
			status: r.status,
			correctnessScore: Number(r.correctness_score),
			edgeCasesScore: Number(r.edge_cases_score),
			codeQualityScore: Number(r.code_quality_score),
			totalScore: Number(r.total_score),
			maxScore: Number(r.max_score),
			summary: r.summary,
			rationale: r.rationale,
			reviewedBy: r.reviewed_by,
			createdAt: r.created_at.toISOString()
		})),
		pulledPrs: pulledRes.rows.map((r) => ({
			id: r.id,
			repoFullName: r.repo_full_name,
			prNumber: r.pr_number,
			prUrl: r.pr_url,
			title: r.title,
			authorLogin: r.author_login,
			state: r.state,
			teamId: r.team_id,
			detectedTeamName: r.detected_team_name,
			teamMatchSource: r.team_match_source,
			headRepoDescription: r.head_repo_description,
			issueKey: r.issue_key
		})),
		prStats
	};
};

export const actions: Actions = {
	syncRepos: async ({ locals }) => {
		requireJudgePage(locals, '/judge');
		if (!locals.db) return fail(503, { error: 'Database not configured.' });
		const res = await syncAllMonitoredRepos(locals.db);
		const errs = res.perRepo.filter((r) => r.error).map((r) => `${r.repo}: ${r.error}`);
		return {
			success: `Synced ${res.totalFetched} PR(s) across ${res.reposScanned} repos.${errs.length ? ` Warnings: ${errs.join('; ')}` : ''}`
		};
	},

	assignPrTeam: async ({ request, locals }) => {
		requireJudgePage(locals, '/judge');
		if (!locals.db) return fail(503, { error: 'Database not configured.' });
		const fd = await request.formData();
		const prId = String(fd.get('prId') ?? '');
		const teamId = String(fd.get('teamId') ?? '');
		if (!prId || !teamId) return fail(400, { error: 'Select a valid PR and team.' });
		const teamRes = await locals.db.query<{ id: string; name: string }>(
			`SELECT id::text, name FROM jp_teams WHERE id = $1 LIMIT 1`,
			[teamId]
		);
		const team = teamRes.rows[0];
		if (!team) return fail(404, { error: 'Team not found.' });
		await locals.db.query(
			`UPDATE jp_pull_requests
			 SET team_id = $1, detected_team_name = $2, team_match_source = 'manual'
			 WHERE id = $3`,
			[team.id, team.name, prId]
		);
		return { success: `Assigned PR to team "${team.name}".` };
	},

	addTeam: async ({ request, locals }) => {
		requireJudgePage(locals, '/judge');
		if (!locals.db) return fail(503, { error: 'Database not configured.' });
		const fd = await request.formData();
		const parsed = teamInputSchema.safeParse({
			name: fd.get('name'),
			leaderName: fd.get('leaderName')
		});
		if (!parsed.success) return fail(400, { error: parsed.error.issues[0]?.message ?? 'Invalid team.' });
		const slug = slugifyTeamName(parsed.data.name);
		await locals.db.query(
			`INSERT INTO jp_teams (name, slug, leader_name, updated_at)
			 VALUES ($1, $2, $3, now())
			 ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, leader_name = EXCLUDED.leader_name, updated_at = now()`,
			[parsed.data.name, slug, parsed.data.leaderName]
		);
		return { success: `Team "${parsed.data.name}" saved.` };
	},

	manualScore: async ({ request, locals }) => {
		const user = requireJudgePage(locals, '/judge');
		if (!locals.db) return fail(503, { error: 'Database not configured.' });
		const fd = await request.formData();
		const parsed = manualEvaluationSchema.safeParse({
			teamId: fd.get('teamId'),
			challengeId: fd.get('challengeId') || '',
			issueKey: fd.get('issueKey') || 'general',
			challengeTitle: fd.get('challengeTitle') || '',
			prUrl: fd.get('prUrl') || '',
			headSha: fd.get('headSha') || '',
			correctnessScore: fd.get('correctnessScore') ?? 0,
			edgeCasesScore: fd.get('edgeCasesScore') ?? 0,
			codeQualityScore: fd.get('codeQualityScore') ?? 0,
			maxScore: fd.get('maxScore') ?? 100,
			summary: fd.get('summary') || '',
			rationale: fd.get('rationale') || '',
			status: fd.get('status') || 'approved'
		});
		if (!parsed.success) return fail(400, { error: parsed.error.issues[0]?.message ?? 'Invalid score entry.' });
		const d = parsed.data;
		const total = Number((d.correctnessScore + d.edgeCasesScore + d.codeQualityScore).toFixed(2));
		const prUrl = d.prUrl ? parseGitHubPrUrl(d.prUrl)?.canonicalUrl ?? d.prUrl : null;

		await locals.db.query(
			`INSERT INTO jp_evaluations (
				team_id, challenge_id, issue_key, challenge_title, pr_url, head_sha,
				source, status, correctness_score, edge_cases_score, code_quality_score,
				total_score, max_score, summary, rationale, reviewed_by, reviewed_at
			) VALUES (
				$1, $2, $3, $4, $5, $6,
				'manual', $7, $8, $9, $10,
				$11, $12, $13, $14, $15, $16
			)`,
			[
				d.teamId,
				d.challengeId || null,
				d.issueKey,
				d.challengeTitle,
				prUrl,
				d.headSha || null,
				d.status,
				d.correctnessScore,
				d.edgeCasesScore,
				d.codeQualityScore,
				total,
				d.maxScore,
				d.summary,
				d.rationale,
				d.status === 'provisional' ? null : user.label,
				d.status === 'provisional' ? null : new Date()
			]
		);
		return { success: `Recorded ${total.toFixed(2)}/${d.maxScore.toFixed(2)} (${d.status}).` };
	},

	aiJudge: async ({ request, locals }) => {
		requireJudgePage(locals, '/judge');
		if (!locals.db) return fail(503, { error: 'Database not configured.' });
		const fd = await request.formData();
		const parsed = aiJudgeRequestSchema.safeParse({
			teamId: fd.get('teamId') || '',
			teamName: fd.get('teamName') || undefined,
			leaderName: fd.get('leaderName') || undefined,
			prUrl: fd.get('prUrl'),
			issueKey: fd.get('issueKey') || '',
			challengeId: fd.get('challengeId') || ''
		});
		if (!parsed.success) return fail(400, { error: parsed.error.issues[0]?.message ?? 'Invalid AI judge input.' });
		try {
			const res = await evaluatePrAndStoreProvisional(locals.db, {
				...parsed.data,
				teamId: parsed.data.teamId || undefined,
				challengeId: parsed.data.challengeId || undefined,
				issueKey: parsed.data.issueKey || undefined,
				source: 'ai_gemini'
			});
			return {
				success: res.deduplicated
					? `Already evaluated: ${res.teamName} (${res.issueKey}) — ${res.totalScore.toFixed(2)} (${res.status}).`
					: `AI provisional score saved for ${res.teamName} (${res.issueKey}): ${res.totalScore.toFixed(2)}/100. Review and approve below.`
			};
		} catch (err) {
			return fail(502, { error: err instanceof Error ? err.message : 'AI evaluation failed.' });
		}
	},

	review: async ({ request, locals }) => {
		const user = requireJudgePage(locals, '/judge');
		if (!locals.db) return fail(503, { error: 'Database not configured.' });
		const fd = await request.formData();
		const parsed = reviewDecisionSchema.safeParse({
			evaluationId: fd.get('evaluationId'),
			action: fd.get('action'),
			correctnessScore: fd.get('correctnessScore') ?? undefined,
			edgeCasesScore: fd.get('edgeCasesScore') ?? undefined,
			codeQualityScore: fd.get('codeQualityScore') ?? undefined,
			maxScore: fd.get('maxScore') ?? undefined,
			rationale: fd.get('rationale') ?? undefined
		});
		if (!parsed.success) return fail(400, { error: parsed.error.issues[0]?.message ?? 'Invalid review action.' });
		const d = parsed.data;

		if (d.action === 'approve' || d.action === 'reject') {
			const status = d.action === 'approve' ? 'approved' : 'rejected';
			await locals.db.query(
				`UPDATE jp_evaluations SET status = $1, reviewed_by = $2, reviewed_at = now(), updated_at = now() WHERE id = $3`,
				[status, user.label, d.evaluationId]
			);
			return { success: `Evaluation marked ${status}.` };
		}

		const c = d.correctnessScore ?? 0;
		const e = d.edgeCasesScore ?? 0;
		const q = d.codeQualityScore ?? 0;
		const max = d.maxScore ?? 100;
		const total = Number((c + e + q).toFixed(2));
		if (total > max + 0.001) {
			return fail(400, { error: 'Adjusted rubric sum exceeds max score.' });
		}
		await locals.db.query(
			`UPDATE jp_evaluations
			 SET correctness_score = $1, edge_cases_score = $2, code_quality_score = $3,
			     total_score = $4, max_score = $5,
			     rationale = COALESCE(NULLIF($6, ''), rationale),
			     status = 'approved', reviewed_by = $7, reviewed_at = now(), updated_at = now()
			 WHERE id = $8`,
			[c, e, q, total, max, d.rationale ?? '', user.label, d.evaluationId]
		);
		return { success: `Evaluation adjusted to ${total.toFixed(2)}/${max.toFixed(2)} and approved.` };
	}
};

