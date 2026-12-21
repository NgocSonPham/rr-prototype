import { AUTH_METHODS, SCOPE, cors, issuer, json, resource } from "./protocol"

export function protectedResourceMetadata(): Response {
  const origin = issuer()
  return cors(json({
    resource: resource(origin),
    authorization_servers: [origin],
    scopes_supported: [SCOPE],
    bearer_methods_supported: ["header"],
  }))
}

export function authorizationServerMetadata(): Response {
  const origin = issuer()
  return cors(json({
    issuer: origin,
    authorization_endpoint: origin + "/oauth/authorize",
    registration_endpoint: origin + "/oauth/register",
    token_endpoint: origin + "/oauth/token",
    revocation_endpoint: origin + "/oauth/revoke",
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    token_endpoint_auth_methods_supported: AUTH_METHODS,
    revocation_endpoint_auth_methods_supported: AUTH_METHODS,
    code_challenge_methods_supported: ["S256"],
    scopes_supported: [SCOPE],
    authorization_response_iss_parameter_supported: true,
  }))
}
