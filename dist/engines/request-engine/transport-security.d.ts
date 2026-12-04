export interface LocalAgentPairing {
    pairingToken: string;
    allowedOrigin: string;
    expiresAt: number;
}
export interface AdvancedTransportConfig {
    proxyUrl?: string;
    mtls?: {
        certPem: string;
        keyPem: string;
        caPem?: string;
        rejectUnauthorized?: boolean;
    };
}
export declare function createAgentPairingToken(allowedOrigin: string, ttlMs?: number): LocalAgentPairing;
export declare function verifyAgentPairingOrigin(pairing: LocalAgentPairing, providedToken: string, requestOrigin: string): boolean;
export declare function validateTransportConfig(config: AdvancedTransportConfig): {
    proxyUrl?: string;
    tlsOptions?: {
        cert: string;
        key: string;
        ca?: string;
        rejectUnauthorized: boolean;
    };
    secretValues: string[];
};
