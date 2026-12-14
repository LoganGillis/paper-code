import { readFileSync } from 'node:fs'

/**
 * `signed` means a certificate-backed signature (e.g. Developer ID). `adhoc` covers ad-hoc and
 * linker signatures, whose designated requirement is the exact binary hash.
 */
export type MacSignature = 'signed' | 'adhoc' | 'none' | 'unknown'

const FAT_MAGIC = 0xcafebabe
const MH_MAGIC_64 = 0xfeedfacf
const LC_CODE_SIGNATURE = 0x1d
const CSMAGIC_EMBEDDED_SIGNATURE = 0xfade0cc0
const CSMAGIC_CODEDIRECTORY = 0xfade0c02
const CSMAGIC_BLOBWRAPPER = 0xfade0b01
const CSSLOT_CODEDIRECTORY = 0
const CSSLOT_SIGNATURESLOT = 0x10000
const CS_ADHOC = 0x2

const CPU_TYPES: Record<string, number> = { arm64: 0x0100000c, x64: 0x01000007 }

function sliceStart(data: Buffer, arch: string): number {
  if (data.readUInt32BE(0) !== FAT_MAGIC) return 0
  const want = CPU_TYPES[arch]
  const count = data.readUInt32BE(4)
  for (let i = 0; i < count; i++) {
    const entry = 8 + i * 20
    if (data.readUInt32BE(entry) === want) return data.readUInt32BE(entry + 8)
  }
  return -1
}

function readSuperBlob(data: Buffer, start: number): MacSignature {
  if (data.readUInt32BE(start) !== CSMAGIC_EMBEDDED_SIGNATURE) return 'unknown'
  const count = data.readUInt32BE(start + 8)
  let flags: number | null = null
  let cms = false
  for (let i = 0; i < count; i++) {
    const type = data.readUInt32BE(start + 12 + i * 8)
    const blob = start + data.readUInt32BE(start + 16 + i * 8)
    const magic = data.readUInt32BE(blob)
    if (type === CSSLOT_CODEDIRECTORY && magic === CSMAGIC_CODEDIRECTORY) {
      flags = data.readUInt32BE(blob + 12)
    } else if (type === CSSLOT_SIGNATURESLOT && magic === CSMAGIC_BLOBWRAPPER) {
      cms = data.readUInt32BE(blob + 4) > 8
    }
  }
  if (flags === null) return 'unknown'
  if (flags & CS_ADHOC) return 'adhoc'
  return cms ? 'signed' : 'unknown'
}

/** Reads the embedded code signature of a Mach-O image (the `arch` slice of a fat one). */
export function machoSignature(data: Buffer, arch: string): MacSignature {
  try {
    const base = sliceStart(data, arch)
    if (base < 0 || data.readUInt32LE(base) !== MH_MAGIC_64) return 'unknown'
    const commands = data.readUInt32LE(base + 16)
    let at = base + 32
    for (let i = 0; i < commands; i++) {
      if (data.readUInt32LE(at) === LC_CODE_SIGNATURE) {
        return readSuperBlob(data, base + data.readUInt32LE(at + 8))
      }
      at += data.readUInt32LE(at + 4)
    }
    return 'none'
  } catch {
    return 'unknown'
  }
}

export function readMacSignature(executable: string, arch: string = process.arch): MacSignature {
  try {
    return machoSignature(readFileSync(executable), arch)
  } catch {
    return 'unknown'
  }
}
