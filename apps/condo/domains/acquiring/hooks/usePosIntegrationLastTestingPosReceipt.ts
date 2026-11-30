import { useGetB2BAppContextWithPosIntegrationConfigQuery } from '@app/condo/gql'
import { useCallback, useEffect, useRef, useState } from 'react'

import { useAuth } from '@open-condo/next/auth'
import { useOrganization } from '@open-condo/next/organization'


export interface LastTestingPosReceiptData {
    id: string
    condoPaymentId: string
}

export interface UsePosIntegrationLastTestingPosReceiptOptions {
    skipUntilAuthenticated?: boolean
}

interface LastTestingPosReceiptState {
    organizationId: string | null
    receipt: LastTestingPosReceiptData | null
}

/**
 * Hook to fetch the last testing POS receipt data.
 * Returns the POS receipt only if the system is in testing mode (i.e., when a B2B app context
 * with POS integration configuration is active and finished).
 * 
 * @param options.skipUntilAuthenticated - If true, delays fetching until authentication is complete (IFrame loaded)
 */
export function usePosIntegrationLastTestingPosReceipt (options?: UsePosIntegrationLastTestingPosReceiptOptions) {
    const { skipUntilAuthenticated = false } = options || {}
    const { user } = useAuth()
    const { organization } = useOrganization()
    const organizationId = organization?.id
    const requestIdRef = useRef(0)
    const [lastTestingPosReceiptState, setLastTestingPosReceiptState] = useState<LastTestingPosReceiptState>({
        organizationId: null,
        receipt: null,
    })
    const [loading, setLoading] = useState<boolean>(true)

    const {
        loading: areB2bAppContextsLoading,
        data: b2bAppContextsResult,
    } = useGetB2BAppContextWithPosIntegrationConfigQuery(
        {
            variables: { organizationId },
            skip: !organizationId,
        },
    )

    const b2bAppContext = b2bAppContextsResult?.contexts?.[0]
    const baseUrl = b2bAppContext?.app?.posIntegrationConfig?.fetchLastPosReceiptUrl

    const fetchLastTestingPosReceipt = useCallback(async () => {
        const requestId = ++requestIdRef.current

        if (!organizationId) return

        if (!baseUrl) {
            setLastTestingPosReceiptState({ organizationId, receipt: null })
            setLoading(false)
            return
        }

        try {
            setLoading(true)
            const requestUrl = new URL(baseUrl)

            if (user?.id) {
                requestUrl.searchParams.set('condoUserId', user.id)
            }

            requestUrl.searchParams.set('condoOrganizationId', organizationId)

            const response = await fetch(requestUrl.toString(), {
                method: 'GET',
                credentials: 'include',
            })

            if (!response.ok) {
                console.error('Failed to fetch last receipt:', response.statusText)
                if (requestId === requestIdRef.current) {
                    setLastTestingPosReceiptState({ organizationId, receipt: null })
                }
                return
            }

            const data: LastTestingPosReceiptData | null = await response.json()
            if (requestId === requestIdRef.current) {
                setLastTestingPosReceiptState({ organizationId, receipt: data })
            }
        } catch (error) {
            console.error('Error fetching last receipt:', error)
            if (requestId === requestIdRef.current) {
                setLastTestingPosReceiptState({ organizationId, receipt: null })
            }
        } finally {
            if (requestId === requestIdRef.current) {
                setLoading(false)
            }
        }
    }, [baseUrl, organizationId, user?.id])

    useEffect(() => {
        if (!areB2bAppContextsLoading && organizationId && !skipUntilAuthenticated) {
            fetchLastTestingPosReceipt()
        }
    }, [areB2bAppContextsLoading, organizationId, skipUntilAuthenticated, fetchLastTestingPosReceipt])

    const hasReceiptForCurrentOrganization = lastTestingPosReceiptState.organizationId === organizationId

    return {
        b2bAppContext,
        lastTestingPosReceipt: hasReceiptForCurrentOrganization ? lastTestingPosReceiptState.receipt : null,
        loading: areB2bAppContextsLoading || loading || !hasReceiptForCurrentOrganization,
        refetch: fetchLastTestingPosReceipt,
    }
}
