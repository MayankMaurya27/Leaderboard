import type { Pool } from 'pg';
import { slugifyTeamName } from '../ranking';
import { evaluatePrWithGemini } from './gemini';
import { fetchGitHubPrWithDiff } from './github';

export type AutoEvaluateResult = {
	evaluationId: string;
	deduplicated: boolean;
	teamName: string;
	leaderName: string;
	issueKey: string;
	totalScore: number;
	status: 'provisional' | 'approved' | 'rejected';
};

function detectIssueKey(text: string): string | null {
	const patterns = [
		/\bissue[-_ ]?(\d{1,3})\b/i,
		/\b([FBDARC]0[1-6])\b/
	];
	for (const re of patterns) {
		const m = re.exec(text);
		if (m) {
			return re === patterns[0] ? `issue-${Number(m[1])}` : m[1].toUpperCase();
		}
	}
	return null;
}

export async function evaluatePrAndStoreProvisional(
	db: Pool,
	input: {
		prUrl: string;
		teamId?: string;
		teamName?: string;
		leaderName?: string;
		challengeId?: string;
		issueKey?: string;
		source: 'ai_gemini' | 'webhook_ai';
		idempotencyKey?: string;
	}
): Promise<AutoEvaluateResult> {
	const pr = await fetchGitHubPrWithDiff(input.prUrl);

	// 1. Resolve team (explicit ID, name/create, or GitHub author fallback).
	let teamRow: { id: string; name: string; leader_name: string } | null = null;
	if (input.teamId) {
		const r = await db.query<{ id: string; name: string; leader_name: string }>(
			`SELECT id::text, name, leader_name FROM jp_teams WHERE id = $1 LIMIT 1`,
			[input.teamId]
		);
		teamRow = r.rows[0] ?? null;
	}
	if (!teamRow) {
		const fallbackName = input.teamName?.trim() || `GitHub: ${pr.authorLogin || 'unknown'}`;
		const slug = slugifyTeamName(fallbackName);
		const r = await db.query<{ id: string; name: string; leader_name: string }>(
			`INSERT INTO jp_teams (name, slug, leader_name)
			 VALUES ($1, $2, $3)
			 ON CONFLICT (slug) DO UPDATE SET
			   leader_name = CASE WHEN EXCLUDED.leader_name <> '' THEN EXCLUDED.leader_name ELSE jp_teams.leader_name END,
			   updated_at = now()
			 RETURNING id::text, name, leader_name`,
			[fallbackName, slug, input.leaderName?.trim() || pr.authorLogin || '']
		);
		teamRow = r.rows[0];
	}

	// 2. Match challenge / issue key from explicit input, PR title, or PR body.
	const detectedKey =
		input.issueKey?.trim() ||
		detectIssueKey(`${pr.title}\n${pr.body}`) ||
		'general';

	let challengeRow: { id: string; issue_key: string; title: string; description: string; max_points: string } | null = null;
	if (input.challengeId) {
		const r = await db.query<{ id: string; issue_key: string; title: string; description: string; max_points: string }>(
			`SELECT id::text, issue_key, title, description, max_points::text FROM jp_challenges WHERE id = $1 LIMIT 1`,
			[input.challengeId]
		);
		challengeRow = r.rows[0] ?? null;
	} else {
		const r = await db.query<{ id: string; issue_key: string; title: string; description: string; max_points: string }>(
			`SELECT id::text, issue_key, title, description, max_points::text
			 FROM jp_challenges
			 WHERE lower(issue_key) = lower($1)
			   AND ($2 = '' OR lower(rtrim(repo_url, '/')) = lower($2))
			 LIMIT 1`,
			[detectedKey, `https://github.com/${pr.repoFullName}`]
		);
		challengeRow = r.rows[0] ?? null;
	}

	const issueKey = challengeRow?.issue_key ?? detectedKey;
	const challengeTitle = challengeRow?.title ?? pr.title;
	const acceptanceCriteria = challengeRow?.description ?? pr.body;
	const maxScore = Number(challengeRow?.max_points ?? 100);

	// 3. Idempotency check BEFORE calling Gemini to save quota.
	const idemKey =
		input.idempotencyKey ?? `${input.source}:${teamRow.id}:${issueKey}:${pr.headSha || pr.canonicalUrl}`;

	const existing = await db.query<{
		id: string;
		total_score: string;
		status: 'provisional' | 'approved' | 'rejected';
	}>(
		`SELECT id::text, total_score::text, status FROM jp_evaluations WHERE idempotency_key = $1 LIMIT 1`,
		[idemKey]
	);
	if (existing.rows[0]) {
		return {
			evaluationId: existing.rows[0].id,
			deduplicated: true,
			teamName: teamRow.name,
			leaderName: teamRow.leader_name,
			issueKey,
			totalScore: Number(existing.rows[0].total_score),
			status: existing.rows[0].status
		};
	}

	// 4. Call Gemini (returns strictly PROVISIONAL score for mandatory judge approval).
	const ai = await evaluatePrWithGemini({
		issueKey,
		challengeTitle,
		acceptanceCriteria,
		prTitle: pr.title,
		prBody: pr.body,
		diffText: pr.diffText,
		maxScore
	});

	const ins = await db.query<{ id: string }>(
		`INSERT INTO jp_evaluations (
			team_id, challenge_id, issue_key, challenge_title, pr_url, head_sha,
			source, status, correctness_score, edge_cases_score, code_quality_score,
			total_score, max_score, summary, rationale, evidence_refs, idempotency_key
		) VALUES (
			$1, $2, $3, $4, $5, $6,
			$7, 'provisional', $8, $9, $10,
			$11, $12, $13, $14, $15::jsonb, $16
		)
		ON CONFLICT (idempotency_key) DO UPDATE SET updated_at = jp_evaluations.updated_at
		RETURNING id::text`,
		[
			teamRow.id,
			challengeRow?.id ?? null,
			issueKey,
			challengeTitle,
			pr.canonicalUrl,
			pr.headSha || null,
			input.source,
			ai.correctness_score,
			ai.edge_cases_score,
			ai.code_quality_score,
			ai.total_score,
			100,
			ai.summary,
			ai.rationale,
			JSON.stringify(ai.evidence_refs),
			idemKey
		]
	);

	return {
		evaluationId: ins.rows[0].id,
		deduplicated: false,
		teamName: teamRow.name,
		leaderName: teamRow.leader_name,
		issueKey,
		totalScore: ai.total_score,
		status: 'provisional'
	};
}

