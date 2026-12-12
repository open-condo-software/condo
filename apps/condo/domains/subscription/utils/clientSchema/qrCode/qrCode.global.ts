import React from 'react'

import type { CountryQRCodeProvider, QRCodeComponentProps, QRCodeData } from './qrCode.types'


/**
 * Global (default) QR code strategy.
 * Returns null/empty — no QR code is shown for countries without a specific implementation.
 * To add support for a new country, create a new strategy file (e.g. qrCode.<country>.ts)
 * and register it in the QRCODE_STRATEGIES map in index.ts.
 */
const getGlobalQRCodeValue = (_data: QRCodeData): string => {
    return null
}

const GlobalQRCodeComponent: React.FC<QRCodeComponentProps> = () => {
    return null
}

export const globalQRCodeProvider: CountryQRCodeProvider = {
    getQRCodeValue: getGlobalQRCodeValue,
    QRCodeComponent: GlobalQRCodeComponent,
}
