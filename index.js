#!/usr/bin/env node
const mineflayer = require('mineflayer')
const { pathfinder, goals } = require('mineflayer-pathfinder')
const Vec3 = require('vec3')

const config  = require('./lib/config')
const state   = require('./lib/state')
const memory  = require('./lib/memory')
const ai      = require('./lib/ai')
const { defaultMovements } = require('./lib/movements')

// Load skills
const SKILLS = [
  require('./skills/survival'),
  require('./skills/combat'),
  require('./skills/sleep'),
  require('./skills/follow'),
  require('./skills/farming'),
  require('./skills/collect'),
  require('./skills/craft'),
  require('./skills/deposit'),
].filter(skill => config.skills[skill.name] !== false)

const TASK_HANDLERS = {}
for (const skill of SKILLS) {
  for (const type of (skill.taskTypes || [])) {
    TASK_HANDLERS[type] = skill
  }
}

function log(msg) { console.log(`[${config.bot.name}] ${msg}`) }

// ── Bot ───────────────────────────────────────────────────────────────────────

const bot = mineflayer.createBot({
  host:     config.server.host,
  port:     config.server.port,
  username: config.bot.name,
  version:  config.server.version,
})

bot._cfg = config.bot  // expose config to skills
bot.loadPlugin(pathfinder)

// ── Task queue runner ─────────────────────────────────────────────────────────

async function executeTaskQueue(requester) {
  while (state.taskQueue.length > 0) {
    if (state.isFighting || state.isSleeping) { await new Promise(r => setTimeout(r, 1000)); continue }

    const task = state.taskQueue.shift()
    state.activeTask = { ...task, requester }
    log(`Task: ${JSON.stringify(task)}`)

    if (task.type === 'stop') {
      state.taskQueue = []
      const followSkill = SKILLS.find(s => s.name === 'follow')
      if (followSkill) followSkill.stop(state)
      bot.chat(config.bot.language === 'id' ? 'Oke, semua task dibatalkan.' : 'Cancelled all tasks.')
      state.activeTask = null
      return
    }

    if (task.type === 'say') {
      if (task.message) bot.chat(task.message.slice(0, 200))
      state.activeTask = null
      continue
    }

    const handler = TASK_HANDLERS[task.type]
    if (handler) {
      await handler.executeTask(bot, state, task, requester)
    } else {
      log(`Unknown task type: ${task.type}`)
    }

    state.activeTask = null
    if (state.taskQueue.length > 0) await new Promise(r => setTimeout(r, 500))
  }
  log('Queue done')
}

// ── Wander ────────────────────────────────────────────────────────────────────

async function wander() {
  if (!bot.entity || state.isMoving) return
  const pos = bot.entity.position
  const tx = Math.round(pos.x + (Math.random() - 0.5) * 24)
  const tz = Math.round(pos.z + (Math.random() - 0.5) * 24)
  const ground = bot.blockAt(new Vec3(tx, pos.y - 5, tz))
  if (!ground || ground.name === 'air') return

  state.isMoving = true
  try {
    bot.pathfinder.setMovements(defaultMovements(bot))
    await bot.pathfinder.goto(new goals.GoalXZ(tx, tz))
  } catch {} finally { state.isMoving = false }
}

// ── Autonomous loop ───────────────────────────────────────────────────────────

async function autonomousThink() {
  if (state.isFighting || state.isSleeping || state.activeTask || state.taskQueue.length > 0) return

  // Sleep skills get priority
  for (const skill of SKILLS) {
    if (skill.autonomousCheck) await skill.autonomousCheck(bot, state)
    if (state.isSleeping) return
  }

  // AI situational decision
  const now = Date.now()
  if (!state.isThinking && now - memory.mem.lastAiDecision > 120000) {
    memory.mem.lastAiDecision = now
    const recent = memory.mem.shortTerm.slice(-5)
      .map(m => m.type === 'chat' ? `${m.from}: ${m.message}` : m.event || '').filter(Boolean).join(', ')
    const decision = await ai.situationalDecide(bot, state, recent)
    if (decision) {
      log(`AI: ${decision.action} — ${decision.reason}`)
      if (decision.message) bot.chat(decision.message.slice(0, 200))
      if (!state.isBusy()) {
        if (decision.action === 'hunt') {
          const survival = SKILLS.find(s => s.name === 'survival')
          if (survival) await survival.huntAnimal(bot, state)
        }
      }
    }
  }

  // Spontaneous chat
  const spChance = config.bot.spontaneousChance
  const spCooldown = config.bot.spontaneousCooldownMs
  if (!state.isThinking && Math.random() < spChance && (now - memory.mem.lastSpontaneous > spCooldown)) {
    const nearby = Object.values(bot.players || {}).filter(p => p.username !== config.bot.name && p.entity)
    if (nearby.length > 0) {
      memory.mem.lastSpontaneous = now
      const response = await ai.think(bot, state, `You're near ${nearby.map(p => p.username).join(', ')} in Minecraft. Say one short casual sentence. No JSON.`)
      if (response && !response.includes('{')) bot.chat(response.slice(0, 200))
    }
  }

  if (!state.isMoving) await wander()
}

// ── Events ────────────────────────────────────────────────────────────────────

bot.on('spawn', async () => {
  log('Spawned!')
  memory.load()
  memory.addShortTerm({ type: 'event', event: 'spawned' })

  const intro = await ai.think(bot, state, 'You just spawned in Minecraft. Say a short greeting.')
  if (intro) bot.chat(intro.slice(0, 250))

  setInterval(autonomousThink, 15000)
  setInterval(() => { for (const s of SKILLS) if (s.survivalCheck) s.survivalCheck(bot, state) }, 3000)
  setInterval(() => { for (const s of SKILLS) if (s.combatCheck)   s.combatCheck(bot, state)   }, 1000)
  setInterval(memory.save, 300000)
})

bot.on('chat', async (username, message) => {
  if (username === config.bot.name) return

  // Built-in commands (no AI needed)
  if (message === 'bot:follow') {
    const followSkill = SKILLS.find(s => s.name === 'follow')
    if (followSkill) { followSkill.start(bot, state, username); bot.chat(`Following ${username}!`) }
    return
  }
  if (message === 'bot:stop') {
    state.taskQueue = []; state.activeTask = null
    const followSkill = SKILLS.find(s => s.name === 'follow')
    if (followSkill) followSkill.stop(state)
    bot.chat(config.bot.language === 'id' ? 'Berhenti semua.' : 'Stopped everything.')
    return
  }
  if (message.startsWith('/')) return

  memory.addShortTerm({ type: 'chat', from: username, message })

  // Track player location
  const player = bot.players[username]
  if (player?.entity) {
    const p = player.entity.position
    memory.updatePlayer(username, { home: { x: Math.round(p.x), z: Math.round(p.z) }, lastSeen: Date.now() })
  }
  const pdata = memory.mem.players[username] || {}
  memory.updatePlayer(username, { commandCount: (pdata.commandCount || 0) + 1 })

  if (state.isThinking) return

  // AI parse command
  const parsed = await ai.parseCommand(bot, state, username, message)

  if (parsed?.tasks?.length > 0) {
    if (parsed.tasks[0].type === 'stop') {
      state.taskQueue = []; state.activeTask = null
      const followSkill = SKILLS.find(s => s.name === 'follow')
      if (followSkill) followSkill.stop(state)
      if (parsed.message) bot.chat(parsed.message.slice(0, 200))
      return
    }

    if (state.activeTask || state.taskQueue.length > 0) {
      const lang = config.bot.language
      bot.chat(lang === 'id' ? 'Masih ada task berjalan. Ketik "bot:stop" dulu.' : 'Still busy. Say "bot:stop" first.')
      return
    }

    if (parsed.message) bot.chat(parsed.message.slice(0, 200))
    state.taskQueue = parsed.tasks
    executeTaskQueue(username)

    // Learn from this interaction (background)
    ai.learnFromInteraction?.(username, message, pdata.notes).then(note => {
      if (note) memory.updatePlayer(username, { notes: note })
    }).catch(() => {})
    return
  }

  // Chat reply
  if (parsed?.message && !parsed.message.includes('{')) {
    bot.chat(parsed.message.slice(0, 200))
    memory.addShortTerm({ type: 'said', message: parsed.message })
    return
  }

  // Fallback: reply if mentioned or question
  const mentioned = message.toLowerCase().includes(config.bot.name.toLowerCase()) || message.includes('bot')
  if (mentioned || message.includes('?') || Math.random() < 0.15) {
    const response = await ai.think(bot, state, `${username} says: "${message}". Reply 1 short sentence. No JSON.`)
    if (response && !response.includes('{')) {
      bot.chat(response.slice(0, 200))
      memory.addShortTerm({ type: 'said', message: response })
    }
  }
})

bot.on('playerJoined', async (player) => {
  if (player.username === config.bot.name) return
  const isKnown = !!memory.mem.players[player.username]
  const knownData = isKnown ? JSON.stringify(memory.mem.players[player.username]) : ''
  const prompt = isKnown
    ? `${player.username} joined again! You know them: ${knownData}. Say a personalized welcome.`
    : `${player.username} just joined Minecraft! Say a welcome.`
  const response = await ai.think(bot, state, prompt)
  if (response) bot.chat(response.slice(0, 250))
})

bot.on('health', async () => {
  if (bot.health < 8) {
    const survival = SKILLS.find(s => s.name === 'survival')
    if (survival) await survival.eat(bot)
  }
})

bot.on('death', () => {
  memory.addShortTerm({ type: 'event', event: 'died' })
  state.reset()
  const followSkill = SKILLS.find(s => s.name === 'follow')
  if (followSkill) followSkill.stop(state)
  if (bot.entity) memory.rememberLocation(memory.mem.world.dangerZones, bot.entity.position, { reason: 'died here' }, 5, 20)
  log('Died, respawning...')
  bot.respawn()
  ai.think(bot, state, 'You just died in Minecraft! Say something surprised.').then(r => {
    if (r) setTimeout(() => bot.chat(r.slice(0, 250)), 3000)
  })
})

bot.on('wake', () => {
  state.isSleeping = false; state.isMoving = false
  setTimeout(autonomousThink, 1000)
})

bot.on('error', err => log(`Error: ${err.message}`))

bot.on('end', reason => {
  log(`Disconnected: ${reason || 'unknown'}`)
  memory.save()
  process.exit(1)
})

log(`Starting... server=${config.server.host}:${config.server.port} model=${config.ai.model}`)
