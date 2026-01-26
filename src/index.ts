/**
 * ============================================================================
 * HIGHLEVEL MULTI-ACCOUNT MCP SERVER
 * ============================================================================
 * Enables AI agents to interact with all 32 HighLevel CRM sub-accounts
 * through a unified interface using existing OAuth tokens from Supabase.
 */

import {
	type HighLevelEnv,
	type ToolResult,
	executeHighLevelTool,
	resolveClientContext,
	makeHighLevelRequest,
	createSuccessResult,
	createErrorResult,
	getTokenCacheStats,
	getClientCacheStats,
} from './lib';

/**
 * ============================================================================
 * CUSTOMIZATION SECTION - Update these values for your MCP server
 * ============================================================================
 */
const CONFIG = {
	serverName: 'highlevel-multi-account-mcp',
	serverVersion: '1.0.0',
	serverDescription: 'HighLevel CRM Multi-Account MCP Server',
	protocolVersion: '2024-11-05',
	keepAliveInterval: 30000, // 30 seconds
	// API Key Authentication
	requireApiKey: true, // Set to false to disable API key requirement
	apiKeyHeader: 'X-API-Key' as 'X-API-Key' | 'Authorization', // Header name to check for API key (alternative: 'Authorization')
} as const;

/**
 * ============================================================================
 * TOOL DEFINITIONS - HighLevel CRM API Tools
 * ============================================================================
 * Each tool accepts either clientName or locationId to identify the account.
 * Tools follow the naming convention: category_action-name
 */

interface Tool {
	name: string;
	description: string;
	inputSchema: {
		type: string;
		properties: Record<string, unknown>;
		required: string[];
	};
	handler: (args: Record<string, unknown>, env: HighLevelEnv) => Promise<ToolResult>;
}

// Common input properties for client identification
const CLIENT_IDENTIFIER_PROPERTIES = {
	clientName: {
		type: 'string',
		description: 'Client business name (e.g., "ABC Remodeling"). Looks up the location ID from master_clients table.',
	},
	locationId: {
		type: 'string',
		description: 'HighLevel location ID (e.g., "LN27DIXpeAMiwdjXhDZw"). Use this if you know the exact location ID.',
	},
};

// Helper note for tool descriptions
const CLIENT_ID_NOTE = 'Requires either clientName OR locationId to identify the HighLevel account.';

/**
 * ============================================================================
 * CONTACTS TOOLS (10 tools)
 * ============================================================================
 */

const contactsTools: Tool[] = [
	{
		name: 'contacts_get-contact',
		description: `Fetch contact details by ID. ${CLIENT_ID_NOTE}`,
		inputSchema: {
			type: 'object',
			properties: {
				...CLIENT_IDENTIFIER_PROPERTIES,
				contactId: {
					type: 'string',
					description: 'The contact ID to fetch',
				},
			},
			required: ['contactId'],
		},
		handler: async (args, env) => {
			const contactId = args.contactId as string;
			return executeHighLevelTool(
				{ clientName: args.clientName as string, locationId: args.locationId as string },
				{ method: 'GET', endpoint: `/contacts/${contactId}` },
				env
			);
		},
	},
	{
		name: 'contacts_get-contacts',
		description: `List contacts for a location with optional filtering. ${CLIENT_ID_NOTE}`,
		inputSchema: {
			type: 'object',
			properties: {
				...CLIENT_IDENTIFIER_PROPERTIES,
				limit: {
					type: 'number',
					description: 'Maximum number of contacts to return (default: 20, max: 100)',
				},
				skip: {
					type: 'number',
					description: 'Number of contacts to skip for pagination',
				},
				query: {
					type: 'string',
					description: 'Search query to filter contacts by name, email, or phone',
				},
			},
			required: [],
		},
		handler: async (args, env) => {
			const context = await resolveClientContext({ clientName: args.clientName as string, locationId: args.locationId as string }, env);
			return executeHighLevelTool(
				{ locationId: context.locationId },
				{
					method: 'GET',
					endpoint: '/contacts/',
					queryParams: {
						locationId: context.locationId,
						limit: args.limit as number,
						skip: args.skip as number,
						query: args.query as string,
					},
				},
				env
			);
		},
	},
	// DISABLED: Write operation - uncomment to enable
	// {
	// 	name: 'contacts_create-contact',
	// 	description: `Create a new contact. ${CLIENT_ID_NOTE}`,
	// 	inputSchema: {
	// 		type: 'object',
	// 		properties: {
	// 			...CLIENT_IDENTIFIER_PROPERTIES,
	// 			firstName: { type: 'string', description: 'Contact first name' },
	// 			lastName: { type: 'string', description: 'Contact last name' },
	// 			email: { type: 'string', description: 'Contact email address' },
	// 			phone: { type: 'string', description: 'Contact phone number' },
	// 			tags: {
	// 				type: 'array',
	// 				items: { type: 'string' },
	// 				description: 'Tags to add to the contact',
	// 			},
	// 			source: { type: 'string', description: 'Lead source' },
	// 			customFields: {
	// 				type: 'array',
	// 				items: {
	// 					type: 'object',
	// 					properties: {
	// 						id: { type: 'string' },
	// 						value: { type: 'string' },
	// 					},
	// 				},
	// 				description: 'Custom field values',
	// 			},
	// 		},
	// 		required: [],
	// 	},
	// 	handler: async (args, env) => {
	// 		const context = await resolveClientContext({ clientName: args.clientName as string, locationId: args.locationId as string }, env);
	// 		const body: Record<string, unknown> = {
	// 			locationId: context.locationId,
	// 		};
	// 		if (args.firstName) body.firstName = args.firstName;
	// 		if (args.lastName) body.lastName = args.lastName;
	// 		if (args.email) body.email = args.email;
	// 		if (args.phone) body.phone = args.phone;
	// 		if (args.tags) body.tags = args.tags;
	// 		if (args.source) body.source = args.source;
	// 		if (args.customFields) body.customFields = args.customFields;

	// 		return executeHighLevelTool({ locationId: context.locationId }, { method: 'POST', endpoint: '/contacts/', body }, env);
	// 	},
	// },
	// DISABLED: Write operation - uncomment to enable
	// {
	// 	name: 'contacts_update-contact',
	// 	description: `Update an existing contact. ${CLIENT_ID_NOTE}`,
	// 	inputSchema: {
	// 		type: 'object',
	// 		properties: {
	// 			...CLIENT_IDENTIFIER_PROPERTIES,
	// 			contactId: { type: 'string', description: 'The contact ID to update' },
	// 			firstName: { type: 'string', description: 'Contact first name' },
	// 			lastName: { type: 'string', description: 'Contact last name' },
	// 			email: { type: 'string', description: 'Contact email address' },
	// 			phone: { type: 'string', description: 'Contact phone number' },
	// 			tags: {
	// 				type: 'array',
	// 				items: { type: 'string' },
	// 				description: 'Tags to set on the contact',
	// 			},
	// 			customFields: {
	// 				type: 'array',
	// 				items: {
	// 					type: 'object',
	// 					properties: {
	// 						id: { type: 'string' },
	// 						value: { type: 'string' },
	// 					},
	// 				},
	// 				description: 'Custom field values',
	// 			},
	// 		},
	// 		required: ['contactId'],
	// 	},
	// 	handler: async (args, env) => {
	// 		const contactId = args.contactId as string;
	// 		const body: Record<string, unknown> = {};
	// 		if (args.firstName) body.firstName = args.firstName;
	// 		if (args.lastName) body.lastName = args.lastName;
	// 		if (args.email) body.email = args.email;
	// 		if (args.phone) body.phone = args.phone;
	// 		if (args.tags) body.tags = args.tags;
	// 		if (args.customFields) body.customFields = args.customFields;

	// 		return executeHighLevelTool(
	// 			{ clientName: args.clientName as string, locationId: args.locationId as string },
	// 			{ method: 'PUT', endpoint: `/contacts/${contactId}`, body },
	// 			env
	// 		);
	// 	},
	// },
	// DISABLED: Write operation - uncomment to enable
	// {
	// 	name: 'contacts_upsert-contact',
	// 	description: `Create or update a contact (upsert by email/phone). ${CLIENT_ID_NOTE}`,
	// 	inputSchema: {
	// 		type: 'object',
	// 		properties: {
	// 			...CLIENT_IDENTIFIER_PROPERTIES,
	// 			firstName: { type: 'string', description: 'Contact first name' },
	// 			lastName: { type: 'string', description: 'Contact last name' },
	// 			email: { type: 'string', description: 'Contact email address (used for matching)' },
	// 			phone: { type: 'string', description: 'Contact phone number (used for matching)' },
	// 			tags: {
	// 				type: 'array',
	// 				items: { type: 'string' },
	// 				description: 'Tags to add to the contact',
	// 			},
	// 			source: { type: 'string', description: 'Lead source' },
	// 		},
	// 		required: [],
	// 	},
	// 	handler: async (args, env) => {
	// 		const context = await resolveClientContext({ clientName: args.clientName as string, locationId: args.locationId as string }, env);
	// 		const body: Record<string, unknown> = {
	// 			locationId: context.locationId,
	// 		};
	// 		if (args.firstName) body.firstName = args.firstName;
	// 		if (args.lastName) body.lastName = args.lastName;
	// 		if (args.email) body.email = args.email;
	// 		if (args.phone) body.phone = args.phone;
	// 		if (args.tags) body.tags = args.tags;
	// 		if (args.source) body.source = args.source;

	// 		return executeHighLevelTool({ locationId: context.locationId }, { method: 'POST', endpoint: '/contacts/upsert', body }, env);
	// 	},
	// },
	// DISABLED: Write operation - uncomment to enable
	// {
	// 	name: 'contacts_add-tags',
	// 	description: `Add tags to a contact. ${CLIENT_ID_NOTE}`,
	// 	inputSchema: {
	// 		type: 'object',
	// 		properties: {
	// 			...CLIENT_IDENTIFIER_PROPERTIES,
	// 			contactId: { type: 'string', description: 'The contact ID' },
	// 			tags: {
	// 				type: 'array',
	// 				items: { type: 'string' },
	// 				description: 'Tags to add',
	// 			},
	// 		},
	// 		required: ['contactId', 'tags'],
	// 	},
	// 	handler: async (args, env) => {
	// 		const contactId = args.contactId as string;
	// 		return executeHighLevelTool(
	// 			{ clientName: args.clientName as string, locationId: args.locationId as string },
	// 			{ method: 'POST', endpoint: `/contacts/${contactId}/tags`, body: { tags: args.tags } },
	// 			env
	// 		);
	// 	},
	// },
	// DISABLED: Write operation - uncomment to enable
	// {
	// 	name: 'contacts_remove-tags',
	// 	description: `Remove tags from a contact. ${CLIENT_ID_NOTE}`,
	// 	inputSchema: {
	// 		type: 'object',
	// 		properties: {
	// 			...CLIENT_IDENTIFIER_PROPERTIES,
	// 			contactId: { type: 'string', description: 'The contact ID' },
	// 			tags: {
	// 				type: 'array',
	// 				items: { type: 'string' },
	// 				description: 'Tags to remove',
	// 			},
	// 		},
	// 		required: ['contactId', 'tags'],
	// 	},
	// 	handler: async (args, env) => {
	// 		const contactId = args.contactId as string;
	// 		return executeHighLevelTool(
	// 			{ clientName: args.clientName as string, locationId: args.locationId as string },
	// 			{ method: 'DELETE', endpoint: `/contacts/${contactId}/tags`, body: { tags: args.tags } },
	// 			env
	// 		);
	// 	},
	// },
	{
		name: 'contacts_get-all-tasks',
		description: `Get tasks for a contact. ${CLIENT_ID_NOTE}`,
		inputSchema: {
			type: 'object',
			properties: {
				...CLIENT_IDENTIFIER_PROPERTIES,
				contactId: { type: 'string', description: 'The contact ID' },
			},
			required: ['contactId'],
		},
		handler: async (args, env) => {
			const contactId = args.contactId as string;
			return executeHighLevelTool(
				{ clientName: args.clientName as string, locationId: args.locationId as string },
				{ method: 'GET', endpoint: `/contacts/${contactId}/tasks` },
				env
			);
		},
	},
];

/**
 * ============================================================================
 * CALENDARS TOOLS (2 tools)
 * ============================================================================
 */

const calendarsTools: Tool[] = [
	{
		name: 'calendars_get-calendar-events',
		description: `Get calendar events for a location. ${CLIENT_ID_NOTE}`,
		inputSchema: {
			type: 'object',
			properties: {
				...CLIENT_IDENTIFIER_PROPERTIES,
				startTime: { type: 'string', description: 'Start time in ISO 8601 format (e.g., 2024-01-01T00:00:00Z)' },
				endTime: { type: 'string', description: 'End time in ISO 8601 format' },
				calendarId: { type: 'string', description: 'Optional calendar ID to filter events' },
			},
			required: ['startTime', 'endTime'],
		},
		handler: async (args, env) => {
			const context = await resolveClientContext({ clientName: args.clientName as string, locationId: args.locationId as string }, env);
			return executeHighLevelTool(
				{ locationId: context.locationId },
				{
					method: 'GET',
					endpoint: '/calendars/events',
					queryParams: {
						locationId: context.locationId,
						startTime: args.startTime as string,
						endTime: args.endTime as string,
						calendarId: args.calendarId as string,
					},
				},
				env
			);
		},
	},
	{
		name: 'calendars_get-appointment-notes',
		description: `Get notes for a specific appointment. ${CLIENT_ID_NOTE}`,
		inputSchema: {
			type: 'object',
			properties: {
				...CLIENT_IDENTIFIER_PROPERTIES,
				appointmentId: { type: 'string', description: 'The appointment ID' },
			},
			required: ['appointmentId'],
		},
		handler: async (args, env) => {
			const appointmentId = args.appointmentId as string;
			return executeHighLevelTool(
				{ clientName: args.clientName as string, locationId: args.locationId as string },
				{ method: 'GET', endpoint: `/calendars/appointments/${appointmentId}/notes` },
				env
			);
		},
	},
];

/**
 * ============================================================================
 * CONVERSATIONS TOOLS (3 tools)
 * ============================================================================
 */

const conversationsTools: Tool[] = [
	{
		name: 'conversations_search-conversation',
		description: `Search and filter conversations. ${CLIENT_ID_NOTE}`,
		inputSchema: {
			type: 'object',
			properties: {
				...CLIENT_IDENTIFIER_PROPERTIES,
				contactId: { type: 'string', description: 'Filter by contact ID' },
				assignedTo: { type: 'string', description: 'Filter by assigned user ID' },
				status: {
					type: 'string',
					enum: ['all', 'read', 'unread', 'starred'],
					description: 'Filter by conversation status',
				},
				limit: { type: 'number', description: 'Maximum results to return' },
			},
			required: [],
		},
		handler: async (args, env) => {
			const context = await resolveClientContext({ clientName: args.clientName as string, locationId: args.locationId as string }, env);
			return executeHighLevelTool(
				{ locationId: context.locationId },
				{
					method: 'GET',
					endpoint: '/conversations/search',
					queryParams: {
						locationId: context.locationId,
						contactId: args.contactId as string,
						assignedTo: args.assignedTo as string,
						status: args.status as string,
						limit: args.limit as number,
					},
				},
				env
			);
		},
	},
	{
		name: 'conversations_get-messages',
		description: `Get messages from a conversation. ${CLIENT_ID_NOTE}`,
		inputSchema: {
			type: 'object',
			properties: {
				...CLIENT_IDENTIFIER_PROPERTIES,
				conversationId: { type: 'string', description: 'The conversation ID' },
				limit: { type: 'number', description: 'Maximum messages to return' },
			},
			required: ['conversationId'],
		},
		handler: async (args, env) => {
			const conversationId = args.conversationId as string;
			return executeHighLevelTool(
				{ clientName: args.clientName as string, locationId: args.locationId as string },
				{
					method: 'GET',
					endpoint: `/conversations/${conversationId}/messages`,
					queryParams: { limit: args.limit as number },
				},
				env
			);
		},
	},
	// DISABLED: Write operation - uncomment to enable
	// {
	// 	name: 'conversations_send-a-new-message',
	// 	description: `Send a new SMS, Email, or WhatsApp message to a contact. ${CLIENT_ID_NOTE}`,
	// 	inputSchema: {
	// 		type: 'object',
	// 		properties: {
	// 			...CLIENT_IDENTIFIER_PROPERTIES,
	// 			contactId: { type: 'string', description: 'The contact ID to message' },
	// 			type: {
	// 				type: 'string',
	// 				enum: ['SMS', 'Email', 'WhatsApp', 'GMB', 'FB', 'IG'],
	// 				description: 'Message type/channel',
	// 			},
	// 			message: { type: 'string', description: 'Message content (for SMS/WhatsApp)' },
	// 			subject: { type: 'string', description: 'Email subject (for Email type)' },
	// 			html: { type: 'string', description: 'HTML body (for Email type)' },
	// 		},
	// 		required: ['contactId', 'type'],
	// 	},
	// 	handler: async (args, env) => {
	// 		const context = await resolveClientContext({ clientName: args.clientName as string, locationId: args.locationId as string }, env);
	// 		const body: Record<string, unknown> = {
	// 			type: args.type,
	// 			contactId: args.contactId,
	// 		};
	// 		if (args.message) body.message = args.message;
	// 		if (args.subject) body.subject = args.subject;
	// 		if (args.html) body.html = args.html;

	// 		return executeHighLevelTool({ locationId: context.locationId }, { method: 'POST', endpoint: '/conversations/messages', body }, env);
	// 	},
	// },
];

/**
 * ============================================================================
 * OPPORTUNITIES TOOLS (4 tools)
 * ============================================================================
 */

const opportunitiesTools: Tool[] = [
	{
		name: 'opportunities_search-opportunity',
		description: `Search opportunities by criteria. ${CLIENT_ID_NOTE}`,
		inputSchema: {
			type: 'object',
			properties: {
				...CLIENT_IDENTIFIER_PROPERTIES,
				pipelineId: { type: 'string', description: 'Filter by pipeline ID' },
				stageId: { type: 'string', description: 'Filter by stage ID' },
				status: {
					type: 'string',
					enum: ['open', 'won', 'lost', 'abandoned', 'all'],
					description: 'Filter by opportunity status',
				},
				assignedTo: { type: 'string', description: 'Filter by assigned user ID' },
				contactId: { type: 'string', description: 'Filter by contact ID' },
				query: { type: 'string', description: 'Search query' },
				limit: { type: 'number', description: 'Maximum results to return' },
			},
			required: [],
		},
		handler: async (args, env) => {
			const context = await resolveClientContext({ clientName: args.clientName as string, locationId: args.locationId as string }, env);
			return executeHighLevelTool(
				{ locationId: context.locationId },
				{
					method: 'GET',
					endpoint: '/opportunities/search',
					queryParams: {
						location_id: context.locationId,
						pipeline_id: args.pipelineId as string,
						stage_id: args.stageId as string,
						status: args.status as string,
						assigned_to: args.assignedTo as string,
						contact_id: args.contactId as string,
						q: args.query as string,
						limit: args.limit as number,
					},
				},
				env
			);
		},
	},
	{
		name: 'opportunities_get-opportunity',
		description: `Get opportunity details by ID. ${CLIENT_ID_NOTE}`,
		inputSchema: {
			type: 'object',
			properties: {
				...CLIENT_IDENTIFIER_PROPERTIES,
				opportunityId: { type: 'string', description: 'The opportunity ID' },
			},
			required: ['opportunityId'],
		},
		handler: async (args, env) => {
			const opportunityId = args.opportunityId as string;
			return executeHighLevelTool(
				{ clientName: args.clientName as string, locationId: args.locationId as string },
				{ method: 'GET', endpoint: `/opportunities/${opportunityId}` },
				env
			);
		},
	},
	// DISABLED: Write operation - uncomment to enable
	// {
	// 	name: 'opportunities_update-opportunity',
	// 	description: `Update an existing opportunity. ${CLIENT_ID_NOTE}`,
	// 	inputSchema: {
	// 		type: 'object',
	// 		properties: {
	// 			...CLIENT_IDENTIFIER_PROPERTIES,
	// 			opportunityId: { type: 'string', description: 'The opportunity ID' },
	// 			name: { type: 'string', description: 'Opportunity name' },
	// 			status: {
	// 				type: 'string',
	// 				enum: ['open', 'won', 'lost', 'abandoned'],
	// 				description: 'Opportunity status',
	// 			},
	// 			stageId: { type: 'string', description: 'Pipeline stage ID' },
	// 			monetaryValue: { type: 'number', description: 'Deal value' },
	// 			assignedTo: { type: 'string', description: 'User ID to assign' },
	// 		},
	// 		required: ['opportunityId'],
	// 	},
	// 	handler: async (args, env) => {
	// 		const opportunityId = args.opportunityId as string;
	// 		const body: Record<string, unknown> = {};
	// 		if (args.name) body.name = args.name;
	// 		if (args.status) body.status = args.status;
	// 		if (args.stageId) body.pipelineStageId = args.stageId;
	// 		if (args.monetaryValue !== undefined) body.monetaryValue = args.monetaryValue;
	// 		if (args.assignedTo) body.assignedTo = args.assignedTo;

	// 		return executeHighLevelTool(
	// 			{ clientName: args.clientName as string, locationId: args.locationId as string },
	// 			{ method: 'PUT', endpoint: `/opportunities/${opportunityId}`, body },
	// 			env
	// 		);
	// 	},
	// },
	{
		name: 'opportunities_get-pipelines',
		description: `Get all pipelines for a location. ${CLIENT_ID_NOTE}`,
		inputSchema: {
			type: 'object',
			properties: {
				...CLIENT_IDENTIFIER_PROPERTIES,
			},
			required: [],
		},
		handler: async (args, env) => {
			const context = await resolveClientContext({ clientName: args.clientName as string, locationId: args.locationId as string }, env);
			return executeHighLevelTool(
				{ locationId: context.locationId },
				{
					method: 'GET',
					endpoint: '/opportunities/pipelines',
					queryParams: { locationId: context.locationId },
				},
				env
			);
		},
	},
];

/**
 * ============================================================================
 * LOCATIONS TOOLS (2 tools)
 * ============================================================================
 */

const locationsTools: Tool[] = [
	{
		name: 'locations_get-location',
		description: `Get location/sub-account details. ${CLIENT_ID_NOTE}`,
		inputSchema: {
			type: 'object',
			properties: {
				...CLIENT_IDENTIFIER_PROPERTIES,
			},
			required: [],
		},
		handler: async (args, env) => {
			const context = await resolveClientContext({ clientName: args.clientName as string, locationId: args.locationId as string }, env);
			return executeHighLevelTool({ locationId: context.locationId }, { method: 'GET', endpoint: `/locations/${context.locationId}` }, env);
		},
	},
	{
		name: 'locations_get-custom-fields',
		description: `Get custom field definitions for a location. ${CLIENT_ID_NOTE}`,
		inputSchema: {
			type: 'object',
			properties: {
				...CLIENT_IDENTIFIER_PROPERTIES,
			},
			required: [],
		},
		handler: async (args, env) => {
			const context = await resolveClientContext({ clientName: args.clientName as string, locationId: args.locationId as string }, env);
			return executeHighLevelTool({ locationId: context.locationId }, { method: 'GET', endpoint: `/locations/${context.locationId}/customFields` }, env);
		},
	},
];

/**
 * ============================================================================
 * PAYMENTS TOOLS (2 tools)
 * ============================================================================
 */

const paymentsTools: Tool[] = [
	{
		name: 'payments_get-order-by-id',
		description: `Get payment order details by ID. ${CLIENT_ID_NOTE}`,
		inputSchema: {
			type: 'object',
			properties: {
				...CLIENT_IDENTIFIER_PROPERTIES,
				orderId: { type: 'string', description: 'The order ID' },
			},
			required: ['orderId'],
		},
		handler: async (args, env) => {
			const orderId = args.orderId as string;
			const context = await resolveClientContext({ clientName: args.clientName as string, locationId: args.locationId as string }, env);
			return executeHighLevelTool(
				{ locationId: context.locationId },
				{
					method: 'GET',
					endpoint: `/payments/orders/${orderId}`,
					queryParams: { altId: context.locationId, altType: 'location' },
				},
				env
			);
		},
	},
	{
		name: 'payments_list-transactions',
		description: `List payment transactions. ${CLIENT_ID_NOTE}`,
		inputSchema: {
			type: 'object',
			properties: {
				...CLIENT_IDENTIFIER_PROPERTIES,
				startAt: { type: 'string', description: 'Start date in ISO format' },
				endAt: { type: 'string', description: 'End date in ISO format' },
				limit: { type: 'number', description: 'Maximum results' },
				offset: { type: 'number', description: 'Pagination offset' },
			},
			required: [],
		},
		handler: async (args, env) => {
			const context = await resolveClientContext({ clientName: args.clientName as string, locationId: args.locationId as string }, env);
			return executeHighLevelTool(
				{ locationId: context.locationId },
				{
					method: 'GET',
					endpoint: '/payments/transactions',
					queryParams: {
						altId: context.locationId,
						altType: 'location',
						startAt: args.startAt as string,
						endAt: args.endAt as string,
						limit: args.limit as number,
						offset: args.offset as number,
					},
				},
				env
			);
		},
	},
];

/**
 * ============================================================================
 * BLOGS TOOLS (7 tools)
 * ============================================================================
 */

const blogsTools: Tool[] = [
	{
		name: 'blogs_get-blogs',
		description: `Get all blogs for a location. ${CLIENT_ID_NOTE}`,
		inputSchema: {
			type: 'object',
			properties: {
				...CLIENT_IDENTIFIER_PROPERTIES,
				limit: { type: 'number', description: 'Maximum results' },
				skip: { type: 'number', description: 'Pagination offset' },
			},
			required: [],
		},
		handler: async (args, env) => {
			const context = await resolveClientContext({ clientName: args.clientName as string, locationId: args.locationId as string }, env);
			return executeHighLevelTool(
				{ locationId: context.locationId },
				{
					method: 'GET',
					endpoint: '/blogs/',
					queryParams: {
						locationId: context.locationId,
						limit: args.limit as number,
						skip: args.skip as number,
					},
				},
				env
			);
		},
	},
	{
		name: 'blogs_get-blog-post',
		description: `Get blog posts by blog ID. ${CLIENT_ID_NOTE}`,
		inputSchema: {
			type: 'object',
			properties: {
				...CLIENT_IDENTIFIER_PROPERTIES,
				blogId: { type: 'string', description: 'The blog ID' },
				limit: { type: 'number', description: 'Maximum results' },
				offset: { type: 'number', description: 'Pagination offset' },
			},
			required: ['blogId'],
		},
		handler: async (args, env) => {
			const blogId = args.blogId as string;
			const context = await resolveClientContext({ clientName: args.clientName as string, locationId: args.locationId as string }, env);
			return executeHighLevelTool(
				{ locationId: context.locationId },
				{
					method: 'GET',
					endpoint: `/blogs/${blogId}/posts`,
					queryParams: {
						locationId: context.locationId,
						limit: args.limit as number,
						offset: args.offset as number,
					},
				},
				env
			);
		},
	},
	// DISABLED: Write operation - uncomment to enable
	// {
	// 	name: 'blogs_create-blog-post',
	// 	description: `Create a new blog post. ${CLIENT_ID_NOTE}`,
	// 	inputSchema: {
	// 		type: 'object',
	// 		properties: {
	// 			...CLIENT_IDENTIFIER_PROPERTIES,
	// 			blogId: { type: 'string', description: 'The blog ID to create the post in' },
	// 			title: { type: 'string', description: 'Post title' },
	// 			content: { type: 'string', description: 'Post content (HTML)' },
	// 			slug: { type: 'string', description: 'URL slug' },
	// 			status: {
	// 				type: 'string',
	// 				enum: ['draft', 'published'],
	// 				description: 'Post status',
	// 			},
	// 			authorId: { type: 'string', description: 'Author ID' },
	// 			categoryIds: {
	// 				type: 'array',
	// 				items: { type: 'string' },
	// 				description: 'Category IDs',
	// 			},
	// 		},
	// 		required: ['blogId', 'title', 'content'],
	// 	},
	// 	handler: async (args, env) => {
	// 		const blogId = args.blogId as string;
	// 		const context = await resolveClientContext({ clientName: args.clientName as string, locationId: args.locationId as string }, env);
	// 		const body: Record<string, unknown> = {
	// 			locationId: context.locationId,
	// 			title: args.title,
	// 			content: args.content,
	// 		};
	// 		if (args.slug) body.slug = args.slug;
	// 		if (args.status) body.status = args.status;
	// 		if (args.authorId) body.authorId = args.authorId;
	// 		if (args.categoryIds) body.categoryIds = args.categoryIds;

	// 		return executeHighLevelTool({ locationId: context.locationId }, { method: 'POST', endpoint: `/blogs/${blogId}/posts`, body }, env);
	// 	},
	// },
	// DISABLED: Write operation - uncomment to enable
	// {
	// 	name: 'blogs_update-blog-post',
	// 	description: `Update an existing blog post. ${CLIENT_ID_NOTE}`,
	// 	inputSchema: {
	// 		type: 'object',
	// 		properties: {
	// 			...CLIENT_IDENTIFIER_PROPERTIES,
	// 			blogId: { type: 'string', description: 'The blog ID' },
	// 			postId: { type: 'string', description: 'The post ID' },
	// 			title: { type: 'string', description: 'Post title' },
	// 			content: { type: 'string', description: 'Post content (HTML)' },
	// 			slug: { type: 'string', description: 'URL slug' },
	// 			status: {
	// 				type: 'string',
	// 				enum: ['draft', 'published'],
	// 				description: 'Post status',
	// 			},
	// 		},
	// 		required: ['blogId', 'postId'],
	// 	},
	// 	handler: async (args, env) => {
	// 		const blogId = args.blogId as string;
	// 		const postId = args.postId as string;
	// 		const body: Record<string, unknown> = {};
	// 		if (args.title) body.title = args.title;
	// 		if (args.content) body.content = args.content;
	// 		if (args.slug) body.slug = args.slug;
	// 		if (args.status) body.status = args.status;

	// 		return executeHighLevelTool(
	// 			{ clientName: args.clientName as string, locationId: args.locationId as string },
	// 			{ method: 'PUT', endpoint: `/blogs/${blogId}/posts/${postId}`, body },
	// 			env
	// 		);
	// 	},
	// },
	{
		name: 'blogs_check-url-slug-exists',
		description: `Check if a blog URL slug already exists. ${CLIENT_ID_NOTE}`,
		inputSchema: {
			type: 'object',
			properties: {
				...CLIENT_IDENTIFIER_PROPERTIES,
				slug: { type: 'string', description: 'The URL slug to check' },
			},
			required: ['slug'],
		},
		handler: async (args, env) => {
			const context = await resolveClientContext({ clientName: args.clientName as string, locationId: args.locationId as string }, env);
			return executeHighLevelTool(
				{ locationId: context.locationId },
				{
					method: 'GET',
					endpoint: '/blogs/slug-exists',
					queryParams: {
						locationId: context.locationId,
						slug: args.slug as string,
					},
				},
				env
			);
		},
	},
	{
		name: 'blogs_get-all-blog-authors-by-location',
		description: `Get all blog authors for a location. ${CLIENT_ID_NOTE}`,
		inputSchema: {
			type: 'object',
			properties: {
				...CLIENT_IDENTIFIER_PROPERTIES,
			},
			required: [],
		},
		handler: async (args, env) => {
			const context = await resolveClientContext({ clientName: args.clientName as string, locationId: args.locationId as string }, env);
			return executeHighLevelTool({ locationId: context.locationId }, { method: 'GET', endpoint: `/locations/${context.locationId}/blogs/authors` }, env);
		},
	},
	{
		name: 'blogs_get-all-categories-by-location',
		description: `Get all blog categories for a location. ${CLIENT_ID_NOTE}`,
		inputSchema: {
			type: 'object',
			properties: {
				...CLIENT_IDENTIFIER_PROPERTIES,
			},
			required: [],
		},
		handler: async (args, env) => {
			const context = await resolveClientContext({ clientName: args.clientName as string, locationId: args.locationId as string }, env);
			return executeHighLevelTool(
				{ locationId: context.locationId },
				{ method: 'GET', endpoint: `/locations/${context.locationId}/blogs/categories` },
				env
			);
		},
	},
];

/**
 * ============================================================================
 * EMAILS TOOLS (2 tools)
 * ============================================================================
 */

const emailsTools: Tool[] = [
	{
		name: 'emails_fetch-template',
		description: `Get email templates for a location. ${CLIENT_ID_NOTE}`,
		inputSchema: {
			type: 'object',
			properties: {
				...CLIENT_IDENTIFIER_PROPERTIES,
			},
			required: [],
		},
		handler: async (args, env) => {
			const context = await resolveClientContext({ clientName: args.clientName as string, locationId: args.locationId as string }, env);
			return executeHighLevelTool({ locationId: context.locationId }, { method: 'GET', endpoint: `/locations/${context.locationId}/templates` }, env);
		},
	},
	// DISABLED: Write operation - uncomment to enable
	// {
	// 	name: 'emails_create-template',
	// 	description: `Create a new email template. ${CLIENT_ID_NOTE}`,
	// 	inputSchema: {
	// 		type: 'object',
	// 		properties: {
	// 			...CLIENT_IDENTIFIER_PROPERTIES,
	// 			name: { type: 'string', description: 'Template name' },
	// 			subject: { type: 'string', description: 'Email subject line' },
	// 			body: { type: 'string', description: 'Email body (HTML)' },
	// 		},
	// 		required: ['name', 'subject', 'body'],
	// 	},
	// 	handler: async (args, env) => {
	// 		const context = await resolveClientContext({ clientName: args.clientName as string, locationId: args.locationId as string }, env);
	// 		return executeHighLevelTool(
	// 			{ locationId: context.locationId },
	// 			{
	// 				method: 'POST',
	// 				endpoint: `/locations/${context.locationId}/templates`,
	// 				body: {
	// 					name: args.name,
	// 					subject: args.subject,
	// 					body: args.body,
	// 				},
	// 			},
	// 			env
	// 		);
	// 	},
	// },
];

/**
 * ============================================================================
 * SOCIAL MEDIA TOOLS (6 tools)
 * ============================================================================
 */

const socialMediaTools: Tool[] = [
	{
		name: 'socialmediaposting_get-account',
		description: `Get connected social media accounts. ${CLIENT_ID_NOTE}`,
		inputSchema: {
			type: 'object',
			properties: {
				...CLIENT_IDENTIFIER_PROPERTIES,
			},
			required: [],
		},
		handler: async (args, env) => {
			const context = await resolveClientContext({ clientName: args.clientName as string, locationId: args.locationId as string }, env);
			return executeHighLevelTool(
				{ locationId: context.locationId },
				{
					method: 'GET',
					endpoint: '/social-media-posting/oauth/accounts',
					queryParams: { locationId: context.locationId },
				},
				env
			);
		},
	},
	{
		name: 'socialmediaposting_get-social-media-statistics',
		description: `Get social media analytics. ${CLIENT_ID_NOTE}`,
		inputSchema: {
			type: 'object',
			properties: {
				...CLIENT_IDENTIFIER_PROPERTIES,
				startDate: { type: 'string', description: 'Start date (YYYY-MM-DD)' },
				endDate: { type: 'string', description: 'End date (YYYY-MM-DD)' },
			},
			required: ['startDate', 'endDate'],
		},
		handler: async (args, env) => {
			const context = await resolveClientContext({ clientName: args.clientName as string, locationId: args.locationId as string }, env);
			return executeHighLevelTool(
				{ locationId: context.locationId },
				{
					method: 'GET',
					endpoint: '/social-media-posting/analytics',
					queryParams: {
						locationId: context.locationId,
						startDate: args.startDate as string,
						endDate: args.endDate as string,
					},
				},
				env
			);
		},
	},
	// DISABLED: Write operation - uncomment to enable
	// {
	// 	name: 'socialmediaposting_create-post',
	// 	description: `Create a social media post. ${CLIENT_ID_NOTE}`,
	// 	inputSchema: {
	// 		type: 'object',
	// 		properties: {
	// 			...CLIENT_IDENTIFIER_PROPERTIES,
	// 			accountIds: {
	// 				type: 'array',
	// 				items: { type: 'string' },
	// 				description: 'Social media account IDs to post to',
	// 			},
	// 			content: { type: 'string', description: 'Post content/caption' },
	// 			mediaUrls: {
	// 				type: 'array',
	// 				items: { type: 'string' },
	// 				description: 'Media URLs to attach',
	// 			},
	// 			scheduleTime: { type: 'string', description: 'Schedule time in ISO format (optional, posts immediately if not set)' },
	// 		},
	// 		required: ['accountIds', 'content'],
	// 	},
	// 	handler: async (args, env) => {
	// 		const context = await resolveClientContext({ clientName: args.clientName as string, locationId: args.locationId as string }, env);
	// 		const body: Record<string, unknown> = {
	// 			locationId: context.locationId,
	// 			accountIds: args.accountIds,
	// 			content: args.content,
	// 		};
	// 		if (args.mediaUrls) body.mediaUrls = args.mediaUrls;
	// 		if (args.scheduleTime) body.scheduleTime = args.scheduleTime;

	// 		return executeHighLevelTool({ locationId: context.locationId }, { method: 'POST', endpoint: '/social-media-posting/post', body }, env);
	// 	},
	// },
	{
		name: 'socialmediaposting_get-post',
		description: `Get a social media post by ID. ${CLIENT_ID_NOTE}`,
		inputSchema: {
			type: 'object',
			properties: {
				...CLIENT_IDENTIFIER_PROPERTIES,
				postId: { type: 'string', description: 'The post ID' },
			},
			required: ['postId'],
		},
		handler: async (args, env) => {
			const postId = args.postId as string;
			return executeHighLevelTool(
				{ clientName: args.clientName as string, locationId: args.locationId as string },
				{ method: 'GET', endpoint: `/social-media-posting/post/${postId}` },
				env
			);
		},
	},
	{
		name: 'socialmediaposting_get-posts',
		description: `List all social media posts. ${CLIENT_ID_NOTE}`,
		inputSchema: {
			type: 'object',
			properties: {
				...CLIENT_IDENTIFIER_PROPERTIES,
				limit: { type: 'number', description: 'Maximum results' },
				skip: { type: 'number', description: 'Pagination offset' },
			},
			required: [],
		},
		handler: async (args, env) => {
			const context = await resolveClientContext({ clientName: args.clientName as string, locationId: args.locationId as string }, env);
			return executeHighLevelTool(
				{ locationId: context.locationId },
				{
					method: 'GET',
					endpoint: '/social-media-posting/posts',
					queryParams: {
						locationId: context.locationId,
						limit: args.limit as number,
						skip: args.skip as number,
					},
				},
				env
			);
		},
	},
	// DISABLED: Write operation - uncomment to enable
	// {
	// 	name: 'socialmediaposting_edit-post',
	// 	description: `Edit an existing social media post. ${CLIENT_ID_NOTE}`,
	// 	inputSchema: {
	// 		type: 'object',
	// 		properties: {
	// 			...CLIENT_IDENTIFIER_PROPERTIES,
	// 			postId: { type: 'string', description: 'The post ID' },
	// 			content: { type: 'string', description: 'Updated post content' },
	// 			scheduleTime: { type: 'string', description: 'New schedule time in ISO format' },
	// 		},
	// 		required: ['postId'],
	// 	},
	// 	handler: async (args, env) => {
	// 		const postId = args.postId as string;
	// 		const body: Record<string, unknown> = {};
	// 		if (args.content) body.content = args.content;
	// 		if (args.scheduleTime) body.scheduleTime = args.scheduleTime;

	// 		return executeHighLevelTool(
	// 			{ clientName: args.clientName as string, locationId: args.locationId as string },
	// 			{ method: 'PUT', endpoint: `/social-media-posting/post/${postId}`, body },
	// 			env
	// 		);
	// 	},
	// },
];

/**
 * ============================================================================
 * UTILITY TOOLS (2 tools) - For debugging and cache management
 * ============================================================================
 */

const utilityTools: Tool[] = [
	{
		name: 'cache_get-stats',
		description: 'Get cache statistics for debugging. Shows token and client mapping cache status.',
		inputSchema: {
			type: 'object',
			properties: {},
			required: [],
		},
		handler: async () => {
			const tokenStats = getTokenCacheStats();
			const clientStats = getClientCacheStats();

			// Format cache stats in human-readable format
			const lines: string[] = ['Cache Statistics:'];

			lines.push(`\nToken Cache:`);
			lines.push(`  Cached tokens: ${tokenStats.size}`);
			if (tokenStats.entries.length > 0) {
				tokenStats.entries.forEach((entry) => {
					lines.push(`  - Location ${entry.locationId}: expires in ${entry.expiresIn}s`);
				});
			} else {
				lines.push(`  (empty)`);
			}

			lines.push(`\nClient Mapping Cache:`);
			lines.push(`  Cached mappings: ${clientStats.size}`);
			if (clientStats.entries.length > 0) {
				clientStats.entries.forEach((entry) => {
					lines.push(`  - "${entry.clientName}" -> ${entry.locationId}: expires in ${entry.expiresIn}s`);
				});
			} else {
				lines.push(`  (empty)`);
			}

			return {
				content: [{ type: 'text' as const, text: lines.join('\n') }],
			};
		},
	},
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

				// Format client list in human-readable format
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
];

/**
 * ============================================================================
 * COMBINED TOOLS ARRAY - 26 READ-ONLY tools (24 HighLevel + 2 Utility)
 * Note: 12 write/update/delete tools are commented out above for safety.
 * Uncomment them when ready to enable write operations.
 * ============================================================================
 */
const TOOLS: Tool[] = [
	...contactsTools,
	...calendarsTools,
	...conversationsTools,
	...opportunitiesTools,
	...locationsTools,
	...paymentsTools,
	...blogsTools,
	...emailsTools,
	...socialMediaTools,
	...utilityTools,
];

/**
 * ============================================================================
 * FRAMEWORK CODE - You typically don't need to modify below this line
 * ============================================================================
 */

/**
 * ============================================================================
 * API KEY VALIDATION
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

	// Check for API key in header
	let providedKey: string | null = null;

	if (CONFIG.apiKeyHeader === 'Authorization') {
		const authHeader = request.headers.get('Authorization');
		if (authHeader && authHeader.startsWith('Bearer ')) {
			providedKey = authHeader.substring(7);
		} else if (authHeader) {
			providedKey = authHeader; // Allow just the key without Bearer prefix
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

// Session interface for SSE connections
interface Session {
	writer: WritableStreamDefaultWriter<Uint8Array>;
	encoder: TextEncoder;
}

// Store active sessions
const sessions = new Map<string, Session>();

export default {
	async fetch(request: Request, env: Env): Promise<Response> {
		const url = new URL(request.url);

		// CORS headers - modify if you need to restrict origins
		const corsHeaders = {
			'Access-Control-Allow-Origin': '*', // Change to specific domain if needed
			'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
			'Access-Control-Allow-Headers': 'Content-Type, Accept, X-API-Key, Authorization',
		};

		console.log(`${request.method} ${url.pathname}`);

		// Handle CORS preflight
		if (request.method === 'OPTIONS') {
			return new Response(null, { headers: corsHeaders });
		}

		// Health check endpoint (no API key required)
		if (url.pathname === '/' || url.pathname === '') {
			return new Response(
				JSON.stringify({
					name: CONFIG.serverDescription,
					version: CONFIG.serverVersion,
					status: 'running',
					endpoints: {
						sse: '/sse',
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

		// Validate API key for all other endpoints (except health check)
		const apiKeyValidation = validateApiKey(request, env);
		if (!apiKeyValidation.valid) {
			const errorText = await apiKeyValidation.error!.text();
			return new Response(errorText, {
				status: apiKeyValidation.error!.status,
				headers: {
					'Content-Type': 'application/json',
					...corsHeaders,
				},
			});
		}

		// SSE endpoint - GET only
		if (url.pathname === '/sse' && request.method === 'GET') {
			const { readable, writable } = new TransformStream();
			const writer = writable.getWriter();
			const encoder = new TextEncoder();

			// Generate session ID
			const sessionId: string = crypto.randomUUID().replace(/-/g, '');

			// Store session
			sessions.set(sessionId, { writer, encoder });
			console.log('Created SSE session:', sessionId);

			// Send endpoint immediately
			(async () => {
				try {
					await writer.write(encoder.encode(`event: endpoint\ndata: /sse/message?sessionId=${sessionId}\n\n`));

					// Keep-alive ping
					const keepAlive = setInterval(async () => {
						try {
							await writer.write(encoder.encode(': ping\n\n'));
						} catch {
							clearInterval(keepAlive);
							sessions.delete(sessionId);
						}
					}, CONFIG.keepAliveInterval);
				} catch (error) {
					console.error('SSE error:', error);
					sessions.delete(sessionId);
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

		// Handle POST to /sse (some clients do this for direct HTTP)
		if (url.pathname === '/sse' && request.method === 'POST') {
			console.log('Received POST to /sse - redirecting to message handler');
			// Treat this as a direct message without session
			return handleMessage(request, corsHeaders, null, env);
		}

		// Messages endpoint with session
		if (url.pathname === '/sse/message' && request.method === 'POST') {
			const sessionId = url.searchParams.get('sessionId');
			console.log('Received POST to /sse/message with sessionId:', sessionId);

			const session = sessions.get(sessionId || '') ?? null;
			return handleMessage(request, corsHeaders, session, env);
		}

		return new Response('Not Found', {
			status: 404,
			headers: corsHeaders,
		});
	},
};

// Centralized message handler
async function handleMessage(request: Request, corsHeaders: Record<string, string>, session: Session | null, env: Env) {
	try {
		const body = await request.text();
		console.log('Received body:', body);

		let message;
		try {
			message = JSON.parse(body);
		} catch (parseError) {
			console.error('JSON parse error:', parseError);
			const errorResponse = {
				jsonrpc: '2.0',
				error: {
					code: -32700,
					message: 'Parse error',
				},
			};
			return new Response(JSON.stringify(errorResponse), {
				status: 400,
				headers: {
					'Content-Type': 'application/json',
					...corsHeaders,
				},
			});
		}

		console.log('Parsed message:', JSON.stringify(message));

		let response: Record<string, unknown> | null = null;

		// Handle initialize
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
		}
		// Handle tools/list
		else if (message.method === 'tools/list') {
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
		}
		// Handle tools/call
		else if (message.method === 'tools/call') {
			const { name, arguments: args } = message.params;

			// Find the tool by name
			const tool = TOOLS.find((t: Tool) => t.name === name);

			if (tool) {
				try {
					const result = await tool.handler(args, env);
					response = {
						jsonrpc: '2.0',
						id: message.id,
						result,
					};
				} catch (toolError: unknown) {
					response = {
						jsonrpc: '2.0',
						id: message.id,
						error: {
							code: -32603,
							message: toolError instanceof Error ? toolError.message : 'Tool execution failed',
						},
					};
				}
			} else {
				response = {
					jsonrpc: '2.0',
					id: message.id,
					error: {
						code: -32601,
						message: `Unknown tool: ${name}`,
					},
				};
			}
		}
		// Handle notifications/initialized
		else if (message.method === 'notifications/initialized') {
			console.log('Received initialized notification');
			return new Response(null, {
				status: 204,
				headers: corsHeaders,
			});
		} else {
			response = {
				jsonrpc: '2.0',
				id: message.id || null,
				error: {
					code: -32601,
					message: `Method not found: ${message.method}`,
				},
			};
		}

		console.log('Sending response:', JSON.stringify(response));

		// If we have a session, send via SSE
		if (session && response) {
			try {
				await session.writer.write(session.encoder.encode(`data: ${JSON.stringify(response)}\n\n`));
			} catch (sseError) {
				console.error('SSE write error:', sseError);
			}
		}

		// Always return response directly for HTTP
		if (response) {
			return new Response(JSON.stringify(response), {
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
		console.error('Message handling error:', error);
		const errorResponse = {
			jsonrpc: '2.0',
			error: {
				code: -32603,
				message: error instanceof Error ? error.message : 'Internal error',
			},
		};
		return new Response(JSON.stringify(errorResponse), {
			status: 500,
			headers: {
				'Content-Type': 'application/json',
				...corsHeaders,
			},
		});
	}
}
