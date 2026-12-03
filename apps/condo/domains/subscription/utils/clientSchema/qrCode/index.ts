import getConfig from 'next/config'

import { globalQRCodeProvider } from './qrCode.global'
import { ruQRCodeProvider } from './qrCode.ru'

import type { CountryQRCodeProvider, QRCodeData } from './qrCode.types'


const { publicRuntimeConfig: { invoiceCountryCode } } = getConfig()

const COUNTRY_CODE = invoiceCountryCode || 'ru'

const QRCODE_PROVIDERS: Record<string, CountryQRCodeProvider> = {
    ru: ruQRCodeProvider,
}

const getQRCodeProvider = (countryCode: string): CountryQRCodeProvider => {
    const provider = QRCODE_PROVIDERS[countryCode]
    if (provider) return provider

    return globalQRCodeProvider
}

const provider = getQRCodeProvider(COUNTRY_CODE)

/**
 * Returns the QR code value string for the given payment data,
 * using the country-specific provider configured via INVOICE_COUNTRY_CODE env variable.
 * Returns null for countries without a specific QR code implementation.
 */
export const getQRCodeValue = (data: QRCodeData): string | null => {
    return provider.getQRCodeValue(data)
}

/**
 * React component that renders the QR code,
 * using the country-specific provider configured via INVOICE_COUNTRY_CODE env variable.
 * Returns null for countries without a specific QR code implementation.
 */
export const QRCodeComponent = provider.QRCodeComponent

/**
 * Returns true if the current country has a QR code provider (i.e. QR should be shown).
 */
export const hasQRCodeProvider = (): boolean => {
    return provider !== globalQRCodeProvider
}

export type { QRCodeData, QRCodeRequisites, QRCodeComponentProps, CountryQRCodeProvider } from './qrCode.types'
