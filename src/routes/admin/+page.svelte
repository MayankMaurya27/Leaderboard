<script lang="ts">
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();
</script>

<div class="space-y-6">
	<div>
		<h1 class="text-2xl font-semibold tracking-tight text-slate-900">Leaderboard &amp; Visibility Control</h1>
		<p class="mt-1 text-sm text-slate-500">
			Preview approved standings, publish immutable snapshots, hide/show the public leaderboard server-side, and bulk-import teams or challenges.
		</p>
	</div>

	{#if form?.error}
		<div class="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{form.error}</div>
	{/if}
	{#if form?.success}
		<div class="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{form.success}</div>
	{/if}

	<!-- Visibility Control -->
	<section class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
		<div class="flex flex-wrap items-center justify-between gap-4">
			<div>
				<div class="flex items-center gap-2">
					<h2 class="text-base font-semibold text-slate-900">Public Visibility</h2>
					<span class="rounded-full px-2.5 py-0.5 text-xs font-semibold {data.settings?.isVisible ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'}">
						{data.settings?.isVisible ? 'PUBLISHED / VISIBLE' : 'HIDDEN'}
					</span>
				</div>
				<p class="mt-1 text-xs text-slate-500">
					{#if data.settings?.lastPublishedAt}
						Last published {new Date(data.settings.lastPublishedAt).toLocaleString()} by {data.settings.lastPublishedBy}
					{:else}
						Never published yet.
					{/if}
					{#if data.settings?.lastHiddenAt}
						· Last hidden {new Date(data.settings.lastHiddenAt).toLocaleString()}
					{/if}
				</p>
			</div>

			<div class="flex gap-2">
				<form method="POST" action="?/publish">
					<button type="submit" class="rounded-md bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800">
						{data.settings?.isVisible ? 'Republish Snapshot' : 'Publish & Show'}
					</button>
				</form>
				{#if data.settings?.isVisible}
					<form method="POST" action="?/hide">
						<button type="submit" class="rounded-md bg-red-700 px-4 py-2 text-xs font-medium text-white hover:bg-red-800">
							Hide Leaderboard
						</button>
					</form>
				{/if}
			</div>
		</div>
	</section>

	<!-- Live Approved Preview -->
	<section class="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
		<div class="border-b border-slate-200 px-5 py-3">
			<h2 class="text-base font-semibold text-slate-900">Approved Standings Preview ({data.preview.length})</h2>
		</div>
		<table class="min-w-full divide-y divide-slate-200 text-sm">
			<thead class="bg-slate-50 text-left text-xs font-medium uppercase tracking-wider text-slate-500">
				<tr>
					<th class="px-5 py-3">Rank</th>
					<th class="px-5 py-3">Team</th>
					<th class="px-5 py-3">Leader</th>
					<th class="px-5 py-3 text-right">Evaluations</th>
					<th class="px-5 py-3 text-right">Final Score</th>
				</tr>
			</thead>
			<tbody class="divide-y divide-slate-100">
				{#if data.preview.length === 0}
					<tr><td colspan="5" class="px-5 py-8 text-center text-slate-500">No approved evaluations yet.</td></tr>
				{:else}
					{#each data.preview as row (row.teamId)}
						<tr>
							<td class="px-5 py-3 font-semibold text-slate-900">#{row.rank}</td>
							<td class="px-5 py-3 font-medium text-slate-900">{row.teamName}</td>
							<td class="px-5 py-3 text-slate-600">{row.leaderName || '—'}</td>
							<td class="px-5 py-3 text-right text-slate-500">{row.evaluationCount}</td>
							<td class="px-5 py-3 text-right font-semibold text-slate-900">{row.finalScore.toFixed(2)}</td>
						</tr>
					{/each}
				{/if}
			</tbody>
		</table>
	</section>

	<!-- Bulk JSON Import -->
	<div class="grid gap-6 lg:grid-cols-2">
		<section class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
			<h2 class="text-base font-semibold text-slate-900">Bulk Import Teams (JSON)</h2>
			<p class="mt-0.5 text-xs text-slate-500">Format: <code>[&#123; "name": "Team A", "leaderName": "Alice" &#125;]</code></p>
			<form method="POST" action="?/importTeams" class="mt-3 space-y-2">
				<textarea name="teamsJson" rows="5" placeholder={'[{"name":"Alpha Crew","leaderName":"Arunesh Singh"}]'} class="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"></textarea>
				<button type="submit" class="rounded-md bg-slate-900 px-4 py-1.5 text-xs font-medium text-white hover:bg-slate-800">Import Teams</button>
			</form>
		</section>
		<section class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
			<h2 class="text-base font-semibold text-slate-900">Bulk Import Challenges (JSON)</h2>
			<p class="mt-0.5 text-xs text-slate-500">Accepts the exact challenge JSON format with <code>order</code>, <code>title</code>, <code>repositoryUrl</code>, <code>description</code>.</p>
			<form method="POST" action="?/importChallenges" class="mt-3 space-y-2">
				<textarea name="challengesJson" rows="5" placeholder={'[{"order":1,"title":"...","repositoryUrl":"https://github.com/...","description":"..."}]'} class="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"></textarea>
				<button type="submit" class="rounded-md bg-slate-900 px-4 py-1.5 text-xs font-medium text-white hover:bg-slate-800">Import Challenges</button>
			</form>
		</section>
	</div>

	<!-- Snapshot History -->
	<section class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
		<h2 class="text-base font-semibold text-slate-900">Snapshot History</h2>
		<div class="mt-3 divide-y divide-slate-100 text-xs">
			{#if data.snapshots.length === 0}
				<p class="text-slate-500">No snapshots published yet.</p>
			{:else}
				{#each data.snapshots as snap (snap.id)}
					<div class="flex flex-wrap items-center justify-between gap-2 py-2">
						<div>
							<span class="font-semibold text-slate-900">v{snap.version}</span>
							{#if snap.isCurrent}
								<span class="ml-1 rounded bg-emerald-100 px-1.5 py-0.5 font-semibold text-emerald-800">current</span>
							{/if}
							<span class="ml-2 text-slate-500">{snap.teamCount} teams · by {snap.publishedBy}</span>
						</div>
						<span class="font-mono text-slate-400">{snap.checksumSha256.slice(0, 12)}… · {new Date(snap.publishedAt).toLocaleString()}</span>
					</div>
				{/each}
			{/if}
		</div>
	</section>
</div>

