/**
 * Environment variable type augmentation for Contractor Scale Context MCP Server
 */

declare namespace Cloudflare {
	interface Env {
		API_KEY?: string;
		CONTEXT_API_KEY?: string;
		SUPABASE_URL: string;
		SUPABASE_SERVICE_KEY: string;
		CLIENT_CACHE_TTL?: string;
	}
}
