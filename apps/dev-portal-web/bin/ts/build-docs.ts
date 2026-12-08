import { existsSync } from 'fs'
import { writeFile, mkdir, rm } from 'fs/promises'
import path from 'path'

import { DOCS_ROOT_PATH } from '@/domains/common/constants/buildVars'
import { LOCALES, DEFAULT_LOCALE } from '@/domains/common/constants/locales'
import { extractMdx } from '@/domains/docs/utils/mdx'
import { getNavTree } from '@/domains/docs/utils/routing'

import type { NavItem } from '@/domains/docs/utils/routing'

const DOCS_PAGES_PREFIX = 'docs'

/**
 * Removes previously generated docs output directories for all locales
 */
async function cleanUp () {
    const targets = [
        path.join('public', DOCS_PAGES_PREFIX),
        // NOTE: controlled input
        // nosemgrep: javascript.lang.security.audit.path-traversal.path-join-resolve-traversal.path-join-resolve-traversal
        ...LOCALES.map(l => path.join('public', l, DOCS_PAGES_PREFIX)),
    ]

    return await Promise.all(targets.map(t => {
        if (existsSync(t)) {
            return rm(t, { recursive: true, force: true })
        }
    }))
}

/**
 * Writes content to filePath, creating parent directories if needed
 */
async function writeWithDir (filePath: string, content: string) {
    await mkdir(path.dirname(filePath), { recursive: true })
    await writeFile(filePath, content, 'utf-8')
}

const DOCS_LINK_REGEXP = /\((\/?docs(?:[/?#][^)]*)?)\)/g

/**
 * Rewrites internal docs links to point to generated .md files,
 * prefixing them with the locale of the output file when it's locale-based
 */
function replaceDocsLinks (content: string, prefixLocale: string | null): string {
    const localePrefix = prefixLocale ? `/${prefixLocale}` : ''

    return content.replace(DOCS_LINK_REGEXP, (match, inner: string) => {
        const [url, ...title] = inner.split(/\s+/)

        const queryOrHashStart = url.search(/[?#]/)
        const urlPath = queryOrHashStart === -1 ? url : url.slice(0, queryOrHashStart)
        const queryOrHash = queryOrHashStart === -1 ? '' : url.slice(queryOrHashStart)

        // NOTE: simple hack for /docs -> /index.md to work... Might change it later
        const croppedRoute = urlPath
            .replace(/^\/?docs\/?/, '')
            .replace(/\/+$/, '') || 'index'

        const titleSuffix = title.length ? ` ${title.join(' ')}` : ''

        return `(${localePrefix}/docs/${croppedRoute}.md${queryOrHash}${titleSuffix})`
    })
}

/**
 * Generates .md files for a single docs article in all its locale variants
 */
async function processDocItem (item: NavItem, locale: string) {
    const { content } = extractMdx({
        docsRoot: DOCS_ROOT_PATH,
        route: item.route,
        locale,
    })
    const title = `# ${item.label}`

    const contentWithTitle = [title, content].join('\n\n')

    const destinationPaths: Array<{ path: string, locale: string | null }> = [
        // NOTE: controlled input
        // nosemgrep: javascript.lang.security.audit.path-traversal.path-join-resolve-traversal.path-join-resolve-traversal
        { path: `${path.join('public', locale, DOCS_PAGES_PREFIX, item.route)}.md`, locale },
    ]

    if (locale === DEFAULT_LOCALE) {
        destinationPaths.push({
            // NOTE: controlled input
            // nosemgrep: javascript.lang.security.audit.path-traversal.path-join-resolve-traversal.path-join-resolve-traversal
            path: `${path.join('public', DOCS_PAGES_PREFIX, item.route)}.md`,
            locale: null,
        })
    }

    await Promise.all(destinationPaths.map(p =>
        writeWithDir(p.path, replaceDocsLinks(contentWithTitle, p.locale))
    ))
}

/**
 * Recursively walks the navigation tree and generates .md files for all articles
 */
async function processNavTree (items: Array<NavItem>, locale: string) {
    const internalItems = items.filter(i => !i.external)
    const docItems = internalItems.filter(i => !i.children)
    const docSections = internalItems.filter(i => i.children)

    await Promise.all(
        docItems
            .map(i => processDocItem(i, locale))
            .concat(docSections.map(s => processNavTree(s.children ?? [], locale)))
    )
}

async function main () {
    await cleanUp()

    await Promise.all(LOCALES
        .map(locale => {
            const navTree = getNavTree(DOCS_ROOT_PATH, locale, DOCS_ROOT_PATH)
            return processNavTree(navTree, locale)
        })
    )
}

main().then(() => {
    process.exit(0)
}).catch(err => {
    console.error(err)
    process.exit(1)
})