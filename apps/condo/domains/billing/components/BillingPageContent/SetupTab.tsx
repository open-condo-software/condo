import { AcquiringIntegrationContext } from '@app/condo/schema'
import { useRouter } from 'next/router'
import React, { useMemo } from 'react'

import { useIntl } from '@open-condo/next/intl'
import { Button } from '@open-condo/ui'

import { CONTEXT_VERIFICATION_STATUS } from '@condo/domains/acquiring/constants/context'
import { AcquiringVerificationContent } from '@condo/domains/billing/components/BillingPageContent/AcquiringVerificationContent'
import { EmptyListContent } from '@condo/domains/common/components/EmptyListContent'

interface SetupTabProps {
    acquiringContexts: AcquiringIntegrationContext[]
}

export const SetupTab: React.FC<SetupTabProps> = ({ acquiringContexts }) => {
    const router = useRouter()
    const intl = useIntl()

    const SetupIsNotCompletedTitle = intl.formatMessage({ id: 'pages.billing.setup.notCompleted.title' })
    const SetupIsNotCompletedMessage = intl.formatMessage({ id: 'pages.billing.setup.notCompleted.messsage' })
    const StartSetupTitle = intl.formatMessage({ id: 'pages.billing.setup.notCompleted.startButton.label' })
    const needsVerification = useMemo<boolean>(() => {
        const withVerification = acquiringContexts.filter(({ status }) => status === CONTEXT_VERIFICATION_STATUS)
        return !!withVerification.length
    }, [acquiringContexts])
    if (needsVerification) {
        return <AcquiringVerificationContent />
    }

    return (
        <EmptyListContent
            image='/mascot/searching.webp'
            message={SetupIsNotCompletedMessage}
            label={SetupIsNotCompletedTitle}
            createLabel={StartSetupTitle}
            button={
                <Button type='primary' onClick={() => router.push('/billing/setup?step=0')}>
                    {StartSetupTitle}
                </Button>
            }
        />
    )
}
