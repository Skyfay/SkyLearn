export declare const APP_PORT: number
export declare const MOCK_OIDC_PORT: number
export declare const MOCK_PUSH_PORT: number
export declare const MOCK_SMTP_PORT: number
export declare const MOCK_MAIL_PORT: number
export declare const MOCK_MAIL_API_KEY: string
export declare const MAIL_INSTANCES: Record<"smtp" | "resend" | "none", { port: number }>
export declare const OUTPUT_DIR: string
export declare const OIDC_CLIENTS: { id: string; name: string; clientId: string; clientSecret: string }[]
export declare const TARGET: "worker" | "node" | "docker"
