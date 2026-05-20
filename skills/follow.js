const { goals } = require('mineflayer-pathfinder')
const { defaultMovements } = require('../lib/movements')
const config = require('../lib/config')

function start(bot, state, username) {
  state.followTarget = username
  if (state.followInterval) clearInterval(state.followInterval)
  state.followInterval = setInterval(async () => {
    if (!state.followTarget || !bot.entity) return
    const player = bot.players[state.followTarget]
    if (!player?.entity) return
    const dist = player.entity.position.distanceTo(bot.entity.position)
    if (dist < 3 || state.isMoving || state.isFighting) return
    state.isMoving = true
    try {
      bot.pathfinder.setMovements(defaultMovements(bot))
      await bot.pathfinder.goto(new goals.GoalNear(
        player.entity.position.x, player.entity.position.y, player.entity.position.z, 2
      ))
    } catch {} finally { state.isMoving = false }
  }, 1000)
}

function stop(state) {
  if (state.followInterval) { clearInterval(state.followInterval); state.followInterval = null }
  state.followTarget = null
}

async function gotoCoords(bot, state, x, y, z) {
  const lang = bot._cfg?.language
  const dest = `${Math.round(x)}, ${y != null ? Math.round(y) : '~'}, ${Math.round(z)}`
  bot.chat(lang === 'id' ? `Menuju koordinat ${dest}...` : `Going to ${dest}...`)

  state.isMoving = true
  try {
    const { Movements } = require('mineflayer-pathfinder')
    const move = defaultMovements(bot)
    move.canDig = true  // allow digging past obstacles on long routes
    bot.pathfinder.setMovements(move)

    if (!bot.entity) return
    const start = bot.entity.position
    const totalDist = Math.sqrt((x - start.x) ** 2 + (z - start.z) ** 2)
    const CHUNK = 100

    // For long distances, walk in waypoints so pathfinder doesn't time out
    if (totalDist > CHUNK) {
      const dx = x - start.x
      const dz = z - start.z
      const steps = Math.ceil(totalDist / CHUNK)

      for (let i = 1; i < steps; i++) {
        if (!state.isMoving) return  // cancelled externally
        const frac = (i * CHUNK) / totalDist
        const wx = Math.round(start.x + dx * frac)
        const wz = Math.round(start.z + dz * frac)
        try { await bot.pathfinder.goto(new goals.GoalXZ(wx, wz)) } catch {}

        if (!bot.entity) continue
        const rem = Math.round(Math.sqrt((x - bot.entity.position.x) ** 2 + (z - bot.entity.position.z) ** 2))
        if (rem > 50) bot.chat(lang === 'id' ? `${rem} blok lagi...` : `${rem} blocks to go...`)
      }
    }

    // Final goal — use GoalNear(y) if y provided, else GoalXZ (finds any surface)
    const finalGoal = y != null
      ? new goals.GoalNear(x, y, z, 2)
      : new goals.GoalXZ(Math.round(x), Math.round(z))
    await bot.pathfinder.goto(finalGoal)

    const pos = bot.entity?.position
    const actual = pos ? `${Math.round(pos.x)}, ${Math.round(pos.y)}, ${Math.round(pos.z)}` : dest
    bot.chat(lang === 'id' ? `Sampai! Posisi: ${actual}` : `Arrived! I'm at ${actual}`)
  } catch (e) {
    console.error(`[Follow] goto failed: ${e.message}`)
    const pos = bot.entity?.position
    const actual = pos ? `${Math.round(pos.x)}, ${Math.round(pos.y)}, ${Math.round(pos.z)}` : '?'
    bot.chat(lang === 'id'
      ? `Tidak bisa mencapai ${dest}. Berhenti di ${actual}`
      : `Can't fully reach ${dest}. Stopped at ${actual}`)
  } finally {
    state.isMoving = false
  }
}

module.exports = {
  name: 'follow',
  taskTypes: ['follow', 'come', 'goto'],
  start, stop,

  async executeTask(bot, state, task, requester) {
    const lang = bot._cfg?.language

    if (task.type === 'follow') {
      start(bot, state, requester)
      return
    }

    if (task.type === 'come') {
      const player = bot.players[requester]
      if (!player?.entity) {
        bot.chat(lang === 'id' ? `Tidak bisa lihat posisi ${requester}.` : `Can't see ${requester}'s position.`)
        return
      }
      const { x, y, z } = player.entity.position
      await gotoCoords(bot, state, x, y, z)
      return
    }

    if (task.type === 'goto') {
      const x = Number(task.x)
      const z = Number(task.z)
      const y = task.y != null ? Number(task.y) : null
      if (isNaN(x) || isNaN(z)) {
        bot.chat(lang === 'id' ? 'Koordinat tidak valid.' : 'Invalid coordinates.')
        return
      }
      await gotoCoords(bot, state, x, y, z)
    }
  },
}
