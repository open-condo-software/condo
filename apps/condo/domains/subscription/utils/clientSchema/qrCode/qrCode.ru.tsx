import { QRCodeCanvas } from '@rc-component/qrcode'
import React from 'react'

import type { CountryQRCodeProvider, QRCodeComponentProps, QRCodeData } from './qrCode.types'


/**
 * Generates QR code value following GOST R 56042-2014 (Russia-specific).
 * Format: ST0001|Name=...|PersonalAcc=...|BankName=...|BIC=...|CorrespAcc=...|Sum=...|Purpose=...|PayeeINN=...|KPP=...
 */
const getRuQRCodeValue = (data: QRCodeData): string => {
    const { purpose, sum, requisites } = data

    if (!requisites.name || !requisites.personalAccount || !requisites.bankName || !requisites.bic || !requisites.correspondentAccount) {
        throw new Error('Missing required requisites for QR code generation')
    }

    if (!purpose || !sum) {
        throw new Error('Missing required purpose or sum for QR code generation')
    }

    const separator = '|'
    const requisiteSeparator = '='

    // metadata
    const formatIdentifier = 'ST'
    const version = '0001'
    const characterSetIdentifier = '2'
    const metadata = formatIdentifier + version + characterSetIdentifier

    const getRequisiteLine = (key: string, value: string) => `${key}${requisiteSeparator}${value}`

    const qrCodeData = [
        // metadata
        metadata,

        // required requisites (the order matters)
        getRequisiteLine('Name', requisites.name),
        getRequisiteLine('PersonalAcc', requisites.personalAccount),
        getRequisiteLine('BankName', requisites.bankName),
        getRequisiteLine('BIC', requisites.bic),
        getRequisiteLine('CorrespAcc', requisites.correspondentAccount),

        // optional requisites
        getRequisiteLine('Sum', sum),
        getRequisiteLine('Purpose', purpose),
        requisites.tin ? getRequisiteLine('PayeeINN', requisites.tin) : null,
        requisites.iec ? getRequisiteLine('KPP', requisites.iec) : null,
    ]

    return qrCodeData.filter(Boolean).join(separator)
}

const RuQRCodeComponent: React.FC<QRCodeComponentProps> = ({ value, size }) => {
    return (
        <QRCodeCanvas value={value} size={size} />
    )
}

export const ruQRCodeProvider: CountryQRCodeProvider = {
    getQRCodeValue: getRuQRCodeValue,
    QRCodeComponent: RuQRCodeComponent,
}
