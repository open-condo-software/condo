const { TokenAccessCheck } = require('@open-condo/keystone/apolloServerPlugins')

const tokenAccessCheck = new TokenAccessCheck({
    permissions: {
        canCreateIncident: {
            operations: [
                'createIncident',
                'createIncidentProperty',
                'createIncidentClassifierIncident',
            ],
        },
    },
})

module.exports = {
    tokenAccessCheck,
}
