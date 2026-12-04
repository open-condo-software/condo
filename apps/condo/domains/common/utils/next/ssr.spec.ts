import { getCookie } from 'cookies-next'
import { NextPageContext } from 'next'

import { extractVitalCookies, IS_SIDEBAR_COLLAPSED_COOKIE_NAME, useVitalCookies } from './ssr'

jest.mock('cookies-next', () => ({
    getCookie: jest.fn(),
}))

const VALID_EMPLOYEE_ID = '22222222-2222-4222-8222-222222222222'

describe('extractVitalCookies', () => {
    const mockedGetCookie = getCookie as jest.Mock
    const req = {} as NextPageContext['req']
    const res = {} as NextPageContext['res']

    beforeEach(() => {
        jest.clearAllMocks()
    })

    test('preserves valid UUID organizationLinkId and other vital cookies', () => {
        mockedGetCookie.mockImplementation((key: string) => {
            if (key === 'organizationLinkId') return VALID_EMPLOYEE_ID
            if (key === 'isMobileUserAgent') return 'false'
            if (key === IS_SIDEBAR_COLLAPSED_COOKIE_NAME) return 'true'
            return undefined
        })

        const result = extractVitalCookies(req, res, { props: {} })

        expect(useVitalCookies(result.props)).toEqual({
            organizationLinkId: VALID_EMPLOYEE_ID,
            isMobileUserAgent: 'false',
            [IS_SIDEBAR_COLLAPSED_COOKIE_NAME]: 'true',
        })
    })

    test.each(['null', 'undefined', 'invalid-uuid', ''])('normalizes invalid organizationLinkId (%p) to null', (badValue) => {
        mockedGetCookie.mockImplementation((key: string) => {
            if (key === 'organizationLinkId') return badValue
            if (key === 'isMobileUserAgent') return 'true'
            return undefined
        })

        const result = extractVitalCookies(req, res, { props: {} })

        expect(useVitalCookies(result.props)).toEqual({
            organizationLinkId: null,
            isMobileUserAgent: 'true',
            [IS_SIDEBAR_COLLAPSED_COOKIE_NAME]: null,
        })
    })
})
