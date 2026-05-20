const { goals } = require('mineflayer-pathfinder')
const { defaultMovements, getMcData } = require('../lib/movements')
const { rememberLocation, getNearestKnownBlock, mem } = require('../lib/memory')
const Vec3 = require('vec3')

async function findCraftingTable(bot, state) {
  const mcData = getMcData(bot)
  let tableBlock = null

  const known = getNearestKnownBlock(bot, mem.world.craftingTables)
  if (known) {
    const b = bot.blockAt(new Vec3(known.x, known.y, known.z))
    if (b?.name === 'crafting_table') tableBlock = b
  }
  if (!tableBlock) {
    const id = mcData.blocksByName['crafting_table']?.id
    tableBlock = id ? bot.findBlock({ matching: id, maxDistance: 32 }) : null
  }
  if (!tableBlock) return null

  state.isMoving = true
  try {
    bot.pathfinder.setMovements(defaultMovements(bot))
    await bot.pathfinder.goto(new goals.GoalNear(tableBlock.position.x, tableBlock.position.y, tableBlock.position.z, 2))
    rememberLocation(mem.world.craftingTables, tableBlock.position)
    return tableBlock
  } catch { return null }
  finally { state.isMoving = false }
}

module.exports = {
  name: 'craft',
  taskTypes: ['craft'],

  async executeTask(bot, state, task) {
    const mcData = getMcData(bot)
    const lang = bot._cfg?.language
    const item = mcData.itemsByName[task.item]
    if (!item) {
      bot.chat(lang === 'id' ? `Tidak tau cara bikin ${task.item}` : `Don't know how to craft ${task.item}`)
      return
    }

    const tableBlock = await findCraftingTable(bot, state)
    const recipes = bot.recipesFor(item.id, null, 1, tableBlock)
    if (!recipes || recipes.length === 0) {
      bot.chat(lang === 'id'
        ? `Tidak ada resep untuk ${task.item}${!tableBlock ? ' (butuh crafting table?)' : ''}`
        : `No recipe for ${task.item}${!tableBlock ? ' (need crafting table?)' : ''}`)
      return
    }

    try {
      const count = task.count || 1
      await bot.craft(recipes[0], count, tableBlock)
      bot.chat(lang === 'id' ? `Selesai bikin ${count}x ${task.item}! ✅` : `Crafted ${count}x ${task.item}! ✅`)
    } catch (e) {
      bot.chat(lang === 'id' ? `Gagal bikin ${task.item}: kurang bahan` : `Failed to craft ${task.item}: not enough materials`)
    }
  },
}
