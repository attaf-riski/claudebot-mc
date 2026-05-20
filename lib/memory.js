const fs = require('fs')
const path = require('path')
const Vec3 = require('vec3')

const MEMORY_FILE = path.join(process.cwd(), 'memory.json')

const mem = {
  shortTerm: [],
  lastSpontaneous: 0,
  lastAiDecision: 0,
  world: {
    chests: [],
    beds: [],
    craftingTables: [],
    dangerZones: [],
    resourceZones: [],
  },
  players: {},
}

function load() {
  try {
    if (fs.existsSync(MEMORY_FILE)) {
      const data = JSON.parse(fs.readFileSync(MEMORY_FILE, 'utf8'))
      if (data.world)   Object.assign(mem.world, data.world)
      if (data.players) mem.players = data.players
      const w = mem.world
      console.log(`[Memory] Loaded: ${w.chests.length} chests, ${w.beds.length} beds, ${Object.keys(mem.players).length} players`)
    } else {
      console.log('[Memory] Starting fresh')
    }
  } catch (e) {
    console.error(`[Memory] Load error: ${e.message}`)
  }
}

function save() {
  try {
    fs.writeFileSync(MEMORY_FILE, JSON.stringify({ world: mem.world, players: mem.players }, null, 2))
  } catch (e) {
    console.error(`[Memory] Save error: ${e.message}`)
  }
}

function rememberLocation(list, pos, extras = {}, radius = 4, maxSize = 50) {
  const existing = list.find(p =>
    Math.abs(p.x - pos.x) < radius &&
    Math.abs(p.y - pos.y) < radius &&
    Math.abs(p.z - pos.z) < radius
  )
  if (existing) {
    Object.assign(existing, extras, { lastSeen: Date.now() })
  } else {
    list.push({ x: Math.round(pos.x), y: Math.round(pos.y), z: Math.round(pos.z), ...extras, lastSeen: Date.now() })
    if (list.length > maxSize) list.shift()
  }
  save()
}

function updatePlayer(username, updates) {
  if (!mem.players[username]) {
    mem.players[username] = { commandCount: 0, notes: '', home: null }
  }
  Object.assign(mem.players[username], updates)
  save()
}

function addShortTerm(entry) {
  mem.shortTerm.push({ time: new Date().toISOString(), ...entry })
  if (mem.shortTerm.length > 40) mem.shortTerm.shift()
}

function getNearestKnownBlock(bot, list) {
  if (!bot.entity || list.length === 0) return null
  const pos = bot.entity.position
  return list
    .map(c => ({ ...c, dist: pos.distanceTo(new Vec3(c.x, c.y, c.z)) }))
    .sort((a, b) => a.dist - b.dist)[0]
}

function getWorldSummary() {
  const parts = []
  const w = mem.world
  if (w.chests.length)        parts.push(`Chests: ${w.chests.slice(-5).map(c=>`(${c.x},${c.y},${c.z})`).join(', ')}`)
  if (w.beds.length)          parts.push(`Beds: ${w.beds.slice(-3).map(b=>`(${b.x},${b.y},${b.z})`).join(', ')}`)
  if (w.craftingTables.length) parts.push(`Crafting tables: ${w.craftingTables.slice(-3).map(t=>`(${t.x},${t.y},${t.z})`).join(', ')}`)
  if (w.resourceZones.length) parts.push(`Resources: ${w.resourceZones.slice(-4).map(z=>`${z.type}@(${z.x},${z.z})`).join(', ')}`)
  if (w.dangerZones.length) {
    const d = w.dangerZones[w.dangerZones.length - 1]
    parts.push(`Danger: (${d.x},${d.y},${d.z}) - ${d.reason}`)
  }
  const ps = Object.entries(mem.players).map(([n, d]) => {
    return `${n}: ${[d.home ? `home≈(${d.home.x},${d.home.z})` : '', d.notes].filter(Boolean).join(', ')}`
  })
  if (ps.length) parts.push(`Players: ${ps.join(' | ')}`)
  return parts.join('\n') || 'No world memory yet'
}

module.exports = { mem, load, save, rememberLocation, updatePlayer, addShortTerm, getNearestKnownBlock, getWorldSummary }
