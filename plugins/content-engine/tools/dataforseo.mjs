// DataForSEO Labs keyword suggestions, normalized. Credentials come from auth.mjs; fetch is injectable for tests.
import { basicAuth, dataForSeoCredentials } from "./auth.mjs";

const ENDPOINT = "https://api.dataforseo.com/v3/dataforseo_labs/google/keyword_suggestions/live";

export async function keywordSuggestions(seed, { location = 2840, language = "en", limit = 50, credentials = dataForSeoCredentials(), fetchImpl = fetch } = {}) {
	if (!seed?.trim()) throw new Error("A seed keyword is required.");
	if (!credentials) throw new Error("No DataForSEO credentials. Run `node tools/auth.mjs set` in your own terminal, or set DATAFORSEO_LOGIN and DATAFORSEO_PASSWORD.");
	const response = await fetchImpl(ENDPOINT, {
		method: "POST",
		headers: { Authorization: basicAuth(credentials), "Content-Type": "application/json" },
		body: JSON.stringify([{ keyword: seed.trim(), location_code: location, language_code: language, include_seed_keyword: true, limit }]),
		signal: AbortSignal.timeout(30_000),
	});
	if (response.status === 401) throw new Error("DataForSEO rejected the credentials. Use the API login and API password from app.dataforseo.com/api-access, not the account password.");
	if (!response.ok) throw new Error(`DataForSEO returned HTTP ${response.status}.`);
	const body = await response.json();
	const task = body.tasks?.[0];
	if (!task || task.status_code !== 20000) throw new Error(`DataForSEO task failed: ${task?.status_code ?? body.status_code} ${task?.status_message ?? body.status_message}`);
	const items = task.result?.[0]?.items ?? [];
	return {
		seed: seed.trim(), location, language, cost_usd: body.cost ?? task.cost ?? null,
		keywords: items.map((i) => ({
			keyword: i.keyword,
			search_volume: i.keyword_info?.search_volume ?? null,
			difficulty: i.keyword_properties?.keyword_difficulty ?? null,
			cpc: i.keyword_info?.cpc ?? null,
			competition: i.keyword_info?.competition ?? null,
			intent: i.search_intent_info?.main_intent ?? null,
		})),
	};
}
