import { Dropdown } from 'antd'
import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { useIntl } from 'react-intl'

import { Copy, Check } from '@open-condo/icons'
import { Space } from '@open-condo/ui'

import styles from './DocActionButton.module.css'

const COPIED_TEXT_STATE_TIMEOUT_MS = 2_000

type CopyState = 'idle' | 'copying' | 'copied'
type DocActionButtonProps = Record<string, never>

export const DocActionButton: React.FC<DocActionButtonProps> = () => {
    const intl = useIntl()
    const CopyShortLabel = intl.formatMessage({ id: 'components.docs.docActionButton.actions.copy.short.label' })
    const CopiedLabel = intl.formatMessage({ id: 'components.docs.docActionButton.actions.copied.label' })

    const [markDownArticle, setMarkDownArticle] = useState<string | null>(null)
    const [copyState, setCopyState] = useState<CopyState>('idle')

    const CopyIcon = useMemo(() => {
        switch (copyState) {
            case 'copying':
                return null
            case 'copied':
                return <Check size='small'/>
            default:
                return <Copy size='small'/>
        }
    }, [copyState])
    const ButtonText = useMemo(() => copyState === 'copied' ? CopiedLabel : CopyShortLabel, [CopiedLabel, CopyShortLabel, copyState])

    const fetchRemoteArticle = useCallback(async () => {
        if (markDownArticle) return markDownArticle
        const articlePath = window.location.pathname
        const mdArticlePath = `${articlePath}.md`

        const response = await fetch(mdArticlePath)
        if (response.status === 200) {
            const article = await response.text()
            setMarkDownArticle(article)

            return article
        }

        return markDownArticle
    }, [markDownArticle])

    const onCopyClick = useCallback(() => {
        setCopyState('copying')

        fetchRemoteArticle()
            .then(articleText => {
                if (articleText) {
                    return navigator.clipboard.writeText(articleText)
                }

                throw new Error('Could not fetch article')
            })
            .then(() => setCopyState('copied'))
            .catch(() => setCopyState('idle'))
    }, [fetchRemoteArticle])

    useEffect(() => {
        if (copyState === 'copied') {
            setTimeout(() => {
                setCopyState((prev => prev === 'copied' ? 'idle' : prev))
            }, COPIED_TEXT_STATE_TIMEOUT_MS)
        }
    }, [copyState])

    return (
        <Dropdown.Button
            loading={copyState === 'copying'}
            onClick={onCopyClick}
            className={styles.docActionButton}
            menu={{ items: [] }}
        >
            <Space size={8}>
                {CopyIcon}
                {ButtonText}
            </Space>
        </Dropdown.Button>
    )
}