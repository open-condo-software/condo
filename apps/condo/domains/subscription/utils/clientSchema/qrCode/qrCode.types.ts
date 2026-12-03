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
    /** Payment sum in kopecks (integer string) */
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
