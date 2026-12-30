const { TokenAccessCheck } = require('@open-condo/keystone/apolloServerPlugins')

const tokenAccessCheck = new TokenAccessCheck()

module.exports = {
    tokenAccessCheck,
}
