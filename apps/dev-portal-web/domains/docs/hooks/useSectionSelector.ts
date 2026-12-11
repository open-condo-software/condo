import { useMemo } from 'react'
import { useIntl } from 'react-intl'

import { getFlatArticles } from '@/domains/docs/utils/articles'

import type { NavItem } from '@/domains/docs/utils/routing'

const DEFAULT_EMOJI = '\uD83D\uDC68\u200D\uD83D\uDCBB'

type SectionInfo = {
    label: string
    title: string
    emoji: string
    active: boolean
    route: string
    href: string
}

function _routeToHref (route: string): string {
    return ['/docs', route].filter(part => part.length).join('/')
}

export function useSectionSelector (navTree: Array<NavItem>, currentRoute: string) {
    const intl = useIntl()
    const DefaultSectionText = intl.formatMessage({ id: 'global.service.name' })

    return useMemo(() => {
        const sectionsWithArticles: Array<SectionInfo> = navTree
            .filter((item) => item.children?.length)
            .map((item) => {
                const route = item.children![0].route
                const emoji = item.emoji ?? DEFAULT_EMOJI
                const title = item.label
                const label = `${emoji} ${title}`
                const sectionArticles = Array.from(getFlatArticles([item]))
                const active = sectionArticles.some((article) => article.route === currentRoute)

                return { label, title, emoji, route, active, href: _routeToHref(route) }
            })
        const hasDefaultSection = navTree.some((item) => !item.children?.length)
        if (!hasDefaultSection) {
            return sectionsWithArticles
        }

        const defaultSection: SectionInfo = {
            label: `${DEFAULT_EMOJI} ${DefaultSectionText}`,
            title: DefaultSectionText,
            emoji: DEFAULT_EMOJI,
            active: sectionsWithArticles.every(section => !section.active),
            route: '',
            href: _routeToHref(''),
        }

        return [defaultSection, ...sectionsWithArticles]
    }, [DefaultSectionText, currentRoute, navTree])
}