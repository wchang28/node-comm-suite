export interface TokenGrantReturn  {
    token_type: string;
    scope?: string;
    expires_in: number; // in seconds
    ext_expires_in?: number;    // in seconds
    access_token: string;
    refresh_token?: string;
    id_token?: string;
}

export class MSEntraIdTokenGrant {
    constructor(
        public readonly tokenGrantEndpoint: string,
        public readonly clientId: string
    ) {}
    async getAccessFromAuthCode(
        authCode: string,
        redirectUri: string,
        clientSecret: string|null = null
    ) {
        const response = await fetch(this.tokenGrantEndpoint, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded'
            },
            body: new URLSearchParams({
                grant_type: 'authorization_code',
                code: authCode,
                redirect_uri: redirectUri,
                client_id: this.clientId,
                ...(clientSecret ? { client_secret: clientSecret } : {})
            })
        });
        const ret = await response.json();
        return ret as TokenGrantReturn;
    }
    async getAccessFromRefreshToken(
        refreshToken: string,
        resource: string,
        clientSecret: string|null = null
    ) {
        const response = await fetch(this.tokenGrantEndpoint, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded'
            },
            body: new URLSearchParams({
                grant_type: 'refresh_token',
                refresh_token: refreshToken,
                client_id: this.clientId,
                scope: `openid profile email offline_access ${resource}`,
                ...(clientSecret ? { client_secret: clientSecret } : {})
            })
        });
        const ret = await response.json();
        return ret as TokenGrantReturn;
    }
}