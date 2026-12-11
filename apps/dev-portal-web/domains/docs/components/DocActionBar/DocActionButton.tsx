import { Dropdown } from 'antd'
import getConfig from 'next/config'
import { useRouter } from 'next/router'
import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { useIntl } from 'react-intl'

import { Copy, Check, RefreshCw, ChevronDown } from '@open-condo/icons'
import { Space, Typography } from '@open-condo/ui'

import { ChatGPT } from '@/domains/common/components/icons/ChatGPT'
import { Claude } from '@/domains/common/components/icons/Claude'
import { Github } from '@/domains/common/components/icons/Github'
import { Markdown } from '@/domains/common/components/icons/Markdown'
import { DEFAULT_LOCALE } from '@/domains/common/constants/locales'

import styles from './DocActionButton.module.css'

import type { MenuProps } from 'antd'

const { publicRuntimeConfig: { serviceUrl } } = getConfig()

const COPIED_TEXT_STATE_TIMEOUT_MS = 2_000
const TRIGGER = ['click'] as Array<'click'>

type CopyState = 'idle' | 'copying' | 'copied'

type WindowUrlOptions = { window: Window }
type NextUrlOptions = {
    asPath: string
    locale: string
}

type MDUrlOptions = WindowUrlOptions | NextUrlOptions

type MenuActionProps = {
    title: string
    description?: string
}
type DocActionButtonProps = {
    editUrl: string | null
}


function getMDUrl (options: MDUrlOptions): string {
    // NOTE: window prioritized
    if ('window' in options) {
        const u = new URL(`${window.location.pathname}.md`, window.location.origin)
        return u.toString()
    }

    // Otherwise recreate url from Next.js
    const pathWithLocale = `/${options.locale}${options.asPath}`
    const u = new URL(pathWithLocale, serviceUrl)
    u.search = ''
    u.hash = ''

    return u.toString()
}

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

export const DocActionButton: React.FC<DocActionButtonProps> = ({ editUrl }) => {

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

    const { asPath, locale = DEFAULT_LOCALE } = useRouter()
    const [markdownUrl, setMarkdownUrl] = useState(() => getMDUrl({ asPath, locale }))
    useEffect(() => {
        if (typeof window !== 'undefined') {
            setMarkdownUrl(getMDUrl({ window }))
        }
    }, [])

    const LLMPromptMessage = intl.formatMessage({ id: 'components.docs.docActionButton.actions.openIn.prompt' }, { url: markdownUrl })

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

        const response = await fetch(markdownUrl)
        if (response.status === 200) {
            const article = await response.text()
            setMarkDownArticle(article)

            return article
        }

        return markDownArticle
    }, [markDownArticle, markdownUrl])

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

        const gptUrl = new URL('https://chat.openai.com')
        gptUrl.searchParams.set('q', LLMPromptMessage)

        const claudeUrl = new URL('https://claude.ai/new')
        claudeUrl.searchParams.set('q', LLMPromptMessage)


        const basicItemGroups = [
            [
                {
                    key: 'copy-md',
                    icon:  copyState === 'copying' ? <RefreshCw size='small'/> : CopyIcon,
                    label: <MenuItemLabel title={CopyFullLabel} description={CopyFullDescription}/>,
                    onClick: onCopyClick,
                    disabled: copyState === 'copying',
                },
                {
                    key: 'view-md',
                    icon: <Markdown size='small'/>,
                    label: (
                        <a href={markdownUrl} target='_blank' rel='noopener noreferrer'>
                            <MenuItemLabel title={ViewMarkdownLabel} description={ViewMarkdownDescription}/>,
                        </a>
                    ),
                },
            ],
            [
                {
                    key: 'open-in-chat-gpt',
                    icon: <ChatGPT size='small'/>,
                    label: (
                        <a href={gptUrl.toString()} target='_blank' rel='noopener noreferrer'>
                            <MenuItemLabel title={AskGPTLabel} description={AskGPTDescription}/>
                        </a>
                    ),
                },
                {
                    key: 'open-in-claude',
                    icon: <Claude size='small'/>,
                    label: (
                        <a href={claudeUrl.toString()} target='_blank' rel='noopener noreferrer'>
                            <MenuItemLabel title={AskClaudeLabel} description={AskClaudeDescription}/>
                        </a>
                    ),
                },
            ],
        ]

        if (editUrl) {
            basicItemGroups.push([
                {
                    key: 'edit',
                    icon: <Github size='small'/>,
                    label: (
                        <a href={editUrl} target='_blank' rel='noopener noreferrer'>
                            <MenuItemLabel title={EditLabel}/>
                        </a>
                    ),
                },
            ])
        }

        return basicItemGroups.flatMap((group, idx) =>
            idx === 0
                ? group
                : [
                    { type: 'divider', key: `${idx}-group-divider` },
                    ...group,
                ]
        )
    }, [
        AskClaudeDescription,
        AskClaudeLabel,
        AskGPTDescription,
        AskGPTLabel,
        CopyFullDescription,
        CopyFullLabel,
        CopyIcon,
        EditLabel,
        LLMPromptMessage,
        ViewMarkdownDescription,
        ViewMarkdownLabel,
        copyState,
        editUrl,
        markdownUrl,
        onCopyClick,
    ])

    return (
        <div className={styles.docActionButtonContainer}>
            <Dropdown.Button
                overlayClassName={styles.docActionOverlay}
                placement='bottomRight'
                loading={copyState === 'copying'}
                onClick={onCopyClick}
                className={styles.docActionButton}
                menu={{ items: items }}
                trigger={TRIGGER}
                icon={<ChevronDown size='small' className={styles.docActionIcon}/>}
            >
                <Space size={8}>
                    {CopyIcon}
                    {ButtonText}
                </Space>
            </Dropdown.Button>
        </div>
    )
}