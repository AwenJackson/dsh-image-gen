/**
 * dsh-image-gen — small JSON-file stores for the media library and video tasks.
 *
 * Both stores are process-local, lazily loaded and serialised through a promise
 * queue so a route handler and a running chat tool never overwrite each other.
 */

import { existsSync } from 'node:fs'
import { copyFile, mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'

export function makeId(prefix) {
  return `${prefix}_${Date.now().toString(36)}${randomUUID().replace(/-/g, '').slice(0, 6)}`
}

function clone(value) {
  return value === undefined ? value : JSON.parse(JSON.stringify(value))
}

function createQueue() {
  let tail = Promise.resolve()
  return function run(task) {
    const result = tail.then(task, task)
    tail = result.then(
      () => undefined,
      () => undefined,
    )
    return result
  }
}

const corruptBackups = new Map()

/**
 * Only a missing file is treated as "start empty". Read errors and corrupt JSON
 * surface to the caller, and the corrupt file is copied aside before anything
 * can overwrite it with a fresh empty store.
 */
async function readJson(file, fallback, label = '数据') {
  let text
  try {
    text = await readFile(file, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') return fallback()
    throw new Error(`读取${label}失败（${error?.code || '读取错误'}）：${error.message}`)
  }
  try {
    const value = JSON.parse(text)
    if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new Error('根节点不是 JSON 对象')
    return value
  } catch (error) {
    let backup = corruptBackups.get(file) || ''
    if (!corruptBackups.has(file)) {
      try {
        backup = `${file}.corrupt-${Date.now()}`
        await copyFile(file, backup)
        corruptBackups.set(file, backup)
      } catch {
        backup = ''
      }
    }
    const hint = backup ? `；原文件已备份为 ${backup}` : ''
    throw new Error(`${label}文件损坏（${error.message}）${hint}。请修复或移走该文件后重试`)
  }
}

async function writeJsonAtomic(file, value) {
  await mkdir(dirname(file), { recursive: true })
  const tmp = `${file}.${randomUUID().slice(0, 8)}.tmp`
  await writeFile(tmp, JSON.stringify(value, null, 2) + '\n', 'utf8')
  await rename(tmp, file)
}

function legacyId(file) {
  return 'legacy_' + createHash('sha1').update(String(file)).digest('hex').slice(0, 12)
}

function normalizeFolderName(name) {
  const clean = String(name ?? '').replace(/\s+/g, ' ').trim()
  if (clean === '') throw new Error('文件夹名称不能为空')
  if (clean.length > 40) throw new Error('文件夹名称最多 40 个字')
  return clean
}

export function createAssetStore({ dataDir, usageFile, maxAssets = 5000 }) {
  const file = join(dataDir, 'assets.json')
  const run = createQueue()
  let state = null
  let loaded = false

  async function importLegacy(current) {
    if (typeof usageFile !== 'string' || usageFile === '') return false
    const text = await readFile(usageFile, 'utf8').catch(() => '')
    if (text === '') return false
    const knownFiles = new Set(current.assets.map((asset) => asset && asset.file))
    const knownIds = new Set(current.assets.map((asset) => asset && asset.id))
    let changed = false
    for (const line of text.split(/\r?\n/)) {
      if (line.trim() === '') continue
      let entry = null
      try {
        entry = JSON.parse(line)
      } catch {
        continue
      }
      if (!entry || typeof entry.file !== 'string' || entry.file === '') continue
      if (entry.kind === 'video') continue
      const id = legacyId(entry.file)
      if (knownFiles.has(entry.file) || knownIds.has(id)) continue
      if (!existsSync(entry.file)) continue
      current.assets.push({
        id,
        kind: 'image',
        file: entry.file,
        name: basename(entry.file),
        prompt: typeof entry.prompt === 'string' ? entry.prompt : '',
        mode: entry.mode || 't2i',
        model: entry.model || '',
        provider: entry.provider || '',
        size: entry.size || '',
        createdAt: Number(entry.ts) || 0,
        cost: Number(entry.cost) || 0,
        billing: entry.billing || '',
        sessionId: entry.sessionId || '',
        source: 'chat',
        legacy: true,
      })
      knownFiles.add(entry.file)
      knownIds.add(id)
      changed = true
    }
    return changed
  }

  async function load() {
    if (loaded && state !== null) return state
    const raw = await readJson(file, () => ({ version: 1, assets: [] }), '素材库')
    const list = Array.isArray(raw?.assets) ? raw.assets : []
    const folders = (Array.isArray(raw?.folders) ? raw.folders : [])
      .filter((folder) => folder && typeof folder.id === 'string' && typeof folder.name === 'string')
      .map((folder) => ({ id: folder.id, name: folder.name, createdAt: Number(folder.createdAt) || 0 }))
    const assets = list.filter((asset) => asset && typeof asset.id === 'string' && typeof asset.file === 'string')
    const folderIds = new Set(folders.map((folder) => folder.id))
    for (const asset of assets) {
      asset.folderId = typeof asset.folderId === 'string' && folderIds.has(asset.folderId) ? asset.folderId : null
      // 归档和删除是两个独立状态：归档只是素材库中的一个视图，删除才进入回收站。
      asset.archived = asset.archived === true
      asset.archivedAt = asset.archived ? Number(asset.archivedAt) || 0 : 0
      asset.deletedAt = Number(asset.deletedAt) > 0 ? Number(asset.deletedAt) : 0
    }
    state = { version: 1, assets, folders }
    loaded = true
    const changed = await importLegacy(state).catch(() => false)
    if (changed) {
      await writeJsonAtomic(file, state).catch(() => {})
    }
    return state
  }

  async function save(current) {
    if (current.assets.length > maxAssets) {
      current.assets.sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0))
      current.assets.length = maxAssets
    }
    try {
      await writeJsonAtomic(file, current)
    } catch (error) {
      // In-memory state was mutated before the write; drop it so the next read
      // reloads what is actually on disk instead of serving unsaved changes.
      state = null
      loaded = false
      throw new Error(`保存素材库失败（${error?.code || '写入错误'}）：${error?.message || error}`)
    }
  }

  function idSet(ids) {
    return new Set((Array.isArray(ids) ? ids : [ids]).filter((item) => typeof item === 'string' && item !== ''))
  }

  async function setDeleted(ids, deleted) {
    return run(async () => {
      const current = await load()
      const wanted = idSet(ids)
      let changed = 0
      const now = Date.now()
      for (const asset of current.assets) {
        if (!wanted.has(asset.id)) continue
        if ((asset.deletedAt > 0) !== deleted) {
          asset.deletedAt = deleted ? now : 0
          changed += 1
        }
      }
      if (changed > 0) await save(current)
      return changed
    })
  }

  return {
    file,
    async list(options = {}) {
      const current = await load()
      const includeDeleted = options?.includeDeleted === true
      return clone(
        [...current.assets]
          .filter((asset) => includeDeleted || !(asset.deletedAt > 0))
          .sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0)),
      )
    },
    async get(id) {
      if (typeof id !== 'string' || id === '') return null
      const current = await load()
      const found = current.assets.find((asset) => asset.id === id)
      return found ? clone(found) : null
    },
    async add(record) {
      return run(async () => {
        const current = await load()
        const hasId = typeof record?.id === 'string' && record.id !== ''
        const existing = hasId ? current.assets.find((item) => item.id === record.id) : undefined
        const finalAsset = {
          ...record,
          id: hasId ? record.id : makeId('ast'),
          createdAt: Number(record?.createdAt) || Date.now(),
        }
        const wantedFolder =
          record && Object.prototype.hasOwnProperty.call(record, 'folderId') ? record.folderId : existing?.folderId
        finalAsset.folderId =
          typeof wantedFolder === 'string' && current.folders.some((folder) => folder.id === wantedFolder)
            ? wantedFolder
            : null
        const wantedArchived =
          record && Object.prototype.hasOwnProperty.call(record, 'archived')
            ? record.archived === true
            : existing?.archived === true
        finalAsset.archived = wantedArchived
        finalAsset.archivedAt = wantedArchived
          ? Number(record?.archivedAt) || Number(existing?.archivedAt) || Date.now()
          : 0
        const wantedDeleted =
          record && Object.prototype.hasOwnProperty.call(record, 'deletedAt')
            ? Number(record.deletedAt) > 0
            : existing?.deletedAt > 0
        finalAsset.deletedAt = wantedDeleted
          ? Number(record?.deletedAt) || Number(existing?.deletedAt) || Date.now()
          : 0
        const index = current.assets.findIndex((item) => item.id === finalAsset.id)
        if (index >= 0) current.assets[index] = finalAsset
        else current.assets.push(finalAsset)
        await save(current)
        return clone(finalAsset)
      })
    },
    async remove(id) {
      return run(async () => {
        const current = await load()
        const index = current.assets.findIndex((asset) => asset.id === id)
        if (index < 0) return null
        const [removed] = current.assets.splice(index, 1)
        await save(current)
        return clone(removed)
      })
    },
    async removeFile(asset) {
      if (!asset || typeof asset.file !== 'string' || asset.file === '') return false
      try {
        await unlink(asset.file)
        return true
      } catch (error) {
        // Already gone counts as removed; other failures are reported so callers
        // can keep the record for a retry instead of silently orphaning bytes.
        return error?.code === 'ENOENT'
      }
    },
    async listFolders() {
      const current = await load()
      return clone([...current.folders].sort((a, b) => (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0)))
    },
    async createFolder(name) {
      const clean = normalizeFolderName(name)
      return run(async () => {
        const current = await load()
        if (current.folders.some((folder) => folder.name.toLowerCase() === clean.toLowerCase())) {
          throw new Error('已存在同名文件夹')
        }
        if (current.folders.length >= 200) throw new Error('文件夹数量已达上限（200）')
        const folder = { id: makeId('fld'), name: clean, createdAt: Date.now() }
        current.folders.push(folder)
        await save(current)
        return clone(folder)
      })
    },
    async renameFolder(id, name) {
      const clean = normalizeFolderName(name)
      return run(async () => {
        const current = await load()
        const folder = current.folders.find((item) => item.id === id)
        if (!folder) throw new Error('文件夹不存在')
        if (current.folders.some((item) => item.id !== id && item.name.toLowerCase() === clean.toLowerCase())) {
          throw new Error('已存在同名文件夹')
        }
        folder.name = clean
        await save(current)
        return clone(folder)
      })
    },
    async deleteFolder(id) {
      return run(async () => {
        const current = await load()
        const index = current.folders.findIndex((folder) => folder.id === id)
        if (index < 0) throw new Error('文件夹不存在')
        current.folders.splice(index, 1)
        let moved = 0
        for (const asset of current.assets) {
          if (asset.folderId === id) {
            asset.folderId = null
            moved += 1
          }
        }
        await save(current)
        return { id, moved }
      })
    },
    async moveAssets(ids, folderId) {
      return run(async () => {
        const current = await load()
        const target = typeof folderId === 'string' && folderId !== '' ? folderId : null
        if (target !== null && !current.folders.some((folder) => folder.id === target)) {
          throw new Error('文件夹不存在')
        }
        const wanted = new Set((Array.isArray(ids) ? ids : [ids]).filter((item) => typeof item === 'string' && item !== ''))
        let moved = 0
        for (const asset of current.assets) {
          if (wanted.has(asset.id)) {
            asset.folderId = target
            moved += 1
          }
        }
        if (moved > 0) await save(current)
        return moved
      })
    },
    async setArchived(ids, archived) {
      return run(async () => {
        const current = await load()
        const flag = archived === true
        const wanted = idSet(ids)
        let changed = 0
        const now = Date.now()
        for (const asset of current.assets) {
          if (!wanted.has(asset.id)) continue
          if ((asset.archived === true) !== flag) {
            asset.archived = flag
            asset.archivedAt = flag ? now : 0
            changed += 1
          }
        }
        if (changed > 0) await save(current)
        return changed
      })
    },
    async trash(ids) {
      return setDeleted(ids, true)
    },
    async restore(ids) {
      return setDeleted(ids, false)
    },
    async purge(ids) {
      return run(async () => {
        const current = await load()
        const wanted = idSet(ids)
        const removed = current.assets.filter((asset) => wanted.has(asset.id) && asset.deletedAt > 0)
        if (removed.length === 0) return []
        current.assets = current.assets.filter((asset) => !wanted.has(asset.id) || !(asset.deletedAt > 0))
        await save(current)
        return clone(removed)
      })
    },
    async purgeTrashed() {
      return run(async () => {
        const current = await load()
        const removed = current.assets.filter((asset) => asset.deletedAt > 0)
        if (removed.length === 0) return []
        current.assets = current.assets.filter((asset) => !(asset.deletedAt > 0))
        await save(current)
        return clone(removed)
      })
    },
    async count() {
      const current = await load()
      return current.assets.length
    },
  }
}

export function createTaskStore({ dataDir, maxTasks = 300 }) {
  const file = join(dataDir, 'tasks.json')
  const run = createQueue()
  let state = null
  let loaded = false

  async function load() {
    if (loaded && state !== null) return state
    const raw = await readJson(file, () => ({ version: 1, tasks: [] }), '视频任务')
    const list = Array.isArray(raw?.tasks) ? raw.tasks : []
    const tasks = list.filter((task) => task && typeof task.id === 'string')
    for (const task of tasks) task.deletedAt = Number(task.deletedAt) > 0 ? Number(task.deletedAt) : 0
    state = { version: 1, tasks }
    loaded = true
    return state
  }

  async function persist(current) {
    if (current.tasks.length > maxTasks) {
      current.tasks.sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0))
      current.tasks.length = maxTasks
    }
    try {
      await writeJsonAtomic(file, current)
    } catch (error) {
      state = null
      loaded = false
      throw new Error(`保存视频任务失败（${error?.code || '写入错误'}）：${error?.message || error}`)
    }
  }

  return {
    file,
    async list(options = {}) {
      const current = await load()
      const includeDeleted = options?.includeDeleted === true
      return clone(
        [...current.tasks]
          .filter((task) => includeDeleted || !(task.deletedAt > 0))
          .sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0)),
      )
    },
    async get(id) {
      if (typeof id !== 'string' || id === '') return null
      const current = await load()
      const found = current.tasks.find((task) => task.id === id)
      return found ? clone(found) : null
    },
    async create(record) {
      return run(async () => {
        const current = await load()
        const now = Date.now()
        const task = { id: makeId('vid'), createdAt: now, updatedAt: now, ...record }
        current.tasks.push(task)
        await persist(current)
        return clone(task)
      })
    },
    async update(id, patch) {
      return run(async () => {
        const current = await load()
        const index = current.tasks.findIndex((task) => task.id === id)
        if (index < 0) return null
        const next = { ...current.tasks[index], ...patch, updatedAt: Date.now() }
        current.tasks[index] = next
        await persist(current)
        return clone(next)
      })
    },
    /**
     * Compare-and-set for state machines: `guard` sees the current task inside
     * the write queue, and nothing is persisted when it returns false. Returns
     * null when the task is gone or the guard rejected the transition.
     */
    async updateIf(id, guard, patch) {
      return run(async () => {
        const current = await load()
        const index = current.tasks.findIndex((task) => task.id === id)
        if (index < 0) return null
        const existing = current.tasks[index]
        if (typeof guard === 'function' && guard(clone(existing)) !== true) return null
        const next = { ...existing, ...patch, updatedAt: Date.now() }
        current.tasks[index] = next
        await persist(current)
        return clone(next)
      })
    },
    async trash(ids) {
      return run(async () => {
        const current = await load()
        const wanted = new Set(
          (Array.isArray(ids) ? ids : [ids]).filter((item) => typeof item === 'string' && item !== ''),
        )
        let changed = 0
        const now = Date.now()
        for (const task of current.tasks) {
          if (!wanted.has(task.id) || task.deletedAt > 0) continue
          task.deletedAt = now
          changed += 1
        }
        if (changed > 0) await persist(current)
        return changed
      })
    },
    async restore(ids) {
      return run(async () => {
        const current = await load()
        const wanted = new Set(
          (Array.isArray(ids) ? ids : [ids]).filter((item) => typeof item === 'string' && item !== ''),
        )
        let changed = 0
        for (const task of current.tasks) {
          if (!wanted.has(task.id) || !(task.deletedAt > 0)) continue
          task.deletedAt = 0
          changed += 1
        }
        if (changed > 0) await persist(current)
        return changed
      })
    },
    async purge(ids) {
      return run(async () => {
        const current = await load()
        const wanted = new Set(
          (Array.isArray(ids) ? ids : [ids]).filter((item) => typeof item === 'string' && item !== ''),
        )
        const removed = current.tasks.filter((task) => wanted.has(task.id) && task.deletedAt > 0)
        if (removed.length === 0) return []
        current.tasks = current.tasks.filter((task) => !wanted.has(task.id) || !(task.deletedAt > 0))
        await persist(current)
        return clone(removed)
      })
    },
    async purgeTrashed() {
      return run(async () => {
        const current = await load()
        const removed = current.tasks.filter((task) => task.deletedAt > 0)
        if (removed.length === 0) return []
        current.tasks = current.tasks.filter((task) => !(task.deletedAt > 0))
        await persist(current)
        return clone(removed)
      })
    },
  }
}
