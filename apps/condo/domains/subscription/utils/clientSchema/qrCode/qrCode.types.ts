import type { FC } from 'react'


export interface QRCodeRequisites {
    bankName: string
    bic: string
    correspondentAccount: string
    name: string
    tin?: string
    iec?: string
    personalAccount: string
}

export interface QRCodeData {
    /** Payment purpose text */
    purpose: string
    /**
     * Payment sum in major currency units as a decimal string, e.g. "2800.00".
     * Country providers convert it to the representation required by their QR standard
     * (e.g. kopecks for the Russian GOST R 56042-2014 format).
     */
    sum: string
    /** Requisites for QR generation */
    requisites: QRCodeRequisites
}

export interface QRCodeComponentProps {
    value: string
    size: number
}

/**
 * Result of QR code generation for a specific country.
 * - `getQRCodeValue` — generates the QR code data string from payment data
 * - `QRCodeComponent` — React component to render the QR code section in the invoice modal
 */
export interface CountryQRCodeProvider {
    getQRCodeValue: (data: QRCodeData) => string
    QRCodeComponent: FC<QRCodeComponentProps>
}
