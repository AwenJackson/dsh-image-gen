import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, readdir, rm, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createAssetStore, createTaskStore } from '../store.js'

async function tempDir() {
  return mkdtemp(join(tmpdir(), 'dsh-image-gen-store-'))
}

test('asset store: a missing index starts empty; a corrupt index is backed up and reported', async () => {
  const dir = await tempDir()
  try {
    const store = createAssetStore({ dataDir: dir })
    assert.deepEqual(await store.list(), [])

    await writeFile(join(dir, 'assets.json'), '{ not json', 'utf8')
    const damaged = createAssetStore({ dataDir: dir })
    await assert.rejects(() => damaged.list(), /素材库文件损坏/)
    const backups = (await readdir(dir)).filter((name) => /^assets\.json\.corrupt-\d+$/.test(name))
    assert.equal(backups.length, 1)
    assert.equal(await readFile(join(dir, backups[0]), 'utf8'), '{ not json')
    // The original is left in place so the user can repair or move it.
    assert.equal(await readFile(join(dir, 'assets.json'), 'utf8'), '{ not json')

    // A repaired file loads normally.
    await writeFile(join(dir, 'assets.json'), JSON.stringify({ version: 1, assets: [], folders: [] }), 'utf8')
    assert.deepEqual(await damaged.list(), [])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('task store: a non-object JSON root is reported as corrupt, not treated as empty', async () => {
  const dir = await tempDir()
  try {
    await writeFile(join(dir, 'tasks.json'), '[]', 'utf8')
    const store = createTaskStore({ dataDir: dir })
    await assert.rejects(() => store.list(), /视频任务文件损坏/)
    const backups = (await readdir(dir)).filter((name) => /^tasks\.json\.corrupt-\d+$/.test(name))
    assert.equal(backups.length, 1)
    assert.equal(await readFile(join(dir, 'tasks.json'), 'utf8'), '[]')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('task store: updateIf only persists when the guard accepts the current state', async () => {
  const dir = await tempDir()
  try {
    const store = createTaskStore({ dataDir: dir })
    const task = await store.create({ id: 'vid_cas', status: 'queued', prompt: 'cat' })
    assert.equal(task.status, 'queued')

    const rejected = await store.updateIf('vid_cas', (current) => current.status === 'failed', { status: 'cancelled' })
    assert.equal(rejected, null)
    assert.equal((await store.get('vid_cas')).status, 'queued')

    const updated = await store.updateIf('vid_cas', (current) => current.status === 'queued', { status: 'running' })
    assert.equal(updated.status, 'running')
    assert.equal((await store.get('vid_cas')).status, 'running')

    // A fresh store reads what was actually written.
    const reloaded = createTaskStore({ dataDir: dir })
    assert.equal((await reloaded.get('vid_cas')).status, 'running')
    assert.equal(await store.updateIf('missing', () => true, { status: 'failed' }), null)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('asset store: removeFile treats a missing file as removed but reports real failures', async () => {
  const dir = await tempDir()
  try {
    const store = createAssetStore({ dataDir: dir })
    const missing = join(dir, 'already-gone.png')
    assert.equal(await store.removeFile({ file: missing }), true)

    const present = join(dir, 'present.png')
    await writeFile(present, 'x')
    assert.equal(await store.removeFile({ file: present }), true)
    await assert.rejects(() => readFile(present))

    // A directory cannot be unlinked with unlink(); that is a real failure and
    // must return false so the caller keeps the record for a retry.
    const directory = join(dir, 'not-a-file')
    await mkdir(directory)
    assert.equal(await store.removeFile({ file: directory }), false)
    assert.equal(await store.removeFile(null), false)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('asset store: a failed save drops in-memory state instead of serving unsaved changes', async () => {
  const dir = await tempDir()
  try {
    const store = createAssetStore({ dataDir: dir })
    const first = await store.add({ id: 'ast_first', file: join(dir, 'first.png'), prompt: 'first' })
    assert.equal(first.id, 'ast_first')
    assert.equal((await store.list()).length, 1)

    const indexPath = join(dir, 'assets.json')
    const original = await readFile(indexPath, 'utf8')
    // Replace the index file with a directory so the atomic rename must fail.
    await unlink(indexPath)
    await mkdir(indexPath)
    await assert.rejects(
      () => store.add({ id: 'ast_second', file: join(dir, 'second.png'), prompt: 'second' }),
      /保存素材库失败/,
    )

    // Restore the pre-failure index; the failed addition must not be in memory.
    await rm(indexPath, { recursive: true })
    await writeFile(indexPath, original, 'utf8')
    assert.deepEqual((await store.list()).map((asset) => asset.id), ['ast_first'])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
