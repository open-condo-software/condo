import dayjs from 'dayjs'
import get from 'lodash/get'
import { useRouter } from 'next/router'
import React, { useEffect, useMemo, useRef } from 'react'

import { useIntl } from '@open-condo/next/intl'
import { useOrganization } from '@open-condo/next/organization'
import { TabItem, Tabs, Tag } from '@open-condo/ui'
import { Button, Typography } from '@open-condo/ui'
import { colors } from '@open-condo/ui/colors'

import { CONTEXT_FINISHED_STATUS } from '@condo/domains/acquiring/constants/context'
import { PageContent, PageHeader, PageWrapper } from '@condo/domains/common/components/containers/BaseLayout'
import { EmptyListContent } from '@condo/domains/common/components/EmptyListContent'
import { useGlobalHints } from '@condo/domains/common/hooks/useGlobalHints'
import { getFiltersQueryData } from '@condo/domains/common/utils/filters.utils'
import { updateQuery } from '@condo/domains/common/utils/helpers'
import { getFiltersFromQuery } from '@condo/domains/common/utils/tables.utils'
import { MarketplaceInvoicesContent } from '@condo/domains/marketplace/components/Invoice/MarketplaceInvoicesContent'
import { MarketplaceItemsContent } from '@condo/domains/marketplace/components/MarketItemContent'
import { MarketplacePaymentsContent } from '@condo/domains/marketplace/components/MarketplacePaymentsContent'
import { useQueryTab } from '@condo/domains/marketplace/hooks/useQueryTab'
import { MarketplacePageTypes, MARKETPLACE_PAGE_TYPES } from '@condo/domains/marketplace/utils/clientSchema'

import { useAcquiringContext } from './ContextProvider'


export const MarketplacePageContent = () => {
    const intl = useIntl()
    const PageTitle = intl.formatMessage({ id: 'pages.condo.marketplace.title' })
    const TagText = intl.formatMessage({ id: 'pages.condo.marketplace.notSetup.tag' })
    const NotSetupTitle = intl.formatMessage({ id: 'pages.condo.marketplace.notSetup.title' })
    const NotSetupText = intl.formatMessage({ id: 'pages.condo.marketplace.notSetup.text' })
    const NotSetupButton = intl.formatMessage({ id: 'pages.condo.marketplace.notSetup.buttonText' })
    const BillsTab = intl.formatMessage({ id: 'pages.condo.marketplace.tab.bill' })
    const PaymentsTab = intl.formatMessage({ id: 'pages.condo.marketplace.tab.payments' })
    const ServicesTab = intl.formatMessage({ id: 'pages.condo.marketplace.tab.services' })

    const { GlobalHints } = useGlobalHints()
    const [currentTab, onTabChange] = useQueryTab([MARKETPLACE_PAGE_TYPES.bills, MARKETPLACE_PAGE_TYPES.payments, MARKETPLACE_PAGE_TYPES.services])

    const router = useRouter()
    const hasInitializedFiltersRef = useRef(false)
    const previousTabRef = useRef<MarketplacePageTypes | null>(null)
    const testingReceiptDateFilterClearedRef = useRef(new Set<string>())
    const userOrganization = useOrganization()
    const { acquiringContext } = useAcquiringContext()
    const marketplaceIsSetup = acquiringContext && get(acquiringContext, 'invoiceStatus') === CONTEXT_FINISHED_STATUS
    const role = get(userOrganization, ['link', 'role'], {})
    const canReadPayments = get(role, ['canReadPaymentsWithInvoices'], false)
    const canReadInvoices = get(role, ['canReadInvoices'], false)
    const canReadMarketItems = get(role, ['canReadMarketItems'], false)
    const canManageMarketplace = get(role, 'canManageMarketplace', false)

    useEffect(() => {
        const tabFromQuery = typeof router.query.tab === 'string'
            ? MARKETPLACE_PAGE_TYPES[router.query.tab]
            : null
        const resolvedTab = tabFromQuery || currentTab
        const previousTab = previousTabRef.current
        previousTabRef.current = resolvedTab
        const canReadCurrentTab = resolvedTab === MARKETPLACE_PAGE_TYPES.bills
            ? canReadInvoices
            : resolvedTab === MARKETPLACE_PAGE_TYPES.payments && canReadPayments
        const isReturningFromServices = previousTab === MARKETPLACE_PAGE_TYPES.services

        if (!router.isReady || !canReadCurrentTab || (hasInitializedFiltersRef.current && !isReturningFromServices)) return

        hasInitializedFiltersRef.current = true
        const filters = getFiltersFromQuery(router.query)
        const createdAt = filters.createdAt
        const hasValidDateFilter = Array.isArray(createdAt)
            && createdAt.length === 2
            && createdAt.every(date => dayjs(date).isValid())

        if (hasValidDateFilter) return

        void updateQuery(
            router,
            {
                newParameters: getFiltersQueryData({
                    ...filters,
                    createdAt: [dayjs().subtract(6, 'days').toString(), dayjs().toString()],
                }),
            },
            { routerAction: 'replace', resetOldParameters: false, shallow: true }
        )
    }, [canReadInvoices, canReadPayments, currentTab, router])

    const RenderNotSetupTag = useMemo(() => {
        if (!marketplaceIsSetup) {
            return <Tag bgColor={colors.pink['1']} textColor={colors.pink['5']}>{TagText}</Tag>
        }
    }, [TagText, marketplaceIsSetup])

    const handleGoToSetup = ()=> {
        router.push('/marketplace/setup')
    }

    const items = useMemo(() => {
        const result: Array<TabItem> = [
            canReadInvoices && {
                label: BillsTab,
                key: MARKETPLACE_PAGE_TYPES.bills,
                children: <MarketplaceInvoicesContent/>,
            },
            canReadPayments && {
                label: PaymentsTab,
                key: MARKETPLACE_PAGE_TYPES.payments,
                children: <MarketplacePaymentsContent testingReceiptDateFilterClearedRef={testingReceiptDateFilterClearedRef}/>,
            },
            canReadMarketItems && {
                label: ServicesTab,
                key: MARKETPLACE_PAGE_TYPES.services,
                children: <MarketplaceItemsContent/>,
            }]

        return result
    }, [BillsTab, PaymentsTab, ServicesTab, canReadInvoices, canReadMarketItems, canReadPayments])

    return (
        <PageWrapper>
            {GlobalHints}
            <PageHeader tags={RenderNotSetupTag} title={<Typography.Title>{PageTitle}</Typography.Title>} />
            <PageContent>
                {!marketplaceIsSetup ? (
                    <EmptyListContent
                        image='/mascot/playing.webp'
                        message={NotSetupText}
                        label={NotSetupTitle}
                        createLabel={NotSetupButton}
                        button={
                            <Button type='primary' onClick={handleGoToSetup}>{NotSetupButton}</Button>
                        }
                        accessCheck={canManageMarketplace}
                    />
                ) : (
                    <Tabs
                        activeKey={currentTab}
                        onChange={onTabChange}
                        items={items}
                        destroyInactiveTabPane
                    />
                )}
            </PageContent>
        </PageWrapper>
    )
}
