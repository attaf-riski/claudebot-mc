const fs = require('fs')
const path = require('path')

if (fs.existsSync(path.join(process.cwd(), '.env'))) {
  require('dotenv').config()
}

function load() {
  let file = {}
  const configPath = path.join(process.cwd(), 'config.json')
  if (fs.existsSync(configPath)) {
    try { file = JSON.parse(fs.readFileSync(configPath, 'utf8')) } catch {}
  }

  const cfg = {
    server: {
      host:    process.env.MC_HOST    || file.server?.host    || 'localhost',
      port:    parseInt(process.env.MC_PORT || file.server?.port || 25565),
      version: process.env.MC_VERSION || file.server?.version || '1.21.4',
    },
    bot: {
      name:                  process.env.BOT_NAME     || file.bot?.name     || 'ClaudeBot',
      language:              process.env.BOT_LANGUAGE  || file.bot?.language  || 'en',
      spontaneousChance:     file.bot?.spontaneousChance    ?? 0.10,
      spontaneousCooldownMs: file.bot?.spontaneousCooldownMs ?? 120000,
    },
    ai: {
      apiBase:   process.env.AI_API_BASE || file.ai?.apiBase || 'https://api.openai.com/v1',
      apiKey:    process.env.AI_API_KEY  || file.ai?.apiKey  || '',
      model:     process.env.AI_MODEL    || file.ai?.model    || 'gpt-4o-mini',
      maxTokens: parseInt(process.env.AI_MAX_TOKENS || file.ai?.maxTokens || 300),
    },
    skills: {
      farming:  file.skills?.farming  ?? true,
      combat:   file.skills?.combat   ?? true,
      sleep:    file.skills?.sleep    ?? true,
      survival: file.skills?.survival ?? true,
      collect:  file.skills?.collect  ?? true,
      craft:    file.skills?.craft    ?? true,
    },
  }

  if (!cfg.ai.apiKey) {
    console.error('[Config] ERROR: No API key set. Run `npm run setup` or set AI_API_KEY in .env')
    process.exit(1)
  }

  return cfg
}

module.exports = load()
