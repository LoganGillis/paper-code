/** The value types that plain-JavaScript member completions know about. */
export type NativeType =
  | 'string'
  | 'number'
  | 'boolean'
  | 'array'
  | 'object'
  | 'date'
  | 'promise'
  | 'map'
  | 'set'
  | 'regexp'
  | 'function'
  | 'unknown'

export type NativeMember = {
  label: string
  kind: 'method' | 'property'
  /** Signature shown beside the label, e.g. `(separator?: string): string`. */
  detail: string
  /** One or two plain sentences. */
  info: string
  /** What the member evaluates to; `element` is the array's item type, `self` the receiver's type. */
  returns?: NativeType | 'element' | 'self'
  /** CodeMirror snippet, e.g. `map((${item}) => ${})`. */
  snippet?: string
}

/** Instance members by receiver type. */
export const NATIVE_MEMBERS: Partial<Record<NativeType, NativeMember[]>> = {}

/** Static members by global name (`Math`, `JSON`, `Object`, `console`, …). */
export const NATIVE_STATICS: Record<string, NativeMember[]> = {}

/** Globals that exist in the script sandbox, with what they are. */
export const NATIVE_GLOBALS: NativeMember[] = []
