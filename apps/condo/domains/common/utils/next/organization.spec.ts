import { ApolloClient, NormalizedCacheObject } from '@apollo/client'
import { GetActiveOrganizationEmployeeDocument } from '@app/condo/gql'
import { deleteCookie, getCookie, setCookie } from 'cookies-next'
import { NextPageContext } from 'next'

import { ACTIVE_EMPLOYEE_COOKIE_NAME, prefetchOrganizationEmployee } from './organization'

jest.mock('cookies-next', () => ({
    getCookie: jest.fn(),
    setCookie: jest.fn(),
    deleteCookie: jest.fn(),
}))

const USER_ID = '11111111-1111-4111-8111-111111111111'
const VALID_EMPLOYEE_ID = '22222222-2222-4222-8222-222222222222'
const FALLBACK_EMPLOYEE_ID = '33333333-3333-4333-8333-333333333333'

describe('prefetchOrganizationEmployee', () => {
    const mockedGetCookie = getCookie as jest.Mock
    const mockedSetCookie = setCookie as jest.Mock
    const mockedDeleteCookie = deleteCookie as jest.Mock

    let apolloClient: {
        query: jest.Mock
        writeQuery: jest.Mock
    }
    let context: NextPageContext

    beforeEach(() => {
        jest.clearAllMocks()
        apolloClient = {
            query: jest.fn(),
            writeQuery: jest.fn(),
        }
        context = {
            req: {} as NextPageContext['req'],
            res: {} as NextPageContext['res'],
        } as NextPageContext
    })

    test('queries by employeeId when cookie contains a valid UUID', async () => {
        const employee = { id: VALID_EMPLOYEE_ID }
        mockedGetCookie.mockReturnValue(VALID_EMPLOYEE_ID)
        apolloClient.query.mockResolvedValueOnce({ data: { employees: [employee] } })

        const result = await prefetchOrganizationEmployee({
            apolloClient: apolloClient as unknown as ApolloClient<NormalizedCacheObject>,
            context,
            userId: USER_ID,
        })

        expect(result).toEqual({ activeEmployee: employee })
        expect(apolloClient.query).toHaveBeenCalledTimes(1)
        expect(apolloClient.query).toHaveBeenCalledWith({
            query: GetActiveOrganizationEmployeeDocument,
            variables: {
                employeeId: VALID_EMPLOYEE_ID,
                userId: USER_ID,
            },
        })
        expect(mockedSetCookie).not.toHaveBeenCalled()
        expect(mockedDeleteCookie).not.toHaveBeenCalled()
    })

    test.each([
        'null',
        'undefined',
        'not-a-uuid',
        '',
        undefined,
    ])('skips employeeId query and heals cookie via fallback when cookie is %p', async (badCookieValue) => {
        const fallbackEmployee = { id: FALLBACK_EMPLOYEE_ID }
        mockedGetCookie.mockReturnValue(badCookieValue)
        apolloClient.query.mockResolvedValueOnce({ data: { employees: [fallbackEmployee] } })

        const result = await prefetchOrganizationEmployee({
            apolloClient: apolloClient as unknown as ApolloClient<NormalizedCacheObject>,
            context,
            userId: USER_ID,
        })

        expect(result).toEqual({ activeEmployee: fallbackEmployee })
        expect(apolloClient.query).toHaveBeenCalledTimes(1)
        expect(apolloClient.query).toHaveBeenCalledWith({
            query: GetActiveOrganizationEmployeeDocument,
            variables: {
                userId: USER_ID,
            },
        })
        expect(apolloClient.writeQuery).toHaveBeenCalledWith({
            query: GetActiveOrganizationEmployeeDocument,
            variables: {
                employeeId: FALLBACK_EMPLOYEE_ID,
                userId: USER_ID,
            },
            data: { employees: [fallbackEmployee] },
        })
        expect(mockedSetCookie).toHaveBeenCalledWith(
            ACTIVE_EMPLOYEE_COOKIE_NAME,
            FALLBACK_EMPLOYEE_ID,
            { req: context.req, res: context.res },
        )
    })

    test('deletes invalid cookie when fallback finds no active employee', async () => {
        mockedGetCookie.mockReturnValue('null')
        apolloClient.query.mockResolvedValueOnce({ data: { employees: [] } })

        const result = await prefetchOrganizationEmployee({
            apolloClient: apolloClient as unknown as ApolloClient<NormalizedCacheObject>,
            context,
            userId: USER_ID,
        })

        expect(result).toEqual({ activeEmployee: null })
        expect(apolloClient.query).toHaveBeenCalledTimes(1)
        expect(apolloClient.query).toHaveBeenCalledWith({
            query: GetActiveOrganizationEmployeeDocument,
            variables: {
                userId: USER_ID,
            },
        })
        expect(mockedDeleteCookie).toHaveBeenCalledWith(
            ACTIVE_EMPLOYEE_COOKIE_NAME,
            { req: context.req, res: context.res },
        )
    })
})
