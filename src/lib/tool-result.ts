/**
 * MCP tool result helpers
 */

import type { ToolResult } from './types';

export function createSuccessResult(data: unknown): ToolResult {
	const text = typeof data === 'string' ? data : JSON.stringify(data, null, 2);

	return {
		content: [{ type: 'text', text }],
	};
}

export function createErrorResult(message: string): ToolResult {
	return {
		content: [{ type: 'text', text: `Error: ${message}` }],
		isError: true,
	};
}
