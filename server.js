const express = require('express');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 8080;

app.use(cors());
app.use(express.json({ limit: '15mb' })); // Support larger base64 screenshots

// Serve static assets with cache-disabling headers for hot-reloading
app.use(express.static('public', {
  setHeaders: (res, path) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
  }
}));

// Default API key from the user
const DEFAULT_API_KEY = "your_cerebras_api_key_here";
const CEREBRAS_KEY = process.env.CEREBRAS_API_KEY || DEFAULT_API_KEY;

// Stats tracked in memory
let stats = {
  totalApiCalls: 0,
  rollingLatencies: [],
  activeAgents: 12
};

// Map of last decisions per drone
let lastDecisions = {};

// Helper: Clean and parse JSON from the agent responses defensively
function cleanAndParseJSON(content) {
  let cleaned = content.trim();
  if (cleaned.startsWith("```")) {
    cleaned = cleaned.replace(/^```[a-zA-Z]*\n/, ""); // strip opening fence
    cleaned = cleaned.replace(/\n```$/, ""); // strip closing fence
  }
  cleaned = cleaned.trim();
  
  const startIdx = cleaned.indexOf("{");
  const endIdx = cleaned.lastIndexOf("}");
  if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
    cleaned = cleaned.substring(startIdx, endIdx + 1);
  }
  return JSON.parse(cleaned);
}

// Helper: Call Cerebras API
async function callCerebras(systemPrompt, userPayload, maxTokens = 120, temperature = 0.8) {
  const url = "https://api.cerebras.ai/v1/chat/completions";
  const requestBody = {
    model: "gemma-4-31b",
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: JSON.stringify(userPayload) }
    ],
    temperature: temperature,
    max_tokens: maxTokens
  };

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${CEREBRAS_KEY}`,
      'Content-Type': 'application/json',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
    },
    body: JSON.stringify(requestBody)
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Cerebras API HTTP ${response.status}: ${errText}`);
  }

  const resultData = await response.json();
  return resultData.choices[0].message.content;
}

// 1. Endpoint: POST /api/drone/:id/think
app.post('/api/drone/:id/think', async (req, res) => {
  const droneId = parseInt(req.params.id);
  const payload = req.body;
  const startTime = performance.now();

  const systemPrompt = `You are Drone-${droneId}, a ${payload.role || 'interceptor'} autonomous combat UAV in a swarm. 
You must coordinate with allies, avoid obstacles, and intercept the enemy.
Your personality based on role:
- interceptor: aggressive, direct, high speed, tight formation
- scout: fast, wide ranging, reports enemy position, flies higher
- flanker_left: encircles from left, medium speed, spread formation  
- flanker_right: encircles from right, mirrors flanker_left

Analyze your perception data and decide your next maneuver.
Respond ONLY with this JSON (no markdown, no explanation):
{
  "intent": "chase"|"flank"|"evade"|"regroup"|"orbit",
  "targetOffset": {"x": float, "y": float, "z": float},
  "speedMultiplier": 0.5-2.0,
  "formationSlot": {"x": float, "z": float},
  "message": "string"
}`;

  try {
    const rawResponse = await callCerebras(systemPrompt, payload, 120, 0.8);
    const parsed = cleanAndParseJSON(rawResponse);
    const endTime = performance.now();
    const latency = endTime - startTime;

    // Track statistics
    stats.totalApiCalls++;
    stats.rollingLatencies.push(latency);
    if (stats.rollingLatencies.length > 20) {
      stats.rollingLatencies.shift();
    }

    lastDecisions[droneId] = {
      intent: parsed.intent || 'chase',
      message: parsed.message || 'nominal',
      speedMultiplier: parsed.speedMultiplier || 1.0,
      timestamp: Date.now()
    };

    res.json(parsed);
  } catch (err) {
    console.error(`Tactical Drone-${droneId} agent error:`, err);
    // Return standard fallback
    const fallback = {
      intent: 'chase',
      speedMultiplier: 1.0,
      targetOffset: { x: 0, y: 0, z: 0 },
      formationSlot: { x: 0, z: 0 },
      message: 'fallback'
    };
    res.json(fallback);
  }
});

// 2. Endpoint: POST /api/swarm/vision
app.post('/api/swarm/vision', async (req, res) => {
  const { imageBase64, swarmStats } = req.body;
  
  if (!imageBase64) {
    return res.status(400).json({ error: "Missing imageBase64 data." });
  }

  const url = "https://api.cerebras.ai/v1/chat/completions";
  const requestBody = {
    model: "gemma-4-31b",
    messages: [
      {
        role: "user",
        content: [
          {
            type: "image_url",
            image_url: { url: "data:image/png;base64," + imageBase64 }
          },
          {
            type: "text",
            text: `You are ORACLE, strategic AI commander of this drone swarm. Analyze this battlefield screenshot. Drones are the stealth UAV shapes. Green cylinders are moving obstacles. The target is the cursor position. Red lines are laser locks.
Swarm status context: ${JSON.stringify(swarmStats)}

Return ONLY JSON (no markdown, no explanation):
{
  "battlefieldAssessment": "string (max 80 chars)",
  "dominantTactic": "encirclement"|"direct_assault"|"scatter_reform"|"pincer",
  "suggestedFormation": "arrow"|"ring"|"wedge"|"net",
  "threatLevel": "LOW"|"MEDIUM"|"HIGH"|"CRITICAL",
  "commandBroadcast": "string (max 50 chars)"
}`
          }
        ]
      }
    ],
    temperature: 0.6,
    max_tokens: 180
  };

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${CEREBRAS_KEY}`,
        'Content-Type': 'application/json',
        'User-Agent': 'Mozilla/5.0'
      },
      body: JSON.stringify(requestBody)
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`Cerebras API Vision HTTP ${response.status}: ${errText}`);
    }

    const data = await response.json();
    const content = data.choices[0].message.content;
    const parsed = cleanAndParseJSON(content);

    res.json(parsed);
  } catch (err) {
    console.error("ORACLE Multimodal Swarm Vision error:", err);
    res.json({
      battlefieldAssessment: "Visual scanning degraded, default tactical profile active",
      dominantTactic: "direct_assault",
      suggestedFormation: "wedge",
      threatLevel: "MEDIUM",
      commandBroadcast: "Maintain standard flight cluster parameters"
    });
  }
});

// 3. Endpoint: GET /api/swarm/status
app.get('/api/swarm/status', (req, res) => {
  const avgLatency = stats.rollingLatencies.length > 0 
    ? stats.rollingLatencies.reduce((a, b) => a + b, 0) / stats.rollingLatencies.length 
    : 0;

  res.json({
    totalApiCalls: stats.totalApiCalls,
    avgLatencyMs: Math.round(avgLatency),
    activeAgents: stats.activeAgents,
    decisions: lastDecisions
  });
});

// Start the Express server locally (Vercel uses the exported module)
if (process.env.NODE_ENV !== 'production') {
  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
}

module.exports = app;
