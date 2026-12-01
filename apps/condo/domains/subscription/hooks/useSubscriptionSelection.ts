import { useCallback, useEffect, useMemo, useState } from 'react'

import { SUBSCRIPTION_RENEWAL_INVOICE_LEAD_DAYS } from '@condo/domains/subscription/constants'
import { isCoveredBy } from '@condo/domains/subscription/utils/subscriptionCatalog'
import { getAmount, getDiscount } from '@condo/domains/subscription/utils/subscriptionPricing'

import type { ServicePlanView } from './useSubscriptionPlansPage'
import type { CatalogRow } from '@condo/domains/subscription/utils/subscriptionCatalog'
import type { PlanPeriod } from '@condo/domains/subscription/utils/subscriptionPricing'


/**
 * Features in different states never mix in one action bar. The first row the user picks decides
 * the group, and rows of any other group stay disabled until the selection is cleared.
 */
export type SelectionMode = 'idle' | 'buy' | 'connected' | 'paymentExpired'

type RowGroup = Exclude<SelectionMode, 'idle'>

export type SelectionTotals = {
    /** How many features the purchase covers: everything in the plan plus the extras picked */
    count: number
    /** Price without the yearly saving, only set when something is actually discounted */
    fullAmount: number | null
    amount: number
    discountAmount: number
    currencyCode: string | null
}

type UseSubscriptionSelectionParams = {
    rows: ReadonlyArray<CatalogRow>
    planCards: ReadonlyArray<ServicePlanView>
    selectedPlanId: string | null
    /** The paid plan still in force, the one a purchase may only go up from. Null during or after a trial */
    paidPlanId: string | null
    /** Priority of the paid plan, read from every service plan so a period it is not sold for keeps the floor */
    paidPriority: number | null
    period: PlanPeriod
    /** Features the selected plan already covers, counted into the cart when the plan is bought */
    includedCount: number
    /** Plan ids with an invoice already issued and still waiting to be paid - buying them again would issue a second one */
    pendingPlanIds: ReadonlySet<string>
}

export const useSubscriptionSelection = ({
    rows,
    planCards,
    selectedPlanId,
    paidPlanId,
    paidPriority,
    period,
    includedCount,
    pendingPlanIds,
}: UseSubscriptionSelectionParams) => {
    const [mode, setMode] = useState<SelectionMode>('idle')
    const [selectedRowKeys, setSelectedRowKeys] = useState<ReadonlyArray<string>>([])

    const clearSelection = useCallback(() => {
        setMode('idle')
        setSelectedRowKeys([])
    }, [])

    const selectedPlanCard = useMemo(
        () => planCards.find(card => card.planInfo.plan.id === selectedPlanId) ?? null,
        [planCards, selectedPlanId]
    )

    /**
     * Downgrades from a paid plan are not offered: a lower plan can be opened to compare, but it never
     * produces an action bar. Anything above the paid plan can be bought, as long as it has a price for
     * the selected period. The paid plan itself can be renewed in its last days, same as the auto-issued invoice. Without a paid plan (a trial, running or over) every plan is for sale, the tried
     * one included.
     */
    const isPlanPurchasable = useMemo(() => {
        if (!selectedPlanCard?.price) return false
        if (pendingPlanIds.has(selectedPlanCard.planInfo.plan.id)) return false
        if (!paidPlanId) return true
        if (selectedPlanCard.planInfo.plan.id === paidPlanId) {
            const renewalOpensAt = new Date(selectedPlanCard.paidUntil).getTime() - SUBSCRIPTION_RENEWAL_INVOICE_LEAD_DAYS * 24 * 60 * 60 * 1000
            return Date.now() >= renewalOpensAt
        }

        return (selectedPlanCard.planInfo.plan.priority ?? 0) > (paidPriority ?? 0)
    }, [selectedPlanCard, paidPlanId, paidPriority, pendingPlanIds])

    // what is included, purchasable or already owned changes with the plan, so a cart assembled
    // against the previous one would no longer mean anything
    useEffect(() => {
        setSelectedRowKeys([])
        setMode('idle')
    }, [selectedPlanId])

    // switching the period only reprices the cart, rows that cannot be bought for the new period drop out
    useEffect(() => {
        const keptKeys = selectedRowKeys.filter(key => rows.some(row => row.key === key && row.price))
        if (keptKeys.length === selectedRowKeys.length) return

        setSelectedRowKeys(keptKeys)
        if (keptKeys.length === 0) setMode('idle')
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [period, rows])

    const rowsByKey = useMemo(() => new Map(rows.map(row => [row.key, row])), [rows])

    const isRowSelected = useCallback((row: CatalogRow) => selectedRowKeys.includes(row.key), [selectedRowKeys])

    const getRowGroup = useCallback((row: CatalogRow): RowGroup | null => {
        if (row.includedInPlan) return null
        if (row.featurePlan?.id && pendingPlanIds.has(row.featurePlan.id)) return null
        const statusType = row.status?.type
        if (statusType === 'paymentExpired') return 'paymentExpired'
        if (statusType === 'connected') return 'connected'
        if (statusType === 'trial' || row.purchasable) return 'buy'

        return null
    }, [pendingPlanIds])

    const getRowPrice = (row: CatalogRow) => row.price ?? null

    const selectedRows = useMemo(
        () => selectedRowKeys.map(key => rowsByKey.get(key)).filter((row): row is CatalogRow => Boolean(row)),
        [selectedRowKeys, rowsByKey]
    )

    /** The server refuses a bundle where one feature plan covers another */
    const isRowOverlapping = useCallback((row: CatalogRow): boolean => selectedRows.some(selected => (
        selected.key !== row.key && (
            isCoveredBy(row.capabilities, selected.capabilities)
            || isCoveredBy(selected.capabilities, row.capabilities)
        )
    )), [selectedRows])

    /** Included rows are on and frozen; the rest follow the group the first pick established */
    const isRowDisabled = useCallback((row: CatalogRow): boolean => {
        const group = getRowGroup(row)
        if (!group || row.requiresSetupFeature) return true
        // a plan below the paid one is only there to compare: nothing is bought against it
        if (group === 'buy' && (!getRowPrice(row) || selectedPlanCard?.isBelowActive)) return true
        if (isRowOverlapping(row)) return true
        // a plan in the cart pays for new features only: other rows would silently take the plan out of it
        if (isPlanPurchasable && mode === 'idle' && group !== 'buy') return true

        return mode !== 'idle' && mode !== group
    }, [mode, getRowGroup, selectedPlanCard, isRowOverlapping, isPlanPurchasable])

    /** Set when the row is blocked only because the selection already holds features in another state */
    const isRowBlockedByMode = useCallback((row: CatalogRow): boolean => {
        const group = getRowGroup(row)
        if (!group) return false
        if (isPlanPurchasable && mode === 'idle' && group !== 'buy') return true

        return mode !== 'idle' && mode !== group
    }, [mode, getRowGroup, isPlanPurchasable])

    const toggleRow = useCallback((row: CatalogRow) => {
        if (isRowDisabled(row)) return
        const group = getRowGroup(row)

        const next = selectedRowKeys.includes(row.key)
            ? selectedRowKeys.filter(key => key !== row.key)
            : [...selectedRowKeys, row.key]

        setSelectedRowKeys(next)
        setMode(next.length === 0 ? 'idle' : group)
    }, [selectedRowKeys, isRowDisabled, getRowGroup])

    /** The plan joins the cart whenever it is on screen and can be bought or bought again */
    const isPlanInCart = isPlanPurchasable && (mode === 'idle' || mode === 'buy')

    const totals = useMemo<SelectionTotals>(() => {
        const planPrice = isPlanInCart ? selectedPlanCard?.price ?? null : null
        const planDiscount = isPlanInCart ? selectedPlanCard?.discount ?? null : null

        const featurePrices = selectedRows.map(row => row.price)
        const prices = [planPrice, ...featurePrices].filter(Boolean)

        const amount = prices.reduce((sum, price) => sum + (getAmount(price) ?? 0), 0)
        const fullAmount = [
            planDiscount?.fullAmount ?? getAmount(planPrice) ?? 0,
            ...selectedRows.map(row => {
                const rowDiscount = getDiscount(row.prices, period)
                return rowDiscount?.fullAmount ?? getAmount(row.price) ?? 0
            }),
        ].reduce((sum, value) => sum + value, 0)

        const discountAmount = Math.max(0, fullAmount - amount)

        return {
            // buying a plan buys everything inside it, which is what the user is told they picked
            count: (isPlanInCart ? includedCount : 0) + selectedRows.length,
            fullAmount: discountAmount > 0 ? fullAmount : null,
            amount,
            discountAmount,
            currencyCode: prices.find(price => price?.currencyCode)?.currencyCode ?? null,
        }
    }, [isPlanInCart, selectedPlanCard, selectedRows, period, includedCount])

    return {
        mode,
        selectedRows,
        selectedRowKeys,
        isRowSelected,
        isRowDisabled,
        isRowBlockedByMode,
        toggleRow,
        clearSelection,
        isPlanInCart,
        isPlanPurchasable,
        selectedPlanCard,
        totals,
    }
}
