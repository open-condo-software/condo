import { SortInvoicesBy } from '@app/condo/schema'
import { Col, Row } from 'antd'
import dayjs from 'dayjs'
import get from 'lodash/get'
import { useRouter } from 'next/router'
import React, { useCallback, useMemo } from 'react'

import { useIntl } from '@open-condo/next/intl'
import { useOrganization } from '@open-condo/next/organization'
import { ActionBar, Button } from '@open-condo/ui'

import { PaymentsTableFilterBar } from '@condo/domains/acquiring/components/payments/PaymentsTableFilterBar'
import { EmptyListContent } from '@condo/domains/common/components/EmptyListContent'
import { Loader } from '@condo/domains/common/components/Loader'
import { DEFAULT_PAGE_SIZE, Table } from '@condo/domains/common/components/Table/Index'
import { useDateRangeSearch } from '@condo/domains/common/hooks/useDateRangeSearch'
import { useQueryMappers } from '@condo/domains/common/hooks/useQueryMappers'
import { useSearch } from '@condo/domains/common/hooks/useSearch'
import { getPageIndexFromOffset, parseQuery } from '@condo/domains/common/utils/tables.utils'
import { useMarketplaceInvoicesFilters } from '@condo/domains/marketplace/hooks/useMarketplaceInvoicesFilters'
import { useMarketplaceInvoicesTableColumns } from '@condo/domains/marketplace/hooks/useMarketplaceInvoicesTableColumns'
import { Invoice } from '@condo/domains/marketplace/utils/clientSchema'


const TableContent = () => {
    const intl = useIntl()
    const SearchPlaceholder = intl.formatMessage({ id: 'filters.FullSearch' })
    const StartDateMessage = intl.formatMessage({ id: 'pages.condo.meter.StartDate' })
    const EndDateMessage = intl.formatMessage({ id: 'pages.condo.meter.EndDate' })
    const CreateInvoiceMessage = intl.formatMessage({ id: 'pages.condo.marketplace.invoice.invoiceList.createInvoice' })

    const router = useRouter()
    const { organization, link } = useOrganization()
    const role = get(link, ['role'], {})
    const canManageInvoices = get(role, ['canManageInvoices'], false)
    const { filters, offset, sorters } = parseQuery(router.query)
    const currentPageIndex = getPageIndexFromOffset(offset, DEFAULT_PAGE_SIZE)
    const filtersMeta = useMarketplaceInvoicesFilters()
    const columns = useMarketplaceInvoicesTableColumns({ filtersMeta })
    const { filtersToWhere, sortersToSortBy } = useQueryMappers(filtersMeta, ['createdAt', 'number', 'toPay', 'property', 'unitName'])
    const sortBy = useMemo(() => sortersToSortBy(sorters) as SortInvoicesBy[], [sorters, sortersToSortBy])

    const handleRowAction = useCallback((record) => {
        return {
            onClick: async () => {
                await router.push(`/marketplace/invoice/${record.id}`)
            },
        }
    }, [router])

    const {
        loading: invoicesLoading,
        count: totalInvoices,
        objs: invoices,
    } = Invoice.useObjects({
        sortBy,
        where: {
            ...filtersToWhere(filters),
            organization: { id: get(organization, 'id', null) },
        },
        first: DEFAULT_PAGE_SIZE,
        skip: (currentPageIndex - 1) * DEFAULT_PAGE_SIZE,
    })

    const [search, handleSearchChange] = useSearch()

    const [dateRange, setDateRange] = useDateRangeSearch('createdAt')

    const disabledDate = useCallback((currentDate) => {
        return currentDate && currentDate < dayjs().subtract(12, 'month')
    }, [])

    const handleCreateButtonClick = useCallback(async () => {
        await router.push('/marketplace/invoice/create')
    }, [router])

    return (
        <Row gutter={[0, 40]}>
            <PaymentsTableFilterBar
                search={{ value: search, placeholder: SearchPlaceholder, onChange: handleSearchChange }}
                datePickerProps={{
                    value: dateRange,
                    onChange: setDateRange,
                    allowClear: true,
                    disabledDate,
                    placeholder: [StartDateMessage, EndDateMessage],
                }}
            />
            <Col span={24}>
                <Table
                    totalRows={totalInvoices}
                    loading={invoicesLoading}
                    dataSource={invoices}
                    columns={columns}
                    onRow={handleRowAction}
                />
            </Col>
            {
                canManageInvoices && (
                    <Col span={24}>
                        <ActionBar
                            actions={[
                                <Button
                                    key='createInvoice'
                                    type='primary'
                                    onClick={handleCreateButtonClick}
                                >
                                    {CreateInvoiceMessage}
                                </Button>,
                            ]}
                        />
                    </Col>
                )
            }
        </Row>
    )
}

export const MarketplaceInvoicesContent = () => {
    const intl = useIntl()
    const BillsEmptyTitle = intl.formatMessage({ id: 'pages.condo.marketplace.bills.empty.title' })
    const BillsEmptyText = intl.formatMessage({ id: 'pages.condo.marketplace.bills.empty.text' })
    const BillsEmptyButtonText = intl.formatMessage({ id: 'pages.condo.marketplace.bills.empty.buttonText' })

    const { organization, link } = useOrganization()
    const role = get(link, ['role'], {})
    const canManageInvoices = get(role, ['canManageInvoices'], false)

    const { count, loading } = Invoice.useCount({
        where: {
            organization: { id: get(organization, 'id', null) },
        },
    })

    if (loading) {
        return <Loader />
    }

    if (count === 0) {
        return <EmptyListContent
            label={BillsEmptyTitle}
            message={BillsEmptyText}
            createLabel={BillsEmptyButtonText}
            createRoute='/marketplace/invoice/create'
            accessCheck={canManageInvoices}
        />
    }

    return (
        <TableContent />
    )
}
