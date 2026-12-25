import { parseGitHubPrUrl } from '../validation';

export type GitHubPrMetadata = {
	canonicalUrl: string;
	repoFullName: string;
	prNumber: number;
	title: string;
	body: string;
	state: string;
	headSha: string;
	headRef: string;
	baseRef: string;
	authorLogin: string;
	diffText: string;
};

const MAX_DIFF_CHARS = 40_000;

export async function fetchGitHubPrWithDiff(prUrl: string): Promise<GitHubPrMetadata> {
	const parsed = parseGitHubPrUrl(prUrl);
	if (!parsed) throw new Error('Invalid GitHub PR URL.');

	const token = process.env.GITHUB_TOKEN?.trim();
	const baseHeaders: Record<string, string> = {
		'User-Agent': 'mantrastra-judge-panel',
		...(token ? { Authorization: `Bearer ${token}` } : {})
	};

	const prRes = await fetch(
		`https://api.github.com/repos/${parsed.owner}/${parsed.repo}/pulls/${parsed.prNumber}`,
		{
			headers: { ...baseHeaders, Accept: 'application/vnd.github+json' },
			signal: AbortSignal.timeout(15_000)
		}
	);
	if (!prRes.ok) {
		throw new Error(`GitHub PR lookup failed (HTTP ${prRes.status}).`);
	}
	const pr = (await prRes.json()) as {
		title?: string;
		body?: string | null;
		state?: string;
		head?: { sha?: string; ref?: string };
		base?: { ref?: string };
		user?: { login?: string };
	};

	const diffRes = await fetch(
		`https://api.github.com/repos/${parsed.owner}/${parsed.repo}/pulls/${parsed.prNumber}`,
		{
			headers: { ...baseHeaders, Accept: 'application/vnd.github.v3.diff' },
			signal: AbortSignal.timeout(20_000)
		}
	);
	let diffText = '';
	if (diffRes.ok) {
		const rawDiff = await diffRes.text();
		diffText = rawDiff.slice(0, MAX_DIFF_CHARS);
	}

	return {
		canonicalUrl: parsed.canonicalUrl,
		repoFullName: parsed.repoFullName,
		prNumber: parsed.prNumber,
		title: String(pr.title ?? ''),
		body: String(pr.body ?? '').slice(0, 8_000),
		state: String(pr.state ?? 'open'),
		headSha: String(pr.head?.sha ?? ''),
		headRef: String(pr.head?.ref ?? ''),
		baseRef: String(pr.base?.ref ?? ''),
		authorLogin: String(pr.user?.login ?? ''),
		diffText
	};
}

