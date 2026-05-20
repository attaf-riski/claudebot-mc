# claudebot-mc

AI Minecraft bot powered by Claude, GPT, or any OpenAI-compatible API. Drop it into any server — just plug in your server address and API key.

## Quick Start

```bash
git clone https://github.com/attaf-riski/claudebot-mc
cd claudebot-mc
npm install
npm run setup   # interactive setup wizard
npm start
```

## Supported AI Providers

| Provider | API Base |
|---|---|
| OpenAI (GPT-4o, etc.) | `https://api.openai.com/v1` |
| Anthropic (Claude) | `https://api.anthropic.com/v1` |
| Groq (Llama, fast & free) | `https://api.groq.com/openai/v1` |
| Ollama (local, no cost) | `http://localhost:11434/v1` |
| Any OpenAI-compatible API | custom URL |

## Manual Config

Copy `config.example.json` to `config.json` and fill in your values:

```json
{
  "server": {
    "host": "play.yourserver.com",
    "port": 25565,
    "version": "1.21.4"
  },
  "bot": {
    "name": "ClaudeBot",
    "language": "en"
  },
  "ai": {
    "apiBase": "https://api.openai.com/v1",
    "apiKey": "YOUR_API_KEY",
    "model": "gpt-4o-mini"
  }
}
```

Or use environment variables / `.env`:

```env
MC_HOST=play.yourserver.com
MC_PORT=25565
AI_API_KEY=your_api_key
AI_MODEL=gpt-4o-mini
```

## In-Game Commands

| Command | Action |
|---|---|
| `bot:follow` | Bot follows you |
| `bot:stop` | Cancel everything |
| Any natural language | AI understands and acts |

### Natural Language Examples

```
collect 64 oak_log
mine 100 stone
make 32 bread        → collects wheat → crafts → deposits
come here
farm                 → harvest wheat, replant, deposit
follow me
stop
```

## Skills

| Skill | Description | Config key |
|---|---|---|
| **survival** | Eat when hungry, hunt animals, escape water | `survival` |
| **combat** | Fight hostile mobs automatically | `combat` |
| **sleep** | Sleep at night, wake at dawn | `sleep` |
| **follow** | Follow / come to player | `follow` |
| **farming** | Auto-harvest wheat, replant seeds | `farming` |
| **collect** | Mine and gather any resource | `collect` |
| **craft** | Craft items using crafting table | `craft` |
| **deposit** | Deposit inventory to nearest chest | `deposit` |

Disable any skill in `config.json`:
```json
"skills": { "farming": false }
```

## Persistent Memory

The bot builds a `memory.json` file and gets smarter over time:
- Remembers chest, bed, and crafting table locations
- Remembers player home locations and preferences  
- Avoids danger zones (places where it died)
- Remembers resource-rich areas

## Adding Custom Skills

Create `skills/myskill.js`:

```js
module.exports = {
  name: 'myskill',
  taskTypes: ['mytask'],

  // Called every 3s — survival checks
  async survivalCheck(bot, state) {},

  // Called every 15s — autonomous behavior
  async autonomousCheck(bot, state) {},

  // Called every 1s — combat-speed checks
  combatCheck(bot, state) {},

  // Called when player triggers this task type
  async executeTask(bot, state, task, requester) {},
}
```

Then add `require('./skills/myskill')` to the `SKILLS` array in `index.js`.

## Language Support

Set `"language": "id"` in config for Indonesian, `"en"` for English. The bot's chat replies will match.

## License

MIT
