/**
 * ============================================================================
 * SHARED TYPES - Type definitions for the HighLevel MCP Server
 * ============================================================================
 */

/**
 * Extended environment interface for Cloudflare Worker
 * These should be set in wrangler.jsonc or as secrets
 */
export interface HighLevelEnv {
	// Existing
	API_KEY?: string;

	// Supabase
	SUPABASE_URL: string;
	SUPABASE_SERVICE_KEY: string;

	// HighLevel
	HIGHLEVEL_API_BASE?: string; // Defaults to 'https://services.leadconnectorhq.com'

	// Cache settings
	TOKEN_CACHE_TTL?: string; // Milliseconds, defaults to 300000 (5 min)
	CLIENT_CACHE_TTL?: string; // Milliseconds, defaults to 600000 (10 min)
}

/**
 * Cached token entry
 */
export interface CachedToken {
	accessToken: string;
	companyId: string | null;
	locationName: string | null;
	expiresAt: number;
}

/**
 * Cached client mapping entry
 */
export interface CachedClient {
	locationId: string;
	expiresAt: number;
}

/**
 * Location data from Supabase
 */
export interface LocationData {
	location_id: string;
	access_token: string;
	company_id: string | null;
	location_name: string | null;
}

/**
 * Master client data from Supabase
 */
export interface MasterClientData {
	location_id: string;
}

/**
 * Resolved client context for API calls
 */
export interface ClientContext {
	locationId: string;
	accessToken: string;
	companyId: string | null;
	locationName: string | null;
}

/**
 * HighLevel API error response
 */
export interface HighLevelApiError {
	statusCode: number;
	message: string;
	error?: string;
}

/**
 * Common tool input parameters
 */
export interface BaseToolInput {
	clientName?: string;
	locationId?: string;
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

/**
 * HighLevel API request options
 */
export interface HighLevelRequestOptions {
	method: 'GET' | 'POST' | 'PUT' | 'DELETE';
	endpoint: string;
	body?: Record<string, unknown>;
	queryParams?: Record<string, string | number | boolean | undefined>;
}
