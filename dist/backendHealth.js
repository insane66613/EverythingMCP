/** Bounded, nonsecret semantic health of the existing Everything HTTP backend. */
import axios from 'axios';
const PROBE_QUERY = 'SC_EVERYTHING_MCP_SEMANTIC_PROBE_DO_NOT_CREATE_8C3F';
export const DEFAULT_HEALTH_INTERVAL_MS = 60_000;
export function isSearchResponse(value) {
    return typeof value === 'object' && value !== null &&
        typeof value.totalResults === 'number' &&
        Number.isFinite(value.totalResults) &&
        value.totalResults >= 0 &&
        Array.isArray(value.results);
}
export async function probeEverythingHttp(apiUrl, authorization) {
    try {
        const endpoint = new URL('/', apiUrl);
        if (endpoint.protocol !== 'http:' && endpoint.protocol !== 'https:') {
            return false;
        }
        endpoint.searchParams.set('search', PROBE_QUERY);
        endpoint.searchParams.set('j', '1');
        endpoint.searchParams.set('count', '1');
        const response = await axios.get(endpoint.toString(), {
            headers: {
                ...(authorization ? { Authorization: authorization } : {}),
                Accept: 'application/json',
            },
            proxy: false,
            timeout: 3000,
            maxRedirects: 0,
            maxContentLength: 65_536,
            validateStatus: status => status === 200,
        });
        return isSearchResponse(response.data);
    }
    catch {
        // Neither the query nor HTTP error objects may appear in logs.
        return false;
    }
}
export function startSemanticHealthMonitor(probe, log, intervalMs = DEFAULT_HEALTH_INTERVAL_MS) {
    let lastState = null;
    let busy = false;
    let stopped = false;
    const sample = async () => {
        if (busy || stopped)
            return;
        busy = true;
        let healthy = false;
        try {
            healthy = (await probe()) === true;
        }
        catch {
            healthy = false;
        }
        finally {
            busy = false;
        }
        if (!stopped && healthy !== lastState) {
            lastState = healthy;
            log(`[MCP_HEALTH] everything_http_backend=${healthy ? 'ready' : 'unavailable'}`);
        }
    };
    const timer = setInterval(() => { void sample(); }, intervalMs);
    timer.unref();
    void sample();
    return { sample, stop: () => { stopped = true; clearInterval(timer); } };
}
//# sourceMappingURL=backendHealth.js.map