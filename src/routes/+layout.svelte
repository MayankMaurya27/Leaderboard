<script lang="ts">
	import '../app.css';
	import type { Snippet } from 'svelte';
	import type { LayoutData } from './$types';

	let { data, children }: { data: LayoutData; children: Snippet } = $props();
</script>

<div class="min-h-screen bg-slate-50">
	<header class="border-b border-slate-200 bg-white">
		<div class="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
			<a href="/" class="text-base font-semibold tracking-tight text-slate-900">
				MANTRASTRA <span class="font-normal text-slate-500">Round 2 · Judge &amp; Leaderboard</span>
			</a>
			<nav class="flex items-center gap-4 text-sm">
				<a href="/" class="text-slate-600 hover:text-slate-900">Leaderboard</a>
				<a href="/judge" class="text-slate-600 hover:text-slate-900">Judge Panel</a>
				{#if data.user?.role === 'admin'}
					<a href="/admin" class="text-slate-600 hover:text-slate-900">Admin</a>
				{/if}
				{#if data.user}
					<span class="hidden rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700 sm:inline">
						{data.user.label} ({data.user.role})
					</span>
					<form method="POST" action="/logout">
						<button type="submit" class="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50">
							Sign out
						</button>
					</form>
				{:else}
					<a href="/login" class="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800">
						Judge Login
					</a>
				{/if}
			</nav>
		</div>
	</header>

	<main class="mx-auto max-w-5xl px-4 py-10 sm:px-6">
		{@render children()}
	</main>
</div>

