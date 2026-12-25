<script lang="ts">
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
	let query = $state('');
	let viewMode = $state<'pr_count' | 'score'>('pr_count');

	let filteredPrRows = $derived.by(() => {
		const rows = data.prStats?.rankings ?? [];
		const q = query.trim().toLowerCase();
		if (!q) return rows;
		return rows.filter(
			(r) =>
				r.teamName.toLowerCase().includes(q) ||
				(r.leaderName ?? '').toLowerCase().includes(q) ||
				r.repos.some((repo) => repo.toLowerCase().includes(q))
		);
	});

	let filteredScoreRows = $derived.by(() => {
		const rows = data.leaderboard?.rankingsSnapshot ?? [];
		const q = query.trim().toLowerCase();
		if (!q) return rows;
		return rows.filter(
			(r) =>
				r.teamName.toLowerCase().includes(q) ||
				(r.leaderName ?? '').toLowerCase().includes(q)
		);
	});
</script>

<div class="mb-6 flex flex-wrap items-end justify-between gap-3">
	<div>
		<h1 class="text-2xl font-semibold tracking-tight text-slate-900">Leaderboard</h1>
		<p class="mt-1 text-sm text-slate-500">
			{#if data.settings}
				{data.settings.title} · Ranked by PR count per team (equal counts share rank, e.g. 1, 1, 3)
			{:else}
				Official standings
			{/if}
		</p>
	</div>
	<div class="flex flex-wrap items-center gap-2">
		{#if data.settings && !data.settings.isVisible && (data.prStats.totalPrs > 0 || data.leaderboard)}
			<span class="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
				Hidden (Judge/Admin Preview)
			</span>
		{/if}
		{#if data.prStats.totalPrs > 0}
			<span class="rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-semibold text-blue-800">
				{data.prStats.totalPrs} Total PRs
			</span>
		{/if}
		{#if data.leaderboard}
			<span class="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
				Snapshot v{data.leaderboard.version}
			</span>
		{/if}
	</div>
</div>

{#if !data.dbConfigured}
	<div class="rounded-xl border border-amber-200 bg-amber-50 p-8 text-center">
		<h2 class="text-base font-semibold text-amber-900">Database not configured</h2>
		<p class="mt-1 text-sm text-amber-800">
			Set <code class="font-mono">DATABASE_URL</code> in Vercel environment variables and run <code class="font-mono">npm run db:init</code>.
		</p>
	</div>
{:else if !data.settings?.isVisible && data.prStats.totalPrs === 0 && !data.leaderboard}
	<div class="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center shadow-sm">
		<h2 class="text-base font-semibold text-slate-900">Leaderboard not published yet</h2>
		<p class="mt-1 text-sm text-slate-500">
			Standings are kept private until organisers sync PRs, review scores, and publish the leaderboard.
		</p>
	</div>
{:else}
	<!-- Per-Repo PR Breakdown -->
	{#if data.prStats.perRepo.length > 0}
		<div class="mb-5 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
			{#each data.prStats.perRepo as repo (repo.repoFullName)}
				<div class="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-4 py-2.5 shadow-sm">
					<span class="truncate text-xs font-medium text-slate-700">{repo.repoFullName}</span>
					<span class="ml-2 rounded-full bg-slate-900 px-2.5 py-0.5 text-xs font-semibold text-white">
						{repo.prCount} PR{repo.prCount === 1 ? '' : 's'}
					</span>
				</div>
			{/each}
		</div>
	{/if}

	<div class="mb-4 flex flex-wrap items-center justify-between gap-3">
		<input
			type="search"
			bind:value={query}
			placeholder="Search team, leader, or repo..."
			class="w-full max-w-xs rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm shadow-sm focus:border-slate-500 focus:outline-none"
		/>
		<div class="flex items-center gap-1.5 text-xs">
			<button
				type="button"
				onclick={() => (viewMode = 'pr_count')}
				class="rounded-full px-3 py-1 font-medium {viewMode === 'pr_count' ? 'bg-slate-900 text-white' : 'bg-slate-200 text-slate-700'}"
			>
				By PR Count ({data.prStats.rankings.length})
			</button>
			<button
				type="button"
				onclick={() => (viewMode = 'score')}
				class="rounded-full px-3 py-1 font-medium {viewMode === 'score' ? 'bg-slate-900 text-white' : 'bg-slate-200 text-slate-700'}"
			>
				By Approved Score ({data.leaderboard?.rankingsSnapshot.length ?? 0})
			</button>
		</div>
	</div>

	{#if viewMode === 'pr_count'}
		<div class="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
			<table class="min-w-full divide-y divide-slate-200 text-sm">
				<thead class="bg-slate-50 text-left text-xs font-medium uppercase tracking-wider text-slate-500">
					<tr>
						<th class="px-5 py-3">Rank</th>
						<th class="px-5 py-3">Team</th>
						{#if data.settings?.showLeaderName !== false}
							<th class="px-5 py-3">Leader</th>
						{/if}
						<th class="px-5 py-3">Repositories</th>
						<th class="px-5 py-3 text-right">PRs</th>
						<th class="px-5 py-3 text-right">Approved Score</th>
					</tr>
				</thead>
				<tbody class="divide-y divide-slate-100">
					{#if filteredPrRows.length === 0}
						<tr>
							<td colspan="6" class="px-5 py-8 text-center text-slate-500">No PRs synced yet. Use the Judge Panel to sync GitHub repos.</td>
						</tr>
					{:else}
						{#each filteredPrRows as row (row.teamName)}
							<tr class="hover:bg-slate-50/70">
								<td class="px-5 py-3.5 font-semibold text-slate-900">#{row.rank}</td>
								<td class="px-5 py-3.5 font-medium text-slate-900">{row.teamName}</td>
								{#if data.settings?.showLeaderName !== false}
									<td class="px-5 py-3.5 text-slate-600">{row.leaderName || '—'}</td>
								{/if}
								<td class="px-5 py-3.5 text-xs text-slate-500">{row.repos.join(', ')}</td>
								<td class="px-5 py-3.5 text-right font-semibold text-slate-900">{row.prCount}</td>
								<td class="px-5 py-3.5 text-right text-slate-700">{row.approvedScore.toFixed(2)}</td>
							</tr>
						{/each}
					{/if}
				</tbody>
			</table>
		</div>
	{:else}
		<div class="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
			<table class="min-w-full divide-y divide-slate-200 text-sm">
				<thead class="bg-slate-50 text-left text-xs font-medium uppercase tracking-wider text-slate-500">
					<tr>
						<th class="px-5 py-3">Rank</th>
						<th class="px-5 py-3">Team</th>
						{#if data.settings?.showLeaderName !== false}
							<th class="px-5 py-3">Leader</th>
						{/if}
						<th class="px-5 py-3 text-right">Evaluations</th>
						<th class="px-5 py-3 text-right">Final Score</th>
					</tr>
				</thead>
				<tbody class="divide-y divide-slate-100">
					{#if filteredScoreRows.length === 0}
						<tr>
							<td colspan="5" class="px-5 py-8 text-center text-slate-500">No published score snapshot yet.</td>
						</tr>
					{:else}
						{#each filteredScoreRows as row (row.teamId)}
							<tr class="hover:bg-slate-50/70">
								<td class="px-5 py-3.5 font-semibold text-slate-900">#{row.rank}</td>
								<td class="px-5 py-3.5 font-medium text-slate-900">{row.teamName}</td>
								{#if data.settings?.showLeaderName !== false}
									<td class="px-5 py-3.5 text-slate-600">{row.leaderName || '—'}</td>
								{/if}
								<td class="px-5 py-3.5 text-right text-slate-500">{row.evaluationCount}</td>
								<td class="px-5 py-3.5 text-right font-semibold text-slate-900">{row.finalScore.toFixed(2)}</td>
							</tr>
						{/each}
					{/if}
				</tbody>
			</table>
		</div>
	{/if}

	{#if data.leaderboard}
		<p class="mt-3 text-xs text-slate-500">
			Published {new Date(data.leaderboard.publishedAt).toLocaleString()} · Checksum {data.leaderboard.checksumSha256.slice(0, 12)}…
		</p>
	{/if}
{/if}
