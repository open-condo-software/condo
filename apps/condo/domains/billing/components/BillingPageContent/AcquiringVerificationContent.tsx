import { useRouter } from 'next/router'
import React from 'react'

import { useIntl } from '@open-condo/next/intl'

import { EmptyListContent } from '@condo/domains/common/components/EmptyListContent'
import { LoginWithSBBOLButton } from '@condo/domains/common/components/LoginWithSBBOLButton'


export const AcquiringVerificationContent: React.FC = () => {
    const router = useRouter()
    const intl = useIntl()

    const VerifyOrganizationTitle = intl.formatMessage({ id: 'pages.billing.setup.notCompleted.verify.label' })
    const VerifyOrganizationMessage = intl.formatMessage({ id: 'pages.billing.setup.notCompleted.verify.message' })

    return (
        <EmptyListContent
            image='/mascot/processing.webp'
            label={VerifyOrganizationTitle}
            message={VerifyOrganizationMessage}
            button={
                <LoginWithSBBOLButton redirect={router.asPath} checkTlsCert/>
            }
        />
    )
}
