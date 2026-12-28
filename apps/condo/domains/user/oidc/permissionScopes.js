const { getByCondition } = require('@open-condo/keystone/schema')

const { tokenAccessCheck } = require('@condo/domains/common/utils/tokenAccess')


const PERMISSIONS_REQUIRED_TOKEN_ACCESS_MODE = 'permissions-required'
const DYNAMICALLY_REGISTERED_CLIENT_META_KEY = 'isDynamicallyRegistered'

async function getEnabledOidcClient (clientId) {
    return await getByCondition('OidcClient', { clientId, isEnabled: true, deletedAt: null })
}

async function isPermissionsRequiredOidcClient (clientId) {
    const client = await getEnabledOidcClient(clientId)
    return client?.meta?.tokenAccessMode === PERMISSIONS_REQUIRED_TOKEN_ACCESS_MODE
}

function isDynamicallyRegisteredOidcClient (client) {
    return client?.meta?.[DYNAMICALLY_REGISTERED_CLIENT_META_KEY] === true
}

function getKnownPermissionScopes () {
    return [...tokenAccessCheck.permissions.keys()]
}

function extractPermissionScopes (scopeString) {
    const requestedScopes = new Set((scopeString || '').split(/\s+/).filter(Boolean))
    return getKnownPermissionScopes().filter(permission => requestedScopes.has(permission))
}


function extractGrantedPermissionScopes (grant, audience) {
    const resources = grant && grant.resources ? grant.resources : {}
    if (!audience) return []
    const audiences = Array.isArray(audience) ? audience : [audience]
    const resourceScopes = audiences.map(aud => resources[aud]).filter(Boolean)
    const grantedScopes = resourceScopes.flatMap(scope => String(scope || '').split(/\s+/))
    const knownPermissions = new Set(getKnownPermissionScopes())
    return [...new Set(grantedScopes.filter(scope => knownPermissions.has(scope)))]
}

function humanizePermission (permission) {
    return permission
        .replace(/^can/, '')
        .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
        .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
        .toLowerCase()
        .trim()
}

function humanizeOidcScope (scope) {
    return {
        openid: 'Your identity and basic profile',
        email: 'Your email address',
        phone: 'Your phone number',
        offline_access: 'Continued access while you are not using the application',
    }[scope] || scope
}

function escapeHtml (value) {
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
}

function renderConsentPage ({ uid, clientId, clientName, permissions = [], scopes = ['openid'], resource }) {
    const permissionItems = permissions.map(permission => `
        <label class="permission">
            <input type="checkbox" name="permissions" value="${escapeHtml(permission)}" checked>
            <span>
                <strong>${escapeHtml(humanizePermission(permission))}</strong>
                <code>${escapeHtml(permission)}</code>
            </span>
        </label>
    `).join('')
    const scopeItems = scopes.map(scope => `
        <li><strong>${escapeHtml(humanizeOidcScope(scope))}</strong> <code>${escapeHtml(scope)}</code></li>
    `).join('')
    const displayName = clientName || clientId

    return `<!doctype html>
<html>
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Authorize application</title>
    <style>
        body { font-family: system-ui, sans-serif; background: #f5f5f5; margin: 0; padding: 24px; }
        main { max-width: 560px; margin: 48px auto; background: white; border-radius: 12px; padding: 32px; box-shadow: 0 4px 24px rgb(0 0 0 / 8%); }
        ul { padding-left: 20px; }
        .permission { display: flex; gap: 12px; align-items: flex-start; padding: 12px 0; border-top: 1px solid #eee; }
        .permission span { display: flex; flex-direction: column; gap: 4px; }
        code { color: #666; font-size: 12px; }
        .actions { display: flex; gap: 12px; margin-top: 24px; }
        button { border: 0; border-radius: 8px; padding: 10px 20px; cursor: pointer; }
        button[value="allow"] { background: #1677ff; color: white; }
        button[value="deny"] { background: #eee; }
    </style>
</head>
<body>
<main>
    <h1>Authorize application</h1>
    <p><strong>${escapeHtml(displayName)}</strong> requests access to your Condo account.</p>
    ${resource ? `<p>Resource server: <code>${escapeHtml(resource)}</code></p>` : ''}
    <h2>Account access</h2>
    <ul>${scopeItems}</ul>
    <form method="post" action="/oidc/interaction/${escapeHtml(uid)}">
        ${permissions.length ? `<h2>Data permissions</h2>${permissionItems}` : ''}
        <div class="actions">
            <button type="submit" name="action" value="allow">Allow</button>
            <button type="submit" name="action" value="deny" formnovalidate>Deny</button>
        </div>
    </form>
</main>
</body>
</html>`
}

module.exports = {
    PERMISSIONS_REQUIRED_TOKEN_ACCESS_MODE,
    DYNAMICALLY_REGISTERED_CLIENT_META_KEY,
    getEnabledOidcClient,
    isPermissionsRequiredOidcClient,
    isDynamicallyRegisteredOidcClient,
    getKnownPermissionScopes,
    extractPermissionScopes,
    extractGrantedPermissionScopes,
    renderConsentPage,
}
