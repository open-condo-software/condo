import { QRCodeCanvas } from '@rc-component/qrcode'
import Big from 'big.js'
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

    // GOST R 56042-2014 expects the sum in kopecks (minor currency units),
    // while the incoming sum is expressed in major currency units (rubles)
    const sumInKopecks = Big(sum).mul(100).toFixed(0)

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
        getRequisiteLine('Sum', sumInKopecks),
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
