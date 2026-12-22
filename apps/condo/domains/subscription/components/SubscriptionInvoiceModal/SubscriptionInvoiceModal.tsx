import { useGetOrganizationDetailsLazyQuery } from '@app/condo/gql'
import { Col, Row } from 'antd'
import classNames from 'classnames'
import dayjs from 'dayjs'
import getConfig from 'next/config'
import React, { useCallback, useMemo, useState } from 'react'

import { Check, Copy } from '@open-condo/icons'
import { getClientSideSenderInfo } from '@open-condo/miniapp-utils/helpers/sender'
import { useIntl } from '@open-condo/next/intl'
import { useOrganization } from '@open-condo/next/organization'
import { Alert, Button, Modal, Space, Tooltip, Typography } from '@open-condo/ui'

import { useLayoutContext } from '@condo/domains/common/components/LayoutContext'
import { SUBSCRIPTION_INVOICE_PAYMENT_DAYS, SUBSCRIPTION_PLAN_TYPE_SERVICE } from '@condo/domains/subscription/constants'

import styles from './SubscriptionInvoiceModal.module.css'

import { createInvoiceDocDefinition, generatePDF } from '../../utils/clientSchema/pdf'
import { getQRCodeValue, QRCodeComponent as CountryQRCode, hasQRCodeProvider } from '../../utils/clientSchema/qrCode'


const { publicRuntimeConfig: { subscriptionPaymentRequisites, closingDocsRequisites, subscriptionInvoiceBasis, subscriptionPaymentPurposeTemplate } } = getConfig()

const SUBSCRIPTION_PAYMENT_REQUISITES = subscriptionPaymentRequisites
const CLOSING_DOCS_REQUISITES = closingDocsRequisites
const SUBSCRIPTION_PAYMENT_PURPOSE_TEMPLATE = subscriptionPaymentPurposeTemplate

const COPY_FEEDBACK_TIMEOUT_MS = 3000

const copyToClipboard = async (text: string): Promise<boolean> => {
    try {
        await navigator.clipboard.writeText(text)
        return true
    } catch (error) {
        console.error('Unable to copy to clipboard', error)
        return false
    }
}

const RequisiteLine: React.FC<{ label: React.ReactNode, value: string, bold?: boolean }> = ({ label, value, bold }) => {
    const intl = useIntl()
    const [copied, setCopied] = useState<boolean>(false)
    const CopyLabel = intl.formatMessage({ id: 'Copy' })
    const CopiedLabel = intl.formatMessage({ id: 'Copied' })

    const handleCopy = useCallback(async () => {
        if (copied) return

        const isCopied = await copyToClipboard(value)
        if (!isCopied) return

        setCopied(true)
        setTimeout(() => setCopied(false), COPY_FEEDBACK_TIMEOUT_MS)
    }, [copied, value])

    return (
        <div className={styles.requisiteLine}>
            <div className={styles.requisiteLineContent}>
                <div className={styles.requisiteLineLabel}>
                    <Typography.Text size='medium' strong={!!bold} type='secondary'>
                        {label}
                    </Typography.Text>
                </div>
                <div className={styles.requisiteLineDivider}></div>
                <div className={styles.requisiteLineValue}>
                    <Typography.Text size='medium' strong={!!bold}>
                        {value}
                    </Typography.Text>
                </div>
            </div>
            <Tooltip title={copied ? CopiedLabel : CopyLabel}>
                <Button
                    minimal
                    compact
                    size='medium'
                    type='secondary'
                    icon={copied ? <Check size='small' /> : <Copy size='small' />}
                    onClick={handleCopy}
                />
            </Tooltip>
        </div>
    )
}

export type SubscriptionInvoiceModalInvoice = {
    id?: string | null
    number?: number | string | null
    toPay?: string | null
    currencyCode?: string | null
    publishedAt?: string | null
    createdAt?: string | null
    rows?: ReadonlyArray<{
        name: string
        count?: number | string | null
        measure?: string | null
        toPay: string | number
    }> | null
}

export type SubscriptionInvoiceModalContext = {
    subscriptionPlan?: { planType?: string | null } | null
    subscriptionPlanPricingRule?: { codeName?: string | null } | null
}

export type SubscriptionInvoiceModalProps = {
    open: boolean
    onCancel: () => void
    invoice: SubscriptionInvoiceModalInvoice | null
    /** Subscription contexts paid by this invoice, their code names are shown as a suffix of its number */
    subscriptionContexts?: ReadonlyArray<SubscriptionInvoiceModalContext>
    /** Extra footer actions rendered before the always-present "download PDF" button */
    actions?: ReadonlyArray<React.ReactNode>
}

export const SubscriptionInvoiceModal: React.FC<SubscriptionInvoiceModalProps> = ({
    open,
    onCancel,
    invoice,
    subscriptionContexts = [],
    actions,
}) => {
    const intl = useIntl()
    const { organization } = useOrganization()
    const [getOrganizationDetails] = useGetOrganizationDetailsLazyQuery({ fetchPolicy: 'cache-first' })
    const { breakpoints } = useLayoutContext()

    const [isPdfLoading, setIsPdfLoading] = useState<boolean>(false)
    const [isRequisitesCopied, setIsRequisitesCopied] = useState<boolean>(false)

    const InvoiceModalDescriptionMessage = intl.formatMessage({ id: 'subscription.invoiceModal.description' }, { days: SUBSCRIPTION_INVOICE_PAYMENT_DAYS })
    const DownloadPdfMessage = intl.formatMessage({ id: 'subscription.invoiceModal.downloadPdf' })
    const RequisitesTitleMessage = intl.formatMessage({ id: 'subscription.invoiceModal.requisitesTitle' })
    const PaymentPurposeMessage = intl.formatMessage({ id: 'subscription.invoiceModal.paymentPurpose' })
    const BankNameLabelMessage = intl.formatMessage({ id: 'subscription.invoiceModal.bankName' })
    const BicLabelMessage = intl.formatMessage({ id: 'subscription.invoiceModal.bic' })
    const PersonalAccountLabelMessage = intl.formatMessage({ id: 'subscription.invoiceModal.personalAccount' })
    const CorrespondentAccountLabelMessage = intl.formatMessage({ id: 'subscription.invoiceModal.correspondentAccount' })
    const InnLabelMessage = intl.formatMessage({ id: 'subscription.invoiceModal.tin' })
    const IecLabelMessage = intl.formatMessage({ id: 'subscription.invoiceModal.iec' })
    const RecipientLabelMessage = intl.formatMessage({ id: 'subscription.invoiceModal.recipient' })
    const CopyRequisitesMessage = intl.formatMessage({ id: 'subscription.invoiceModal.copyRequisites' })
    const QrDescriptionMessage = intl.formatMessage({ id: 'subscription.invoiceModal.qrDescription' })
    const ClosingDocsTitleMessage = intl.formatMessage({ id: 'subscription.invoiceModal.closingDocs.title' })
    const ClosingDocsInstructionMessage = intl.formatMessage({ id: 'subscription.invoiceModal.closingDocs.instruction' })
    const ClosingDocsDescriptionMessage = intl.formatMessage(
        { id: 'subscription.invoiceModal.closingDocs.description' },
        { tin: CLOSING_DOCS_REQUISITES.tin, edoId: CLOSING_DOCS_REQUISITES.edoId },
    )
    const AmountToPayMessage = intl.formatMessage({ id: 'subscription.invoicePdf.amountToPay' })

    const SupplierInnMessage = intl.formatMessage({ id: 'subscription.invoicePdf.tin' })
    const SupplierIecMessage = intl.formatMessage({ id: 'subscription.invoicePdf.iec' })
    const SupplierPhoneLabelMessage = intl.formatMessage({ id: 'subscription.invoicePdf.phone' })

    // One invoice may pay for a plan and features at once, its number is shown with all their code names
    const codeNames = useMemo(() => (subscriptionContexts ?? [])
        .map(ctx => ({
            codeName: ctx.subscriptionPlanPricingRule?.codeName ?? '',
            isServicePlan: ctx.subscriptionPlan?.planType === SUBSCRIPTION_PLAN_TYPE_SERVICE,
        }))
        .filter(({ codeName }) => codeName)
        .sort((a, b) => {
            if (a.isServicePlan !== b.isServicePlan) return a.isServicePlan ? -1 : 1
            return a.codeName.localeCompare(b.codeName)
        })
        .map(({ codeName }) => codeName)
    , [subscriptionContexts])

    const invoiceNumberWithCodes = useMemo(() => {
        const codes = codeNames.filter(Boolean).join('')
        const number = invoice?.number?.toString() || ''
        return codes ? `${number}/${codes}` : `${number}`
    }, [codeNames, invoice])

    const paymentDueDate = useMemo(() => {
        const publishedAt = invoice?.publishedAt || invoice?.createdAt
        return publishedAt
            ? dayjs(publishedAt).add(SUBSCRIPTION_INVOICE_PAYMENT_DAYS, 'days').format('DD.MM.YYYY')
            : ''
    }, [invoice])

    const invoiceIssueDate = useMemo(() => {
        const publishedAt = invoice?.publishedAt || invoice?.createdAt
        return publishedAt ? dayjs(publishedAt).format('DD.MM.YYYY') : ''
    }, [invoice])

    const paymentPurpose = useMemo(() => {
        if (!invoiceNumberWithCodes) return ''
        if (SUBSCRIPTION_PAYMENT_PURPOSE_TEMPLATE) {
            return SUBSCRIPTION_PAYMENT_PURPOSE_TEMPLATE
                .replace('{number}', invoiceNumberWithCodes)
                .replace('{date}', invoiceIssueDate)
        }
        return intl.formatMessage(
            { id: 'subscription.paymentPurpose.format' },
            { number: invoiceNumberWithCodes, date: invoiceIssueDate },
        )
    }, [intl, invoiceNumberWithCodes, invoiceIssueDate])

    const formattedAmount = useMemo(() => {
        if (!invoice?.toPay) return ''
        return intl.formatNumberToParts(parseFloat(invoice.toPay), { style: 'currency', currency: invoice.currencyCode })
            .map(part => part.value)
            .join('')
    }, [intl, invoice])

    const requisitesText = useMemo(() => {
        if (!invoice) return ''
        return [
            [PaymentPurposeMessage, paymentPurpose],
            [BankNameLabelMessage, SUBSCRIPTION_PAYMENT_REQUISITES.bankName],
            [BicLabelMessage, SUBSCRIPTION_PAYMENT_REQUISITES.bic],
            [CorrespondentAccountLabelMessage, SUBSCRIPTION_PAYMENT_REQUISITES.correspondentAccount],
            [InnLabelMessage, SUBSCRIPTION_PAYMENT_REQUISITES.tin],
            [IecLabelMessage, SUBSCRIPTION_PAYMENT_REQUISITES.iec],
            [PersonalAccountLabelMessage, SUBSCRIPTION_PAYMENT_REQUISITES.personalAccount],
            [RecipientLabelMessage, SUBSCRIPTION_PAYMENT_REQUISITES.name],
            [AmountToPayMessage, formattedAmount],
        ]
            .filter(([, value]) => Boolean(value))
            .map(([label, value]) => `${label}: ${value}`)
            .join('\n')
    }, [
        invoice,
        PaymentPurposeMessage,
        paymentPurpose,
        BankNameLabelMessage,
        BicLabelMessage,
        CorrespondentAccountLabelMessage,
        InnLabelMessage,
        IecLabelMessage,
        PersonalAccountLabelMessage,
        RecipientLabelMessage,
        AmountToPayMessage,
        formattedAmount,
    ])

    const InvoiceModalTitleMessage = intl.formatMessage(
        { id: 'subscription.invoiceModal.title' },
        { number: invoiceNumberWithCodes, date: paymentDueDate },
    )

    const handleCopyRequisites = useCallback(async () => {
        if (!requisitesText || isRequisitesCopied) return

        const isCopied = await copyToClipboard(requisitesText)
        if (!isCopied) return

        setIsRequisitesCopied(true)
        setTimeout(() => setIsRequisitesCopied(false), COPY_FEEDBACK_TIMEOUT_MS)
    }, [requisitesText, isRequisitesCopied])

    const handlePrintPdf = useCallback(async () => {
        setIsPdfLoading(true)
        try {
            let buyerName: string | undefined
            let buyerDetails: string | undefined

            if (organization?.id) {
                try {
                    const { data: orgDetailsData } = await getOrganizationDetails({
                        variables: {
                            data: {
                                dv: 1,
                                sender: getClientSideSenderInfo(),
                                organization: { id: organization.id },
                            },
                        },
                    })
                    const extraDetails = orgDetailsData?.result?.extraOrganizationDetails
                    if (extraDetails) {
                        buyerName = extraDetails.name || organization.name
                        const detailsParts = []
                        if (extraDetails.tin) detailsParts.push(`${SupplierInnMessage} ${extraDetails.tin}`)
                        if (extraDetails.iec) detailsParts.push(`${SupplierIecMessage} ${extraDetails.iec}`)
                        const addressData = extraDetails.legalAddressMeta?.data
                        if (addressData) {
                            const addressParts = [
                                addressData.region_with_type,
                                addressData.area_with_type,
                                addressData.city_with_type,
                                addressData.settlement_with_type,
                                addressData.street_with_type,
                                addressData.house && addressData.house_type ? `${addressData.house_type} ${addressData.house}` : addressData.house,
                                addressData.block && addressData.block_type ? `${addressData.block_type} ${addressData.block}` : addressData.block,
                                addressData.flat && addressData.flat_type ? `${addressData.flat_type} ${addressData.flat}` : addressData.flat,
                            ].filter(Boolean)
                            const postalCode = addressData.postal_code
                            const fullAddress = postalCode
                                ? `${postalCode}, ${addressParts.join(', ')}`
                                : addressParts.join(', ')
                            if (fullAddress) detailsParts.push(fullAddress)
                        } else if (extraDetails.legalAddress) {
                            detailsParts.push(extraDetails.legalAddress)
                        }
                        if (detailsParts.length > 0) buyerDetails = detailsParts.join(', ')
                    }
                } catch (e) {
                    // fallback to organization name without extra details
                    buyerName = organization.name
                }
            }

            const docDefinition = createInvoiceDocDefinition({
                number: invoice?.number ?? undefined,
                publishedAt: invoice?.publishedAt || invoice?.createdAt || undefined,
                toPay: invoice?.toPay ?? undefined,
                currencyCode: invoice?.currencyCode ?? undefined,
                rows: invoice?.rows?.map(row => ({
                    name: row.name,
                    count: row.count,
                    measure: row.measure,
                    toPay: row.toPay,
                })),
                supplierName: SUBSCRIPTION_PAYMENT_REQUISITES.name,
                supplierDetails: [
                    `${SupplierInnMessage} ${SUBSCRIPTION_PAYMENT_REQUISITES.tin}, ${SupplierIecMessage} ${SUBSCRIPTION_PAYMENT_REQUISITES.iec}`,
                    SUBSCRIPTION_PAYMENT_REQUISITES.address,
                    SUBSCRIPTION_PAYMENT_REQUISITES.phone && `${SupplierPhoneLabelMessage} ${SUBSCRIPTION_PAYMENT_REQUISITES.phone}`,
                ].filter(Boolean).join(', '),
                buyerName,
                buyerDetails,
                requisites: SUBSCRIPTION_PAYMENT_REQUISITES,
                basis: subscriptionInvoiceBasis || undefined,
                invoiceNumberWithCodes,
                intl,
            })
            const pdfDoc = await generatePDF(docDefinition)
            pdfDoc.download(`invoice-${Date.now()}.pdf`)
        } finally {
            setIsPdfLoading(false)
        }
    }, [getOrganizationDetails, intl, invoice, invoiceNumberWithCodes, organization, SupplierInnMessage, SupplierIecMessage, SupplierPhoneLabelMessage])

    if (!invoice) return null

    const isSmallScreen = !breakpoints.DESKTOP_SMALL
    const invoiceSum = invoice.toPay
    const qrCodeValue = hasQRCodeProvider() && paymentPurpose && invoiceSum
        ? getQRCodeValue({
            purpose: paymentPurpose,
            sum: invoiceSum,
            requisites: SUBSCRIPTION_PAYMENT_REQUISITES,
        })
        : null

    return (
        <Modal
            width='big'
            open={open}
            onCancel={onCancel}
            title={
                <Space direction='vertical' size={8}>
                    <Typography.Title level={2}>
                        {InvoiceModalTitleMessage}
                    </Typography.Title>
                    <Typography.Paragraph type='secondary' size='medium'>
                        {InvoiceModalDescriptionMessage}
                    </Typography.Paragraph>
                </Space>
            }
            footer={[
                ...(actions ?? []),
                <Button
                    key='printPdf'
                    type='primary'
                    loading={isPdfLoading}
                    onClick={handlePrintPdf}
                >
                    {DownloadPdfMessage}
                </Button>,
            ]}
        >
            <Row gutter={[0, 24]}>
                <Col span={24}>
                    <Row gutter={[24, 24]} wrap={isSmallScreen}>
                        <Col flex='auto'>
                            <div className={styles.requisitesBlock}>
                                <Row gutter={[0, 12]}>
                                    <Col span={24}>
                                        <Typography.Title level={3}>
                                            {RequisitesTitleMessage}
                                        </Typography.Title>
                                    </Col>
                                    <Col span={24}>
                                        <Row gutter={[0, 24]}>
                                            <Col span={24}>
                                                <Row gutter={[0, 16]}>
                                                    <Col span={24}>
                                                        <RequisiteLine label={PaymentPurposeMessage} value={paymentPurpose} bold />
                                                    </Col>
                                                    <Col span={24}>
                                                        <RequisiteLine label={BankNameLabelMessage} value={SUBSCRIPTION_PAYMENT_REQUISITES.bankName} />
                                                    </Col>
                                                    <Col span={24}>
                                                        <RequisiteLine label={BicLabelMessage} value={SUBSCRIPTION_PAYMENT_REQUISITES.bic} />
                                                    </Col>
                                                    <Col span={24}>
                                                        <RequisiteLine label={CorrespondentAccountLabelMessage} value={SUBSCRIPTION_PAYMENT_REQUISITES.correspondentAccount} />
                                                    </Col>
                                                    <Col span={24}>
                                                        <RequisiteLine label={InnLabelMessage} value={SUBSCRIPTION_PAYMENT_REQUISITES.tin} />
                                                    </Col>
                                                    <Col span={24}>
                                                        <RequisiteLine label={IecLabelMessage} value={SUBSCRIPTION_PAYMENT_REQUISITES.iec} />
                                                    </Col>
                                                    <Col span={24}>
                                                        <RequisiteLine label={PersonalAccountLabelMessage} value={SUBSCRIPTION_PAYMENT_REQUISITES.personalAccount} />
                                                    </Col>
                                                    <Col span={24}>
                                                        <RequisiteLine label={RecipientLabelMessage} value={SUBSCRIPTION_PAYMENT_REQUISITES.name} />
                                                    </Col>
                                                    <Col span={24}>
                                                        <div className={styles.amountLine}>
                                                            <div className={styles.amountLabel}>
                                                                <Typography.Title level={3}>
                                                                    {AmountToPayMessage}
                                                                </Typography.Title>
                                                            </div>
                                                            <div className={styles.amountDivider}></div>
                                                            <div className={styles.amountValue}>
                                                                <Typography.Title level={3}>
                                                                    {formattedAmount}
                                                                </Typography.Title>
                                                            </div>
                                                        </div>
                                                    </Col>
                                                </Row>
                                            </Col>
                                            <Col span={24}>
                                                <Button
                                                    minimal
                                                    compact
                                                    size='medium'
                                                    type='primary'
                                                    icon={isRequisitesCopied ? <Check size='small' /> : <Copy size='small' />}
                                                    children={CopyRequisitesMessage}
                                                    disabled={!requisitesText}
                                                    onClick={handleCopyRequisites}
                                                />
                                            </Col>
                                        </Row>

                                    </Col>
                                </Row>
                            </div>
                        </Col>
                        {qrCodeValue && (
                            <Col flex={isSmallScreen ? 'auto' : 'none'}>
                                <div className={classNames(styles.qrBlock, {
                                    [styles.qrBlockSmall]: isSmallScreen,
                                    [styles.qrBlockLarge]: !isSmallScreen,
                                })}>
                                    <Row gutter={[0, 12]}>
                                        <Col span={24}>
                                            <div className={styles.qrImageWrapper}>
                                                <div className={classNames(styles.qrImage, {
                                                    [styles.qrImageLarge]: breakpoints.TABLET_SMALL,
                                                    [styles.qrImageSmall]: !breakpoints.TABLET_SMALL,
                                                })}>
                                                    <CountryQRCode
                                                        value={qrCodeValue}
                                                        size={breakpoints.TABLET_SMALL ? 200 : 150}
                                                    />
                                                </div>
                                            </div>
                                        </Col>
                                        <Col span={24}>
                                            <div className={classNames(styles.qrDescription, {
                                                [styles.qrDescriptionSmall]: isSmallScreen,
                                                [styles.qrDescriptionLarge]: !isSmallScreen,
                                            })}>
                                                <Typography.Paragraph size='medium'>
                                                    {QrDescriptionMessage}
                                                </Typography.Paragraph>
                                            </div>
                                        </Col>
                                    </Row>
                                </div>
                            </Col>
                        )}
                    </Row>
                </Col>
                <Col span={24}>
                    <Alert
                        type='info'
                        showIcon
                        message={ClosingDocsTitleMessage}
                        description={(
                            <Space direction='vertical' size={4}>
                                <Typography.Paragraph size='medium'>
                                    {ClosingDocsDescriptionMessage}
                                </Typography.Paragraph>
                                <Typography.Link
                                    size='medium'
                                    href='https://help.doma.ai/article/83297'
                                    target='_blank'
                                >
                                    {ClosingDocsInstructionMessage}
                                </Typography.Link>
                            </Space>
                        )}
                    />
                </Col>
            </Row>
        </Modal>
    )
}
