export declare function createLocalAgentServer(config: {
    token: string;
    origins: string[];
    targets: string[];
}): import("http").Server<typeof import("http").IncomingMessage, typeof import("http").ServerResponse>;
