import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cp, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const repo = fileURLToPath(new URL('..', import.meta.url))

test('dsh plugin --profile <name> add installs the local bundle and composes its row', { timeout: 180_000 }, async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'dsh-voice-install-'))
  t.after(() => rm(home, { recursive: true, force: true }))
  const source = join(home, 'plugin-src')
  await cp(repo, source, {
    recursive: true,
    filter: (path) => !path.includes('/.git') && !path.includes('/node_modules'),
  })
  const env = { ...process.env, DSH_HOME: home, HOME: process.env.HOME }
  const run = (args) => execFileSync('dsh', args, { env, encoding: 'utf8', cwd: home, timeout: 150_000 })

  const addOut = run(['plugin', '--profile', 'inputs-test', 'add', `file:${source}`])
  assert.match(addOut + '', /dsh-voice|Done|Progress/i)

  const profilePkg = JSON.parse(await readFile(join(home, 'profiles', 'inputs-test', 'package.json'), 'utf8'))
  assert.ok(profilePkg.dependencies['dsh-voice'], 'dependency recorded in profile package.json')
  assert.ok(profilePkg.dsh.profile.bundles.includes('dsh-voice'), 'bundle selected in profile bundles')

  const installedRoot = join(home, 'profiles', 'inputs-test', 'node_modules', 'dsh-voice')
  const installed = JSON.parse(await readFile(join(installedRoot, 'package.json'), 'utf8'))
  assert.equal(installed.name, 'dsh-voice')
  assert.equal(installed.dsh.bundle.patch, './cordis.patch.yml')
  const installedClient = await readFile(join(installedRoot, 'lib', 'client.js'), 'utf8')
  assert.match(installedClient, /'panel\.title': '输入'/)
  assert.match(installedClient, /'panel\.title': 'Inputs'/)
  assert.ok(await readFile(join(installedRoot, 'lib', 'speech.js'), 'utf8'))
  assert.ok(await readFile(join(installedRoot, 'lib', 'voice-usage.js'), 'utf8'))
  const installedPatch = await readFile(join(installedRoot, 'cordis.patch.yml'), 'utf8')
  assert.match(installedPatch, /id: dsh-voice-speech-to-text/)
  assert.match(installedPatch, /name: '@deepseek-ai\/dsh-experimental-speech-to-text'/)
  assert.match(installedPatch, /id: dsh-voice-speech-to-text-sensevoice/)
  assert.doesNotMatch(installedPatch, /dsh-speech-to-text-deepseek/)

  // The installed copy must resolve its sole runtime dependency and load its Host half.
  const indexUrl = pathToFileURL(join(installedRoot, 'lib', 'index.js')).href
  const loaded = execFileSync('node', [
    '--input-type=module',
    '-e',
    `const m = await import(${JSON.stringify(indexUrl)}); `
      + `if (typeof m.apply !== 'function' || !m.Config || m.name !== 'dsh-voice') process.exit(2); `
      + `console.log('installed-host-ok')`,
  ], { env, encoding: 'utf8', cwd: home, timeout: 60_000 })
  assert.match(loaded, /installed-host-ok/)

  const dump = run(['--profile', 'inputs-test', '--dump-config'])
  assert.match(dump, /- id: dsh-voice/)
  assert.match(dump, /name: dsh-voice/)
  assert.match(dump, /refreshIntervalMs: 30000/)
  assert.match(dump, /- id: dsh-voice-speech-to-text\n  name: '@deepseek-ai\/dsh-experimental-speech-to-text'/)
  assert.match(dump, /- id: dsh-voice-speech-to-text-sensevoice/)
})
