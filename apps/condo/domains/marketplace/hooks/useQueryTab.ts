import get from 'lodash/get'
import { useRouter } from 'next/router'
import { useCallback, useState } from 'react'

import { useDeepCompareEffect } from '@open-condo/codegen/utils/useDeepCompareEffect'
import { useOrganization } from '@open-condo/next/organization'

import { getFiltersQueryData } from '@condo/domains/common/utils/filters.utils'
import { getFiltersFromQuery, updateQuery } from '@condo/domains/common/utils/helpers'
import { MarketplacePageTypes, MARKETPLACE_PAGE_TYPES } from '@condo/domains/marketplace/utils/clientSchema'


type TabUpdateHandler = (key: string) => void

const FILTERS_SHARED_BETWEEN_BILLS_AND_PAYMENTS = ['createdAt', 'search']
const TABS_WITH_SHARED_FILTERS = [MARKETPLACE_PAGE_TYPES.bills, MARKETPLACE_PAGE_TYPES.payments]

export function useQueryTab (tabs: MarketplacePageTypes[]): [MarketplacePageTypes, TabUpdateHandler] {
    const router = useRouter()
    const { link } = useOrganization()
    const canReadMarketItems = get(link, 'role.canReadMarketItems', false)
    const canReadPaymentsWithInvoices = get(link, 'role.canReadPaymentsWithInvoices', false)
    const canReadInvoices = get(link, 'role.canReadInvoices', false)

    const [currentTab, setCurrentTab] = useState<MarketplacePageTypes>(tabs[0])

    useDeepCompareEffect(() => {
        const { tab: tabFromQuery } = router.query

        let tabIndex
        if (canReadInvoices) tabIndex = 0
        else if (canReadPaymentsWithInvoices) tabIndex = 1
        else if (canReadMarketItems) tabIndex = 2

        const tab = typeof tabFromQuery === 'string' ? MARKETPLACE_PAGE_TYPES[tabFromQuery] : tabs[tabIndex]

        setCurrentTab(tab)

    }, [router.query, tabs])

    const handleUpdateTab = useCallback((newKey: string) => {
        const shouldPreserveFilters = TABS_WITH_SHARED_FILTERS.includes(currentTab)
            && TABS_WITH_SHARED_FILTERS.includes(newKey as MarketplacePageTypes)
        const filters = getFiltersFromQuery(router.query)
        const sharedFilters = shouldPreserveFilters
            ? Object.fromEntries(
                FILTERS_SHARED_BETWEEN_BILLS_AND_PAYMENTS
                    .filter(key => filters[key])
                    .map(key => [key, filters[key]])
            )
            : {}

        return updateQuery(
            router,
            { newParameters: { ...getFiltersQueryData(sharedFilters), tab: newKey } },
            { resetOldParameters: true, routerAction: 'push', shallow: true }
        )
    }, [currentTab, router])

    if (!tabs || tabs.length < 1) return null

    return [currentTab, handleUpdateTab]
}
