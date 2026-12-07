import { existsSync } from 'fs'
import { writeFile, mkdir, rm } from 'fs/promises'
import path from 'path'

import { DOCS_ROOT_PATH } from '@/domains/common/constants/buildVars'
import { LOCALES, DEFAULT_LOCALE } from '@/domains/common/constants/locales'
import { extractMdx } from '@/domains/docs/utils/mdx'
import { getNavTree } from '@/domains/docs/utils/routing'

import type { NavItem } from '@/domains/docs/utils/routing'

const DOCS_PAGES_PREFIX = 'docs'

async function cleanUp () {
    const targets = [
        path.join('public', DOCS_PAGES_PREFIX),
        ...LOCALES.map(l => path.join('public', l, DOCS_PAGES_PREFIX)),
    ]

    return await Promise.all(targets.map(t => {
        if (existsSync(t)) {
            return rm(t, { recursive: true, force: true })
        }
    }))
}

async function writeWithDir (filePath: string, content: string) {
    await mkdir(path.dirname(filePath), { recursive: true })
    await writeFile(filePath, content, 'utf-8')
}

async function processDocItem (item: NavItem, locale: string) {
    const { content } = await extractMdx({
        docsRoot: DOCS_ROOT_PATH,
        route: item.route,
        locale,
    })
    const title = `# ${item.label}`

    const contentWithTitle = [title, content].join('\n\n')

    const destinationPaths = [
        `${path.join('public', locale, DOCS_PAGES_PREFIX, item.route)}.md`,
    ]
    if (locale === DEFAULT_LOCALE) {
        destinationPaths.push(`${path.join('public', DOCS_PAGES_PREFIX, item.route)}.md`)
    }

    await Promise.all(destinationPaths.map(p => writeWithDir(p, contentWithTitle)))
}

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