import type { IntlShape } from 'react-intl'


export interface InvoicePdfRow {
    name: string
    count?: number | string
    measure?: string
    toPay: number | string
}

export interface InvoicePdfRequisites {
    bankName?: string
    bic?: string
    correspondentAccount?: string
    name?: string
    tin?: string
    iec?: string
    personalAccount?: string
    address?: string
    phone?: string
}

export interface InvoicePdfData {
    number?: number | string
    publishedAt?: string
    toPay?: number | string
    currencyCode?: string
    rows?: InvoicePdfRow[]
    supplierName?: string
    supplierDetails?: string
    buyerName?: string
    buyerDetails?: string
    requisites?: InvoicePdfRequisites
    basis?: string
    invoiceNumberWithCodes?: string
    intl: IntlShape
}
