import { Row, Col, RowProps } from 'antd'
import React, { useCallback, useMemo, useState } from 'react'

import { useFeatureFlags } from '@open-condo/featureflags/FeatureFlagsContext'
import { useIntl } from '@open-condo/next/intl'
import { Button, Card, Checkbox, Modal, Typography } from '@open-condo/ui'

import { useLayoutContext } from '@condo/domains/common/components/LayoutContext'
import { UI_HIDE_PAID_FEATURES } from '@condo/domains/common/constants/featureflags'
import { SubscriptionInvoiceModal } from '@condo/domains/subscription/components/SubscriptionInvoiceModal/SubscriptionInvoiceModal'

import type { RegisterSubscriptionBundleReturnType } from './useActivateSubscriptions'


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
    const PayByCardMessage = intl.formatMessage({ id: 'subscription.invoiceModal.payByCard' })

    const { breakpoints } = useLayoutContext()

    const [isOpenInvoiceModal, setIsOpenInvoiceModal] = useState<boolean>(false)
    const [invoice, setInvoice] = useState<Awaited<RegisterSubscriptionBundleReturnType>['result']['invoice'] | null>(null)
    const [subscriptionContexts, setSubscriptionContexts] = useState<Awaited<RegisterSubscriptionBundleReturnType>['result']['subscriptionContexts'] | null>(null)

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
            closeModal()
        }
    }, [registerSubscriptionContext, closeModal, invoice, setIsOpenInvoiceModal])

    const closeInvoiceModal = useCallback(() => {
        setIsOpenInvoiceModal(false)
        setInvoice(null)
        setSubscriptionContexts(null)
    }, [])

    const handlePayByCard = useCallback(() => {
        // Keep the issued invoice so returning to the invoice option reopens it instead of registering a new one
        setIsOpenInvoiceModal(false)
        setSelectedMethod('card')
        setOpen(true)
    }, [])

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

        return (
            <SubscriptionInvoiceModal
                open={isOpenInvoiceModal}
                invoice={invoice}
                subscriptionContexts={subscriptionContexts}
                onCancel={() => {
                    closeInvoiceModal()
                    closeModal()
                }}
                actions={[
                    <Button
                        key='payByCard'
                        type='secondary'
                        onClick={handlePayByCard}
                    >
                        {PayByCardMessage}
                    </Button>,
                ]}
            />
        )
    }, [invoice, isOpenInvoiceModal, subscriptionContexts, closeInvoiceModal, closeModal, handlePayByCard, PayByCardMessage])

    return {
        PaymentModal,
        InvoiceModal,
        openModal,
        closeModal,
    }
}
