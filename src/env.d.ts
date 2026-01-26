/**
 * Environment variable type augmentation for HighLevel MCP Server
 * This file extends the Cloudflare Worker Env interface with our custom variables
 */

declare namespace Cloudflare {
	interface Env {
		// Authentication
		API_KEY?: string;

		// Supabase Configuration
		SUPABASE_URL: string;
		SUPABASE_SERVICE_KEY: string;

		// HighLevel Configuration
		HIGHLEVEL_API_BASE?: string;

		// Cache Configuration
		TOKEN_CACHE_TTL?: string;
		CLIENT_CACHE_TTL?: string;
	}
}
