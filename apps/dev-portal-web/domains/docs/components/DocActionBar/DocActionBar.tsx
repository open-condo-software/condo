import { Dropdown } from 'antd'
import Link from 'next/link'
import React, { useMemo } from 'react'

import { Typography } from '@open-condo/ui'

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

    const sections = useSectionSelector(navTree, currentRoute)
    const activeSection = useMemo(() => sections.find(s => s.active), [sections])

    const dropDownItems: MenuProps['items'] = useMemo(() => sections.map(section => ({
        key: section.route,
        title: section.label,
        label: (
            <Link href={section.href}>
                <Typography.Text size='small'>{section.label}</Typography.Text>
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
                        {activeSection.label}
                    </Typography.Link>
                </Dropdown>
            )}
            <DocActionButton key={currentRoute} editUrl={editUrl}/>
        </div>
    )
}