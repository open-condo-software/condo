const { generateServerUtils } = require('@open-condo/codegen/generate.server.utils')

const FileRecord = generateServerUtils('FileRecord')
const FileUploadClient = generateServerUtils('FileUploadClient')

module.exports = {
    FileRecord,
    FileUploadClient,
}
