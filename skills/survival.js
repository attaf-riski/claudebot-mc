const { goals } = require('mineflayer-pathfinder')
const { defaultMovements, getMcData } = require('../lib/movements')
const { getNearestKnownBlock, rememberLocation, mem } = require('../lib/memory')
const Vec3 = require('vec3')

const FOOD_ITEMS = [
  'cooked_beef','cooked_pork','cooked_chicken','cooked_mutton','cooked_rabbit',
  'bread','apple','carrot','baked_potato','beef','porkchop','chicken','mutton',
  'melon_slice','sweet_berries','glow_berries','mushroom_stew','rabbit_stew',
]
const PASSIVE_MOBS = ['cow','pig','chicken','sheep','rabbit']

function findFoodInInventory(bot) {
  return (bot.inventory?.items() || []).find(i => FOOD_ITEMS.includes(i.name))
}

function countItem(bot, name) {
  return (bot.inventory?.items() || []).filter(i => i.name === name).reduce((s, i) => s + i.count, 0)
}

async function eat(bot) {
  const food = findFoodInInventory(bot)
  if (!food) return false
  try {
    await bot.equip(food, 'hand')
    await bot.consume()
    console.log(`[Survival] Ate ${food.name}, food=${bot.food}`)
    return true
  } catch { return false }
}

// Cari dan ambil makanan dari chest terdekat
async function findFoodInChest(bot, state) {
  if (state.isMoving) return false

  // Cek chest dari memori + scan radius 32
  let chestBlock = null
  const known = getNearestKnownBlock(bot, mem.world.chests)
  if (known) {
    const b = bot.blockAt(new Vec3(known.x, known.y, known.z))
    if (b && (b.name === 'chest' || b.name === 'trapped_chest')) chestBlock = b
  }
  if (!chestBlock) {
    chestBlock = bot.findBlock({
      matching: ['chest','trapped_chest'].map(n => bot.registry.blocksByName[n]?.id).filter(Boolean),
      maxDistance: 32,
    })
  }
  if (!chestBlock) return false

  state.isMoving = true
  try {
    bot.pathfinder.setMovements(defaultMovements(bot))
    await bot.pathfinder.goto(new goals.GoalNear(chestBlock.position.x, chestBlock.position.y, chestBlock.position.z, 2))
  } catch { state.isMoving = false; return false }
  state.isMoving = false

  rememberLocation(mem.world.chests, chestBlock.position)

  try {
    const chest = await bot.openChest(chestBlock)
    const foodInChest = chest.containerItems().find(i => FOOD_ITEMS.includes(i.name))
    if (foodInChest) {
      await chest.withdraw(foodInChest.type, null, Math.min(foodInChest.count, 8))
      chest.close()
      console.log(`[Survival] Found ${foodInChest.name} in chest`)
      await eat(bot)
      return true
    }
    chest.close()
    return false
  } catch (e) {
    console.error(`[Survival] Chest food search failed: ${e.message}`)
    return false
  }
}

// Craft roti kalau punya gandum
async function craftBread(bot, state) {
  const wheatCount = countItem(bot, 'wheat')
  if (wheatCount < 3) return false

  const mcData = getMcData(bot)
  const breadItem = mcData.itemsByName['bread']
  if (!breadItem) return false

  // Cari crafting table — memori dulu
  let tableBlock = null
  const known = getNearestKnownBlock(bot, mem.world.craftingTables)
  if (known) {
    const b = bot.blockAt(new Vec3(known.x, known.y, known.z))
    if (b?.name === 'crafting_table') tableBlock = b
  }
  if (!tableBlock) {
    const tableId = mcData.blocksByName['crafting_table']?.id
    const found = tableId ? bot.findBlock({ matching: tableId, maxDistance: 32 }) : null
    if (found) tableBlock = found
  }

  if (tableBlock) {
    state.isMoving = true
    try {
      bot.pathfinder.setMovements(defaultMovements(bot))
      await bot.pathfinder.goto(new goals.GoalNear(tableBlock.position.x, tableBlock.position.y, tableBlock.position.z, 2))
      rememberLocation(mem.world.craftingTables, tableBlock.position)
    } catch { tableBlock = null }
    finally { state.isMoving = false }
  }

  const recipes = bot.recipesFor(breadItem.id, null, 1, tableBlock)
  if (!recipes || recipes.length === 0) return false

  try {
    const batches = Math.floor(wheatCount / 3)
    await bot.craft(recipes[0], batches, tableBlock)
    console.log(`[Survival] Crafted ${batches} bread from wheat`)
    await eat(bot)
    return true
  } catch (e) {
    console.error(`[Survival] Craft bread failed: ${e.message}`)
    return false
  }
}

// Berburu hewan terdekat
async function huntAnimal(bot, state) {
  if (state.isMoving || state.isFighting || !bot.entity) return false
  const animal = bot.nearestEntity(e =>
    e.type === 'mob' && PASSIVE_MOBS.includes(e.name) && e.position.distanceTo(bot.entity.position) < 30
  )
  if (!animal) return false

  console.log(`[Survival] Hunting ${animal.name}...`)
  state.isMoving = true
  try {
    bot.pathfinder.setMovements(defaultMovements(bot))
    await bot.pathfinder.goto(new goals.GoalNear(animal.position.x, animal.position.y, animal.position.z, 2))
    for (let i = 0; i < 4; i++) {
      if (!animal.isValid) break
      await bot.attack(animal)
      await new Promise(r => setTimeout(r, 600))
    }
  } catch {} finally { state.isMoving = false }

  await new Promise(r => setTimeout(r, 1200))
  // Ambil drop
  const drop = bot.nearestEntity(e => e.type === 'object' && e.objectType === 'Item' && e.position.distanceTo(bot.entity.position) < 10)
  if (drop) try { await bot.pathfinder.goto(new goals.GoalNear(drop.position.x, drop.position.y, drop.position.z, 1)) } catch {}
  return true
}

// Cari makanan dengan strategi terbaik
async function findFood(bot, state) {
  const lang = bot._cfg?.language
  const wheatCount = countItem(bot, 'wheat')
  const hasChestNearby = !!(getNearestKnownBlock(bot, mem.world.chests) ||
    bot.findBlock({ matching: ['chest','trapped_chest'].map(n => bot.registry.blocksByName[n]?.id).filter(Boolean), maxDistance: 32 }))
  const hasAnimalNearby = !!bot.nearestEntity(e => e.type === 'mob' && PASSIVE_MOBS.includes(e.name) && e.position.distanceTo(bot.entity.position) < 30)

  // Pilih strategi terbaik
  // 1. Punya gandum ≥ 3 + ada crafting table → paling cepat
  const hasCraftingTable = !!(getNearestKnownBlock(bot, mem.world.craftingTables) ||
    bot.findBlock({ matching: [require('../lib/movements').getMcData(bot).blocksByName['crafting_table']?.id].filter(Boolean), maxDistance: 32 }))

  if (wheatCount >= 3 && hasCraftingTable) {
    bot.chat(lang === 'id' ? 'Lapar, bikin roti dari gandum dulu...' : 'Hungry, crafting bread from wheat...')
    if (await craftBread(bot, state)) return
  }

  // 2. Ada chest terdekat → ambil makanan
  if (hasChestNearby) {
    bot.chat(lang === 'id' ? 'Cari makanan di chest...' : 'Looking for food in chest...')
    if (await findFoodInChest(bot, state)) return
  }

  // 3. Punya gandum ≥ 3 tapi tidak ada crafting table terdeteksi → tetap coba
  if (wheatCount >= 3) {
    bot.chat(lang === 'id' ? 'Bikin roti dari gandum...' : 'Crafting bread from wheat...')
    if (await craftBread(bot, state)) return
  }

  // 4. Berburu hewan
  if (hasAnimalNearby) {
    bot.chat(lang === 'id' ? 'Lapar banget, mau berburu...' : 'Starving, going hunting...')
    await huntAnimal(bot, state)
    await new Promise(r => setTimeout(r, 500))
    await eat(bot)
    return
  }

  // 5. Tidak ada opsi bagus — chat saja
  bot.chat(lang === 'id' ? 'Lapar tapi tidak ada makanan di sekitar...' : "Hungry but can't find any food nearby...")
}

module.exports = {
  name: 'survival',

  async survivalCheck(bot, state) {
    if (!bot.entity) return

    // Anti-drown — prioritas tertinggi
    const block = bot.blockAt(bot.entity.position)
    if (block && (block.name === 'water' || block.name === 'flowing_water') && !state.isMoving) {
      await escapeWater(bot, state); return
    }

    if (state.isSleeping || state.isMoving) return

    // Makan kalau lapar
    if (bot.food <= 14) {
      const food = findFoodInInventory(bot)
      if (food) {
        await eat(bot)
      } else if (bot.food <= 10 && !state.isFighting) {
        await findFood(bot, state)
      }
    }
  },

  // Expose untuk dipakai skill/index lain
  eat, huntAnimal, findFoodInInventory,
}

async function escapeWater(bot, state) {
  state.isMoving = true
  try {
    bot.setControlState('jump', true)
    bot.setControlState('sprint', true)
    const pos = bot.entity.position
    for (let dy = 3; dy >= -1; dy--) {
      for (let r = 1; r <= 8; r++) {
        for (const [dx, dz] of [[r,0],[-r,0],[0,r],[0,-r]]) {
          const t = pos.offset(dx, dy, dz)
          const b = bot.blockAt(t), bb = bot.blockAt(t.offset(0,-1,0))
          if (b?.name === 'air' && bb?.name !== 'water' && bb?.name !== 'flowing_water') {
            try { await bot.pathfinder.goto(new goals.GoalBlock(Math.round(t.x), Math.round(t.y), Math.round(t.z))); return } catch {}
          }
        }
      }
    }
  } finally {
    bot.setControlState('jump', false)
    bot.setControlState('sprint', false)
    state.isMoving = false
  }
}
