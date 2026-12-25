import { z } from 'zod';

export const GITHUB_PR_URL_RE = /^https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/pull\/([1-9][0-9]*)\/?$/;

export function parseGitHubPrUrl(raw: string): {
	owner: string;
	repo: string;
	prNumber: number;
	canonicalUrl: string;
	repoFullName: string;
} | null {
	const match = GITHUB_PR_URL_RE.exec(raw.trim());
	if (!match) return null;
	const owner = match[1].toLowerCase();
	const repo = match[2].toLowerCase();
	const prNumber = Number(match[3]);
	if (!Number.isSafeInteger(prNumber) || prNumber <= 0) return null;
	return {
		owner,
		repo,
		prNumber,
		canonicalUrl: `https://github.com/${owner}/${repo}/pull/${prNumber}`,
		repoFullName: `${owner}/${repo}`
	};
}

export const loginSchema = z.object({
	role: z.enum(['admin', 'judge']).default('judge'),
	password: z.string().min(1, 'Enter password.').max(256),
	label: z.string().trim().min(1, 'Enter your name / label.').max(80).default('Judge')
});

export const teamInputSchema = z.object({
	name: z.string().trim().min(1, 'Team name is required.').max(120),
	leaderName: z.string().trim().min(1, 'Leader name is required.').max(120)
});

export const manualEvaluationSchema = z
	.object({
		teamId: z.string().uuid('Select a valid team.'),
		challengeId: z.string().uuid().optional().or(z.literal('')),
		issueKey: z.string().trim().min(1).max(80).default('general'),
		challengeTitle: z.string().trim().max(240).default(''),
		prUrl: z
			.string()
			.trim()
			.optional()
			.or(z.literal(''))
			.refine((v) => !v || parseGitHubPrUrl(v) !== null, {
				message: 'PR URL must match https://github.com/<owner>/<repo>/pull/<number>'
			}),
		headSha: z
			.string()
			.trim()
			.max(64)
			.optional()
			.or(z.literal('')),
		correctnessScore: z.coerce.number().min(0).max(10000),
		edgeCasesScore: z.coerce.number().min(0).max(10000),
		codeQualityScore: z.coerce.number().min(0).max(10000),
		maxScore: z.coerce.number().positive().max(10000).default(100),
		summary: z.string().trim().max(2000).default(''),
		rationale: z.string().trim().max(8000).default(''),
		status: z.enum(['provisional', 'approved', 'rejected']).default('provisional')
	})
	.refine(
		(v) => v.correctnessScore + v.edgeCasesScore + v.codeQualityScore <= v.maxScore + 0.001,
		{ message: 'Sum of rubric scores cannot exceed max score.' }
	);

export const aiJudgeRequestSchema = z.object({
	teamId: z.string().uuid().optional().or(z.literal('')),
	teamName: z.string().trim().max(120).optional(),
	leaderName: z.string().trim().max(120).optional(),
	prUrl: z
		.string()
		.trim()
		.refine((v) => parseGitHubPrUrl(v) !== null, {
			message: 'PR URL must match https://github.com/<owner>/<repo>/pull/<number>'
		}),
	issueKey: z.string().trim().max(80).optional().or(z.literal('')),
	challengeId: z.string().uuid().optional().or(z.literal(''))
});

export const reviewDecisionSchema = z
	.object({
		evaluationId: z.string().uuid(),
		action: z.enum(['approve', 'reject', 'adjust']),
		correctnessScore: z.coerce.number().min(0).max(10000).optional(),
		edgeCasesScore: z.coerce.number().min(0).max(10000).optional(),
		codeQualityScore: z.coerce.number().min(0).max(10000).optional(),
		maxScore: z.coerce.number().positive().max(10000).optional(),
		rationale: z.string().trim().max(8000).optional()
	});

export const bulkTeamsJsonSchema = z.array(
	z.object({
		name: z.string().trim().min(1).max(120),
		leaderName: z.string().trim().min(0).max(120).default('')
	})
);

export const bulkChallengesJsonSchema = z.array(
	z.object({
		order: z.coerce.number().int().positive(),
		title: z.string().trim().min(1).max(300),
		repositoryUrl: z.string().trim().url().nullable().optional(),
		description: z.string().default(''),
		issueKey: z.string().trim().max(80).optional(),
		maxPoints: z.coerce.number().positive().max(10000).default(100)
	})
);

export const geminiOutputSchema = z.object({
	issue_key: z.string().min(1).max(80),
	correctness_score: z.number().min(0).max(60),
	edge_cases_score: z.number().min(0).max(25),
	code_quality_score: z.number().min(0).max(15),
	total_score: z.number().min(0).max(100),
	summary: z.string().min(1).max(2000),
	rationale: z.string().min(1).max(6000),
	evidence_refs: z.array(z.string().max(300)).max(20).default([])
});

export type GeminiEvaluationOutput = z.infer<typeof geminiOutputSchema>;

