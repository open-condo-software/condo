import { useGetOrganizationDetailsLazyQuery } from '@app/condo/gql'
import { Row, Col, RowProps } from 'antd'
import classNames from 'classnames'
import dayjs from 'dayjs'
import getConfig from 'next/config'
import React, { useCallback, useMemo, useState } from 'react'

import { useFeatureFlags } from '@open-condo/featureflags/FeatureFlagsContext'
import { Check, Copy } from '@open-condo/icons'
import { getClientSideSenderInfo } from '@open-condo/miniapp-utils/helpers/sender'
import { useIntl } from '@open-condo/next/intl'
import { useOrganization } from '@open-condo/next/organization'
import { Button, Card, Checkbox, Modal, Typography, Space, Alert, Tooltip } from '@open-condo/ui'

import { useLayoutContext } from '@condo/domains/common/components/LayoutContext'
import { UI_HIDE_PAID_FEATURES } from '@condo/domains/common/constants/featureflags'
import { SUBSCRIPTION_INVOICE_PAYMENT_DAYS, SUBSCRIPTION_PLAN_TYPE_SERVICE } from '@condo/domains/subscription/constants'

import styles from './useSubscriptionPaymentModal.module.css'

import { createInvoiceDocDefinition, generatePDF } from '../utils/clientSchema/pdf'
import { getQRCodeValue, QRCodeComponent as CountryQRCode, hasQRCodeProvider } from '../utils/clientSchema/qrCode'


import type { RegisterSubscriptionBundleReturnType } from './useActivateSubscriptions'


const { publicRuntimeConfig: { subscriptionPaymentRequisites, closingDocsRequisites, subscriptionInvoiceBasis } } = getConfig()

const SUBSCRIPTION_PAYMENT_REQUISITES = subscriptionPaymentRequisites
const CLOSING_DOCS_REQUISITES = closingDocsRequisites

export type PaymentType = 'card' | 'invoice'

interface UseSubscriptionPaymentModalProps {
    registerSubscriptionContext: (params: { paymentType: PaymentType }) => RegisterSubscriptionBundleReturnType
    activateLoading: boolean
}

interface UseSubscriptionPaymentModalReturn {
    PaymentModal: React.ReactNode
    InvoiceModal: React.ReactNode
    openModal: () => void
    closeModal: () => void
}

const MEDIUM_VERTICAL_GUTTER: RowProps['gutter'] = [0, 24]
const CUSTOM_CHECKBOX_CONTENT_GUTTER: RowProps['gutter'] = [0, 12]
const CUSTOM_CHECKBOXES_DESKTOP_WRAPPER_GUTTER: RowProps['gutter'] = [24, 0]
const CUSTOM_CHECKBOXES_MOBILE_WRAPPER_GUTTER: RowProps['gutter'] = [0, 16]

const CARD_EMOJI = '💳'
const INVOICE_EMOJI = '📃'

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

export const useSubscriptionPaymentModal = ({
    registerSubscriptionContext,
    activateLoading,
}: UseSubscriptionPaymentModalProps): UseSubscriptionPaymentModalReturn => {
    const intl = useIntl()
    const { useFlag } = useFeatureFlags()
    const hidePaidFeatures = useFlag(UI_HIDE_PAID_FEATURES)
    const ModalTitleMessage = intl.formatMessage({ id: 'subscription.paymentModal.title' })
    const CardOnlineMessage = intl.formatMessage({ id: 'subscription.paymentModal.cardOnline' })
    const InvoiceMessage = intl.formatMessage({ id: 'subscription.paymentModal.invoice' })
    const CardSaveNoticeMessage = intl.formatMessage({ id: 'subscription.paymentModal.cardSaveNotice' })
    const ProceedToPaymentMessage = intl.formatMessage({ id: 'subscription.paymentModal.proceedToPayment' })
    const IssueInvoiceMessage = intl.formatMessage({ id: 'subscription.paymentModal.issueInvoice' })
    const InvoiceModalDescriptionMessage = intl.formatMessage({ id: 'subscription.invoiceModal.description' }, { days: SUBSCRIPTION_INVOICE_PAYMENT_DAYS })
    const PayByCardMessage = intl.formatMessage({ id: 'subscription.invoiceModal.payByCard' })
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

    const { organization } = useOrganization()
    const [getOrganizationDetails] = useGetOrganizationDetailsLazyQuery({ fetchPolicy: 'cache-first' })
    const { breakpoints } = useLayoutContext()

    const [isOpenInvoiceModal, setIsOpenInvoiceModal] = useState<boolean>(false)
    const [isPdfLoading, setIsPdfLoading] = useState<boolean>(false)
    const [isRequisitesCopied, setIsRequisitesCopied] = useState<boolean>(false)
    const [invoice, setInvoice] = useState<Awaited<RegisterSubscriptionBundleReturnType>['result']['invoice'] | null>(null)
    const [subscriptionContexts, setSubscriptionContexts] = useState<Awaited<RegisterSubscriptionBundleReturnType>['result']['subscriptionContexts'] | null>(null)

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
        const number = invoice?.number || ''
        return codes ? `${number}/${codes}` : `${number}`
    }, [codeNames, invoice])

    const paymentDueDate = useMemo(() => {
        const publishedAt = invoice?.publishedAt || invoice?.createdAt
        return publishedAt
            ? dayjs(publishedAt).add(SUBSCRIPTION_INVOICE_PAYMENT_DAYS, 'days').format('DD.MM.YYYY')
            : ''
    }, [invoice])

    const paymentPurpose = useMemo(() => {
        if (!invoiceNumberWithCodes) return ''
        return intl.formatMessage(
            { id: 'subscription.paymentPurpose.format' },
            { number: invoiceNumberWithCodes, date: paymentDueDate },
        )
    }, [intl, invoiceNumberWithCodes, paymentDueDate])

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
    const [open, setOpen] = useState<boolean>(false)
    const [selectedMethod, setSelectedMethod] = useState<PaymentType>('card')

    const openModal = useCallback(() => {
        if (hidePaidFeatures) return
        setInvoice(null)
        setSubscriptionContexts(null)
        setSelectedMethod('card')
        setOpen(true)
    }, [hidePaidFeatures])

    const closeModal = useCallback(() => {
        setOpen(false)
        setSelectedMethod('card')
    }, [])

    const handleCardSelect = useCallback(() => {
        setSelectedMethod('card')
    }, [])

    const handleInvoiceSelect = useCallback(() => {
        setSelectedMethod('invoice')
    }, [])

    const handleProceedToPayment = useCallback(async () => {
        await registerSubscriptionContext({ paymentType: 'card' })
        closeModal()
    }, [registerSubscriptionContext, closeModal])

    const handleIssueInvoice = useCallback(async () => {
        // The bundle is already registered and the cart is consumed, so just reopen the issued invoice instead of registering a duplicate
        if (invoice) {
            setIsOpenInvoiceModal(true)
            closeModal()
            return
        }

        const { isSuccessfully, result } = await registerSubscriptionContext({ paymentType: 'invoice' })
        const invoiceData = result?.invoice || null
        const contextsData = result?.subscriptionContexts ?? []
        if (isSuccessfully && invoiceData) {
            setIsOpenInvoiceModal(true)
            setInvoice(invoiceData)
            setSubscriptionContexts(contextsData)
            setIsRequisitesCopied(false)
            closeModal()
        }
    }, [registerSubscriptionContext, closeModal, invoice, setIsOpenInvoiceModal])

    const handleCopyRequisites = useCallback(async () => {
        if (!requisitesText || isRequisitesCopied) return

        const isCopied = await copyToClipboard(requisitesText)
        if (!isCopied) return

        setIsRequisitesCopied(true)
        setTimeout(() => setIsRequisitesCopied(false), COPY_FEEDBACK_TIMEOUT_MS)
    }, [requisitesText, isRequisitesCopied])

    const closeInvoiceModal = useCallback(() => {
        setIsOpenInvoiceModal(false)
        setInvoice(null)
        setSubscriptionContexts(null)
        setIsRequisitesCopied(false)
    }, [])

    const handlePayByCard = useCallback(() => {
        // Keep the issued invoice so returning to the invoice option reopens it instead of registering a new one
        setIsOpenInvoiceModal(false)
        setIsRequisitesCopied(false)
        setSelectedMethod('card')
        setOpen(true)
    }, [])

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
                number: invoice?.number,
                publishedAt: invoice?.publishedAt || invoice?.createdAt,
                toPay: invoice?.toPay,
                currencyCode: invoice?.currencyCode,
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

    const PaymentModal = useMemo(() => {
        if (hidePaidFeatures) return null

        const isCardSelected = selectedMethod === 'card'
        const isInvoiceSelected = selectedMethod === 'invoice'

        const footerButton = isCardSelected ? (
            <Button
                id='subscription-payment-modal-proceed-to-payment-button'
                type='primary'
                onClick={handleProceedToPayment}
                disabled={activateLoading}
            >
                {ProceedToPaymentMessage}
            </Button>
        ) : (
            <Button
                id='subscription-payment-modal-issue-invoice-button'
                type='primary'
                onClick={handleIssueInvoice}
                disabled={activateLoading}
                loading={activateLoading}
            >
                {IssueInvoiceMessage}
            </Button>
        )

        return (
            <Modal
                open={open}
                onCancel={closeModal}
                title={ModalTitleMessage}
                footer={footerButton}
            >
                <Row gutter={MEDIUM_VERTICAL_GUTTER}>
                    <Col span={24}>
                        <Row gutter={breakpoints.TABLET_LARGE ? CUSTOM_CHECKBOXES_DESKTOP_WRAPPER_GUTTER : CUSTOM_CHECKBOXES_MOBILE_WRAPPER_GUTTER}>
                            <Col span={breakpoints.TABLET_LARGE ? 12 : 24}>
                                <Card
                                    hoverable
                                    bodyPadding={breakpoints.TABLET_LARGE ? '32px 8px' : 19}
                                    active={isCardSelected}
                                    onClick={handleCardSelect}
                                >
                                    {
                                        breakpoints.TABLET_LARGE
                                            ? (
                                                <Row gutter={CUSTOM_CHECKBOX_CONTENT_GUTTER} justify='center'>
                                                    <Col span={24}>
                                                        <Row justify='center'>
                                                            <Col>
                                                                <Typography.Title level={1}>
                                                                    {CARD_EMOJI}
                                                                </Typography.Title>
                                                            </Col>
                                                        </Row>
                                                    </Col>
                                                    <Col span={24}>
                                                        <Row justify='center'>
                                                            <Col>
                                                                <Typography.Paragraph>
                                                                    {CardOnlineMessage}
                                                                </Typography.Paragraph>
                                                            </Col>
                                                        </Row>
                                                    </Col>
                                                </Row>
                                            )
                                            : (
                                                <Row justify='center' align='middle' gutter={[8, 0]}>
                                                    <Col>
                                                        <Typography.Title level={3}>
                                                            {CARD_EMOJI}
                                                        </Typography.Title>
                                                    </Col>
                                                    <Col>
                                                        <Typography.Text>
                                                            {CardOnlineMessage}
                                                        </Typography.Text>
                                                    </Col>
                                                </Row>
                                            )
                                    }
                                </Card>
                            </Col>
                            <Col span={breakpoints.TABLET_LARGE ? 12 : 24}>
                                <Card
                                    hoverable
                                    bodyPadding={breakpoints.TABLET_LARGE ? '32px 8px' : 19}
                                    active={isInvoiceSelected}
                                    onClick={handleInvoiceSelect}
                                >
                                    {
                                        breakpoints.TABLET_LARGE
                                            ? (
                                                <Row gutter={CUSTOM_CHECKBOX_CONTENT_GUTTER} justify='center'>
                                                    <Col span={24}>
                                                        <Row justify='center'>
                                                            <Col>
                                                                <Typography.Title level={1}>
                                                                    {INVOICE_EMOJI}
                                                                </Typography.Title>
                                                            </Col>
                                                        </Row>
                                                    </Col>
                                                    <Col span={24}>
                                                        <Row justify='center'>
                                                            <Col>
                                                                <Typography.Paragraph>
                                                                    {InvoiceMessage}
                                                                </Typography.Paragraph>
                                                            </Col>
                                                        </Row>
                                                    </Col>
                                                </Row>
                                            )
                                            : (
                                                <Row justify='center' align='middle' gutter={[8, 0]}>
                                                    <Col>
                                                        <Typography.Title level={3}>
                                                            {INVOICE_EMOJI}
                                                        </Typography.Title>
                                                    </Col>
                                                    <Col>
                                                        <Typography.Text>
                                                            {InvoiceMessage}
                                                        </Typography.Text>
                                                    </Col>
                                                </Row>
                                            )
                                    }
                                </Card>
                            </Col>
                        </Row>
                    </Col>
                    {isCardSelected && (
                        <Col span={24}>
                            <Checkbox
                                label={CardSaveNoticeMessage}
                                checked
                                disabled
                            />
                        </Col>
                    )}
                </Row>
            </Modal>
        )
    }, [
        ModalTitleMessage,
        CardOnlineMessage,
        InvoiceMessage,
        CardSaveNoticeMessage,
        ProceedToPaymentMessage,
        IssueInvoiceMessage,
        hidePaidFeatures,
        breakpoints.TABLET_LARGE,
        open,
        selectedMethod,
        activateLoading,
        closeModal,
        handleCardSelect,
        handleInvoiceSelect,
        handleProceedToPayment,
        handleIssueInvoice,
    ])

    const InvoiceModal = useMemo(() => {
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
                open={isOpenInvoiceModal}
                onCancel={() => {
                    closeInvoiceModal()
                    closeModal()
                }}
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
                    <Button
                        key='payByCard'
                        type='secondary'
                        onClick={handlePayByCard}
                    >
                        {PayByCardMessage}
                    </Button>,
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
                                                        disabled={!requisitesText || isRequisitesCopied}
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
    }, [
        breakpoints,
        closeModal,
        closeInvoiceModal,
        handlePayByCard,
        handlePrintPdf,
        invoice,
        isPdfLoading,
        isOpenInvoiceModal,
        isRequisitesCopied,
        formattedAmount,
        requisitesText,
        handleCopyRequisites,
        InvoiceModalTitleMessage,
        InvoiceModalDescriptionMessage,
        PayByCardMessage,
        DownloadPdfMessage,
        RequisitesTitleMessage,
        PaymentPurposeMessage,
        BankNameLabelMessage,
        BicLabelMessage,
        CorrespondentAccountLabelMessage,
        PersonalAccountLabelMessage,
        InnLabelMessage,
        IecLabelMessage,
        RecipientLabelMessage,
        CopyRequisitesMessage,
        QrDescriptionMessage,
        ClosingDocsTitleMessage,
        ClosingDocsDescriptionMessage,
        ClosingDocsInstructionMessage,
        AmountToPayMessage,
        paymentPurpose,
    ])

    return {
        PaymentModal,
        InvoiceModal,
        openModal,
        closeModal,
    }
}

