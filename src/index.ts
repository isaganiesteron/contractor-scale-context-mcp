/**
 * ============================================================================
 * CONTRACTOR SCALE CONTEXT MCP SERVER
 * ============================================================================
 * Internal context MCP server for Contractor Scale client data,
 * meetings, and strategy summaries via Supabase and the context API.
 */

import { type ToolResult, createErrorResult, resolveLocationId, resolveClientName } from './lib';

/**
 * ============================================================================
 * CUSTOMIZATION SECTION
 * ============================================================================
 */
const CONFIG = {
	serverName: 'contractor-scale-context-mcp',
	serverVersion: '1.0.2',
	serverDescription: 'contractor-scale-context-mcp',
	protocolVersion: '2025-03-26',
	keepAliveInterval: 30000,
	requireApiKey: true,
	apiKeyHeader: 'X-API-Key' as 'X-API-Key' | 'Authorization',
} as const;

const CLIENT_CONTEXT_API_BASE = 'https://contractor-scale-api.onrender.com/client-context';

const MEETING_OUTPUT_COLUMNS = {
	summary: 'summary',
	full_transcript: 'full_transcript',
	recording_url: 'recording_url',
} as const;

type MeetingOutput = keyof typeof MEETING_OUTPUT_COLUMNS;

interface Tool {
	name: string;
	description: string;
	inputSchema: {
		type: string;
		properties: Record<string, unknown>;
		required: string[];
	};
	handler: (args: Record<string, unknown>, env: Env) => Promise<ToolResult>;
}

interface MeetingRow {
	meeting_title: string | null;
	meeting_date: string | null;
	invitees_name: string[] | null;
	category: string | null;
	summary?: string | null;
	full_transcript?: string | null;
	recording_url?: string | null;
}

function formatMeetingsList(meetings: MeetingRow[], output: MeetingOutput): string {
	const lines: string[] = [`Meetings (${meetings.length}):`, ''];

	meetings.forEach((meeting, index) => {
		lines.push(`${index + 1}. ${meeting.meeting_title || '(untitled)'}`);
		lines.push(`   Date: ${meeting.meeting_date || 'unknown'}`);
		lines.push(`   Category: ${meeting.category || 'unknown'}`);

		if (meeting.invitees_name && meeting.invitees_name.length > 0) {
			lines.push(`   Invitees: ${meeting.invitees_name.join(', ')}`);
		}

		const outputValue = meeting[output];
		if (outputValue) {
			lines.push(`   ${output === 'recording_url' ? 'Recording URL' : output === 'full_transcript' ? 'Transcript' : 'Summary'}:`);
			lines.push(`   ${outputValue}`);
		}

		lines.push('');
	});

	return lines.join('\n');
}

const TOOLS: Tool[] = [
	{
		name: 'list_clients',
		description: 'List all available client names that can be used with the tools.',
		inputSchema: {
			type: 'object',
			properties: {},
			required: [],
		},
		handler: async (_, env) => {
			try {
				const { getSupabaseClient } = await import('./lib/supabase');
				const supabase = getSupabaseClient(env);
				const { data, error } = await supabase.from('master_clients').select('client_name, location_id').order('client_name');

				if (error) {
					return createErrorResult(`Unable to fetch client list. Database error: ${error.message}`);
				}

				const clients = data || [];

				if (clients.length === 0) {
					return {
						content: [
							{
								type: 'text' as const,
								text: 'No clients configured. Add clients to the master_clients table in Supabase to enable client name lookups.',
							},
						],
					};
				}

				const lines: string[] = [`Available Clients (${clients.length}):`];
				lines.push('');
				clients.forEach((client, index) => {
					lines.push(`${index + 1}. ${client.client_name}`);
					lines.push(`   Location ID: ${client.location_id}`);
				});
				lines.push('');
				lines.push('Use any client name above with the clientName parameter in tool calls.');

				return {
					content: [{ type: 'text' as const, text: lines.join('\n') }],
				};
			} catch (err) {
				return createErrorResult(err instanceof Error ? err.message : 'Unable to retrieve client list. Please try again.');
			}
		},
	},
	{
		name: 'get_client_context',
		description:
			"Get the full context summary for a client including meetings, messages, and overall strategy. Use this when asked about a specific client's background, history, or current status.",
		inputSchema: {
			type: 'object',
			properties: {
				clientName: {
					type: 'string',
					description: 'The client name as stored in master_clients',
				},
			},
			required: ['clientName'],
		},
		handler: async (args, env) => {
			const clientName = args.clientName as string;

			if (!clientName?.trim()) {
				return createErrorResult('clientName is required');
			}

			try {
				const canonicalName = await resolveClientName(clientName, env);
				const url = `${CLIENT_CONTEXT_API_BASE}/${encodeURIComponent(canonicalName)}`;

				console.log(`Fetching client context from: ${url}`);

				if (!env.CONTEXT_API_KEY) {
					return createErrorResult('CONTEXT_API_KEY is not configured on the worker');
				}

				const response = await fetch(url, {
					headers: {
						'X-API-Key': env.CONTEXT_API_KEY,
					},
				});

				if (!response.ok) {
					return createErrorResult(
						`Failed to fetch client context for "${canonicalName}": ${response.status} ${response.statusText}`
					);
				}

				const text = await response.text();

				return {
					content: [{ type: 'text' as const, text }],
				};
			} catch (err) {
				return createErrorResult(err instanceof Error ? err.message : 'Unable to fetch client context. Please try again.');
			}
		},
	},
	{
		name: 'get_meetings',
		description:
			'Search and retrieve meeting records including summaries, full transcripts, and recording URLs. Use this when asked what was discussed in a meeting, what a client said, or what tasks were mentioned in a team huddle.',
		inputSchema: {
			type: 'object',
			properties: {
				clientName: {
					type: 'string',
					description: 'Client name to filter meetings by (resolved to location_id via master_clients)',
				},
				meetingTitle: {
					type: 'string',
					description: 'Partial text search on meeting_title',
				},
				meetingDate: {
					type: 'string',
					description: 'ISO date string (YYYY-MM-DD) to filter meetings on that date',
				},
				inviteeName: {
					type: 'string',
					description: 'Search within the invitees_name array column',
				},
				category: {
					type: 'string',
					description: 'Filter on category or category_auto',
					enum: ['team', 'client', 'other'],
				},
				output: {
					type: 'string',
					description: 'What to return: summary, full_transcript, or recording_url',
					enum: ['summary', 'full_transcript', 'recording_url'],
					default: 'summary',
				},
			},
			required: [],
		},
		handler: async (args, env) => {
			try {
				const clientName = args.clientName as string | undefined;
				const meetingTitle = args.meetingTitle as string | undefined;
				const meetingDate = args.meetingDate as string | undefined;
				const inviteeName = args.inviteeName as string | undefined;
				const category = args.category as string | undefined;
				const outputArg = (args.output as string | undefined) || 'summary';
				const output: MeetingOutput =
					outputArg in MEETING_OUTPUT_COLUMNS ? (outputArg as MeetingOutput) : 'summary';

				const hasFilters = Boolean(
					clientName?.trim() || meetingTitle?.trim() || meetingDate?.trim() || inviteeName?.trim() || category?.trim()
				);

				const { getSupabaseClient } = await import('./lib/supabase');
				const supabase = getSupabaseClient(env);

				const outputColumn = MEETING_OUTPUT_COLUMNS[output];
				const selectColumns = ['meeting_title', 'meeting_date', 'invitees_name', 'category', outputColumn].join(', ');

				let query = supabase.from('meetings').select(selectColumns);

				if (clientName?.trim()) {
					const locationId = await resolveLocationId(clientName, env);
					query = query.eq('location_id', locationId);
				}

				if (meetingTitle?.trim()) {
					query = query.ilike('meeting_title', `%${meetingTitle.trim()}%`);
				}

				if (meetingDate?.trim()) {
					const date = meetingDate.trim();
					query = query.gte('meeting_date', `${date}T00:00:00`).lte('meeting_date', `${date}T23:59:59.999`);
				}

				if (inviteeName?.trim()) {
					query = query.filter('invitees_name::text', 'ilike', `%${inviteeName.trim()}%`);
				}

				if (category?.trim()) {
					const cat = category.trim();
					query = query.or(`category.eq.${cat},category_auto.eq.${cat}`);
				}

				query = query.order('meeting_date', { ascending: false });

				if (!hasFilters) {
					query = query.limit(10);
				}

				const { data, error } = await query;

				if (error) {
					return createErrorResult(`Unable to fetch meetings. Database error: ${error.message}`);
				}

				const meetings = (data || []) as unknown as MeetingRow[];

				if (meetings.length === 0) {
					return {
						content: [
							{
								type: 'text' as const,
								text: 'No meetings matched the criteria.',
							},
						],
					};
				}

				return {
					content: [{ type: 'text' as const, text: formatMeetingsList(meetings, output) }],
				};
			} catch (err) {
				return createErrorResult(err instanceof Error ? err.message : 'Unable to retrieve meetings. Please try again.');
			}
		},
	},
];

/**
 * ============================================================================
 * FRAMEWORK CODE - You typically don't need to modify below this line
 * ============================================================================
 */

function validateApiKey(request: Request, env: Env): { valid: boolean; error?: Response } {
	if (!CONFIG.requireApiKey) {
		return { valid: true };
	}

	const apiKey = env.API_KEY;
	if (!apiKey) {
		console.error('API_KEY environment variable is not set');
		return {
			valid: false,
			error: new Response(
				JSON.stringify({
					error: 'Server configuration error: API key not configured',
				}),
				{
					status: 500,
					headers: { 'Content-Type': 'application/json' },
				}
			),
		};
	}

	let providedKey: string | null = null;

	if (CONFIG.apiKeyHeader === 'Authorization') {
		const authHeader = request.headers.get('Authorization');
		if (authHeader && authHeader.startsWith('Bearer ')) {
			providedKey = authHeader.substring(7);
		} else if (authHeader) {
			providedKey = authHeader;
		}
	} else {
		providedKey = request.headers.get(CONFIG.apiKeyHeader);
	}

	if (!providedKey) {
		return {
			valid: false,
			error: new Response(
				JSON.stringify({
					error: 'API key required',
					message: `Please provide an API key in the ${CONFIG.apiKeyHeader} header`,
				}),
				{
					status: 401,
					headers: { 'Content-Type': 'application/json' },
				}
			),
		};
	}

	if (providedKey !== apiKey) {
		return {
			valid: false,
			error: new Response(
				JSON.stringify({
					error: 'Invalid API key',
				}),
				{
					status: 401,
					headers: { 'Content-Type': 'application/json' },
				}
			),
		};
	}

	return { valid: true };
}

const MCP_SESSION_HEADER = 'Mcp-Session-Id';

/** Structured logging for wrangler tail production debugging */
function logInfo(event: string, details?: Record<string, unknown>): void {
	console.log(JSON.stringify({ level: 'info', event, ...details }));
}

function logError(event: string, error: unknown, details?: Record<string, unknown>): void {
	const errorMessage = error instanceof Error ? error.message : String(error);
	const stack = error instanceof Error ? error.stack : undefined;
	console.error(JSON.stringify({ level: 'error', event, errorMessage, stack, ...details }));
}

interface Session {
	writer: WritableStreamDefaultWriter<Uint8Array>;
	encoder: TextEncoder;
}

const sseSessions = new Map<string, Session>();

function isValidMcpSessionId(sessionId: string): boolean {
	return sessionId.length > 0 && sessionId.length <= 128;
}

export default {
	async fetch(request: Request, env: Env): Promise<Response> {
		const url = new URL(request.url);

		const corsHeaders = {
			'Access-Control-Allow-Origin': '*',
			'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
			'Access-Control-Allow-Headers': 'Content-Type, Accept, X-API-Key, Authorization, Mcp-Session-Id, MCP-Protocol-Version',
			'Access-Control-Expose-Headers': 'Mcp-Session-Id',
		};

		logInfo('request.received', {
			method: request.method,
			pathname: url.pathname,
			mcpSessionId: request.headers.get(MCP_SESSION_HEADER),
		});

		if (request.method === 'OPTIONS') {
			logInfo('route.matched', { endpoint: 'OPTIONS preflight', method: request.method, pathname: url.pathname });
			return new Response(null, { headers: corsHeaders });
		}

		if (url.pathname === '/' || url.pathname === '') {
			logInfo('route.matched', { endpoint: 'health', method: request.method, pathname: url.pathname });
			return new Response(
				JSON.stringify({
					name: CONFIG.serverDescription,
					version: CONFIG.serverVersion,
					status: 'running',
					toolCount: TOOLS.length,
					tools: TOOLS.map((t) => t.name),
					endpoints: {
						sse: '/sse',
						mcp: '/mcp',
					},
				}),
				{
					headers: {
						'Content-Type': 'application/json',
						...corsHeaders,
					},
				}
			);
		}

		const apiKeyValidation = validateApiKey(request, env);
		if (!apiKeyValidation.valid) {
			const errorText = await apiKeyValidation.error!.text();
			logInfo('auth.failed', {
				method: request.method,
				pathname: url.pathname,
				status: apiKeyValidation.error!.status,
				response: errorText,
			});
			return new Response(errorText, {
				status: apiKeyValidation.error!.status,
				headers: {
					'Content-Type': 'application/json',
					...corsHeaders,
				},
			});
		}

		if (url.pathname === '/sse' && request.method === 'GET') {
			logInfo('route.matched', { endpoint: 'sse GET', method: request.method, pathname: url.pathname });
			const { readable, writable } = new TransformStream();
			const writer = writable.getWriter();
			const encoder = new TextEncoder();

			const sessionId: string = crypto.randomUUID().replace(/-/g, '');

			sseSessions.set(sessionId, { writer, encoder });
			logInfo('sse.session.created', { sessionId });

			(async () => {
				try {
					await writer.write(encoder.encode(`event: endpoint\ndata: /sse/message?sessionId=${sessionId}\n\n`));

					const keepAlive = setInterval(async () => {
						try {
							await writer.write(encoder.encode(': ping\n\n'));
						} catch {
							clearInterval(keepAlive);
							sseSessions.delete(sessionId);
						}
					}, CONFIG.keepAliveInterval);
				} catch (error) {
					logError('sse.session.error', error, { sessionId });
					sseSessions.delete(sessionId);
				}
			})();

			return new Response(readable, {
				headers: {
					'Content-Type': 'text/event-stream',
					'Cache-Control': 'no-cache',
					Connection: 'keep-alive',
					...corsHeaders,
				},
			});
		}

		if (url.pathname === '/sse' && request.method === 'POST') {
			logInfo('route.matched', { endpoint: 'sse POST', method: request.method, pathname: url.pathname });
			return handleMessage(request, corsHeaders, null, env, 'sse POST');
		}

		if (url.pathname === '/sse/message' && request.method === 'POST') {
			const sessionId = url.searchParams.get('sessionId');
			logInfo('route.matched', {
				endpoint: 'sse/message POST',
				method: request.method,
				pathname: url.pathname,
				sessionId,
			});

			const session = sseSessions.get(sessionId || '') ?? null;
			return handleMessage(request, corsHeaders, session, env, 'sse/message POST');
		}

		if (url.pathname === '/mcp' && (request.method === 'POST' || request.method === 'DELETE')) {
			logInfo('route.matched', { endpoint: `mcp ${request.method}`, method: request.method, pathname: url.pathname });
			return handleMcpRequest(request, corsHeaders, env);
		}

		logInfo('route.not_found', { method: request.method, pathname: url.pathname });
		return new Response('Not Found', {
			status: 404,
			headers: corsHeaders,
		});
	},
};

async function handleMcpRequest(request: Request, corsHeaders: Record<string, string>, env: Env): Promise<Response> {
	const sessionIdHeader = request.headers.get(MCP_SESSION_HEADER);

	if (request.method === 'DELETE') {
		if (sessionIdHeader && isValidMcpSessionId(sessionIdHeader)) {
			logInfo('mcp.session.terminated', { sessionId: sessionIdHeader, mode: 'stateless' });
			return new Response(null, { status: 200, headers: corsHeaders });
		}
		logInfo('mcp.session.terminate.invalid', { sessionId: sessionIdHeader });
		return new Response(null, { status: 404, headers: corsHeaders });
	}

	const body = await request.text();
	let message: { method?: string; id?: unknown };
	try {
		message = JSON.parse(body);
	} catch (parseError) {
		logError('mcp.parse.error', parseError, { endpoint: 'mcp POST', body });
		return new Response(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }), {
			status: 400,
			headers: { 'Content-Type': 'application/json', ...corsHeaders },
		});
	}

	let mcpSessionId: string | null = sessionIdHeader;

	if (message.method === 'initialize') {
		mcpSessionId = crypto.randomUUID();
		logInfo('mcp.session.created', { sessionId: mcpSessionId, mode: 'stateless' });
	} else if (!sessionIdHeader || !isValidMcpSessionId(sessionIdHeader)) {
		const errorMessage = sessionIdHeader ? 'Invalid Mcp-Session-Id' : 'Mcp-Session-Id header required';
		logInfo('mcp.session.invalid', { sessionId: sessionIdHeader, mcpMethod: message.method, status: 400 });
		return new Response(JSON.stringify({ error: errorMessage }), {
			status: 400,
			headers: { 'Content-Type': 'application/json', ...corsHeaders },
		});
	}

	const responseHeaders: Record<string, string> = { ...corsHeaders };
	if (mcpSessionId) {
		responseHeaders[MCP_SESSION_HEADER] = mcpSessionId;
	}

	logInfo('mcp.session.active', {
		sessionId: mcpSessionId,
		mcpMethod: message.method,
		isNewSession: message.method === 'initialize',
	});

	return handleMessageFromBody(body, responseHeaders, null, env, 'mcp POST', mcpSessionId);
}

async function handleMessage(
	request: Request,
	corsHeaders: Record<string, string>,
	session: Session | null,
	env: Env,
	endpointLabel = 'unknown'
) {
	const body = await request.text();
	return handleMessageFromBody(body, corsHeaders, session, env, endpointLabel, null);
}

async function handleMessageFromBody(
	body: string,
	corsHeaders: Record<string, string>,
	session: Session | null,
	env: Env,
	endpointLabel: string,
	mcpSessionId: string | null
) {
	try {
		logInfo('mcp.body.received', {
			endpoint: endpointLabel,
			bodyLength: body.length,
			body,
			mcpSessionId,
		});

		let message;
		try {
			message = JSON.parse(body);
		} catch (parseError) {
			logError('mcp.parse.error', parseError, { endpoint: endpointLabel, body });
			const errorResponse = {
				jsonrpc: '2.0',
				id: null,
				result: createErrorResult('Parse error'),
			};
			const responseBody = JSON.stringify(errorResponse);
			logInfo('mcp.response.sent', { endpoint: endpointLabel, status: 400, response: responseBody });
			return new Response(responseBody, {
				status: 400,
				headers: {
					'Content-Type': 'application/json',
					...corsHeaders,
				},
			});
		}

		const mcpMethod = message.method as string | undefined;
		logInfo('mcp.method.parsed', {
			endpoint: endpointLabel,
			mcpMethod,
			id: message.id ?? null,
			hasSseSession: session !== null,
			mcpSessionId,
		});

		let response: Record<string, unknown> | null = null;

		if (message.method === 'initialize') {
			response = {
				jsonrpc: '2.0',
				id: message.id,
				result: {
					protocolVersion: CONFIG.protocolVersion,
					capabilities: { tools: {} },
					serverInfo: {
						name: CONFIG.serverName,
						version: CONFIG.serverVersion,
					},
				},
			};
		} else if (message.method === 'tools/list') {
			response = {
				jsonrpc: '2.0',
				id: message.id,
				result: {
					tools: TOOLS.map((tool: Tool) => ({
						name: tool.name,
						description: tool.description,
						inputSchema: tool.inputSchema,
					})),
				},
			};
		} else if (message.method === 'tools/call') {
			const { name, arguments: args } = message.params;

			logInfo('mcp.tools.call', { endpoint: endpointLabel, toolName: name, arguments: args });

			const tool = TOOLS.find((t: Tool) => t.name === name);

			if (tool) {
				try {
					const result = await tool.handler(args, env);
					response = {
						jsonrpc: '2.0',
						id: message.id,
						result,
					};
					logInfo('mcp.tools.call.success', { endpoint: endpointLabel, toolName: name });
				} catch (toolError: unknown) {
					logError('mcp.tools.call.error', toolError, { endpoint: endpointLabel, toolName: name });
					const messageText = toolError instanceof Error ? toolError.message : 'Tool execution failed';
					response = {
						jsonrpc: '2.0',
						id: message.id,
						result: createErrorResult(messageText),
					};
				}
			} else {
				logInfo('mcp.tools.call.unknown', { endpoint: endpointLabel, toolName: name });
				const messageText = `Unknown tool: ${name}`;
				response = {
					jsonrpc: '2.0',
					id: message.id,
					result: createErrorResult(messageText),
				};
			}
		} else if (message.method === 'ping') {
			response = {
				jsonrpc: '2.0',
				id: message.id,
				result: {},
			};
		} else if (message.method === 'notifications/initialized') {
			logInfo('mcp.notification.initialized', { endpoint: endpointLabel });
			logInfo('mcp.response.sent', { endpoint: endpointLabel, status: 204, response: null });
			return new Response(null, {
				status: 204,
				headers: corsHeaders,
			});
		} else {
			logInfo('mcp.method.unknown', { endpoint: endpointLabel, mcpMethod: message.method });
			response = {
				jsonrpc: '2.0',
				id: message.id || null,
				result: createErrorResult(`Method not found: ${message.method}`),
			};
		}

		const responseBody = response ? JSON.stringify(response) : null;
		logInfo('mcp.response.sent', {
			endpoint: endpointLabel,
			mcpMethod,
			status: response ? 200 : 204,
			response: responseBody,
			viaSse: session !== null,
			mcpSessionId,
		});

		if (session && response) {
			try {
				await session.writer.write(session.encoder.encode(`data: ${JSON.stringify(response)}\n\n`));
				logInfo('mcp.response.sse.written', { endpoint: endpointLabel, mcpMethod });
			} catch (sseError) {
				logError('mcp.response.sse.error', sseError, { endpoint: endpointLabel, mcpMethod });
			}
		}

		if (response) {
			return new Response(responseBody!, {
				status: 200,
				headers: {
					'Content-Type': 'application/json',
					...corsHeaders,
				},
			});
		}

		return new Response(null, {
			status: 204,
			headers: corsHeaders,
		});
	} catch (error: unknown) {
		logError('mcp.handler.error', error, { endpoint: endpointLabel });
		const errorResponse = {
			jsonrpc: '2.0',
			id: null,
			result: createErrorResult(error instanceof Error ? error.message : 'Internal error'),
		};
		const responseBody = JSON.stringify(errorResponse);
		logInfo('mcp.response.sent', { endpoint: endpointLabel, status: 500, response: responseBody });
		return new Response(responseBody, {
			status: 500,
			headers: {
				'Content-Type': 'application/json',
				...corsHeaders,
			},
		});
	}
}
