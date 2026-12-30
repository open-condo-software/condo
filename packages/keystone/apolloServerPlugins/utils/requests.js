function extractArgValue (valueNode, variables) {
    switch (valueNode.kind) {
        case 'Variable':
            return variables[valueNode.name.value]
        case 'ObjectValue':
            return Object.assign({}, ...valueNode.fields.map(field => ({ [field.name.value]: extractArgValue(field.value, variables) })))
        case 'ListValue':
            return valueNode.values.map(item => extractArgValue(item, variables))
        default:
            return valueNode.value
    }
}

/**
 * @param selectionSet
 * @returns {Selection}
 */
function extractSelectionSet (selectionSet) {
    return (selectionSet?.selections || []).map(selection => {
        const field = {
            name: selection.name.value,
        }
        if (selection.selectionSet) {
            field.selectionSet = extractSelectionSet(selection.selectionSet)
        }

        return field
    })
}

function extractQueriesAndMutationsFromRequest (requestContext) {
    const ast = requestContext.document
    /**
     * @typedef Selection
     * @type {Array<{ name: string, selectionSet?: Selection }>}
     * */
    /** @typedef {{ name: string, args: Record<string, unknown>, selectionSet: Selection }} FieldInfo */
    /** @type Array<FieldInfo> */
    const queries = []
    /** @type Array<FieldInfo> */
    const mutations = []
    /** @type Array<FieldInfo> */
    const subscriptions = []

    const fragments = {}
    for (const definition of ast.definitions) {
        if (definition.kind === 'FragmentDefinition') {
            fragments[definition.name.value] = definition
        }
    }

    for (const definition of ast.definitions) {
        if (definition.kind !== 'OperationDefinition') {
            continue
        }
        if (definition.operation !== 'query' && definition.operation !== 'mutation' && definition.operation !== 'subscription') {
            continue
        }

        // Only root-level fields count as operations. Fragment spreads and inline fragments
        // at the root level expand to more root fields and must be checked as well.
        // Nested fragments inside a field's selection set are not operations.
        const rootFields = []
        const walkSelections = (selectionSet, visitedFragments) => {
            for (const selection of selectionSet?.selections || []) {
                if (selection.kind === 'Field') {
                    rootFields.push(selection)
                } else if (selection.kind === 'InlineFragment') {
                    walkSelections(selection.selectionSet, visitedFragments)
                } else if (selection.kind === 'FragmentSpread') {
                    const fragmentName = selection.name.value
                    if (visitedFragments.has(fragmentName)) continue
                    visitedFragments.add(fragmentName)
                    const fragment = fragments[fragmentName]
                    if (fragment) walkSelections(fragment.selectionSet, visitedFragments)
                }
            }
        }
        walkSelections(definition.selectionSet, new Set())

        for (const selection of rootFields) {
            const fieldName = selection.name.value
            /** @type {Array<{ name: string, value: unknown }>} */
            const argList = selection.arguments
                ? selection.arguments.map(arg => {
                    return ({
                        name: arg.name.value,
                        value: extractArgValue(arg.value, requestContext.request.variables),
                    })
                })
                : []
            const value = {
                name: fieldName,
                args: Object.assign({}, ...argList.map(arg => ({ [arg.name]: arg.value }))),
                selectionSet: extractSelectionSet(selection.selectionSet),
            }
            const listToPush = definition.operation === 'query' ? queries : definition.operation === 'mutation' ? mutations : subscriptions
            listToPush.push(value)
        }
    }

    return { queries, mutations, subscriptions }
}

module.exports = {
    extractQueriesAndMutationsFromRequest,
}
