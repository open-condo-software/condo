import { Dropdown } from 'antd'
import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { useIntl } from 'react-intl'

import { Copy, Check, RefreshCw } from '@open-condo/icons'
import { Space, Typography } from '@open-condo/ui'

import styles from './DocActionButton.module.css'

import type { MenuProps } from 'antd'

const COPIED_TEXT_STATE_TIMEOUT_MS = 2_000

type CopyState = 'idle' | 'copying' | 'copied'
type MenuActionProps = {
    title: string
    description?: string
}
type DocActionButtonProps = Record<string, never>

const MenuItemLabel: React.FC<MenuActionProps> = ({ title, description }) => {
    return (
        <Space direction='vertical' size={0} className={styles.menuActionLabel}>
            <Typography.Text size='medium'>{title}</Typography.Text>
            {Boolean(description) && (
                <Typography.Text size='small' type='secondary'>{description}</Typography.Text>
            )}
        </Space>
    )
}

export const DocActionButton: React.FC<DocActionButtonProps> = () => {
    const intl = useIntl()
    const CopyShortLabel = intl.formatMessage({ id: 'components.docs.docActionButton.actions.copyMD.short.label' })
    const CopiedLabel = intl.formatMessage({ id: 'components.docs.docActionButton.actions.copied.label' })

    const CopyFullLabel = intl.formatMessage({ id: 'components.docs.docActionButton.actions.copyMD.full.label' })
    const CopyFullDescription = intl.formatMessage({ id: 'components.docs.docActionButton.actions.copyMD.full.description' })
    const ViewMarkdownLabel = intl.formatMessage({ id: 'components.docs.docActionButton.actions.viewMD.label' })
    const ViewMarkdownDescription = intl.formatMessage({ id: 'components.docs.docActionButton.actions.viewMD.description' })
    const EditLabel = intl.formatMessage({ id: 'components.docs.docActionButton.actions.edit.label' })
    const AskGPTLabel = intl.formatMessage({ id: 'components.docs.docActionButton.actions.openIn.label' }, { serviceName: 'ChatGPT' })
    const AskGPTDescription = intl.formatMessage({ id: 'components.docs.docActionButton.actions.openIn.description' }, { serviceName: 'ChatGPT' })
    const AskClaudeLabel = intl.formatMessage({ id: 'components.docs.docActionButton.actions.openIn.label' }, { serviceName: 'Claude' })
    const AskClaudeDescription = intl.formatMessage({ id: 'components.docs.docActionButton.actions.openIn.description' }, { serviceName: 'Claude' })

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

    const items: MenuProps['items'] = useMemo(() => {

        return [
            {
                key: 'copy-md',
                icon:  copyState === 'copying' ? <RefreshCw size='small'/> : CopyIcon,
                label: <MenuItemLabel title={CopyFullLabel} description={CopyFullDescription}/>,
                onClick: onCopyClick,
                disabled: copyState === 'copying',
            },
            {
                key: 'view-md',
                label: <MenuItemLabel title={ViewMarkdownLabel} description={ViewMarkdownDescription}/>,
            },
            {
                key: 'copy-divider',
                type: 'divider',
            },
            {
                key: 'open-in-chat-gpt',
                label: <MenuItemLabel title={AskGPTLabel} description={AskGPTDescription}/>,
            },
            {
                key: 'open-in-claude',
                label: <MenuItemLabel title={AskClaudeLabel} description={AskClaudeDescription}/>,
            },
            {
                key: 'apps-divider',
                type: 'divider',
            },
            {
                key: 'edit',
                label: <MenuItemLabel title={EditLabel}/>,
            },
        ]
    }, [AskClaudeDescription, AskClaudeLabel, AskGPTDescription, AskGPTLabel, CopyFullDescription, CopyFullLabel, CopyIcon, EditLabel, ViewMarkdownDescription, ViewMarkdownLabel, copyState, onCopyClick])

    return (
        <Dropdown.Button
            open={true}
            overlayClassName={styles.docActionOverlay}
            placement='bottomRight'
            loading={copyState === 'copying'}
            onClick={onCopyClick}
            className={styles.docActionButton}
            menu={{ items: items }}
        >
            <Space size={8}>
                {CopyIcon}
                {ButtonText}
            </Space>
        </Dropdown.Button>
    )
}