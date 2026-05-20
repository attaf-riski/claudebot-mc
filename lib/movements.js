const { Movements } = require('mineflayer-pathfinder')

function getMcData(bot) {
  return require('minecraft-data')(bot.version)
}

function defaultMovements(bot) {
  const move = new Movements(bot, getMcData(bot))
  move.allowSprinting   = true
  move.allowParkour     = false
  move.maxDropDown      = 3
  move.canDig           = false
  move.allow1by1towers  = false
  move.liquidCost       = 100
  return move
}

function miningMovements(bot) {
  const move = new Movements(bot, getMcData(bot))
  move.allowSprinting = true
  move.canDig         = true
  move.maxDropDown    = 3
  move.allowParkour   = false
  return move
}

module.exports = { defaultMovements, miningMovements, getMcData }
