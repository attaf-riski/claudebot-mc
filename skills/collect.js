const { goals } = require('mineflayer-pathfinder')
const { defaultMovements, miningMovements } = require('../lib/movements')
const { rememberLocation, mem } = require('../lib/memory')
const { depositToChest } = require('./deposit')

const ITEM_ALIASES = {
  wood: ['oak_log','birch_log','spruce_log','jungle_log','acacia_log','dark_oak_log','mangrove_log','cherry_log'],
  log:  ['oak_log','birch_log','spruce_log','jungle_log','acacia_log','dark_oak_log','mangrove_log','cherry_log'],
  stone: ['stone','cobblestone'], cobblestone: ['cobblestone'],
  sand: ['sand'], dirt: ['dirt'], gravel: ['gravel'],
  iron: ['iron_ore','deepslate_iron_ore'], gold: ['gold_ore','deepslate_gold_ore'],
  diamond: ['diamond_ore','deepslate_diamond_ore'],
  coal: ['coal_ore','deepslate_coal_ore'],
  wheat: ['wheat'], seeds: ['wheat_seeds'],
}

function resolveBlocks(item) {
  return ITEM_ALIASES[item.toLowerCase()] || [item]
}

module.exports = {
  name: 'collect',
  taskTypes: ['collect'],
  resolveBlocks,

  async executeTask(bot, state, task, requester) {
    const blocks = resolveBlocks(task.item)
    const count = task.count || 1
    const itemName = task.item
    let collected = 0
    const zoneStart = bot.entity?.position.clone()
    const lang = bot._cfg?.language

    state.activeTask = { type: 'collect', item: itemName, count, collected, requester }

    while (state.activeTask && collected < count) {
      if (state.isFighting || state.isSleeping) { await new Promise(r => setTimeout(r, 1000)); continue }

      const blockIds = blocks.map(n => bot.registry.blocksByName[n]?.id).filter(Boolean)
      const block = bot.findBlock({ matching: blockIds, maxDistance: 64 })

      if (!block) {
        bot.chat(lang === 'id' ? `Tidak ada ${itemName} di sekitar, aku cari dulu` : `No ${itemName} nearby, searching...`)
        state.isMoving = true
        try {
          const pos = bot.entity.position
          bot.pathfinder.setMovements(defaultMovements(bot))
          await bot.pathfinder.goto(new goals.GoalXZ(
            Math.round(pos.x + (Math.random() - 0.5) * 80),
            Math.round(pos.z + (Math.random() - 0.5) * 80)
          ))
        } catch {} finally { state.isMoving = false }
        continue
      }

      state.isMoving = true
      try {
        bot.pathfinder.setMovements(miningMovements(bot))
        await bot.pathfinder.goto(new goals.GoalBlock(block.position.x, block.position.y, block.position.z))
      } catch { state.isMoving = false; await new Promise(r => setTimeout(r, 500)); continue }
      state.isMoving = false

      try {
        if (bot.canDigBlock(block)) {
          await bot.dig(block)
          collected++
          state.activeTask.collected = collected
          const pct = Math.round((collected / count) * 100)
          if (collected % 10 === 0 || collected === count) {
            bot.chat(`[${pct}%] ${collected}/${count} ${itemName}`)
          }
        }
      } catch { await new Promise(r => setTimeout(r, 300)) }
      await new Promise(r => setTimeout(r, 200))
    }

    if (collected >= count) {
      if (zoneStart && collected >= 10) {
        rememberLocation(mem.world.resourceZones, zoneStart, { type: itemName, density: 'good' })
      }
      if (state.taskQueue.length === 0) {
        bot.chat(lang === 'id' ? `Selesai! Masukin ke chest... 📦` : `Done! Depositing to chest... 📦`)
        state.activeTask = null
        await depositToChest(bot, state, requester)
      } else {
        bot.chat(lang === 'id' ? `Selesai dapat ${count} ${itemName}! Lanjut...` : `Got ${count} ${itemName}! Continuing...`)
      }
    }
    state.activeTask = null
  },
}
