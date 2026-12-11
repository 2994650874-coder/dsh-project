/**
 * Minimal schema layer.
 *
 * Third-party plugins cannot import `@deepseek-ai/dsh-storage-domain`, so this
 * module reproduces exactly the two things the storage domain actually reads
 * from a spec:
 *
 * - `descriptorOf(spec)` reads `name`, `version`, `layout`, `compatibleVersions`,
 *   `invalidRecords`, `global` and the table keys.
 * - `open(spec)` calls `tableSpec.valueSchema.parse(raw)` per stored record, and
 *   `global.schema.parse(value)` for the singleton slot.
 *
 * A schema is therefore any object with `parse(value)`. We expose a tiny
 * validator builder that covers the shapes this plugin stores and throws a
 * descriptive error otherwise. It is deliberately not a general-purpose zod
 * clone: an unsupported shape must fail loudly at the durable boundary rather
 * than silently accept a bad record.
 */

/** Raised when a stored or supplied value does not match its declared shape. */
export class SchemaError extends Error {
  constructor(message) {
    super(message)
    this.name = 'SchemaError'
  }
}

/**
 * @typedef {object} SchemaNode
 * @property {(value: unknown) => unknown} parse
 */

/**
 * @param {string} type
 * @param {unknown} value
 * @returns {SchemaError}
 */
function mismatch(type, value) {
  return new SchemaError(`expected ${type}, got ${describe(value)}`)
}

/**
 * @param {unknown} value
 * @returns {string}
 */
function describe(value) {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'array'
  return typeof value
}

/**
 * Declare a node schema.
 * @param {string} type - `string` | `number` | `boolean` | `object` | `array` | `enum` | `record`
 * @param {object} [options]
 * @param {readonly string[]} [options.values] enum members
 * @param {Record<string, SchemaNode>} [options.shape] object fields
 * @param {readonly string[]} [options.required] required field names
 * @param {SchemaNode} [options.of] array element / record value schema
 * @param {boolean} [options.integer] number must be an integer
 * @param {number} [options.min] number lower bound (inclusive)
 * @returns {SchemaNode}
 */
function node(type, options = {}) {
  return {
    parse(value) {
      switch (type) {
        case 'string':
          if (typeof value !== 'string') throw mismatch('string', value)
          return value
        case 'number':
          if (typeof value !== 'number' || Number.isNaN(value)) throw mismatch('number', value)
          if (options.integer === true && !Number.isInteger(value)) {
            throw new SchemaError(`expected integer, got ${value}`)
          }
          if (options.min !== undefined && value < options.min) {
            throw new SchemaError(`expected number >= ${options.min}, got ${value}`)
          }
          return value
        case 'boolean':
          if (typeof value !== 'boolean') throw mismatch('boolean', value)
          return value
        case 'enum': {
          const values = options.values ?? []
          if (typeof value !== 'string' || !values.includes(value)) {
            throw new SchemaError(`expected one of ${values.join(' | ')}, got ${JSON.stringify(value)}`)
          }
          return value
        }
        case 'array': {
          if (!Array.isArray(value)) throw mismatch('array', value)
          const of = options.of
          return of === undefined ? [...value] : value.map((entry) => of.parse(entry))
        }
        case 'record': {
          if (value === null || typeof value !== 'object' || Array.isArray(value)) {
            throw mismatch('object', value)
          }
          /** @type {Record<string, unknown>} */
          const out = {}
          const of = options.of
          for (const [key, entry] of Object.entries(value)) {
            out[key] = of === undefined ? entry : of.parse(entry)
          }
          return out
        }
        case 'object': {
          if (value === null || typeof value !== 'object' || Array.isArray(value)) {
            throw mismatch('object', value)
          }
          const shape = options.shape ?? {}
          /** @type {Record<string, unknown>} */
          const out = {}
          for (const [key, field] of Object.entries(shape)) {
            const present = Object.prototype.hasOwnProperty.call(value, key)
            if (!present) {
              if ((options.required ?? []).includes(key)) {
                throw new SchemaError(`missing required field '${key}'`)
              }
              continue
            }
            out[key] = field.parse(/** @type {Record<string, unknown>} */ (value)[key])
          }
          return out
        }
        default:
          throw new SchemaError(`unknown schema node type '${type}'`)
      }
    },
  }
}

/** Tiny builder mirroring the subset of the zod call surface this plugin needs. */
export const schema = {
  /** @returns {SchemaNode} */
  string() { return node('string') },
  /** @param {{integer?: boolean, min?: number}} [o] @returns {SchemaNode} */
  number(o = {}) { return node('number', o) },
  /** @returns {SchemaNode} */
  boolean() { return node('boolean') },
  /** @param {readonly string[]} values @returns {SchemaNode} */
  enum: (values) => node('enum', { values }),
  /** @param {SchemaNode} of @returns {SchemaNode} */
  array: (of) => node('array', { of }),
  /** @param {SchemaNode} of @returns {SchemaNode} */
  record: (of) => node('record', { of }),
  /**
   * @param {Record<string, SchemaNode>} shape
   * @param {readonly string[]} [required]
   * @returns {SchemaNode}
   */
  object: (shape, required = Object.keys(shape)) => node('object', { shape, required }),
}

/**
 * Declare one table's record schema; mirrors `domainTable(schema)`.
 * @param {SchemaNode} valueSchema
 * @returns {{valueSchema: SchemaNode}}
 */
export function domainTable(valueSchema) {
  return { valueSchema }
}

/** Matches the storage domain's own unit-name rule (safe file name and SQL identifier fragment). */
const UNIT_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9_-]*$/

/**
 * Validate and narrow a domain spec; mirrors `defineDomain(spec)`.
 * @param {object} spec
 * @returns {object} the same spec
 */
export function defineDomain(spec) {
  if (!UNIT_NAME_RE.test(spec.name)) {
    throw new Error(`domain name '${spec.name}' must match ${UNIT_NAME_RE}`)
  }
  if (!Number.isInteger(spec.version) || spec.version < 0) {
    throw new Error(`domain '${spec.name}' version must be a non-negative integer, got ${spec.version}`)
  }
  if (spec.layout !== undefined && spec.layout !== 'single' && spec.layout !== 'per-record') {
    throw new Error(`domain '${spec.name}' layout must be 'single' or 'per-record', got ${spec.layout}`)
  }
  for (const table of Object.keys(spec.tables)) {
    if (!UNIT_NAME_RE.test(table)) {
      throw new Error(`domain '${spec.name}' table name '${table}' must match ${UNIT_NAME_RE}`)
    }
  }
  return spec
}
