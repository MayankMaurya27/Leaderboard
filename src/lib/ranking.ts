export type RankingInput = {
	teamId: string;
	teamName: string;
	leaderName: string;
	finalScore: number;
	evaluationCount: number;
};

export type RankingEntry = {
	rank: number;
	teamId: string;
	teamName: string;
	leaderName: string;
	finalScore: number;
	evaluationCount: number;
};

/**
 * Pure competition ranking ("1224" / 1, 1, 3) matching MANTRASTRA Round 2:
 * Equal final scores share the exact same rank, with NO secondary tie-breaker.
 */
export function computeCompetitionRankings(items: RankingInput[]): RankingEntry[] {
	const sorted = [...items].sort((a, b) => {
		if (b.finalScore !== a.finalScore) return b.finalScore - a.finalScore;
		return a.teamName.localeCompare(b.teamName);
	});

	let currentRank = 0;
	let lastScore: number | null = null;
	return sorted.map((item, idx) => {
		const rounded = Number(item.finalScore.toFixed(2));
		if (lastScore === null || rounded !== lastScore) {
			currentRank = idx + 1;
			lastScore = rounded;
		}
		return {
			rank: currentRank,
			teamId: item.teamId,
			teamName: item.teamName,
			leaderName: item.leaderName,
			finalScore: rounded,
			evaluationCount: item.evaluationCount
		};
	});
}

export function slugifyTeamName(name: string): string {
	return (
		name
			.trim()
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, '-')
			.replace(/^-+|-+$/g, '')
			.slice(0, 80) || 'team'
	);
}

