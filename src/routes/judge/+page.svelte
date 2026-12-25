<script lang="ts">
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();
	let filter = $state<'all' | 'provisional' | 'approved' | 'rejected'>('all');

	let visibleEvals = $derived(
		filter === 'all' ? data.evaluations : data.evaluations.filter((e) => e.status === filter)
	);
</script>

<div class="space-y-8">
	<div>
		<h1 class="text-2xl font-semibold tracking-tight text-slate-900">Judge Panel</h1>
		<p class="mt-1 text-sm text-slate-500">
			Enter manual scores, trigger Gemini AI evaluation from any GitHub PR URL, and approve/adjust scores before publishing the leaderboard.
		</p>
	</div>

	{#if form?.error}
		<div class="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{form.error}</div>
	{/if}
	{#if form?.success}
		<div class="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{form.success}</div>
	{/if}

	<div class="grid gap-6 lg:grid-cols-2">
		<!-- AI PR Evaluation Form -->
		<section class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
			<h2 class="text-base font-semibold text-slate-900">Judge PR with Gemini AI</h2>
			<p class="mt-0.5 text-xs text-slate-500">Fetches PR diff from GitHub and saves a <strong>provisional</strong> score for review.</p>
			<form method="POST" action="?/aiJudge" class="mt-4 space-y-3">
				<div>
					<label for="ai-team" class="block text-xs font-medium text-slate-700">Team</label>
					<select id="ai-team" name="teamId" class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
						<option value="">-- Auto-create / select below --</option>
						{#each data.teams as t (t.id)}
							<option value={t.id}>{t.name}{t.leaderName ? ` — ${t.leaderName}` : ''}</option>
						{/each}
					</select>
				</div>
				<div class="grid grid-cols-2 gap-3">
					<div>
						<label for="ai-team-name" class="block text-xs font-medium text-slate-700">Or Team Name</label>
						<input id="ai-team-name" name="teamName" type="text" placeholder="Alpha Crew" class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
					</div>
					<div>
						<label for="ai-leader-name" class="block text-xs font-medium text-slate-700">Leader Name</label>
						<input id="ai-leader-name" name="leaderName" type="text" placeholder="Arunesh Singh" class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
					</div>
				</div>
				<div>
					<label for="ai-pr-url" class="block text-xs font-medium text-slate-700">GitHub PR URL *</label>
					<input id="ai-pr-url" name="prUrl" type="url" required placeholder="https://github.com/Mantrastra/RWOC/pull/1" class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
				</div>
				<div class="grid grid-cols-2 gap-3">
					<div>
						<label for="ai-challenge" class="block text-xs font-medium text-slate-700">Challenge (optional)</label>
						<select id="ai-challenge" name="challengeId" class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
							<option value="">Auto-detect from PR</option>
							{#each data.challenges as ch (ch.id)}
								<option value={ch.id}>#{ch.orderIndex} [{ch.issueKey}] {ch.title}</option>
							{/each}
						</select>
					</div>
					<div>
						<label for="ai-issue-key" class="block text-xs font-medium text-slate-700">Issue Key (optional)</label>
						<input id="ai-issue-key" name="issueKey" type="text" placeholder="issue-1 / F01" class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
					</div>
				</div>
				<button type="submit" class="w-full rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800">
					Run AI Evaluation (Provisional)
				</button>
			</form>
		</section>

		<!-- Manual Score Entry Form -->
		<section class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
			<h2 class="text-base font-semibold text-slate-900">Manual Score Entry</h2>
			<p class="mt-0.5 text-xs text-slate-500">Directly score a team against the 60 / 25 / 15 rubric.</p>
			<form method="POST" action="?/manualScore" class="mt-4 space-y-3">
				<div>
					<label for="m-team" class="block text-xs font-medium text-slate-700">Team *</label>
					<select id="m-team" name="teamId" required class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
						<option value="">Select team...</option>
						{#each data.teams as t (t.id)}
							<option value={t.id}>{t.name}{t.leaderName ? ` — ${t.leaderName}` : ''}</option>
						{/each}
					</select>
				</div>
				<div class="grid grid-cols-2 gap-3">
					<div>
						<label for="m-issue-key" class="block text-xs font-medium text-slate-700">Issue Key</label>
						<input id="m-issue-key" name="issueKey" type="text" value="issue-1" class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
					</div>
					<div>
						<label for="m-status" class="block text-xs font-medium text-slate-700">Status</label>
						<select id="m-status" name="status" class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
							<option value="approved">Approved (counts on leaderboard)</option>
							<option value="provisional">Provisional (needs review)</option>
						</select>
					</div>
				</div>
				<div>
					<label for="m-pr-url" class="block text-xs font-medium text-slate-700">PR URL (optional)</label>
					<input id="m-pr-url" name="prUrl" type="url" placeholder="https://github.com/..." class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
				</div>
				<div class="grid grid-cols-3 gap-2">
					<div>
						<label for="m-corr" class="block text-xs font-medium text-slate-700">Correctness (60)</label>
						<input id="m-corr" name="correctnessScore" type="number" step="0.5" min="0" max="60" value="0" class="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm" />
					</div>
					<div>
						<label for="m-edge" class="block text-xs font-medium text-slate-700">Edge Cases (25)</label>
						<input id="m-edge" name="edgeCasesScore" type="number" step="0.5" min="0" max="25" value="0" class="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm" />
					</div>
					<div>
						<label for="m-qual" class="block text-xs font-medium text-slate-700">Quality (15)</label>
						<input id="m-qual" name="codeQualityScore" type="number" step="0.5" min="0" max="15" value="0" class="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm" />
					</div>
				</div>
				<div>
					<label for="m-rat" class="block text-xs font-medium text-slate-700">Judge Notes / Rationale</label>
					<textarea id="m-rat" name="rationale" rows="2" class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"></textarea>
				</div>
				<button type="submit" class="w-full rounded-lg border border-slate-900 bg-white px-4 py-2 text-sm font-medium text-slate-900 hover:bg-slate-50">
					Save Manual Score
				</button>
			</form>
		</section>
	</div>

	<!-- Synced GitHub PRs by Team -->
	<section class="rounded-xl border border-slate-200 bg-white shadow-sm">
		<div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
			<div>
				<h2 class="text-base font-semibold text-slate-900">GitHub Pull Requests ({data.prStats.totalPrs})</h2>
				<p class="text-xs text-slate-500">Auto-categorized from PR description, fork description, or author handle. Reassign any team below.</p>
			</div>
			<form method="POST" action="?/syncRepos">
				<button type="submit" class="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800">
					Sync All Repos from GitHub
				</button>
			</form>
		</div>

		{#if data.prStats.perRepo.length > 0}
			<div class="flex flex-wrap gap-2 border-b border-slate-100 bg-slate-50 px-5 py-2.5 text-xs">
				{#each data.prStats.perRepo as r (r.repoFullName)}
					<span class="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-slate-700">
						{r.repoFullName}: <strong>{r.prCount}</strong>
					</span>
				{/each}
			</div>
		{/if}

		<div class="overflow-x-auto">
			<table class="min-w-full divide-y divide-slate-100 text-xs">
				<thead class="bg-slate-50 text-left font-medium uppercase tracking-wider text-slate-500">
					<tr>
						<th class="px-4 py-2.5">Repo / PR</th>
						<th class="px-4 py-2.5">Title &amp; Author</th>
						<th class="px-4 py-2.5">Team (Source)</th>
						<th class="px-4 py-2.5">Assign Team</th>
						<th class="px-4 py-2.5 text-right">Judge</th>
					</tr>
				</thead>
				<tbody class="divide-y divide-slate-100">
					{#if data.pulledPrs.length === 0}
						<tr><td colspan="5" class="px-4 py-6 text-center text-slate-500">No PRs fetched yet — click "Sync All Repos from GitHub".</td></tr>
					{:else}
						{#each data.pulledPrs as pr (pr.id)}
							<tr>
								<td class="px-4 py-2.5 whitespace-nowrap">
									<a href={pr.prUrl} target="_blank" rel="noreferrer" class="font-medium text-blue-600 hover:underline">
										{pr.repoFullName} #{pr.prNumber}
									</a>
									{#if pr.issueKey}
										<span class="ml-1 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px]">{pr.issueKey}</span>
									{/if}
								</td>
								<td class="px-4 py-2.5">
									<div class="font-medium text-slate-900">{pr.title}</div>
									<div class="text-slate-500">@{pr.authorLogin}{pr.headRepoDescription ? ` · fork: "${pr.headRepoDescription.slice(0, 40)}"` : ''}</div>
								</td>
								<td class="px-4 py-2.5 whitespace-nowrap">
									<span class="font-semibold text-slate-900">{pr.detectedTeamName}</span>
									<span class="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">{pr.teamMatchSource}</span>
								</td>
								<td class="px-4 py-2.5">
									<form method="POST" action="?/assignPrTeam" class="flex items-center gap-1">
										<input type="hidden" name="prId" value={pr.id} />
										<select name="teamId" class="max-w-[150px] rounded border border-slate-300 bg-white px-1.5 py-1 text-xs">
											{#each data.teams as t (t.id)}
												<option value={t.id} selected={t.id === pr.teamId}>{t.name}</option>
											{/each}
										</select>
										<button type="submit" class="rounded border border-slate-300 bg-white px-2 py-1 hover:bg-slate-50">Save</button>
									</form>
								</td>
								<td class="px-4 py-2.5 text-right">
									<form method="POST" action="?/aiJudge">
										<input type="hidden" name="prUrl" value={pr.prUrl} />
										<input type="hidden" name="teamId" value={pr.teamId ?? ''} />
										<input type="hidden" name="issueKey" value={pr.issueKey ?? ''} />
										<button type="submit" class="rounded bg-slate-900 px-2.5 py-1 text-white hover:bg-slate-800">AI Judge</button>
									</form>
								</td>
							</tr>
						{/each}
					{/if}
				</tbody>
			</table>
		</div>
	</section>

	<!-- Add Team + Leader -->
	<section class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
		<h2 class="text-base font-semibold text-slate-900">Add / Update Team</h2>
		<form method="POST" action="?/addTeam" class="mt-3 flex flex-wrap items-end gap-3">
			<div class="min-w-[200px] flex-1">
				<label for="t-name" class="block text-xs font-medium text-slate-700">Team Name</label>
				<input id="t-name" name="name" type="text" required class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
			</div>
			<div class="min-w-[200px] flex-1">
				<label for="t-leader" class="block text-xs font-medium text-slate-700">Leader Name</label>
				<input id="t-leader" name="leaderName" type="text" required class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
			</div>
			<button type="submit" class="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800">
				Save Team
			</button>
		</form>
	</section>

	<!-- Evaluation Review Queue -->
	<section class="rounded-xl border border-slate-200 bg-white shadow-sm">
		<div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
			<h2 class="text-base font-semibold text-slate-900">Evaluations ({visibleEvals.length})</h2>
			<div class="flex gap-1.5 text-xs">
				{#each ['all', 'provisional', 'approved', 'rejected'] as tab}
					<button
						type="button"
						onclick={() => (filter = tab as typeof filter)}
						class="rounded-full px-3 py-1 font-medium {filter === tab ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}"
					>
						{tab}
					</button>
				{/each}
			</div>
		</div>

		<div class="divide-y divide-slate-100">
			{#if visibleEvals.length === 0}
				<p class="px-5 py-8 text-center text-sm text-slate-500">No evaluations in this filter yet.</p>
			{:else}
				{#each visibleEvals as ev (ev.id)}
					<div class="space-y-3 px-5 py-4">
						<div class="flex flex-wrap items-start justify-between gap-3">
							<div>
								<div class="flex flex-wrap items-center gap-2">
									<span class="font-semibold text-slate-900">{ev.teamName}</span>
									<span class="text-xs text-slate-500">Leader: {ev.leaderName || '—'}</span>
									<span class="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-700">{ev.issueKey}</span>
									<span class="rounded-full px-2 py-0.5 text-xs font-semibold {ev.status === 'approved' ? 'bg-emerald-100 text-emerald-800' : ev.status === 'rejected' ? 'bg-red-100 text-red-800' : 'bg-amber-100 text-amber-800'}">
										{ev.status}
									</span>
									<span class="text-xs text-slate-400">{ev.source}</span>
								</div>
								{#if ev.prUrl}
									<a href={ev.prUrl} target="_blank" rel="noreferrer" class="mt-0.5 block text-xs text-blue-600 hover:underline">
										{ev.prUrl}
									</a>
								{/if}
								{#if ev.summary}
									<p class="mt-1 text-sm text-slate-700">{ev.summary}</p>
								{/if}
								{#if ev.rationale}
									<p class="mt-1 text-xs text-slate-500">{ev.rationale}</p>
								{/if}
							</div>
							<div class="text-right">
								<p class="text-lg font-semibold text-slate-900">{ev.totalScore.toFixed(2)} / {ev.maxScore.toFixed(0)}</p>
								<p class="text-xs text-slate-500">
									C:{ev.correctnessScore} · E:{ev.edgeCasesScore} · Q:{ev.codeQualityScore}
								</p>
							</div>
						</div>

						<form method="POST" action="?/review" class="flex flex-wrap items-center gap-2">
							<input type="hidden" name="evaluationId" value={ev.id} />
							<input type="hidden" name="maxScore" value={ev.maxScore} />
							<button name="action" value="approve" class="rounded-md bg-emerald-700 px-3 py-1 text-xs font-medium text-white hover:bg-emerald-800">
								Approve
							</button>
							<button name="action" value="reject" class="rounded-md bg-red-700 px-3 py-1 text-xs font-medium text-white hover:bg-red-800">
								Reject
							</button>
							<input name="correctnessScore" type="number" step="0.5" min="0" max="60" value={ev.correctnessScore} class="w-16 rounded border border-slate-300 px-2 py-1 text-xs" title="Correctness" />
							<input name="edgeCasesScore" type="number" step="0.5" min="0" max="25" value={ev.edgeCasesScore} class="w-16 rounded border border-slate-300 px-2 py-1 text-xs" title="Edge Cases" />
							<input name="codeQualityScore" type="number" step="0.5" min="0" max="15" value={ev.codeQualityScore} class="w-16 rounded border border-slate-300 px-2 py-1 text-xs" title="Quality" />
							<button name="action" value="adjust" class="rounded-md border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-800 hover:bg-slate-50">
								Adjust &amp; Approve
							</button>
							{#if ev.reviewedBy}
								<span class="text-xs text-slate-400">Reviewed by {ev.reviewedBy}</span>
							{/if}
						</form>
					</div>
				{/each}
			{/if}
		</div>
	</section>
</div>

