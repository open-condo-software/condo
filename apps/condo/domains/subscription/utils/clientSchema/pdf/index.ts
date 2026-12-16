import getConfig from 'next/config'
import pdfmake from 'pdfmake/build/pdfmake'
import pdfFonts from 'pdfmake/build/vfs_fonts'

import { createGlobalInvoiceDocDefinition } from './pdf.global'
import { createRuInvoiceDocDefinition } from './pdf.ru'

import type { InvoicePdfData } from './pdf.types'


const { vfs } = pdfFonts
pdfmake.vfs = vfs


const { publicRuntimeConfig: { serverUrl, invoiceCountryCode } } = getConfig()

const COUNTRY_CODE = invoiceCountryCode || 'ru'

const INVOICE_DOC_BUILDERS: Record<string, typeof createRuInvoiceDocDefinition> = {
    ru: createRuInvoiceDocDefinition,
}

const getInvoiceDocBuilder = (countryCode: string) => {
    const builder = INVOICE_DOC_BUILDERS[countryCode]
    if (builder) return builder

    return createGlobalInvoiceDocDefinition
}

export const createInvoiceDocDefinition = (data: InvoicePdfData) => {
    const builder = getInvoiceDocBuilder(COUNTRY_CODE)

    return builder(data)
}

const logoUrl = `${serverUrl}/logoSnippet.png`

const getImageDataUrl = async (url: string): Promise<string> => {
    const response = await fetch(url)
    if (!response.ok) {
        throw new Error(`Failed to load PDF logo: ${response.status} ${response.statusText}`)
    }

    const blob = await response.blob()

    return new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result))
        reader.onerror = () => reject(reader.error || new Error('Failed to read PDF logo'))
        reader.readAsDataURL(blob)
    })
}

export async function generatePDF (docDefinition: ReturnType<typeof createInvoiceDocDefinition>) {
    const logo = await getImageDataUrl(logoUrl)
    const pdfDocGenerator = pdfmake.createPdf({
        ...docDefinition,
        images: {
            ...docDefinition.images,
            logo,
        },
    })
    return pdfDocGenerator
}

export type { InvoicePdfData, InvoicePdfRequisites, InvoicePdfRow } from './pdf.types'
