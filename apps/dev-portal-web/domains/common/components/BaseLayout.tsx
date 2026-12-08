import classnames from 'classnames'
import React, { useMemo } from 'react'

import { useBreakpoints, useContainerSize } from '@open-condo/ui/hooks'

import { Header } from '@/domains/common/components/Header'


const LAYOUT_CLASS_PREFIX = 'main-layout'
const DESKTOP_XL_SIZE = 1440 // NOTE: from dev-tools
const LAYOUT_PADDING = 32

type BaseLayoutProps = {
    menuElement?: React.ReactElement
    children?: React.ReactNode
    anchorElement?: false | React.ReactElement
    centered?: boolean
}

export const BaseLayout: React.FC<BaseLayoutProps> = ({ menuElement, anchorElement, centered, children }) => {
    const breakpoints = useBreakpoints()
    const [{ width }, setRef] = useContainerSize()

    const isDesktopExtraLarge = useMemo(() => width >= DESKTOP_XL_SIZE - (LAYOUT_PADDING * 2), [width])
    const layoutClassName = classnames({
        [LAYOUT_CLASS_PREFIX]: true,
        [`${LAYOUT_CLASS_PREFIX}-xl`]: isDesktopExtraLarge,
        [`${LAYOUT_CLASS_PREFIX}-lg`]: !isDesktopExtraLarge && breakpoints.DESKTOP_LARGE,
        [`${LAYOUT_CLASS_PREFIX}-md`]: !breakpoints.DESKTOP_LARGE && breakpoints.DESKTOP_SMALL,
        [`${LAYOUT_CLASS_PREFIX}-sm`]: !breakpoints.DESKTOP_SMALL,
        [`${LAYOUT_CLASS_PREFIX}-centered`]: Boolean(centered),
    })

    return (
        <>
            <Header/>
            <main className={layoutClassName} ref={setRef}>
                {menuElement && (
                    <section className='menu-container'>
                        {menuElement}
                    </section>
                )}
                <section className='main-content'>{children}</section>
                {isDesktopExtraLarge && anchorElement && (
                    <section className='anchor-column'>{anchorElement}</section>
                )}
            </main>
        </>
    )
}