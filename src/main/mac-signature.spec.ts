import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { machoSignature, readMacSignature } from './mac-signature'

const ARM64 = 0x0100000c
const X64 = 0x01000007

function superBlob(options: { flags?: number; cmsLength?: number }): Buffer {
  const blobs: Array<[number, Buffer]> = []
  if (options.flags !== undefined) {
    const cd = Buffer.alloc(16)
    cd.writeUInt32BE(0xfade0c02, 0)
    cd.writeUInt32BE(16, 4)
    cd.writeUInt32BE(0x20400, 8)
    cd.writeUInt32BE(options.flags, 12)
    blobs.push([0, cd])
  }
  if (options.cmsLength !== undefined) {
    const cms = Buffer.alloc(options.cmsLength)
    cms.writeUInt32BE(0xfade0b01, 0)
    cms.writeUInt32BE(options.cmsLength, 4)
    blobs.push([0x10000, cms])
  }
  const header = Buffer.alloc(12 + blobs.length * 8)
  header.writeUInt32BE(0xfade0cc0, 0)
  header.writeUInt32BE(blobs.length, 8)
  let offset = header.length
  blobs.forEach(([type, blob], i) => {
    header.writeUInt32BE(type, 12 + i * 8)
    header.writeUInt32BE(offset, 16 + i * 8)
    offset += blob.length
  })
  const out = Buffer.concat([header, ...blobs.map(([, blob]) => blob)])
  out.writeUInt32BE(out.length, 4)
  return out
}

function thin(signature: Buffer | null): Buffer {
  const commands: Buffer[] = []
  const segment = Buffer.alloc(72)
  segment.writeUInt32LE(0x19, 0)
  segment.writeUInt32LE(72, 4)
  commands.push(segment)
  if (signature) commands.push(Buffer.alloc(16))
  const header = Buffer.alloc(32)
  header.writeUInt32LE(0xfeedfacf, 0)
  header.writeUInt32LE(commands.length, 16)
  const body = Buffer.concat([header, ...commands])
  if (!signature) return body
  const command = body.subarray(32 + 72)
  command.writeUInt32LE(0x1d, 0)
  command.writeUInt32LE(16, 4)
  command.writeUInt32LE(body.length, 8)
  command.writeUInt32LE(signature.length, 12)
  return Buffer.concat([body, signature])
}

function fat(slices: Array<[number, Buffer]>): Buffer {
  const header = Buffer.alloc(8 + slices.length * 20)
  header.writeUInt32BE(0xcafebabe, 0)
  header.writeUInt32BE(slices.length, 4)
  let offset = header.length
  slices.forEach(([cpu, slice], i) => {
    header.writeUInt32BE(cpu, 8 + i * 20)
    header.writeUInt32BE(offset, 16 + i * 20)
    header.writeUInt32BE(slice.length, 20 + i * 20)
    offset += slice.length
  })
  return Buffer.concat([header, ...slices.map(([, slice]) => slice)])
}

describe('machoSignature', () => {
  it('tells ad-hoc and linker signatures from certificate-backed ones', () => {
    expect(machoSignature(thin(superBlob({ flags: 0x20002, cmsLength: 8 })), 'arm64')).toBe('adhoc')
    expect(machoSignature(thin(superBlob({ flags: 0x2 })), 'arm64')).toBe('adhoc')
    expect(machoSignature(thin(superBlob({ flags: 0x10000, cmsLength: 4096 })), 'arm64')).toBe(
      'signed'
    )
  })

  it('reports a binary without a signature command as unsigned', () => {
    expect(machoSignature(thin(null), 'x64')).toBe('none')
  })

  it('reads the slice for the running architecture of a fat binary', () => {
    const data = fat([
      [X64, thin(superBlob({ flags: 0x2 }))],
      [ARM64, thin(superBlob({ flags: 0x10000, cmsLength: 512 }))]
    ])
    expect(machoSignature(data, 'x64')).toBe('adhoc')
    expect(machoSignature(data, 'arm64')).toBe('signed')
    expect(machoSignature(data, 'ia32')).toBe('unknown')
  })

  it('says unknown instead of guessing on anything it cannot read', () => {
    expect(machoSignature(Buffer.from('#!/bin/sh\n'), 'arm64')).toBe('unknown')
    expect(machoSignature(Buffer.alloc(0), 'arm64')).toBe('unknown')
    expect(machoSignature(thin(superBlob({ cmsLength: 512 })), 'arm64')).toBe('unknown')
    expect(machoSignature(thin(superBlob({ flags: 0 })), 'arm64')).toBe('unknown')
    const truncated = thin(superBlob({ flags: 0x2 }))
    expect(machoSignature(truncated.subarray(0, truncated.length - 20), 'arm64')).toBe('unknown')
    expect(readMacSignature('/nonexistent/Paper')).toBe('unknown')
  })

  const electron = join(
    process.cwd(),
    'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron'
  )
  it.skipIf(!existsSync(electron))('sees the prebuilt Electron binary as ad-hoc', () => {
    expect(readMacSignature(electron)).toBe('adhoc')
  })
})
