export declare const DEV_DEFAULT_JWT_SECRET = "dev_only_local_jwt_secret_minimum_32_chars_long";
export declare const DEV_DEFAULT_MASTER_KEY = "ZGV2LW9ubHktMzItYnl0ZS1rZXktY2hhbmdlLW1lISE=";
export declare function isProductionEnv(): boolean;
export declare function getAllowedCorsOrigins(): string[] | boolean;
export declare function validateProductionSecurityConfig(): void;
