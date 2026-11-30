import { Payment as PaymentType, PaymentStatusType, PaymentWhereInput, SortPaymentsBy } from '@app/condo/schema'
import { Col, Row, RowProps, Space, Spin } from 'antd'
import { TableRowSelection } from 'antd/lib/table/interface'
import dayjs from 'dayjs'
import get from 'lodash/get'
import getConfig from 'next/config'
import { useRouter } from 'next/router'
import React, { useCallback, useEffect, useMemo, useState } from 'react'

import { useIntl } from '@open-condo/next/intl'
import { useOrganization } from '@open-condo/next/organization'
import { Button, Modal, Typography, Tour } from '@open-condo/ui'
import { colors } from '@open-condo/ui/colors'

import { PaymentsSummary } from '@condo/domains/acquiring/components/payments/PaymentsSummary'
import { PaymentsTableFilterBar } from '@condo/domains/acquiring/components/payments/PaymentsTableFilterBar'
import { EXPORT_PAYMENTS_TO_EXCEL } from '@condo/domains/acquiring/gql'
import usePaymentsSum from '@condo/domains/acquiring/hooks/usePaymentsSum'
import { usePosIntegrationAlert } from '@condo/domains/acquiring/hooks/usePosIntegrationAlert'
import { usePosIntegrationLastTestingPosReceipt } from '@condo/domains/acquiring/hooks/usePosIntegrationLastTestingPosReceipt'
import { Payment } from '@condo/domains/acquiring/utils/clientSchema'
import { TablePageContent } from '@condo/domains/common/components/containers/BaseLayout/BaseLayout'
import { EmptyListContent } from '@condo/domains/common/components/EmptyListContent'
import { ExportToExcelActionBar } from '@condo/domains/common/components/ExportToExcelActionBar'
import { Loader } from '@condo/domains/common/components/Loader'
import { DEFAULT_PAGE_SIZE, Table } from '@condo/domains/common/components/Table/Index'
import { getMoneyRender } from '@condo/domains/common/components/Table/Renders'
import { useDateRangeSearch } from '@condo/domains/common/hooks/useDateRangeSearch'
import { useQueryMappers } from '@condo/domains/common/hooks/useQueryMappers'
import { useSearch } from '@condo/domains/common/hooks/useSearch'
import { getPageIndexFromOffset, parseQuery } from '@condo/domains/common/utils/tables.utils'
import { useMarketplacePaymentsFilters } from '@condo/domains/marketplace/hooks/useMarketplacePaymentsFilters'
import { useMarketplacePaymentTableColumns } from '@condo/domains/marketplace/hooks/useMarketplacePaymentTableColumns'

const { publicRuntimeConfig: { defaultCurrencyCode } } = getConfig()

const ROW_GUTTERS: RowProps['gutter'] = [16, 16]

interface MarketplacePaymentsContentProps {
    testingReceiptDateFilterClearedRef: React.MutableRefObject<Set<string>>
}

const MarketplacePaymentsTable: React.FC<MarketplacePaymentsContentProps> = ({ testingReceiptDateFilterClearedRef }) => {
    const { PosIntegrationAlert, loading: isAlertLoading } = usePosIntegrationAlert()

    return (
        <Space size={0} direction='vertical'>
            {PosIntegrationAlert}
            {isAlertLoading ? (
                <Spin size='large' />
            ) : (
                <MarketplacePaymentsTableContent
                    isAlertLoading={isAlertLoading}
                    testingReceiptDateFilterClearedRef={testingReceiptDateFilterClearedRef}
                />
            )}
        </Space>
    )
}

interface MarketplacePaymentsTableContentProps {
    isAlertLoading: boolean
    testingReceiptDateFilterClearedRef: React.MutableRefObject<Set<string>>
}

const MarketplacePaymentsTableContent: React.FC<MarketplacePaymentsTableContentProps> = ({
    isAlertLoading,
    testingReceiptDateFilterClearedRef,
}) => {
    const intl = useIntl()
    const { lastTestingPosReceipt, loading: isLastTestingPosReceiptLoading, refetch: refetchLastTestingPosReceipt, b2bAppContext: posIntegrationContext } = usePosIntegrationLastTestingPosReceipt({
        skipUntilAuthenticated: isAlertLoading,
    })
    const SearchPlaceholder = intl.formatMessage({ id: 'filters.FullSearch' })
    const StartDateMessage = intl.formatMessage({ id: 'pages.condo.meter.StartDate' })
    const EndDateMessage = intl.formatMessage({ id: 'pages.condo.meter.EndDate' })
    const ClearListSelectedRowMessage = intl.formatMessage({ id: 'global.cancelSelection' })
    const AllPaymentsSumMessage = intl.formatMessage({ id: 'pages.condo.marketplace.payments.stats.allPayment' })
    const DonePaymentsSumMessage = intl.formatMessage({ id: 'pages.condo.marketplace.payments.stats.donePayment' })
    const WithdrawnPaymentsSumMessage = intl.formatMessage({ id: 'pages.condo.marketplace.payments.stats.inProcessPayment' })
    const ConfirmTitle = intl.formatMessage({ id: 'component.TicketWarningModal.ConfirmTitle' })
    const router = useRouter()
    const userOrganization = useOrganization()
    const orgId = get(userOrganization, ['organization', 'id'], null)

    const { filters, offset, sorters } = parseQuery(router.query)
    const currentPageIndex = getPageIndexFromOffset(offset, DEFAULT_PAGE_SIZE)

    const queryMetas = useMarketplacePaymentsFilters()
    const { filtersToWhere, sortersToSortBy } = useQueryMappers(queryMetas, [])

    const [isStatusDescModalVisible, setIsStatusDescModalVisible] = useState<boolean>(false)
    const [titleStatusDescModal, setTitleStatusDescModal] = useState('')
    const [textStatusDescModal, setTextStatusDescModal] = useState('')
    const openStatusDescModal = (statusType) => {
        const titleModal = intl.formatMessage({ id: 'payment.status.description.title.' + statusType as FormatjsIntl.Message['ids'] })
        const textModal = intl.formatMessage({ id: 'payment.status.description.text.' + statusType as FormatjsIntl.Message['ids'] })

        setTitleStatusDescModal(titleModal)
        setTextStatusDescModal(textModal)
        setIsStatusDescModalVisible(true)
    }
    const tableColumns = useMarketplacePaymentTableColumns(queryMetas, openStatusDescModal, { lastTestingPosReceipt, posIntegrationContext })

    useEffect(() => {
        if (!isAlertLoading) {
            refetchLastTestingPosReceipt()
        }
    }, [isAlertLoading, refetchLastTestingPosReceipt])

    const invoiceOrganizationQuery = useMemo(() => ({
        organization: { id: orgId },
        invoice: {
            organization: { id: orgId },
        },
    }), [orgId])

    const searchPaymentsQuery: PaymentWhereInput = useMemo(() => {
        return {
            ...invoiceOrganizationQuery,
            status_in: [PaymentStatusType.Withdrawn, PaymentStatusType.Done],
        }
    }, [invoiceOrganizationQuery])
    const sortBy = useMemo(() => sortersToSortBy(sorters) as SortPaymentsBy[], [sorters, sortersToSortBy])

    const {
        loading: paymentsLoading,
        count: total,
        objs: payments,
    } = Payment.useObjects({
        sortBy,
        where: {
            ...filtersToWhere(filters),
            ...searchPaymentsQuery,
        },
        first: DEFAULT_PAGE_SIZE,
        skip: (currentPageIndex - 1) * DEFAULT_PAGE_SIZE,
    }, {
        fetchPolicy: 'network-only',
    })

    const { data: allPaymentsSum, loading: allPaymentsSumLoading } = usePaymentsSum({
        paymentsWhere: {
            ...filtersToWhere(filters),
            ...invoiceOrganizationQuery,
            status_in: [PaymentStatusType.Withdrawn, PaymentStatusType.Done],
        },
    })
    const { data: donePaymentsSum, loading: donePaymentsSumLoading } = usePaymentsSum({
        paymentsWhere: {
            ...filtersToWhere(filters),
            ...invoiceOrganizationQuery,
            status_in: [PaymentStatusType.Done],
        },
    })
    const { data: withdrawnPaymentsSum, loading: withdrawnPaymentsSumLoading } = usePaymentsSum({
        paymentsWhere: {
            ...filtersToWhere(filters),
            ...invoiceOrganizationQuery,
            status_in: [PaymentStatusType.Withdrawn],
        },
    })

    const paymentsSummaryItems = useMemo(() => ([
        {
            key: 'total',
            label: AllPaymentsSumMessage,
            value: getMoneyRender(intl, defaultCurrencyCode)(allPaymentsSum?.result?.sum),
            loading: allPaymentsSumLoading,
        },
        {
            key: 'done',
            label: DonePaymentsSumMessage,
            value: getMoneyRender(intl, defaultCurrencyCode)(donePaymentsSum?.result?.sum),
            loading: donePaymentsSumLoading,
            type: 'success' as const,
        },
        {
            key: 'withdrawn',
            label: WithdrawnPaymentsSumMessage,
            value: getMoneyRender(intl, defaultCurrencyCode)(withdrawnPaymentsSum?.result?.sum),
            loading: withdrawnPaymentsSumLoading,
            type: 'warning' as const,
        },
    ]), [AllPaymentsSumMessage, DonePaymentsSumMessage, WithdrawnPaymentsSumMessage, allPaymentsSum?.result?.sum, allPaymentsSumLoading, donePaymentsSum?.result?.sum, donePaymentsSumLoading, intl, withdrawnPaymentsSum?.result?.sum, withdrawnPaymentsSumLoading])

    const [selectedRows, setSelectedRows] = useState([])

    const [search, handleSearchChange] = useSearch()

    const [dateRange, setDateRange] = useDateRangeSearch('createdAt')

    useEffect(() => {
        if (lastTestingPosReceipt && !isLastTestingPosReceiptLoading && orgId && !testingReceiptDateFilterClearedRef.current.has(orgId)) {
            testingReceiptDateFilterClearedRef.current.add(orgId)
            setDateRange(null)
        }
    }, [isLastTestingPosReceiptLoading, lastTestingPosReceipt, orgId, setDateRange, testingReceiptDateFilterClearedRef])

    const disabledDate = useCallback((currentDate) => {
        const minDate = dayjs().startOf('year').subtract(1, 'year')
        const maxDate = dayjs().endOf('year')
        return currentDate && (currentDate < minDate || currentDate > maxDate)
    }, [])

    const handleSelectRow = useCallback((record, checked) => {
        const selectedKey = record.id
        if (checked) {
            setSelectedRows([...selectedRows, record])
        } else {
            setSelectedRows(selectedRows.filter(({ id }) => id !== selectedKey))
        }
    }, [selectedRows])

    const handleSelectAll = useCallback((checked) => {
        if (checked) {
            setSelectedRows(payments)
        } else {
            setSelectedRows([])
        }
    }, [payments])

    const rowSelection: TableRowSelection<PaymentType> = useMemo(() => ({
        type: 'checkbox',
        onSelect: handleSelectRow,
        onSelectAll: handleSelectAll,
        selectedRowKeys: selectedRows.map(row => row.id),
    }), [handleSelectRow, handleSelectAll, selectedRows])

    const handleClearListSelectedRow = useCallback(() => {
        setSelectedRows([])
    }, [])

    const sortedPayments = useMemo(() => {
        if (!lastTestingPosReceipt || !payments) return payments

        const sortedObjs = [...payments]
        const highlightedIndex = sortedObjs.findIndex(obj => obj.id === lastTestingPosReceipt.condoPaymentId)

        if (highlightedIndex > 0) {
            const [highlightedRow] = sortedObjs.splice(highlightedIndex, 1)
            sortedObjs.unshift(highlightedRow)
        }

        return sortedObjs
    }, [payments, lastTestingPosReceipt])

    return (
        <Tour.Provider>
            <TablePageContent>
                <Row gutter={[0, 40]}>
                    <Col span={24}>
                        <Row gutter={[0, 24]}>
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
                                <PaymentsSummary items={paymentsSummaryItems} />
                            </Col>
                        </Row>
                    </Col>
                    <Col span={24}>
                        <Row
                            gutter={ROW_GUTTERS}
                            align='middle'
                            justify='center'
                        >
                            <Col span={24}>
                                <Table
                                    totalRows={total}
                                    loading={paymentsLoading || isLastTestingPosReceiptLoading}
                                    dataSource={sortedPayments}
                                    columns={tableColumns}
                                    rowSelection={rowSelection}
                                    onRow={(record) => {
                                        if (lastTestingPosReceipt && lastTestingPosReceipt.condoPaymentId === record.id) {
                                            return { style: { backgroundColor: colors.orange[1] } }
                                        }
                                    }}
                                />
                            </Col>
                        </Row>
                    </Col>
                </Row>
                <Modal
                    open={isStatusDescModalVisible}
                    onCancel={() => setIsStatusDescModalVisible(false)}
                    title={titleStatusDescModal}
                    footer={[
                        <Button
                            key='close'
                            type='primary'
                            onClick={() => setIsStatusDescModalVisible(false)}
                        >
                            {ConfirmTitle}
                        </Button>,
                    ]}
                >
                    <Typography.Text type='secondary'>
                        {textStatusDescModal}
                    </Typography.Text>
                </Modal>
                <ExportToExcelActionBar
                    key='exportToExcel'
                    searchObjectsQuery={{
                        ...searchPaymentsQuery,
                        ...filtersToWhere(filters),
                    }}
                    sortBy={sortBy}
                    exportToExcelQuery={EXPORT_PAYMENTS_TO_EXCEL}
                    disabled={total < 1}
                    buttonType='primary'
                    actions={[
                        selectedRows.length > 0 ? <Button
                            key='clearListSelectedRow'
                            type='primary'
                            onClick={handleClearListSelectedRow}
                        >
                            {ClearListSelectedRowMessage}
                        </Button> : undefined,
                    ]}
                />
            </TablePageContent>
        </Tour.Provider>
    )
}

export const MarketplacePaymentsContent: React.FC<MarketplacePaymentsContentProps> = ({ testingReceiptDateFilterClearedRef }) => {
    const intl = useIntl()
    const EmptyListLabel = intl.formatMessage({ id: 'pages.condo.marketplace.payments.empty.text' })
    const EmptyListTitle = intl.formatMessage({ id: 'pages.condo.marketplace.payments.empty.title' })

    const userOrganization = useOrganization()
    const orgId = get(userOrganization, ['organization', 'id'], null)
    const role = get(userOrganization, ['link', 'role'], {})
    const canReadPayments = get(role, 'canReadPaymentsWithInvoices', false)

    const { count, loading } = Payment.useCount({
        where: {
            invoice: {
                organization: { id: orgId },
            },
            status_in: [PaymentStatusType.Withdrawn, PaymentStatusType.Done],
        },
    })

    if (loading) {
        return <Loader />
    }

    if (count === 0) {
        return (
            <EmptyListContent
                label={EmptyListTitle}
                message={EmptyListLabel}
                accessCheck={canReadPayments}
            />
        )
    }

    return <MarketplacePaymentsTable testingReceiptDateFilterClearedRef={testingReceiptDateFilterClearedRef} />
}
