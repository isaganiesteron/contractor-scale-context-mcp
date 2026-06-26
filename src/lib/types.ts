/**
 * Shared type definitions for the Contractor Scale Context MCP Server
 */

/**
 * Extended environment interface for Cloudflare Worker
 */
export interface WorkerEnv {
	API_KEY?: string;
	CONTEXT_API_KEY?: string;
	SUPABASE_URL: string;
	SUPABASE_SERVICE_KEY: string;
	CLIENT_CACHE_TTL?: string;
}

/**
 * Cached client mapping entry
 */
export interface CachedClient {
	locationId: string;
	expiresAt: number;
}

/**
 * Master client data from Supabase
 */
export interface MasterClientData {
	location_id: string;
	client_name?: string;
}

/**
 * MCP Tool result format
 */
export interface ToolResult {
	content: Array<{
		type: 'text';
		text: string;
	}>;
	isError?: boolean;
}
