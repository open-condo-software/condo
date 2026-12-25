const { UUID_TYPE } = require('@condo/domains/user/constants/identifiers')
const { FIND_ORGANIZATIONS_BY_ADDRESS_TYPE } = require('@condo/domains/user/constants/limits')

const { RedisGuardResetter } = require('./RedisGuardResetter')

class FindOrganizationsByAddressResetter extends RedisGuardResetter {
    constructor () {
        super(FIND_ORGANIZATIONS_BY_ADDRESS_TYPE, [UUID_TYPE])
    }

    getKey (identifier) {
        return `${this.guard_prefix}:${identifier}`
    }

    async checkExistence (identifier) {
        const { isValid } = this.isValidIdentifier(identifier)
        if (!isValid) {
            return false
        }

        return this.guard.checkCountersExistence(this.getKey(identifier))
    }

    async reset (identifier) {
        const { isValid } = this.isValidIdentifier(identifier)
        if (!isValid) {
            return 0
        }

        return await this.guard.deleteCounters(this.getKey(identifier))
    }
}

module.exports = {
    FindOrganizationsByAddressResetter,
}
