<script lang="ts">
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();
</script>

<div class="mx-auto max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
	<h1 class="text-xl font-semibold text-slate-900">Judge &amp; Admin Sign In</h1>
	<p class="mt-1 text-sm text-slate-500">Enter your role password configured in Vercel environment variables.</p>

	{#if form?.error}
		<div class="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
			{form.error}
		</div>
	{/if}

	<form method="POST" class="mt-5 space-y-4">
		<input type="hidden" name="next" value={data.next} />
		<div>
			<label for="role" class="block text-sm font-medium text-slate-700">Role</label>
			<select
				id="role"
				name="role"
				class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
			>
				<option value="judge">Judge</option>
				<option value="admin">Admin</option>
			</select>
		</div>
		<div>
			<label for="label" class="block text-sm font-medium text-slate-700">Your Name</label>
			<input
				id="label"
				name="label"
				type="text"
				required
				placeholder="e.g. Judge 1"
				class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
			/>
		</div>
		<div>
			<label for="password" class="block text-sm font-medium text-slate-700">Password</label>
			<input
				id="password"
				name="password"
				type="password"
				required
				class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
			/>
		</div>
		<button
			type="submit"
			class="w-full rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
		>
			Sign In
		</button>
	</form>
</div>

