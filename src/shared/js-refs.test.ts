import assert from 'node:assert/strict'
import { test } from 'node:test'
import { definitionAt, importSpecAt, renameAt } from './js-refs'

test('renameAt renames a function and its calls, not a shadowed name', () => {
  const source = 'function greet() { greet() }\nfunction other(greet) { return greet }'
  const renamed = renameAt(source, source.indexOf('greet'), 'hello')
  assert.equal(renamed, 'function hello() { hello() }\nfunction other(greet) { return greet }')
})

test('renameAt skips property names', () => {
  const source = 'const row = { name: 1 }\nrow.name'
  assert.equal(renameAt(source, source.indexOf('name'), 'title'), null)
})

test('renameAt renames a const and its references only', () => {
  const source = 'const value = 1\nconsole.log(value)\nfunction keep(value) { return value }'
  const renamed = renameAt(source, source.indexOf('value'), 'count')
  assert.equal(
    renamed,
    'const count = 1\nconsole.log(count)\nfunction keep(value) { return value }'
  )
})

test('patterns with types, rest, and defaults finish and bind', () => {
  const typed = 'function add(a: number, b: number) { return a + b }'
  assert.equal(
    renameAt(typed, typed.indexOf('b:'), 'right'),
    'function add(a: number, right: number) { return a + right }'
  )
  const rest = 'function f(...args) { return args }'
  assert.deepEqual(definitionAt(rest, rest.lastIndexOf('args')), { from: 14, to: 18 })
  const objectDefault = 'const { a = 1 } = obj\na'
  assert.deepEqual(definitionAt(objectDefault, objectDefault.length - 1), { from: 8, to: 9 })
  const objectRest = 'const { a, ...rest } = obj\nrest'
  assert.deepEqual(definitionAt(objectRest, objectRest.length - 1), { from: 14, to: 18 })
  const arrayRest = 'const [first, ...others] = list\nfirst'
  assert.deepEqual(definitionAt(arrayRest, arrayRest.length - 1), { from: 7, to: 12 })
})

test('renameAt follows uses in initializers and template literals', () => {
  const source = 'const rate = 2\nconst total = rate * 10\nconsole.log(total, rate)'
  assert.equal(
    renameAt(source, 6, 'factor'),
    'const factor = 2\nconst total = factor * 10\nconsole.log(total, factor)'
  )
  assert.deepEqual(definitionAt(source, source.indexOf('rate *')), { from: 6, to: 10 })
  const template = 'const value = 1\nconsole.log(`v=${value}`)'
  assert.equal(renameAt(template, 6, 'count'), 'const count = 1\nconsole.log(`v=${count}`)')
})

test('renameAt keeps shorthand property names', () => {
  const source = 'function make(name) {\n  return { name }\n}'
  assert.equal(
    renameAt(source, source.indexOf('name'), 'title'),
    'function make(title) {\n  return { name: title }\n}'
  )
  const pattern = 'const { name } = row\nconsole.log(name)'
  assert.equal(
    renameAt(pattern, pattern.indexOf('name'), 'title'),
    'const { name: title } = row\nconsole.log(title)'
  )
})

test('renameAt rejects keywords and invalid names', () => {
  const source = 'const value = 1'
  assert.equal(renameAt(source, 6, 'class'), null)
  assert.equal(renameAt(source, 6, '1x'), null)
})

test('importSpecAt reads page names from $csv, require, and import', () => {
  const source = 'import tax from "Tax"\nconst rows = $csv(`Orders`)\nrequire("Lib")'
  assert.equal(importSpecAt(source, source.indexOf('Tax')), 'Tax')
  assert.equal(importSpecAt(source, source.indexOf('Orders')), 'Orders')
  assert.equal(importSpecAt(source, source.indexOf('Lib')), 'Lib')
  assert.equal(importSpecAt('const s = "Orders"', 12), null)
})
