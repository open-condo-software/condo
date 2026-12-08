import { faker } from '@faker-js/faker'

import { ACTIVE_EMPLOYEE_COOKIE_NAME, prefetchOrganizationEmployee } from './organization'

jest.mock('@app/condo/gql', () => ({
    GetActiveOrganizationEmployeeDocument: {},
}))

const prefetchWithCookie = async (cookieValue: string, employees: Array<{ id: string }>) => {
    const userId = faker.datatype.uuid()
    const apolloClient = {
        query: jest.fn().mockResolvedValue({ data: { employees } }),
        writeQuery: jest.fn(),
    }
    const req = { headers: {}, cookies: { [ACTIVE_EMPLOYEE_COOKIE_NAME]: cookieValue } }
    const res = { getHeader: jest.fn(), setHeader: jest.fn() }

    const { activeEmployee } = await prefetchOrganizationEmployee({
        apolloClient,
        context: { req, res },
        userId,
    } as unknown as Parameters<typeof prefetchOrganizationEmployee>[0])

    const queryVariables = apolloClient.query.mock.calls.map(([options]) => options.variables)

    return { activeEmployee, queryVariables, userId, cookies: req.cookies }
}

describe('prefetchOrganizationEmployee', () => {
    it('should query employee by id from cookie', async () => {
        const employee = { id: faker.datatype.uuid() }

        const { activeEmployee, queryVariables, userId } = await prefetchWithCookie(employee.id, [employee])

        expect(activeEmployee).toEqual(employee)
        expect(queryVariables).toEqual([{ employeeId: employee.id, userId }])
    })

    it.each(['null', 'undefined', 'invalid-id'])('should ignore "%s" in cookie and replace it with found employee id', async (cookieValue) => {
        const employee = { id: faker.datatype.uuid() }

        const { activeEmployee, queryVariables, userId, cookies } = await prefetchWithCookie(cookieValue, [employee])

        expect(activeEmployee).toEqual(employee)
        expect(queryVariables).toEqual([{ userId }])
        expect(cookies[ACTIVE_EMPLOYEE_COOKIE_NAME]).toEqual(employee.id)
    })

    it('should remove invalid cookie if user has no active employee', async () => {
        const { activeEmployee, queryVariables, userId, cookies } = await prefetchWithCookie('null', [])

        expect(activeEmployee).toBeNull()
        expect(queryVariables).toEqual([{ userId }])
        expect(cookies).not.toHaveProperty(ACTIVE_EMPLOYEE_COOKIE_NAME)
    })
})
