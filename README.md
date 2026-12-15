# AeroWSE

A browser simulation of a swarm of 12 drones chasing an evasive hostile drone. There's an optional AI layer where each drone, and a "commander" that looks at the scene, get their decisions from Gemma 4 on Cerebras.

Live: [aero-wse.vercel.app](https://aero-wse.vercel.app) · Demo video: [on LinkedIn](https://lnkd.in/p/dGJR7y4D)

![The drone swarm chasing a red hostile drone in the 3D view, with the controls on the left and the commander panel on the right](docs/media/swarm.gif)

*The AI layer was off in this recording, so the drones are flying on the built-in rules.*

## What you see

- The 3D view is the swarm: 12 drones with roles (interceptors, scouts and flankers) chasing a red hostile drone that flies evasive manoeuvres on its own. Each time a drone catches it, the intercept counter goes up.
- The left panel has presets (clear skies, wind shear, an obstacle in the way, low battery, a storm), sliders for battery and wind, and a switch to fly the hostile drone yourself with the mouse.
- The right panel shows the commander's read of the scene, timings and a log. There's also a full-radar view and a fighter-jet HUD mode.

## The AI layer

It's off until you switch it on with the Cerebras button, and until then the drones follow built-in flocking rules. With it on:

- About every 3 seconds, each drone sends what it can see (its role, nearby drones, the target, obstacles, wind, battery) to the server and gets back a decision: chase, flank, evade, regroup or orbit, plus a speed, a formation slot and a short message.
- Every 10 seconds the page sends a screenshot of the scene, and the "commander" (ORACLE in the UI) replies with a one-line assessment, a tactic, a formation, a threat level and an order that gets passed to the drones.

If a Cerebras call fails (no key, bad key, rate limit), the server answers with a safe default, "chase" for a drone and a generic assessment for the commander, so the simulation keeps running. In that case the model isn't actually deciding anything.

## Run it

You need Node.js and a [Cerebras API key](https://cloud.cerebras.ai).

```bash
git clone https://github.com/NikhByte/AeroWSE.git
cd AeroWSE
npm install
CEREBRAS_API_KEY=your-key-here npm start
```

Then open http://localhost:8080. Set `PORT` to use a different port. The model (`gemma-4-31b`) is set in `server.js`. Without a key the simulation still runs, but only the built-in rules drive the drones. `vercel.json` is set up for deploying to Vercel.

## Limits

- It's a toy simulation. The drone behaviour is a mix of simple rules and whatever the model returns, not a real flight controller.
- The server has no login and no rate limit. Anyone who opens a deployed copy and switches the AI on uses your Cerebras key.
