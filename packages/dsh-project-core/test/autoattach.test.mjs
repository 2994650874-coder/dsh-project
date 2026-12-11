/** Contract tests for unique project primary-root matching. */

import { strict as assert } from 'node:assert'
import { projectAtPath as matchProjectAtPath } from '../src/paths.js'

const projectAtPath = (projects, cwd) => matchProjectAtPath(projects, cwd, 'win32')

const results = []
async function test(title, fn) {
  try {
    await fn()
    results.push(`PASS  ${title}`)
  } catch (error) {
    results.push(`FAIL  ${title}\n      ${error.message}`)
    process.exitCode = 1
  }
}

const PROJECTS = [
  {
    id: 'p1',
    name: 'Alpha',
    roots: [
      { path: 'F:\\work\\alpha', role: 'primary' },
      { path: 'F:\\work\\alpha-shared', role: 'secondary' },
    ],
  },
  {
    id: 'p2',
    name: 'Beta',
    roots: [{ path: 'F:\\work\\beta', role: 'primary' }],
  },
]

// ---------------------------------------------------------------------------

await test('a session started in the primary root joins that project', () => {
  assert.equal(projectAtPath(PROJECTS, 'F:\\work\\alpha')?.id, 'p1')
})

await test('the right project is chosen when several exist', () => {
  assert.equal(projectAtPath(PROJECTS, 'F:\\work\\beta')?.id, 'p2')
})

await test('a session elsewhere joins nothing', () => {
  assert.equal(projectAtPath(PROJECTS, 'F:\\work\\gamma'), undefined)
})

await test('a subdirectory does not silently join the parent project', () => {
  // A subdirectory is a different directory. Adopting it would quietly widen
  // the project's reach beyond the root the user named.
  assert.equal(projectAtPath(PROJECTS, 'F:\\work\\alpha\\notes'), undefined)
})

await test('a parent directory does not join the child project', () => {
  assert.equal(projectAtPath(PROJECTS, 'F:\\work'), undefined)
})

await test('a secondary root does not confer membership', () => {
  // Only the primary root decides. A secondary root is attached for file access,
  // not as a home directory.
  assert.equal(projectAtPath(PROJECTS, 'F:\\work\\alpha-shared'), undefined)
})

await test('case and a trailing separator still match', () => {
  assert.equal(projectAtPath(PROJECTS, 'F:\\WORK\\ALPHA\\')?.id, 'p1')
})

await test('a forward-slash spelling still matches', () => {
  assert.equal(projectAtPath(PROJECTS, 'F:/work/alpha')?.id, 'p1')
})

await test('an empty or missing cwd joins nothing', () => {
  assert.equal(projectAtPath(PROJECTS, ''), undefined)
  assert.equal(projectAtPath(PROJECTS, undefined), undefined)
})

await test('a project with no roots is skipped rather than throwing', () => {
  const odd = [{ id: 'p3', name: 'Empty', roots: [] }]
  assert.equal(projectAtPath(odd, 'F:\\work\\alpha'), undefined)
})

await test('ambiguous roots grant neither project', () => {
  const twins = [
    { id: 'first', name: 'First', roots: [{ path: 'F:\\same', role: 'primary' }] },
    { id: 'second', name: 'Second', roots: [{ path: 'F:\\same', role: 'primary' }] },
  ]
  assert.equal(projectAtPath(twins, 'F:\\same'), undefined)
})

// ---------------------------------------------------------------------------

await test('POSIX matches primary roots without folding case', () => {
  const project = { id: 'posix', roots: [{ path: '/work/Alpha', role: 'primary' }] }
  assert.equal(matchProjectAtPath([project], '/work/Alpha/', 'linux'), project)
  assert.equal(matchProjectAtPath([project], '/work/alpha', 'linux'), undefined)
})

console.log(results.join('\n'))
const passed = results.filter(line => line.startsWith('PASS')).length
console.log(`\n${passed}/${results.length} passed`)
