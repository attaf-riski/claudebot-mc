const OpenAI = require('openai')
const config = require('./config')
const { getWorldSummary } = require('./memory')

const client = new OpenAI({ apiKey: config.ai.apiKey, baseURL: config.ai.apiBase })

const LANG = {
  en: 'Reply in English. Be casual and short.',
  id: 'Balas dalam bahasa Indonesia/English campur. Santai dan singkat.',
}

function getInventorySummary(bot) {
  const items = bot.inventory?.items() || []
  if (!items.length) return 'empty'
  const counts = {}
  for (const i of items) counts[i.name] = (counts[i.name] || 0) + i.count
  return Object.entries(counts).map(([n, c]) => `${n}x${c}`).join(', ')
}

function buildContext(bot, state) {
  const pos = bot.entity
    ? `${Math.round(bot.entity.position.x)},${Math.round(bot.entity.position.y)},${Math.round(bot.entity.position.z)}`
    : '?'
  const nearby = Object.values(bot.players || {})
    .filter(p => p.username !== config.bot.name && p.entity).map(p => p.username).join(', ') || 'none'
  return { pos, nearby, hp: Math.round(bot.health || 20), food: Math.round(bot.food || 20) }
}

async function think(bot, state, prompt) {
  if (state.isThinking) return null
  state.isThinking = true
  try {
    const ctx = buildContext(bot, state)
    const res = await client.chat.completions.create({
      model: config.ai.model,
      messages: [
        { role: 'system', content: `You are ${config.bot.name}, a Minecraft bot. ${LANG[config.bot.language] || LANG.en} pos=${ctx.pos} hp=${ctx.hp}/20 food=${ctx.food}/20 nearby=${ctx.nearby}. Max 1 sentence. No JSON.` },
        { role: 'user', content: prompt },
      ],
      max_tokens: 80,
      stream: false,
    })
    return res?.choices?.[0]?.message?.content?.trim() || null
  } catch (e) {
    console.error(`[AI] think error: ${e.message}`)
    return null
  } finally {
    state.isThinking = false
  }
}

async function parseCommand(bot, state, username, message) {
  const ctx = buildContext(bot, state)
  const lang = config.bot.language

  const taskDocs = `Available task types:
- {"type":"collect","item":"MINECRAFT_ID","count":N} — mine/gather items
- {"type":"craft","item":"MINECRAFT_ID","count":N} — craft items
- {"type":"deposit"} — put all items in nearest chest
- {"type":"come"} — pathfind to requester's current position
- {"type":"goto","x":N,"y":N,"z":N} — go to specific coordinates (y is optional, omit if unsure)
- {"type":"follow"} — follow player continuously
- {"type":"stop"} — cancel all tasks
- {"type":"farm"} — harvest mature wheat and replant
- {"type":"say","message":"..."} — say something`

  const examples = lang === 'id'
    ? `"kumpulkan 100 kayu" → {"tasks":[{"type":"collect","item":"oak_log","count":100}],"message":"Oke!"}
"bikin 32 roti" → {"tasks":[{"type":"collect","item":"wheat","count":96},{"type":"craft","item":"bread","count":32},{"type":"deposit"}],"message":"Sip!"}
"kesini" → {"tasks":[{"type":"come"}],"message":"Oke!"}
"pergi ke -104, 64, -224" → {"tasks":[{"type":"goto","x":-104,"y":64,"z":-224}],"message":"Menuju -104, 64, -224!"}
"pergi ke koordinat 50 -200" → {"tasks":[{"type":"goto","x":50,"z":-200}],"message":"Menuju 50, -200!"}
"hai" → {"tasks":[],"message":"Halo!"}`
    : `"collect 64 wood" → {"tasks":[{"type":"collect","item":"oak_log","count":64}],"message":"On it!"}
"make 32 bread" → {"tasks":[{"type":"collect","item":"wheat","count":96},{"type":"craft","item":"bread","count":32},{"type":"deposit"}],"message":"Sure!"}
"come here" → {"tasks":[{"type":"come"}],"message":"Coming!"}
"go to -104, 64, -224" → {"tasks":[{"type":"goto","x":-104,"y":64,"z":-224}],"message":"On my way to -104, 64, -224!"}
"go to 50 -200" → {"tasks":[{"type":"goto","x":50,"z":-200}],"message":"Heading there!"}
"hey" → {"tasks":[],"message":"Hey!"}`

  const prompt = `You are ${config.bot.name} in Minecraft. Parse this player command into tasks.

Player: ${username}
Command: "${message}"
Bot state: pos=${ctx.pos}, hp=${ctx.hp}/20, food=${ctx.food}/20
Inventory: ${getInventorySummary(bot)}
Active task: ${state.activeTask ? JSON.stringify(state.activeTask) : 'none'}

World knowledge:
${getWorldSummary()}

${taskDocs}

Use exact Minecraft item IDs (e.g. oak_log, wheat, stone, iron_ore, bread, hay_block).
Respond ONLY with valid JSON: {"tasks":[...],"message":"short reply"}
Examples:
${examples}
If just chat, return: {"tasks":[],"message":"reply"}`

  try {
    const res = await client.chat.completions.create({
      model: config.ai.model,
      messages: [{ role: 'user', content: prompt }],
      max_tokens: config.ai.maxTokens,
      stream: false,
    })
    const content = res?.choices?.[0]?.message?.content?.trim()
    if (!content) return null
    const match = content.match(/\{[\s\S]*\}/)
    if (!match) return null
    const parsed = JSON.parse(match[0])
    if (!Array.isArray(parsed.tasks)) return null
    return parsed
  } catch (e) {
    console.error(`[AI] parseCommand error: ${e.message}`)
    return null
  }
}

async function situationalDecide(bot, state, recentEvents) {
  const ctx = buildContext(bot, state)
  const lang = config.bot.language

  const prompt = `You are ${config.bot.name} in Minecraft. Decide what to do autonomously now.

State: hp=${ctx.hp}/20, food=${ctx.food}/20, nearby=${ctx.nearby}
Inventory: ${getInventorySummary(bot)}
Recent: ${recentEvents || 'none'}

World memory:
${getWorldSummary()}

Choose action and reply ONLY with JSON:
{"action":"farm"|"explore"|"hunt"|"idle"|"chat","reason":"why","message":"chat msg or null"}

Priority: food<10→hunt, else farm/explore. Don't chat too often.`

  try {
    const res = await client.chat.completions.create({
      model: config.ai.model,
      messages: [{ role: 'user', content: prompt }],
      max_tokens: 120,
      stream: false,
    })
    const content = res?.choices?.[0]?.message?.content?.trim()
    if (!content) return null
    const match = content.match(/\{[\s\S]*\}/)
    if (!match) return null
    return JSON.parse(match[0])
  } catch (e) {
    console.error(`[AI] situational error: ${e.message}`)
    return null
  }
}

async function learnFromMessage(username, message, currentNote) {
  const prompt = `Update this Minecraft player's profile note based on their message.
Player: ${username}, Message: "${message}", Current note: "${currentNote || 'none'}"
Update note if message reveals preferences/playstyle. Max 25 words. Reply ONLY with the note string.`

  try {
    const res = await client.chat.completions.create({
      model: config.ai.model,
      messages: [{ role: 'user', content: prompt }],
      max_tokens: 50,
      stream: false,
    })
    const note = res?.choices?.[0]?.message?.content?.trim()
    return (note && note.length > 3 && !note.includes('{')) ? note : null
  } catch {
    return null
  }
}

module.exports = { think, parseCommand, situationalDecide, learnFromMessage, getInventorySummary }
