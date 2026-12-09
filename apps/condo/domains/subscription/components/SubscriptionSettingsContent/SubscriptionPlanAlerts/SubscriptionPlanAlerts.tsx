import dayjs from 'dayjs'
import React, { useCallback } from 'react'

import { Bill } from '@open-condo/icons'
import { useIntl } from '@open-condo/next/intl'
import { Alert, Carousel, Space, Tag, Typography } from '@open-condo/ui'
import { colors } from '@open-condo/ui/colors'

import type { PlanAlert, PlanAlertInvoice } from '@condo/domains/subscription/utils/subscriptionPlanAlerts'


const WARNING_ALERT_TYPES: ReadonlySet<PlanAlert['type']> = new Set(['trial'])

const HIDDEN_BADGE_ALERT_TYPES: ReadonlySet<PlanAlert['type']> = new Set(['invoiceExpired'])

export const hasPlanAlertBadge = (alert: PlanAlert): boolean => !HIDDEN_BADGE_ALERT_TYPES.has(alert.type)

type SubscriptionPlanAlertsProps = {
    alerts: ReadonlyArray<PlanAlert>
    onChangeIndex: (index: number) => void
    onInvoiceAction: (alert: PlanAlert) => void
    onViewInvoice: (invoice: PlanAlertInvoice) => void
    onOpenPaymentHistory: () => void
}

type PlanAlertBadgeProps = {
    alert: PlanAlert
}

/** The badge on top of the card follows the alert currently shown in the carousel */
export const PlanAlertBadge: React.FC<PlanAlertBadgeProps> = ({ alert }) => {
    const intl = useIntl()

    const badges: Partial<Record<PlanAlert['type'], { text: string, bgColor: string }>> = {
        cardFailed: { text: intl.formatMessage({ id: 'subscription.planCard.badge.cardFailed' }), bgColor: colors.red[5] },
        trialExpired: { text: intl.formatMessage({ id: 'subscription.planCard.badge.trialExpired' }), bgColor: colors.gray[7] },
        invoicePending: {
            text: intl.formatMessage({ id: 'subscription.planCard.badge.invoicePending' }),
            bgColor: colors.orange[5],
        },
        trial: {
            text: intl.formatMessage({ id: 'subscription.planCard.badge.activeDays' }, { days: alert.daysLeft }),
            bgColor: colors.orange[5],
        },
    }
    const badge = badges[alert.type]
    if (!badge) return null

    return <Tag bgColor={badge.bgColor} textColor={colors.white}>{badge.text}</Tag>
}

type PlanAlertSlideProps = {
    alert: PlanAlert
    onInvoiceAction: (alert: PlanAlert) => void
    onViewInvoice: (invoice: PlanAlertInvoice) => void
    onOpenPaymentHistory: () => void
}

const PlanAlertSlide: React.FC<PlanAlertSlideProps> = ({ alert, onInvoiceAction, onViewInvoice, onOpenPaymentHistory }) => {
    const intl = useIntl()

    const names = alert.planNames.map(name => `«${name}»`).join(', ')
    const date = alert.deadline ? dayjs(alert.deadline).format('D MMMM YYYY') : ''
    const scopedTitleId = (type: 'invoiceExpired' | 'cardFailed') =>
        `subscription.planCard.alert.${type}.${alert.scope}.title` as FormatjsIntl.Message['ids']

    let title: string | null = null
    let description: string
    switch (alert.type) {
        case 'invoicePending':
            title = intl.formatMessage({ id: 'subscription.planCard.alert.invoicePending.title' })
            description = intl.formatMessage({ id: 'subscription.planCard.alert.invoicePending.description' }, { date })
            break
        case 'invoiceExpired':
            title = intl.formatMessage({ id: scopedTitleId('invoiceExpired') }, { names })
            description = intl.formatMessage({ id: 'subscription.planCard.alert.invoiceExpired.description' })
            break
        case 'cardFailed':
            title = intl.formatMessage({ id: scopedTitleId('cardFailed') }, { names })
            description = intl.formatMessage({ id: 'subscription.planCard.alert.cardFailed.description' })
            break
        case 'trialExpired':
            title = intl.formatMessage({ id: 'subscription.planCard.alert.trialExpired.title' })
            description = intl.formatMessage({ id: 'subscription.planCard.alert.trialExpired.description' })
            break
        case 'trial':
            description = intl.formatMessage({ id: 'subscription.planCard.alert.trial.description' })
            break
    }

    // A pending invoice is shown as issued, an expired one is replaced by a new registration
    const body = alert.type === 'invoicePending' && alert.invoice ? (
        <Space size={4} direction='vertical'>
            {description}
            <Typography.Link size='medium' onClick={() => onViewInvoice(alert.invoice)}>
                {intl.formatMessage({ id: 'subscription.paymentHistory.viewInvoice' })}
            </Typography.Link>
        </Space>
    ) : alert.type === 'invoiceExpired' && alert.priceIds.length > 0 ? (
        <Space size={4} direction='vertical'>
            {description}
            <Typography.Link size='medium' onClick={() => onInvoiceAction(alert)}>
                {intl.formatMessage({ id: 'subscription.planCard.alert.invoiceExpired.action' })}
            </Typography.Link>
        </Space>
    ) : description

    const alertType = alert.type === 'invoicePending'
        ? 'info'
        : WARNING_ALERT_TYPES.has(alert.type) ? 'warning' : 'error'

    const showIcon = alert.type === 'invoicePending'

    // The message slot is a heading: an alert that is one plain sentence keeps it in the body instead
    return (
        <Space size={4} direction='vertical' width='100%'>
            <Alert
                type={alertType}
                message={title ?? undefined}
                description={title ? body : description}
                showIcon={showIcon}
            />
            {alert.type === 'invoicePending' && (
                <Space size={4}>
                    <Bill size='small' />
                    <Typography.Link size='medium' onClick={onOpenPaymentHistory}>
                        {intl.formatMessage({ id: 'subscription.paymentHistory.title' })}
                    </Typography.Link>
                </Space>
            )}
        </Space>
    )
}

export const SubscriptionPlanAlerts: React.FC<SubscriptionPlanAlertsProps> = ({ alerts, onChangeIndex, onInvoiceAction, onViewInvoice, onOpenPaymentHistory }) => {
    /** The card itself selects the plan, clicks inside the alerts must not do that */
    const stopSelection = useCallback((event: React.MouseEvent) => event.stopPropagation(), [])
    // the badge on top of the card names the alert currently on screen, so it follows the carousel
    const handleBeforeChange = useCallback((_: number, next: number) => onChangeIndex(next), [onChangeIndex])

    if (alerts.length === 0) return null

    return (
        <div onClick={stopSelection} role='presentation'>
            {/* fading in place keeps the card at the height of its tallest alert instead of jumping */}
            <Carousel
                effect='fade'
                dots={alerts.length > 1}
                controlsSize='small'
                beforeChange={handleBeforeChange}
            >
                {alerts.map(alert => (
                    <PlanAlertSlide
                        key={alert.key}
                        alert={alert}
                        onInvoiceAction={onInvoiceAction}
                        onViewInvoice={onViewInvoice}
                        onOpenPaymentHistory={onOpenPaymentHistory}
                    />
                ))}
            </Carousel>
        </div>
    )
}
