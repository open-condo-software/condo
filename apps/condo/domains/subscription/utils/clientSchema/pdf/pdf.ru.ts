import type { InvoicePdfData } from './pdf.types'


const formatMoney = (value: number | string = 0): string => {
    const numericValue = typeof value === 'string' ? Number(value.replace(',', '.')) : value

    return new Intl.NumberFormat('ru-RU', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    }).format(Number.isFinite(numericValue) ? numericValue : 0)
}

const formatInvoiceDate = (value?: string): string => {
    if (!value) return ''

    const date = new Date(value)
    if (Number.isNaN(date.getTime())) return ''

    return new Intl.DateTimeFormat('ru-RU', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
    }).format(date)
}

export const createRuInvoiceDocDefinition = ({
    number,
    publishedAt,
    toPay,
    currencyCode = 'RUB',
    rows,
    supplierName = '',
    supplierDetails = '',
    buyerName = '',
    buyerDetails = '',
    requisites = {},
    basis,
    invoiceNumberWithCodes,
    intl,
}: InvoicePdfData) => {
    // Data from requisites
    const bankName = requisites.bankName || ''
    const bic = requisites.bic || ''
    const correspondentAccount = requisites.correspondentAccount || ''
    const recipientTin = requisites.tin || ''
    const recipientIec = requisites.iec || ''
    const personalAccount = requisites.personalAccount || ''
    const invoiceRows = rows || []
    const total = toPay ?? 0

    // Translations
    const currencyRub = intl.formatMessage({ id: 'subscription.invoicePdf.currency.rub' })
    const bankRecipientLabel = intl.formatMessage({ id: 'subscription.invoicePdf.bankRecipientLabel' })
    const bicLabel = intl.formatMessage({ id: 'subscription.invoicePdf.bic' })
    const correspondentAccountLabel = intl.formatMessage({ id: 'subscription.invoicePdf.correspondentAccount' })
    const recipientLabel = intl.formatMessage({ id: 'subscription.invoicePdf.recipientLabel' })
    const tinLabel = intl.formatMessage({ id: 'subscription.invoicePdf.tin' })
    const iecLabel = intl.formatMessage({ id: 'subscription.invoicePdf.iec' })
    const personalAccountLabel = intl.formatMessage({ id: 'subscription.invoicePdf.personalAccount' })
    const displayNumber = invoiceNumberWithCodes || number
    const title = intl.formatMessage({ id: 'subscription.invoicePdf.title' }, { number: displayNumber, date: formatInvoiceDate(publishedAt) })
    const supplierLabel = intl.formatMessage({ id: 'subscription.invoicePdf.supplier' })
    const buyerLabel = intl.formatMessage({ id: 'subscription.invoicePdf.buyer' })
    const basisLabel = intl.formatMessage({ id: 'subscription.invoicePdf.basis' })
    const basisValue = basis || intl.formatMessage({ id: 'subscription.invoicePdf.basisValue' })
    const tableNumber = intl.formatMessage({ id: 'subscription.invoicePdf.table.number' })
    const tableGoods = intl.formatMessage({ id: 'subscription.invoicePdf.table.goods' })
    const tableQuantity = intl.formatMessage({ id: 'subscription.invoicePdf.table.quantity' })
    const tableUnit = intl.formatMessage({ id: 'subscription.invoicePdf.table.unit' })
    const tablePrice = intl.formatMessage({ id: 'subscription.invoicePdf.table.price' })
    const tableSum = intl.formatMessage({ id: 'subscription.invoicePdf.table.sum' })
    const totalLabel = intl.formatMessage({ id: 'subscription.invoicePdf.total' })
    const vatLabel = intl.formatMessage({ id: 'subscription.invoicePdf.vat' })
    const totalToPayLabel = intl.formatMessage({ id: 'subscription.invoicePdf.totalToPay' })
    const signHead = intl.formatMessage({ id: 'subscription.invoicePdf.sign.head' })
    const signAccountant = intl.formatMessage({ id: 'subscription.invoicePdf.sign.accountant' })
    const invoiceNumberWithTitle = intl.formatMessage({ id: 'subscription.invoicePdf.info.title' }, { number: displayNumber })
    const infoSubject = intl.formatMessage({ id: 'subscription.invoicePdf.info.subject' })
    const termsDeliveryAcceptance = intl.formatMessage({ id: 'subscription.invoicePdf.terms.deliveryAcceptance' })
    const termsPaymentNotification = intl.formatMessage({ id: 'subscription.invoicePdf.terms.paymentNotification' })
    const termsReleaseUponPayment = intl.formatMessage({ id: 'subscription.invoicePdf.terms.releaseUponPayment' })

    // Data depending on translations
    const currencyName = currencyCode === 'RUB' ? currencyRub : currencyCode

    // Translations depending on derived data
    const totalItemsText = intl.formatMessage(
        { id: 'subscription.invoicePdf.totalItems' },
        { count: invoiceRows.length, sum: formatMoney(total), currency: currencyName },
    )

    return {
        pageSize: 'A4',
        pageMargins: [40, 40, 40, 46],
        footer: (currentPage: number, pageCount: number) => ({
            text: intl.formatMessage({ id: 'subscription.invoicePdf.footer' }, { currentPage, pageCount }),
            alignment: 'right',
            margin: [40, 8, 40, 0],
            fontSize: 8,
            color: '#777777',
        }),
        info: {
            title: invoiceNumberWithTitle,
            author: supplierName,
            subject: infoSubject,
        },
        content: [
            {
                columns: [
                    {
                        width: 70,
                        image: 'logo',
                        fit: [58, 58],
                        margin: [0, 4, 0, 0],
                    },
                    {
                        width: '*',
                        table: {
                            widths: ['*', 40, 125],
                            body: [
                                [
                                    { rowSpan: 2, text: [
                                        { text: bankRecipientLabel, fontSize: 9, color: '#555555' },
                                        { text: bankName, fontSize: 9 },
                                    ], margin: [4, 3, 4, 3] },
                                    { text: bicLabel, fontSize: 9, bold: true, margin: [4, 3, 4, 3] },
                                    { text: bic, fontSize: 9, margin: [4, 3, 4, 3] },
                                ],
                                ['', { text: correspondentAccountLabel, fontSize: 9, bold: true, margin: [4, 3, 4, 3] }, { text: correspondentAccount, fontSize: 9, margin: [4, 3, 4, 3] }],
                                [
                                    { rowSpan: 3, text: [
                                        { text: recipientLabel, fontSize: 9, color: '#555555' },
                                        { text: supplierName, bold: true, fontSize: 9 },
                                    ], margin: [4, 3, 4, 3] },
                                    { text: tinLabel, fontSize: 9, bold: true, margin: [4, 3, 4, 3] },
                                    { text: recipientTin, fontSize: 9, margin: [4, 3, 4, 3] },
                                ],
                                ['', { text: iecLabel, fontSize: 9, bold: true, margin: [4, 3, 4, 3] }, { text: recipientIec, fontSize: 9, margin: [4, 3, 4, 3] }],
                                ['', { text: personalAccountLabel, fontSize: 9, bold: true, margin: [4, 3, 4, 3] }, { text: personalAccount, fontSize: 9, margin: [4, 3, 4, 3] }],
                            ],
                        },
                        layout: 'lightHorizontalLines',
                    },
                ],
                columnGap: 8,
                margin: [0, 0, 0, 18],
            },
            {
                text: title,
                fontSize: 16,
                bold: true,
                alignment: 'left',
                margin: [0, 0, 0, 12],
            },
            {
                canvas: [{ type: 'line', x1: 0, y1: 0, x2: 515, y2: 0, lineWidth: 1, lineColor: '#DDDDDD' }],
                margin: [0, 0, 0, 10],
            },
            {
                text: [
                    { text: supplierLabel, bold: false },
                    { text: `${supplierName}${supplierDetails ? `, ${supplierDetails}` : ''}`, bold: true },
                ],
                fontSize: 10,
                margin: [0, 0, 0, 6],
            },
            {
                text: [
                    { text: buyerLabel, bold: false },
                    { text: `${buyerName}${buyerDetails ? `, ${buyerDetails}` : ''}`, bold: true },
                ],
                fontSize: 10,
                margin: [0, 0, 0, 6],
            },
            {
                text: [
                    { text: basisLabel, bold: false },
                    { text: basisValue, bold: true },
                ],
                fontSize: 10,
                margin: [0, 0, 0, 12],
            },
            {
                table: {
                    headerRows: 1,
                    widths: [24, '*', 48, 42, 72, 72],
                    body: [
                        [
                            { text: tableNumber, bold: true, alignment: 'center' },
                            { text: tableGoods, bold: true },
                            { text: tableQuantity, bold: true, alignment: 'right' },
                            { text: tableUnit, bold: true, alignment: 'center' },
                            { text: tablePrice, bold: true, alignment: 'right' },
                            { text: tableSum, bold: true, alignment: 'right' },
                        ],
                        ...invoiceRows.map((row, index) => {
                            const count = Number(row.count ?? 1)
                            const price = Number(row.toPay)
                            const rowTotal = Number.isFinite(count) && Number.isFinite(price) ? count * price : 0

                            return [
                                { text: String(index + 1), alignment: 'center' },
                                { text: row.name || '' },
                                { text: Number.isFinite(count) ? String(row.count) : '--', alignment: 'right' },
                                { text: row.measure || '', alignment: 'center' },
                                { text: formatMoney(price), alignment: 'right' },
                                { text: formatMoney(rowTotal), alignment: 'right' },
                            ]
                        }),
                    ],
                },
                layout: {
                    hLineWidth: () => 0.5,
                    vLineWidth: () => 0.5,
                    hLineColor: () => '#777777',
                    vLineColor: () => '#777777',
                    paddingLeft: () => 5,
                    paddingRight: () => 5,
                    paddingTop: () => 5,
                    paddingBottom: () => 5,
                },
                fontSize: 9,
                margin: [0, 0, 0, 10],
            },
            {
                columns: [
                    { width: '*', text: '' },
                    {
                        width: 210,
                        table: {
                            widths: [126, 84],
                            body: [
                                [{ text: totalLabel, bold: true }, { text: formatMoney(total), alignment: 'right' }],
                                [{ text: vatLabel, bold: true }, { text: '-', alignment: 'right' }],
                                [{ text: totalToPayLabel, bold: true }, { text: `${formatMoney(total)} ${currencyName}`, bold: true, alignment: 'right' }],
                            ],
                        },
                        layout: 'noBorders',
                        fontSize: 10,
                    },
                ],
                margin: [0, 0, 0, 8],
            },
            {
                text: totalItemsText,
                bold: true,
                fontSize: 10,
                margin: [0, 0, 0, 10],
            },
            {
                ul: [termsDeliveryAcceptance, termsPaymentNotification, termsReleaseUponPayment],
                fontSize: 8,
                lineHeight: 1.15,
                margin: [0, 0, 0, 14],
            },
            {
                columns: [
                    {
                        width: '50%',
                        text: [{ text: signHead, bold: true }, '  ____________________'],
                    },
                    {
                        width: '50%',
                        text: [{ text: signAccountant, bold: true }, '  ____________________'],
                    },
                ],
                fontSize: 10,
            },
        ],
        styles: {
            header: {
                fontSize: 22,
                bold: true,
                color: '#8CAC32',
            },
            line: {
                margin: [10, 20, 10, 20],
            },
        },
        images: {},
        defaultStyle: {
            fontSize: 10,
        },
    }
}
