export declare const DEFAULT_HEALTH_INTERVAL_MS = 60000;
export declare function isSearchResponse(value: unknown): boolean;
export declare function probeEverythingHttp(apiUrl: string, authorization: string): Promise<boolean>;
export declare function startSemanticHealthMonitor(probe: () => Promise<boolean>, log: (message: string) => void, intervalMs?: number): {
    sample: () => Promise<void>;
    stop: () => void;
};
//# sourceMappingURL=backendHealth.d.ts.map