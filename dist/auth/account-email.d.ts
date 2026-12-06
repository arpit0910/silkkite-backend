import { type AccountEmailKind, type EmailDetails } from './email-template.js';
/** Server-only transactional mail. Never log transport errors: they can contain credentials. */
export declare class AccountEmail {
    send(to: string, kind: AccountEmailKind, token?: string, details?: EmailDetails): Promise<boolean>;
}
