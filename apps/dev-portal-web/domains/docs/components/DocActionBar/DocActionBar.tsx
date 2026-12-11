import { Dropdown } from 'antd'
import Link from 'next/link'
import { useRouter } from 'next/router'
import React, { useMemo } from 'react'

import { Typography } from '@open-condo/ui'

import { DEFAULT_LOCALE } from '@/domains/common/constants/locales'
import { DocActionButton } from '@/domains/docs/components/DocActionBar/DocActionButton'
import { useSectionSelector } from '@/domains/docs/hooks/useSectionSelector'

import styles from './DocActionBar.module.css'

import type { NavItem } from '@/domains/docs/utils/routing'
import type { MenuProps } from 'antd'


type DocActionBarProps = {
    navTree: Array<NavItem>
    currentRoute: string
    editUrl: string | null
}

export const DocActionBar: React.FC<DocActionBarProps> = ({ navTree, currentRoute, editUrl }) => {
    const { locale = DEFAULT_LOCALE } = useRouter()
    const sections = useSectionSelector(navTree, currentRoute)
    const activeSection = useMemo(() => sections.find(s => s.active), [sections])

    const dropDownItems: MenuProps['items'] = useMemo(() => sections.map(section => ({
        key: section.route,
        title: section.label,
        label: (
            <Link href={section.href}>
                <Typography.Text size='small'>
                    <span className={styles.emojiLinkEmojiSpan}>{section.emoji}</span>
                    <span>{section.title}</span>
                </Typography.Text>
            </Link>
        ),
    })), [sections])

    const menu: MenuProps = useMemo(() => ({
        items: dropDownItems,
        selectable: true,
        selectedKeys: sections
            .filter(s => s.active)
            .map(s => s.route),
    }), [dropDownItems, sections])

    return (
        <div className={styles.docActionBar}>
            {activeSection && (
                <Dropdown menu={menu} placement='bottomLeft'>
                    <Typography.Link ellipsis={true} component={Link} href={activeSection.href}>
                        <span className={styles.emojiLinkEmojiSpan}>{activeSection.emoji}</span>
                        <span>{activeSection.title}</span>
                    </Typography.Link>
                </Dropdown>
            )}
            <DocActionButton key={`${locale}:${currentRoute}`} editUrl={editUrl}/>
        </div>
    )
}