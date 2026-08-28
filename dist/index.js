import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema, } from '@modelcontextprotocol/sdk/types.js';
import axios from 'axios';
import { readFileSync } from 'node:fs';
function loadEverythingConfig() {
    const fallback = { apiUrl: 'http://localhost:9090', auth: '' };
    try {
        const cfgPath = process.env.EVERYTHING_MCP_CONFIG || 'X:\\MCP\\superassistant-config.json';
        const raw = readFileSync(cfgPath, 'utf8');
        const cfg = JSON.parse(raw);
        const server = cfg?.mcpServers?.['everything-mcp'];
        return {
            apiUrl: process.env.EVERYTHING_API_URL || server?.env?.EVERYTHING_API_URL || fallback.apiUrl,
            auth: process.env.EVERYTHING_AUTH || server?.env?.EVERYTHING_AUTH || fallback.auth,
        };
    }
    catch {
        return {
            apiUrl: process.env.EVERYTHING_API_URL || fallback.apiUrl,
            auth: process.env.EVERYTHING_AUTH || fallback.auth,
        };
    }
}
const EVERYTHING_CONFIG = loadEverythingConfig();
const EVERYTHING_API_URL = EVERYTHING_CONFIG.apiUrl;
const EVERYTHING_AUTH = EVERYTHING_CONFIG.auth;
// Helper function to convert Windows FILETIME to ISO string
function filetimeToIso(filetime) {
    if (!filetime)
        return undefined;
    const filetimeNum = typeof filetime === 'string' ? Number.parseInt(filetime, 10) : filetime;
    if (!Number.isFinite(filetimeNum) || filetimeNum <= 0)
        return undefined;
    // FILETIME is 100-nanosecond intervals since January 1, 1601 UTC.
    const unixEpochFiletime = 116444736000000000;
    const unixTimestampMs = (filetimeNum - unixEpochFiletime) / 10000;
    const date = new Date(unixTimestampMs);
    return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}
function normalizeEverythingResult(result) {
    const sizeNum = result.size ? (typeof result.size === 'string' ? Number.parseInt(result.size, 10) : result.size) : undefined;
    return {
        type: result.type,
        name: result.name,
        path: result.path,
        full_path: result.path && result.name ? `${result.path}\\${result.name}` : result.full_path_and_name || result.name,
        extension: result.extension,
        size: sizeNum,
        size_formatted: sizeNum ? formatBytes(sizeNum) : undefined,
        date_created: filetimeToIso(result.date_created),
        date_modified: filetimeToIso(result.date_modified),
        date_accessed: filetimeToIso(result.date_accessed),
        date_run: filetimeToIso(result.date_run),
        date_recently_changed: filetimeToIso(result.date_recently_changed),
        attributes: result.attributes,
        file_list_file_name: result.file_list_file_name,
        run_count: result.run_count,
        highlighted_file_name: result.highlighted_file_name,
        highlighted_path: result.highlighted_path,
        highlighted_full_path_and_file_name: result.highlighted_full_path_and_file_name,
    };
}
// Helper function to format file sizes
function formatBytes(bytes) {
    if (bytes === 0)
        return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB', 'PB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}
const SEARCH_FILES_OUTPUT_SCHEMA = {
    type: 'object',
    properties: {
        totalResults: { type: 'number' },
        resultsReturned: { type: 'number' },
        requestInfo: {
            type: 'object',
            properties: {
                request_id: { type: 'number' },
                query: { type: 'string' },
                sort: { type: 'string' },
                ascending: { type: 'boolean' },
                offset: { type: 'number' },
                max: { type: 'number' },
            },
            additionalProperties: true,
        },
        results: {
            type: 'array',
            items: {
                type: 'object',
                properties: {
                    type: { type: 'string' },
                    name: { type: 'string' },
                    path: { type: 'string' },
                    full_path: { type: 'string' },
                    extension: { type: 'string' },
                    size: { type: 'number' },
                    size_formatted: { type: 'string' },
                    date_created: { type: 'string' },
                    date_modified: { type: 'string' },
                    date_accessed: { type: 'string' },
                    date_run: { type: 'string' },
                    date_recently_changed: { type: 'string' },
                    attributes: {},
                    file_list_file_name: { type: 'string' },
                    run_count: { type: 'number' },
                    highlighted_file_name: { type: 'string' },
                    highlighted_path: { type: 'string' },
                    highlighted_full_path_and_file_name: { type: 'string' },
                },
                additionalProperties: true,
            },
        },
        error: { type: 'string' },
    },
    required: ['totalResults', 'resultsReturned', 'results'],
    additionalProperties: false,
};
const server = new Server({
    name: 'everything-mcp',
    version: '1.0.0',
}, {
    capabilities: {
        tools: {},
    },
});
server.setRequestHandler(ListToolsRequestSchema, async () => {
    return {
        tools: [
            {
                name: 'search_files',
                description: 'Search for files and folders using Everything',
                outputSchema: SEARCH_FILES_OUTPUT_SCHEMA,
                inputSchema: {
                    type: 'object',
                    properties: {
                        query: {
                            type: 'string',
                            description: 'Search query for Everything',
                        },
                        path: {
                            type: 'string',
                            description: 'Optional: Limit search to specific path',
                        },
                        count: {
                            type: 'number',
                            description: 'Maximum number of results (default: 100)',
                            default: 100,
                        },
                        offset: {
                            type: 'number',
                            description: 'Offset for pagination (default: 0)',
                            default: 0,
                        },
                        sort: {
                            type: 'string',
                            description: 'Sort order: name, path, size, extension, type, date_created, date_modified, date_accessed, attributes, file_list_filename, run_count, date_run, date_recently_changed',
                            enum: ['name', 'path', 'size', 'extension', 'type', 'date_created', 'date_modified', 'date_accessed', 'attributes', 'file_list_filename', 'run_count', 'date_run', 'date_recently_changed'],
                            default: 'name',
                        },
                        ascending: {
                            type: 'boolean',
                            description: 'Sort order ascending (true) or descending (false)',
                            default: true,
                        },
                        case: {
                            type: 'boolean',
                            description: 'Match case',
                            default: false,
                        },
                        wholeword: {
                            type: 'boolean',
                            description: 'Match whole word',
                            default: false,
                        },
                        path_search: {
                            type: 'boolean',
                            description: 'Search in path',
                            default: false,
                        },
                        regex: {
                            type: 'boolean',
                            description: 'Use regex',
                            default: false,
                        },
                        diacritics: {
                            type: 'boolean',
                            description: 'Match diacritics',
                            default: false,
                        },
                    },
                    required: ['query'],
                },
            },
        ],
    };
});
server.setRequestHandler(CallToolRequestSchema, async (request) => {
    // Do not log the full MCP request. Hosted clients place session, subject,
    // organization, locale, and location metadata under request.params._meta.
    console.error(`[MCP] Received tool call: ${request.params.name}`);
    if (request.params.name === 'search_files') {
        const args = request.params.arguments;
        console.error(`[DEBUG] Received search request with args:`, JSON.stringify(args, null, 2));
        try {
            const scopedQuery = args.path
                ? `path:"${String(args.path)}" ${args.query}`
                : args.query;
            const params = new URLSearchParams({
                search: scopedQuery,
                j: '1', // JSON output
                sort: args.sort || 'name',
                ascending: String(args.ascending !== false ? 1 : 0),
                offset: String(args.offset || 0),
                count: String(args.count || 100),
                // Search options
                case: String(args.case ? 1 : 0),
                wholeword: String(args.wholeword ? 1 : 0),
                path: String(args.path_search ? 1 : 0),
                regex: String(args.regex ? 1 : 0),
                diacritics: String(args.diacritics ? 1 : 0),
                // Request ALL available columns
                path_column: '1',
                size_column: '1',
                extension_column: '1',
                type_column: '1',
                date_created_column: '1',
                date_modified_column: '1',
                date_accessed_column: '1',
                attributes_column: '1',
                file_list_file_name_column: '1',
                run_count_column: '1',
                date_run_column: '1',
                date_recently_changed_column: '1',
                highlighted_file_name_column: '1',
                highlighted_path_column: '1',
                highlighted_full_path_and_file_name_column: '1',
            });
            const url = `${EVERYTHING_API_URL}/?${params.toString()}`;
            const headers = {
                ...(EVERYTHING_AUTH ? { 'Authorization': EVERYTHING_AUTH } : {}),
                'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
            };
            console.error(`[DEBUG] Making request to: ${url}`);
            console.error(`[DEBUG] Headers:`, JSON.stringify({
                Accept: headers.Accept,
                Authorization: headers.Authorization ? '[REDACTED]' : '[UNSET]',
            }, null, 2));
            const response = await axios.get(url, { headers });
            console.error(`[DEBUG] Response status: ${response.status}`);
            console.error(`[DEBUG] Response data type: ${typeof response.data}`);
            console.error(`[DEBUG] Response data:`, JSON.stringify(response.data, null, 2));
            // Helper function to convert Windows FILETIME to ISO string
            const filetimeToIso = (filetime) => {
                if (!filetime)
                    return undefined;
                const filetimeNum = typeof filetime === 'string' ? parseInt(filetime) : filetime;
                // FILETIME is 100-nanosecond intervals since January 1, 1601
                const unixEpochFiletime = 116444736000000000; // Unix epoch in FILETIME
                const unixTimestamp = (filetimeNum - unixEpochFiletime) / 10000; // Convert to milliseconds
                return new Date(unixTimestamp).toISOString();
            };
            const results = response.data.results.map((result) => {
                const sizeNum = result.size ? (typeof result.size === 'string' ? parseInt(result.size) : result.size) : undefined;
                return {
                    type: result.type,
                    name: result.name,
                    path: result.path,
                    full_path: result.path && result.name ? `${result.path}\\${result.name}` : result.full_path_and_name || result.name,
                    extension: result.extension,
                    size: sizeNum,
                    size_formatted: sizeNum ? formatBytes(sizeNum) : undefined,
                    date_created: filetimeToIso(result.date_created),
                    date_modified: filetimeToIso(result.date_modified),
                    date_accessed: filetimeToIso(result.date_accessed),
                    date_run: filetimeToIso(result.date_run),
                    date_recently_changed: filetimeToIso(result.date_recently_changed),
                    attributes: result.attributes,
                    file_list_file_name: result.file_list_file_name,
                    run_count: result.run_count,
                    highlighted_file_name: result.highlighted_file_name,
                    highlighted_path: result.highlighted_path,
                    highlighted_full_path_and_file_name: result.highlighted_full_path_and_file_name,
                };
            });
            const structuredContent = {
                totalResults: response.data.totalResults,
                resultsReturned: results.length,
                requestInfo: {
                    request_id: response.data.request_id,
                    query: response.data.query,
                    sort: response.data.sort,
                    ascending: response.data.ascending,
                    offset: response.data.offset,
                    max: response.data.max,
                },
                results,
            };
            const responsePayload = {
                content: [
                    {
                        type: 'text',
                        text: JSON.stringify(structuredContent, null, 2),
                    },
                ],
                structuredContent,
            };
            console.error(`[MCP] Sending response:`, JSON.stringify(responsePayload, null, 2));
            return responsePayload;
        }
        catch (error) {
            console.error(`[DEBUG] Error occurred:`, error);
            if (error instanceof Error) {
                console.error(`[DEBUG] Error message: ${error.message}`);
                console.error(`[DEBUG] Error stack: ${error.stack}`);
            }
            const message = `Error searching Everything: ${error instanceof Error ? error.message : String(error)}`;
            const structuredContent = {
                totalResults: 0,
                resultsReturned: 0,
                results: [],
                error: message,
            };
            return {
                content: [
                    {
                        type: 'text',
                        text: message,
                    },
                ],
                structuredContent,
                isError: true,
            };
        }
    }
    throw new Error(`Unknown tool: ${request.params.name}`);
});
const transport = new StdioServerTransport();
server.connect(transport);
console.error('Everything MCP server started');
console.error(`[DEBUG] EVERYTHING_API_URL: ${EVERYTHING_API_URL}`);
console.error(`[DEBUG] EVERYTHING_AUTH: ${EVERYTHING_AUTH ? '[SET]' : '[NOT SET]'}`);
//# sourceMappingURL=index.js.map