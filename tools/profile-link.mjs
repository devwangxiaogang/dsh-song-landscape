#!/usr/bin/env node
/**
 * Wire (or unwire) `dsh-song-landscape` into a DSH profile — fully reversible.
 *
 *   node tools/profile-link.mjs status    [--profile desktop] [--home <DSH_HOME>] [--profile-dir <dir>]
 *   node tools/profile-link.mjs install   [--profile desktop] [--home <DSH_HOME>] [--profile-dir <dir>] [--dry-run] [--exclusive] [--no-link]
 *   node tools/profile-link.mjs uninstall [--profile desktop] [--home <DSH_HOME>] [--profile-dir <dir>] [--dry-run] [--no-link]
 *
 * What `install` does:
 *   1. Backs up `<profile>/package.json` to `package.json.bak-song-<stamp>`.
 *   2. Adds `"dsh-song-landscape": "link:<this repo>"` to `dependencies`.
 *   3. Appends `dsh-song-landscape` to `dsh.profile.bundles` (warns if
 *      `dsh-ink-landscape` is also listed; `--exclusive` removes it from bundles).
 *   4. Creates `<profile>/node_modules/dsh-song-landscape` NTFS junction (or POSIX symlink).
 */
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { execFileSync } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const PACKAGE = 'dsh-song-landscape'
const FOREIGN_SKIN = 'dsh-ink-landscape'
const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..')

const argv = process.argv.slice(2)
const action = argv[0] && !argv[0].startsWith('--') ? argv[0] : 'status'

const flag = (name, fallback) => {
  const index = argv.indexOf(`--${name}`)
  return index >= 0 && argv[index + 1] && !argv[index + 1].startsWith('--') ? argv[index + 1] : fallback
}
const hasFlag = (name) => argv.includes(`--${name}`)

const dryRun = hasFlag('dry-run')
const exclusive = hasFlag('exclusive')
const noLink = hasFlag('no-link')
const profile = flag('profile', 'desktop')
const home = flag('home', process.env.DSH_HOME ?? 'D:/Apps/dsh-data/dsh-home')
const profileDirArg = flag('profile-dir', '')
const profileDir = profileDirArg ? resolve(profileDirArg) : join(home, 'profiles', profile)
const manifestPath = join(profileDir, 'package.json')
const nodeModulesDir = join(profileDir, 'node_modules')
const linkPath = join(nodeModulesDir, PACKAGE)

if (!existsSync(manifestPath)) {
  console.error(`no profile manifest at ${manifestPath}`)
  process.exit(1)
}

const read = () => JSON.parse(readFileSync(manifestPath, 'utf8'))
const stamp = () => new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)

function linkExists() {
  try {
    lstatSync(linkPath)
    return true
  } catch {
    return false
  }
}

function junction(mode) {
  if (process.platform === 'win32') {
    if (mode === 'create') {
      try {
        symlinkSync(repo, linkPath, 'junction')
        return
      } catch {
        // Fallback to PowerShell New-Item -ItemType Junction on Windows setups where Node symlinkSync differs
      }
      const quoted = (p) => `'${p.replace(/'/g, "''")}'`
      execFileSync(
        'powershell',
        ['-NoProfile', '-Command', `New-Item -ItemType Junction -Path ${quoted(linkPath)} -Target ${quoted(repo)} | Out-Null`],
        { stdio: 'inherit' },
      )
    } else if (linkExists()) {
      try {
        unlinkSync(linkPath)
        return
      } catch {
        const quoted = (p) => `'${p.replace(/'/g, "''")}'`
        execFileSync(
          'powershell',
          ['-NoProfile', '-Command', `if (Test-Path -LiteralPath ${quoted(linkPath)}) { (Get-Item -LiteralPath ${quoted(linkPath)}).Delete() }`],
          { stdio: 'inherit' },
        )
      }
    }
  } else if (mode === 'create') {
    symlinkSync(repo, linkPath, 'dir')
  } else if (linkExists()) {
    unlinkSync(linkPath)
  }
}

function foreignSkinsIn(pkg) {
  const bundles = Array.isArray(pkg.dsh?.profile?.bundles) ? pkg.dsh.profile.bundles : []
  return bundles.filter((b) => b === FOREIGN_SKIN || (b !== PACKAGE && /^dsh-.*-landscape$/.test(b)))
}

if (action === 'status') {
  const pkg = read()
  const bundles = Array.isArray(pkg.dsh?.profile?.bundles) ? pkg.dsh.profile.bundles : []
  const conflicts = foreignSkinsIn(pkg)
  console.log(`profile       : ${profileDir}`)
  console.log(`dependency    : ${pkg.dependencies?.[PACKAGE] ?? '(absent)'}`)
  console.log(`bundles       : ${bundles.includes(PACKAGE) ? 'listed' : '(absent)'}`)
  console.log(`node_modules  : ${linkExists() ? 'linked' : '(absent)'}`)
  if (conflicts.length > 0) {
    console.log(
      `coexistence   : WARNING — competing skin bundle(s) also listed: ${conflicts.join(', ')} (re-install with --exclusive or disable them in DSH Settings)`,
    )
  } else {
    console.log('coexistence   : clean')
  }
} else if (action === 'uninstall') {
  const pkg = read()
  const backupPath = `${manifestPath}.bak-song-${stamp()}`
  if (pkg.dependencies) delete pkg.dependencies[PACKAGE]
  if (Array.isArray(pkg.dsh?.profile?.bundles)) {
    pkg.dsh.profile.bundles = pkg.dsh.profile.bundles.filter((name) => name !== PACKAGE)
  }
  if (dryRun) {
    console.log(`[dry-run] would back up ${manifestPath} -> ${backupPath}`)
    console.log(`[dry-run] would remove ${PACKAGE} from dependencies and dsh.profile.bundles`)
    console.log(`[dry-run] would remove junction ${linkPath} (currently ${linkExists() ? 'present' : 'absent'})`)
  } else {
    copyFileSync(manifestPath, backupPath)
    writeFileSync(manifestPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8')
    if (!noLink && linkExists()) junction('remove')
    console.log(`uninstalled ${PACKAGE} from ${profileDir}`)
  }
} else if (action === 'install') {
  const pkg = read()
  const conflicts = foreignSkinsIn(pkg)
  if (conflicts.length > 0) {
    if (exclusive) {
      console.warn(
        `WARNING: removing competing skin bundle(s) from dsh.profile.bundles (--exclusive): ${conflicts.join(', ')}`,
      )
    } else {
      console.warn(
        `WARNING: ${conflicts.join(', ')} is already listed in dsh.profile.bundles!`,
      )
      console.warn(
        '         Running two DSH skin plugins simultaneously can conflict. Either switch the other skin to 原皮肤, uninstall it, or re-run with --exclusive.',
      )
    }
  }

  const backupPath = `${manifestPath}.bak-song-${stamp()}`
  pkg.dependencies = pkg.dependencies ?? {}
  pkg.dependencies[PACKAGE] = `link:${repo.replace(/\\/g, '/')}`
  pkg.dsh = pkg.dsh ?? {}
  pkg.dsh.profile = pkg.dsh.profile ?? {}
  let bundles = Array.isArray(pkg.dsh.profile.bundles) ? [...pkg.dsh.profile.bundles] : []
  if (exclusive && conflicts.length > 0) {
    bundles = bundles.filter((b) => !conflicts.includes(b))
  }
  if (!bundles.includes(PACKAGE)) bundles.push(PACKAGE)
  pkg.dsh.profile.bundles = bundles

  if (dryRun) {
    console.log(`[dry-run] would back up ${manifestPath} -> ${backupPath}`)
    console.log(`[dry-run] would add dependency "${PACKAGE}": "${pkg.dependencies[PACKAGE]}"`)
    console.log(`[dry-run] resulting dsh.profile.bundles: ${JSON.stringify(pkg.dsh.profile.bundles)}`)
    console.log(`[dry-run] would create junction ${linkPath} -> ${repo}`)
  } else {
    copyFileSync(manifestPath, backupPath)
    writeFileSync(manifestPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8')
    if (!noLink) {
      mkdirSync(nodeModulesDir, { recursive: true })
      if (linkExists()) junction('remove')
      junction('create')
    }
    console.log(`installed ${PACKAGE} into ${profileDir} — restart DSH to load it`)
  }
} else {
  console.error(`unknown action: ${action} (expected status | install | uninstall)`)
  process.exit(2)
}
