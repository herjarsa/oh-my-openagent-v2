// Mint a short-lived npm token from the GitHub OIDC JWT, mirroring what
// `npm publish --provenance` does internally (npm/lib/utils/oidc.js): fetch
// the ID token for audience npm:registry.npmjs.org, then exchange it at the
// registry's OIDC endpoint for this package.
//
// Stdout: the minted npm token and nothing else (the caller masks it).
// Stderr: diagnostics only (subject claims, HTTP failures). Exits non-zero
// with the registry's reason when minting fails.
const ESCAPED_NAME = '@herjarsa%2foh-my-openagent-v2';
const REGISTRY = 'https://registry.npmjs.org';

const requestUrl = process.env.ACTIONS_ID_TOKEN_REQUEST_URL;
const requestToken = process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
if (!requestUrl || !requestToken) {
  console.error('missing ACTIONS_ID_TOKEN_REQUEST_URL/TOKEN (needs permissions: id-token: write)');
  process.exit(2);
}

const idRes = await fetch(`${requestUrl}&audience=npm:registry.npmjs.org`, {
  headers: { Accept: 'application/json', Authorization: `Bearer ${requestToken}` },
});
if (!idRes.ok) {
  console.error(`id-token request failed: HTTP ${idRes.status}`);
  process.exit(3);
}
const idBody = await idRes.json();
if (!idBody || typeof idBody.value !== 'string' || idBody.value.length === 0) {
  console.error('id-token response had no value');
  process.exit(4);
}

// Diagnostics: which subject is asking (payload claims only, never the token).
const parts = idBody.value.split('.');
if (parts.length === 3) {
  try {
    const claims = JSON.parse(Buffer.from(parts[1], 'base64').toString('utf8'));
    console.error(
      `oidc subject repository=${claims.repository} ` +
        `job_workflow_ref=${claims.job_workflow_ref} ref=${claims.ref}`,
    );
  } catch {
    console.error('could not decode id-token claims (continuing)');
  }
}

const exRes = await fetch(
  `${REGISTRY}/-/npm/v1/oidc/token/exchange/package/${ESCAPED_NAME}`,
  { method: 'POST', headers: { Authorization: `Bearer ${idBody.value}` } },
);
const exText = await exRes.text();
if (!exRes.ok) {
  console.error(`token exchange failed: HTTP ${exRes.status} body=${exText.slice(0, 500)}`);
  process.exit(5);
}
let token;
try {
  token = JSON.parse(exText).token;
} catch {
  console.error('exchange response was not JSON');
  process.exit(6);
}
if (typeof token !== 'string' || token.length === 0) {
  console.error('exchange response had no token');
  process.exit(7);
}
process.stdout.write(token);
