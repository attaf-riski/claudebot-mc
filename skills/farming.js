const { goals } = require('mineflayer-pathfinder')
const { defaultMovements, getMcData } = require('../lib/movements')
const { depositToChest } = require('./deposit')
const Vec3 = require('vec3')

module.exports = {
  name: 'farming',
  taskTypes: ['farm'],

  async autonomousCheck(bot, state) {
    if (!state.isBusy()) await this.doFarm(bot, state)
  },

  async executeTask(bot, state) {
    await this.doFarm(bot, state)
  },

  async doFarm(bot, state) {
    if (!bot.entity || state.isMoving || state.isFighting || state.isSleeping) return
    const mcData = getMcData(bot)
    const wheatId = mcData.blocksByName['wheat']?.id
    if (!wheatId) return

    const tried = new Set()
    let harvested = 0

    while (true) {
      if (state.isFighting || state.isSleeping) break
      const matureWheat = bot.findBlock({
        matching: wheatId,
        useExtraInfo: b => b.getProperties().age === '7',
        maxDistance: 24,
      })
      if (!matureWheat) break
      const key = matureWheat.position.toString()
      if (tried.has(key)) break
      tried.add(key)

      state.isMoving = true
      try {
        bot.pathfinder.setMovements(defaultMovements(bot))
        await bot.pathfinder.goto(new goals.GoalBlock(matureWheat.position.x, matureWheat.position.y, matureWheat.position.z))
      } catch { state.isMoving = false; continue }
      state.isMoving = false

      const fresh = bot.blockAt(matureWheat.position)
      if (!fresh || fresh.name !== 'wheat' || fresh.getProperties().age !== '7') continue

      try {
        await bot.dig(fresh); harvested++
        await new Promise(r => setTimeout(r, 200))
      } catch { continue }

      const below = bot.blockAt(matureWheat.position.offset(0, -1, 0))
      if (below?.name === 'farmland') {
        const seeds = (bot.inventory?.items() || []).find(i => i.name === 'wheat_seeds')
        if (seeds) {
          try { await bot.equip(seeds, 'hand'); await bot.placeBlock(below, new Vec3(0, 1, 0)) } catch {}
        }
      }
    }

    if (harvested === 0) return

    const lang = bot._cfg?.language
    const wheatCount = (bot.inventory?.items() || []).filter(i => i.name === 'wheat').reduce((s, i) => s + i.count, 0)
    if (wheatCount < 9) return

    const chestBlock = bot.findBlock({
      matching: ['chest','trapped_chest'].map(n => bot.registry.blocksByName[n]?.id).filter(Boolean),
      maxDistance: 64,
    })

    if (chestBlock) {
      bot.chat(lang === 'id' ? `Panen ${harvested} gandum! Masukin ke chest... 🌾` : `Harvested ${harvested} wheat! Depositing... 🌾`)
      await depositToChest(bot, state, '')
    } else {
      bot.chat(lang === 'id' ? `Panen ${harvested} gandum! Bikin hay bale... 🌾` : `Harvested ${harvested} wheat! Making hay bales... 🌾`)
      await this.craftHayBale(bot, state, wheatCount)
    }
  },

  async craftHayBale(bot, state, wheatCount) {
    const mcData = getMcData(bot)
    const item = mcData.itemsByName['hay_block']
    if (!item) return
    const id = mcData.blocksByName['crafting_table']?.id
    const table = id ? bot.findBlock({ matching: id, maxDistance: 32 }) : null
    let tableBlock = null
    if (table) {
      state.isMoving = true
      try {
        bot.pathfinder.setMovements(defaultMovements(bot))
        await bot.pathfinder.goto(new goals.GoalNear(table.position.x, table.position.y, table.position.z, 2))
        tableBlock = table
      } catch {} finally { state.isMoving = false }
    }
    const recipes = bot.recipesFor(item.id, null, 1, tableBlock)
    if (!recipes?.length) return
    try {
      const batches = Math.floor(wheatCount / 9)
      if (batches < 1) return
      await bot.craft(recipes[0], batches, tableBlock)
      bot.chat(bot._cfg?.language === 'id' ? `Bikin ${batches} hay bale! 🌾` : `Made ${batches} hay bales! 🌾`)
    } catch {}
  },
}
