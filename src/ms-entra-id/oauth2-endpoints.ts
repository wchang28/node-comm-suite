export class OAuth2v2Endpoints {
    constructor(public readonly tenantId: string) {}
    get baseUri(): string {
        return `https://login.microsoftonline.com/${this.tenantId}/oauth2/v2.0`;
    }
    get authorizeEndpoint(): string {
        return `${this.baseUri}/authorize`;
    }
    get tokenGrantEndpoint(): string {
        return `${this.baseUri}/token`;
    }
}