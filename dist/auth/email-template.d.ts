export type AccountEmailKind = 'reset' | 'verify' | 'invite' | 'welcome' | 'password-changed';
export type EmailDetails = {
    teamName?: string;
    invitedBy?: string;
    role?: string;
};
export declare function renderAccountEmail(kind: AccountEmailKind, origin: string, token?: string, details?: EmailDetails): {
    subject: string;
    text: string;
    html: string;
};
