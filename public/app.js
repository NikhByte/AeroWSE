// AeroWSE Agent Swarm Simulator - Ground-up WebGL Engine Rewrite
const canvas = document.getElementById('sim-canvas');

// 3D Scene Config
let scene = new THREE.Scene();
let camera, renderer, controls;
let terrainMesh, gridHelper;

// Telemetry & Environment
let drones = [];
let swarmCenter = new THREE.Vector3(0, 50, 0);
let finalTarget = new THREE.Vector3(250, 60, 150);
let adjustedTarget = new THREE.Vector3(250, 60, 150);
let targetAdjustedTarget = new THREE.Vector3(250, 60, 150);

// Interaction & Target Evasion
let mousePos = new THREE.Vector2(-1, -1);
let mouse3D = new THREE.Vector3(250, 0, 150);
let cursorLeaderActive = false;
let isMouseOnCanvas = false;
let prevTargetPos = new THREE.Vector3(250, 0, 150);
let targetVelocity = new THREE.Vector3(0, 0, 0);
let lastTargetPositions = [];

// Game Scores
let score = 0;
let totalInterceptHits = 0;
let lastHitTime = 0;
let explosionMesh;
let explosionOpacity = 0;
let explosionPos = new THREE.Vector3(0, 0, 0);

// Sim Parameter Defaults
let battery = 85;
let windSpeed = 5;
let windDirection = 90;
let currentWindSpeed = 5;
let obstacleActive = false;
let hudMode = false;
let calamityActive = false;
let lightningFlashTimer = 0;
let huntModeActive = true;

// Enemy Evasive Flight variables
let enemyDroneVel = new THREE.Vector3(2.5, 0, 2.5);
let wanderAngle = Math.random() * Math.PI * 2;
let enemyWaypoints = [
  new THREE.Vector3(200, 70, 200),
  new THREE.Vector3(-200, 80, -200),
  new THREE.Vector3(-250, 60, 250),
  new THREE.Vector3(250, 75, -250),
  new THREE.Vector3(0, 90, 0)
];
let currentWaypointIdx = 0;

// Green cylinder obstacles
let obstacles = [
  { id: 1, position: new THREE.Vector3(-100, 0, 0), radius: 45, height: 160, baseSpeed: 0.02, angle: 0, velocity: new THREE.Vector3(0,0,0) },
  { id: 2, position: new THREE.Vector3(120, 0, 80), radius: 55, height: 180, baseSpeed: 0.015, angle: Math.PI / 3, velocity: new THREE.Vector3(0,0,0) },
  { id: 3, position: new THREE.Vector3(-30, 0, -140), radius: 40, height: 140, baseSpeed: 0.025, angle: Math.PI, velocity: new THREE.Vector3(0,0,0) }
];
let obstacleMeshes = [];
let obstacleIndicatorMeshes = [];

// Autopilot Control Switch
let isLLMActive = false;
let oracleData = null;
let lastBatteryTick = 0;

// Three.js Objects
let finalTargetMesh, adjustedTargetMesh;
let cursorIndicatorMesh;
let ambientLight, dirLight, swarmLight;

// Role colors map (Hex codes & styling strings)
const ROLE_COLORS = {
  interceptor: { hex: 0xff2200, style: '#ff2200' },
  scout: { hex: 0x00aaff, style: '#00aaff' },
  flanker_left: { hex: 0xff8800, style: '#ff8800' },
  flanker_right: { hex: 0xffcc00, style: '#ffcc00' }
};

// ----------------------------------------------------
// Terrain Generator (Mathematical Heightmap)
// ----------------------------------------------------
function getTerrainHeight(x, z) {
  return Math.sin(x * 0.006) * Math.cos(z * 0.006) * 50 +
         Math.sin(x * 0.015) * Math.sin(z * 0.015) * 15;
}

// ----------------------------------------------------
// Drone Geometry Generator
// ----------------------------------------------------
function createDroneMesh(role) {
  const group = new THREE.Group();
  const color = ROLE_COLORS[role]?.hex || 0x00f3ff;
  
  // Sleek fuselage pointing forward along -Z
  const bodyGeom = new THREE.ConeGeometry(2.0, 12, 4);
  bodyGeom.rotateX(-Math.PI / 2);
  const droneMaterial = new THREE.MeshPhongMaterial({
    color: color,
    emissive: color,
    emissiveIntensity: 1.8,
    shininess: 100,
    flatShading: true
  });
  const body = new THREE.Mesh(bodyGeom, droneMaterial);
  group.add(body);
  
  // Swept wings
  const wingGeom = new THREE.BoxGeometry(15, 0.4, 3.5);
  const posAttr = wingGeom.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    if (Math.abs(x) > 3) {
      posAttr.setZ(i, posAttr.getZ(i) + 2.5);
    }
  }
  wingGeom.computeVertexNormals();
  const wing = new THREE.Mesh(wingGeom, droneMaterial);
  wing.position.set(0, 0, 1.5);
  group.add(wing);

  // Twin tails
  const tailGeom = new THREE.BoxGeometry(0.3, 2.5, 1.8);
  const leftTail = new THREE.Mesh(tailGeom, droneMaterial);
  leftTail.position.set(-1.8, 1.2, 3.5);
  leftTail.rotation.z = -0.3;
  group.add(leftTail);

  const rightTail = new THREE.Mesh(tailGeom, droneMaterial);
  rightTail.position.set(1.8, 1.2, 3.5);
  rightTail.rotation.z = 0.3;
  group.add(rightTail);
  
  return group;
}

function createHostileDroneGeometry() {
  const group = new THREE.Group();
  const mat = new THREE.MeshPhongMaterial({
    color: 0xef4444,
    emissive: 0xaa0000,
    emissiveIntensity: 2.2,
    shininess: 120,
    flatShading: true
  });
  
  const bodyGeom = new THREE.ConeGeometry(2.8, 15, 4);
  bodyGeom.rotateX(-Math.PI / 2);
  const body = new THREE.Mesh(bodyGeom, mat);
  group.add(body);
  
  const wingGeom = new THREE.BoxGeometry(20, 0.4, 5);
  const posAttr = wingGeom.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    if (Math.abs(x) > 3.5) {
      posAttr.setZ(i, posAttr.getZ(i) + 4);
    }
  }
  wingGeom.computeVertexNormals();
  const wing = new THREE.Mesh(wingGeom, mat);
  wing.position.set(0, 0, 2.5);
  group.add(wing);
  
  const tailGeom = new THREE.BoxGeometry(0.3, 3.5, 2.2);
  const leftTail = new THREE.Mesh(tailGeom, mat);
  leftTail.position.set(-2.5, 1.8, 4.5);
  leftTail.rotation.z = -0.3;
  group.add(leftTail);
  
  const rightTail = new THREE.Mesh(tailGeom, mat);
  rightTail.position.set(2.5, 1.8, 4.5);
  rightTail.rotation.z = 0.3;
  group.add(rightTail);
  
  return group;
}

function createBattlefieldBunkerMesh(radius, height) {
  const group = new THREE.Group();

  // 1. Concrete Hexagonal Base
  const baseGeom = new THREE.CylinderGeometry(radius, radius * 1.1, height * 0.7, 6);
  const baseMat = new THREE.MeshPhongMaterial({
    color: 0x222225,
    specular: 0x333338,
    shininess: 30,
    flatShading: true
  });
  const base = new THREE.Mesh(baseGeom, baseMat);
  base.position.y = height * 0.35;
  group.add(base);

  // 2. Mechanical Support Collar / Metal Ring
  const collarGeom = new THREE.CylinderGeometry(radius * 0.8, radius * 0.8, height * 0.08, 12);
  const metalMat = new THREE.MeshPhongMaterial({
    color: 0x44444c,
    emissive: 0x111115,
    shininess: 80,
    flatShading: true
  });
  const collar = new THREE.Mesh(collarGeom, metalMat);
  collar.position.y = height * 0.74;
  group.add(collar);

  // 3. Command Dome / Radar Spherical cap
  const domeGeom = new THREE.SphereGeometry(radius * 0.75, 12, 12, 0, Math.PI * 2, 0, Math.PI / 2);
  const dome = new THREE.Mesh(domeGeom, baseMat);
  dome.position.y = height * 0.78;
  group.add(dome);

  // 4. Double Sky Defense Cannons
  const cannonGeom = new THREE.CylinderGeometry(radius * 0.08, radius * 0.08, height * 0.35, 8);
  cannonGeom.rotateX(Math.PI / 3); // angled upwards pointing to sky
  
  const leftCannon = new THREE.Mesh(cannonGeom, metalMat);
  leftCannon.position.set(-radius * 0.25, height * 0.88, radius * 0.15);
  group.add(leftCannon);

  const rightCannon = new THREE.Mesh(cannonGeom, metalMat);
  rightCannon.position.set(radius * 0.25, height * 0.88, radius * 0.15);
  group.add(rightCannon);

  // 5. Flashing warning red beacon light at the tip
  const beaconGeom = new THREE.SphereGeometry(radius * 0.1, 8, 8);
  const beaconMat = new THREE.MeshBasicMaterial({
    color: 0xef4444
  });
  const beacon = new THREE.Mesh(beaconGeom, beaconMat);
  beacon.position.y = height * 0.95;
  group.add(beacon);

  group.userData = { beaconMesh: beacon };

  return group;
}

// ----------------------------------------------------
// DroneAgent Class (3-Layer Brain Architecture)
// ----------------------------------------------------
class DroneAgent {
  constructor(id, role) {
    this.id = id;
    this.role = role; // 'interceptor'|'scout'|'flanker_left'|'flanker_right'
    
    // Position starting configuration
    const startX = -300 + (Math.random() - 0.5) * 80;
    const startZ = -100 + (Math.random() - 0.5) * 80;
    const startY = getTerrainHeight(startX, startZ) + 50 + (Math.random() - 0.5) * 10;
    this.position = new THREE.Vector3(startX, startY, startZ);
    this.velocity = new THREE.Vector3((Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4);
    this.battery = 85 + Math.random() * 15;
    
    // AI Brain State
    this.currentIntent = 'chase';
    this.targetOffset = { x: 0, y: 0, z: 0 };
    this.formationSlot = { x: 0, z: 0 };
    this.speedMultiplier = 1.0;
    this.thinkMessage = 'initializing...';
    this.lastThinkTime = 0;
    this.thinkInterval = 3000;
    this.thinkOffset = id * 250; // staggered API timing offsets
    this.isThinking = false;
    this.oracleCommand = '';
    this.flashTimer = 0;

    // Visual Mesh & Line references
    this.mesh = createDroneMesh(role);
    scene.add(this.mesh);

    // Trail setup
    this.trailMax = 15;
    this.trail = [];
    const trailGeom = new THREE.BufferGeometry();
    const trailPositions = new Float32Array(this.trailMax * 3);
    trailGeom.setAttribute('position', new THREE.BufferAttribute(trailPositions, 3));
    const trailMat = new THREE.LineBasicMaterial({
      color: ROLE_COLORS[role]?.hex || 0x00ffff,
      transparent: true,
      opacity: 0.6,
      blending: THREE.AdditiveBlending
    });
    this.trailLine = new THREE.Line(trailGeom, trailMat);
    scene.add(this.trailLine);

    // Laser lock line
    const laserGeom = new THREE.BufferGeometry();
    const laserPositions = new Float32Array(6);
    laserGeom.setAttribute('position', new THREE.BufferAttribute(laserPositions, 3));
    const laserMat = new THREE.LineBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending
    });
    this.laserLine = new THREE.Line(laserGeom, laserMat);
    scene.add(this.laserLine);
  }

  update(dt, target, obstacles, allDrones) {
    // LAYER 1: Reactive survival impulses (calculated locally, runs 60fps)
    const reactiveForce = this.computeReactiveForces(obstacles, allDrones);

    // LAYER 2: Tactical coordinates steering intent (interpolating LLM decisions)
    const intentTarget = new THREE.Vector3(
      target.x + this.targetOffset.x + this.formationSlot.x,
      target.y + this.targetOffset.y + 20, // maintain altitude offset
      target.z + this.targetOffset.z + this.formationSlot.z
    );
    const intentForce = new THREE.Vector3().subVectors(intentTarget, this.position);
    if (intentForce.length() > 0) {
      intentForce.normalize().multiplyScalar(this.speedMultiplier * 150.0);
    }

    // Combine layers: Reactive override force superimposes on Tactical steering
    const totalForce = intentForce.add(reactiveForce.multiplyScalar(75.0));
    
    // Apply wind
    const angleRad = (windDirection * Math.PI) / 180;
    const windForce = new THREE.Vector3(
      Math.cos(angleRad) * currentWindSpeed * 0.003,
      0,
      Math.sin(angleRad) * currentWindSpeed * 0.003
    );
    totalForce.add(windForce);

    this.velocity.add(totalForce.multiplyScalar(dt));
    this.velocity.clampLength(0, this.speedMultiplier * 180.0);
    this.position.add(this.velocity.clone().multiplyScalar(dt));

    // Update 3D orientation and banking bank/pitch values
    this.mesh.position.copy(this.position);
    const speed = this.velocity.length();
    if (speed > 0.1) {
      const dir = this.velocity.clone().normalize();
      this.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
      
      const lateralFactor = this.velocity.x / (speed + 0.01);
      this.mesh.rotateZ(-lateralFactor * 0.6); // banking angle roll
    }

    // Update Trail geometry
    this.trail.push(this.position.clone());
    if (this.trail.length > this.trailMax) this.trail.shift();
    
    const positions = this.trailLine.geometry.attributes.position.array;
    for (let i = 0; i < this.trail.length; i++) {
      positions[i * 3] = this.trail[i].x;
      positions[i * 3 + 1] = this.trail[i].y;
      positions[i * 3 + 2] = this.trail[i].z;
    }
    this.trailLine.geometry.attributes.position.needsUpdate = true;

    // Laser Lock lines rendering
    if (this.currentIntent === 'chase' || this.currentIntent === 'flank') {
      const posAttr = this.laserLine.geometry.attributes.position.array;
      posAttr[0] = this.position.x;
      posAttr[1] = this.position.y;
      posAttr[2] = this.position.z;
      posAttr[3] = target.x;
      posAttr[4] = target.y;
      posAttr[5] = target.z;
      this.laserLine.geometry.attributes.position.needsUpdate = true;
      this.laserLine.material.opacity = 0.35;
    } else {
      this.laserLine.material.opacity = 0.0;
    }

    // Handle think-received flash mesh timing
    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      this.mesh.traverse(child => {
        if (child.isMesh) {
          child.material.emissiveIntensity = 4.0;
        }
      });
    } else {
      this.mesh.traverse(child => {
        if (child.isMesh) {
          child.material.emissiveIntensity = 1.8;
        }
      });
    }

    // Battery simulation
    this.battery -= dt * 0.5;
    if (this.battery < 0) this.battery = 100; // auto recharge safety

    // Schedule agent thought API query (Tactical Loop)
    if (isLLMActive) {
      this.maybeThink(target, obstacles, allDrones);
    }
  }

  computeReactiveForces(obstacles, allDrones) {
    const force = new THREE.Vector3();

    // 1. Terrain collision avoidance (raycast down, push up if < 30 units above ground)
    const groundY = getTerrainHeight(this.position.x, this.position.z);
    const altitudeAboveGround = this.position.y - groundY;
    if (altitudeAboveGround < 30) {
      force.y += (30 - altitudeAboveGround) * 0.8;
    }

    // 2. Obstacle emergency dodge (cylinder within 60 units: hard vector away)
    if (obstacleActive) {
      for (const obs of obstacles) {
        const dx = this.position.x - obs.position.x;
        const dz = this.position.z - obs.position.z;
        const dist2D = Math.sqrt(dx * dx + dz * dz);
        if (dist2D < obs.radius + 60) {
          const pushStrength = (obs.radius + 60 - dist2D) / 60;
          force.x += (dx / dist2D) * pushStrength * 5.0;
          force.z += (dz / dist2D) * pushStrength * 5.0;
          force.y += pushStrength * 2.0;
        }
      }
    }

    // 3. Neighbor separation (never get within 15 units of another drone)
    for (const other of allDrones) {
      if (other.id === this.id) continue;
      const diff = new THREE.Vector3().subVectors(this.position, other.position);
      const dist = diff.length();
      if (dist < 20) {
        force.add(diff.normalize().multiplyScalar((20 - dist) / 20 * 3.0));
      }
    }

    // 4. Boundary keeping (stay within world bounds)
    const worldLimit = 420;
    if (this.position.x < -worldLimit) force.x += 1.5;
    if (this.position.x > worldLimit) force.x -= 1.5;
    if (this.position.z < -worldLimit) force.z += 1.5;
    if (this.position.z > worldLimit) force.z -= 1.5;
    if (this.position.y > 300) force.y -= 1.5;

    return force;
  }

  async maybeThink(target, obstacles, allDrones) {
    const now = Date.now();
    const callTime = this.lastThinkTime + this.thinkInterval + this.thinkOffset;
    if (now < callTime || this.isThinking) return;

    this.isThinking = true;
    this.lastThinkTime = now;
    this.thinkOffset = 0; // reset offset after staggering starts

    // Build local perception payload
    const nearbyObstacles = obstacles
      .map(o => ({
        id: o.id,
        x: o.position.x, z: o.position.z,
        distanceToEdge: Math.max(0, Math.sqrt((this.position.x - o.position.x) ** 2 + (this.position.z - o.position.z) ** 2) - o.radius),
        movingDirection: { x: o.velocity.x, z: o.velocity.z }
      }))
      .filter(o => o.distanceToEdge < 150);

    const nearbyAllies = allDrones
      .filter(d => d.id !== this.id && d.position.distanceTo(this.position) < 80)
      .map(d => ({
        id: d.id,
        role: d.role,
        position: { x: d.position.x, y: d.position.y, z: d.position.z },
        velocity: { x: d.velocity.x, y: d.velocity.y, z: d.velocity.z }
      }));

    const payload = {
      droneId: this.id,
      role: this.role,
      position: { x: this.position.x, y: this.position.y, z: this.position.z },
      velocity: { x: this.velocity.x, y: this.velocity.y, z: this.velocity.z },
      battery: Math.round(this.battery),
      target: { x: target.x, y: target.y, z: target.z, vx: target.velocity?.x || 0, vz: target.velocity?.z || 0 },
      nearestObstacles: nearbyObstacles,
      nearbyAllies: nearbyAllies,
      oracleCommand: this.oracleCommand,
      worldState: {
        windSpeed: currentWindSpeed,
        totalHits: totalInterceptHits,
        huntModeActive: huntModeActive
      }
    };

    // Stagger visual update flash in HUD
    const statusDot = document.getElementById(`dot-${this.id}`);
    if (statusDot) {
      statusDot.classList.add('pulse-think');
      setTimeout(() => statusDot.classList.remove('pulse-think'), 500);
    }

    try {
      const res = await fetch(`/api/drone/${this.id}/think`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();

      this.currentIntent = data.intent || 'chase';
      this.targetOffset = data.targetOffset || { x: 0, y: 0, z: 0 };
      this.speedMultiplier = data.speedMultiplier || 1.0;
      this.formationSlot = data.formationSlot || { x: 0, z: 0 };
      this.thinkMessage = data.message || '';

      // Flash visual indication
      this.flashThink();
      updateSwarmStatsDisplay();

    } catch (err) {
      console.warn(`Drone-${this.id} thinking query failed:`, err);
    } finally {
      this.isThinking = false;
    }
  }

  flashThink() {
    this.flashTimer = 0.4; // brief 400ms flash emissive pulse
  }

  destroy() {
    scene.remove(this.mesh);
    scene.remove(this.trailLine);
    scene.remove(this.laserLine);
  }
}

// ----------------------------------------------------
// UI HUD Render List Updates
// ----------------------------------------------------
function renderSwarmHUDList() {
  const container = document.getElementById('raptor-tactic')?.parentElement;
  if (!container) return;
  
  // Re-write contents of agent-command-panel with rows of 12 drones
  let html = `
    <div class="section-title">
      <i class="ri-git-branch-line"></i>
      <h2>SWARM AGENTS DETAILED VIEW</h2>
    </div>
    <div class="agent-network-list" style="max-height: 290px; overflow-y: auto; padding-right: 4px;">
  `;
  
  drones.forEach(d => {
    const roleColor = ROLE_COLORS[d.role]?.style || '#00f3ff';
    html += `
      <div class="agent-box" style="border-left: 3px solid ${roleColor}; padding: 6px 10px; font-size: 9px; margin-bottom: 6px;">
        <div class="agent-header" style="font-size: 10px;">
          <span class="agent-name" style="color: ${roleColor};">
            <span id="dot-${d.id}" class="pulse-ring" style="background: ${roleColor}; display:inline-block; margin-right:6px; transition: transform 0.2s;"></span>
            Drone-${d.id} [${d.role.toUpperCase()}]
          </span>
          <span class="agent-role" style="color: ${roleColor}; font-size: 8px;">${d.currentIntent}</span>
        </div>
        <div class="agent-body" style="font-size: 9px; line-height: 1.2;">
          <div class="agent-tactic" style="opacity: 0.95; color: #fff;">${d.thinkMessage}</div>
          <div class="agent-vals" style="opacity: 0.75;">
            <span>Bat: ${Math.round(d.battery)}%</span> |
            <span>Spd: ${(d.velocity.length()).toFixed(1)}m/s</span> |
            <span>Slot: [${Math.round(d.formationSlot.x)}, ${Math.round(d.formationSlot.z)}]</span>
          </div>
        </div>
      </div>
    `;
  });
  
  html += `</div>`;
  
  // Update parent agent-command-panel widget
  document.getElementById('agent-command-net').innerHTML = html;
}

// ----------------------------------------------------
// Three.js Scene Setup & Initialization
// ----------------------------------------------------
function init3D() {
  const container = canvas.parentElement;

  scene.background = new THREE.Color(0x030303);
  scene.fog = new THREE.FogExp2(0x030303, 0.0018);

  camera = new THREE.PerspectiveCamera(50, container.clientWidth / container.clientHeight, 1, 3000);
  camera.position.set(-300, 200, 300);

  renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true });
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.shadowMap.enabled = true;

  controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.05;
  controls.maxPolarAngle = Math.PI / 2.05;
  controls.minDistance = 50;
  controls.maxDistance = 800;

  ambientLight = new THREE.AmbientLight(0xffffff, 0.3);
  scene.add(ambientLight);

  dirLight = new THREE.DirectionalLight(0x3b82f6, 0.8);
  dirLight.position.set(-200, 400, 200);
  scene.add(dirLight);

  swarmLight = new THREE.PointLight(0x00d2ff, 2.5, 250, 1.5);
  scene.add(swarmLight);

  const targetLight = new THREE.PointLight(0xef4444, 2, 150);
  targetLight.position.set(0, 0, 0);

  // Build Terrain Mesh
  const terrainSize = 1000;
  const segments = 100;
  const terrainGeometry = new THREE.PlaneGeometry(terrainSize, terrainSize, segments, segments);
  terrainGeometry.rotateX(-Math.PI / 2);

  const positionAttr = terrainGeometry.attributes.position;
  for (let i = 0; i < positionAttr.count; i++) {
    const x = positionAttr.getX(i);
    const z = positionAttr.getZ(i);
    const height = getTerrainHeight(x, z);
    positionAttr.setY(i, height);
  }
  terrainGeometry.computeVertexNormals();

  const terrainMaterial = new THREE.MeshPhongMaterial({
    color: 0x050505,
    specular: 0x111,
    shininess: 40,
    flatShading: true
  });
  terrainMesh = new THREE.Mesh(terrainGeometry, terrainMaterial);
  scene.add(terrainMesh);

  // Wireframe grid lines
  const gridGeom = new THREE.PlaneGeometry(terrainSize, terrainSize, segments / 2, segments / 2);
  gridGeom.rotateX(-Math.PI / 2);
  const gridPosAttr = gridGeom.attributes.position;
  for (let i = 0; i < gridPosAttr.count; i++) {
    const x = gridPosAttr.getX(i);
    const z = gridPosAttr.getZ(i);
    gridPosAttr.setY(i, getTerrainHeight(x, z) + 0.3);
  }
  const gridWire = new THREE.MeshBasicMaterial({
    color: 0x0f172a,
    wireframe: true,
    transparent: true,
    opacity: 0.4
  });
  const gridLines = new THREE.Mesh(gridGeom, gridWire);
  scene.add(gridLines);

  // Targets
  finalTargetMesh = createHostileDroneGeometry();
  finalTargetMesh.add(targetLight);
  scene.add(finalTargetMesh);

  const targetGeometry = new THREE.RingGeometry(8, 10, 32);
  targetGeometry.rotateX(-Math.PI / 2);
  const blueMaterial = new THREE.MeshBasicMaterial({ color: 0x3b82f6, side: THREE.DoubleSide });
  adjustedTargetMesh = new THREE.Mesh(targetGeometry, blueMaterial);
  scene.add(adjustedTargetMesh);

  const cursorGeometry = new THREE.RingGeometry(12, 14, 16);
  cursorGeometry.rotateX(-Math.PI / 2);
  const cursorMaterial = new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide });
  cursorIndicatorMesh = new THREE.Mesh(cursorGeometry, cursorMaterial);
  scene.add(cursorIndicatorMesh);

  // Explosions
  const explGeom = new THREE.SphereGeometry(1, 16, 16);
  const explMat = new THREE.MeshBasicMaterial({
    color: 0xef4444,
    wireframe: true,
    transparent: true,
    opacity: 0
  });
  explosionMesh = new THREE.Mesh(explGeom, explMat);
  scene.add(explosionMesh);

  // Cylinder hurdles (Now detailed combat watchtowers/bunkers)
  obstacles.forEach((obs, idx) => {
    const obsMesh = createBattlefieldBunkerMesh(obs.radius, obs.height);
    const tHeight = getTerrainHeight(obs.position.x, obs.position.z);
    obsMesh.position.set(obs.position.x, tHeight, obs.position.z);
    scene.add(obsMesh);
    obsMesh.visible = false;
    obstacleMeshes.push(obsMesh);

    const obsBaseGeom = new THREE.RingGeometry(obs.radius - 1, obs.radius + 5, 32);
    obsBaseGeom.rotateX(-Math.PI / 2);
    const obsBaseMat = new THREE.MeshBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide
    });
    const obsBaseMesh = new THREE.Mesh(obsBaseGeom, obsBaseMat);
    obsBaseMesh.position.set(obs.position.x, tHeight + 1.2, obs.position.z);
    scene.add(obsBaseMesh);
    obsBaseMesh.visible = false;
    obstacleIndicatorMeshes.push(obsBaseMesh);
  });

  // Init Swarm Agents
  initDrones();

  // Raycasting
  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mouseenter', () => { isMouseOnCanvas = true; });
  canvas.addEventListener('mouseleave', () => { isMouseOnCanvas = false; });
}

// ----------------------------------------------------
// Swarm Initializer
// ----------------------------------------------------
function initDrones() {
  drones.forEach(d => d.destroy());
  drones = [];

  // Assign roles based on index range
  // id 0,1,2,3 -> 'interceptor'
  // id 4,5 -> 'scout'
  // id 6,7,8 -> 'flanker_left'
  // id 9,10,11 -> 'flanker_right'
  for (let i = 0; i < 12; i++) {
    let role = 'interceptor';
    if (i === 4 || i === 5) role = 'scout';
    else if (i >= 6 && i <= 8) role = 'flanker_left';
    else if (i >= 9 && i <= 11) role = 'flanker_right';

    drones.push(new DroneAgent(i, role));
  }

  // Draw HUD lists
  renderSwarmHUDList();

  // Focus Orbit Camera target on Swarm
  let sum = new THREE.Vector3(0, 0, 0);
  drones.forEach(d => sum.add(d.position));
  swarmCenter.copy(sum).divideScalar(drones.length);
  controls.target.copy(swarmCenter);
  camera.position.set(swarmCenter.x - 80, swarmCenter.y + 60, swarmCenter.z + 120);
  controls.update();
}

function resetSim() {
  initDrones();
  score = 0;
  totalInterceptHits = 0;
  logToConsole("Swarm tactical parameters reset to defaults.", "system");
}

// ----------------------------------------------------
// Mouse Tracking
// ----------------------------------------------------
function onMouseMove(event) {
  const rect = canvas.getBoundingClientRect();
  mousePos.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  mousePos.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(mousePos, camera);
  const intersects = raycaster.intersectObject(terrainMesh);
  
  if (intersects.length > 0) {
    mouse3D.copy(intersects[0].point);
    cursorIndicatorMesh.position.copy(mouse3D);
    cursorIndicatorMesh.position.y += 2.0;
  }
}

// ----------------------------------------------------
// Swarm Physics Update loop
// ----------------------------------------------------
function updateSwarmPhysics(dt) {
  // Track cursor velocity by storing last 5 positions
  if (isMouseOnCanvas) {
    lastTargetPositions.push(mouse3D.clone());
    if (lastTargetPositions.length > 5) {
      lastTargetPositions.shift();
    }
    if (lastTargetPositions.length > 1) {
      const start = lastTargetPositions[0];
      const end = lastTargetPositions[lastTargetPositions.length - 1];
      targetVelocity.subVectors(end, start).multiplyScalar(0.2 / lastTargetPositions.length);
    }
  }

  // Calamity typhoon dynamic swirling winds
  if (calamityActive) {
    windDirection = (windDirection + 1.5) % 360;
    document.getElementById('wind-slider').value = windSpeed;
    document.getElementById('wind-val').innerText = windSpeed + ' km/h (Cyclone)';
  }

  // Determine active enemy target positions (piloted vs autonomous)
  // Hostile target operates under 100% autonomous evasive agent pilot logic
  if (cursorLeaderActive && isMouseOnCanvas) {
    const steer = new THREE.Vector3().subVectors(mouse3D, finalTarget);
    
    // Safety boundaries: keep drone above terrain
    const terrainHeight = getTerrainHeight(finalTarget.x, finalTarget.z);
    
    // Evasion height constraints
    // Maintain a nominal altitude of mouse3D.y + 60, but respect terrain height
    const targetAlt = Math.max(terrainHeight + 45.0, Math.min(220, mouse3D.y + 60.0));
    steer.y = (targetAlt - finalTarget.y) * 5.0;

    // Apply manual steering force
    enemyDroneVel.lerp(steer, 0.15); // more responsive than autonomous
    enemyDroneVel.clampLength(0, 250.0);
    
    finalTarget.add(enemyDroneVel.clone().multiplyScalar(dt));

    // World boundary limits
    const bounds = 420;
    if (finalTarget.x < -bounds) { finalTarget.x = -bounds; enemyDroneVel.x *= -0.8; wanderAngle += Math.PI; }
    if (finalTarget.x > bounds) { finalTarget.x = bounds; enemyDroneVel.x *= -0.8; wanderAngle += Math.PI; }
    if (finalTarget.z < -bounds) { finalTarget.z = -bounds; enemyDroneVel.z *= -0.8; wanderAngle += Math.PI; }
    if (finalTarget.z > bounds) { finalTarget.z = bounds; enemyDroneVel.z *= -0.8; wanderAngle += Math.PI; }

    targetVelocity.copy(enemyDroneVel);
    targetAdjustedTarget.copy(finalTarget);
  } else {
    // Evasive autonomous enemy fighter pilot logic (Wander + active escape + obstacle cover)
    // 1. Organic random wander walks
    wanderAngle += (Math.random() - 0.5) * 0.4;
    
    // Choose dynamic target coordinates
    const steer = new THREE.Vector3(
      Math.cos(wanderAngle) * 50.0,
      (Math.random() - 0.5) * 10.0,
      Math.sin(wanderAngle) * 50.0
    );

    // 2. Active escape from Swarm Center (Run away)
    const distToSwarm = finalTarget.distanceTo(swarmCenter);
    if (distToSwarm < 250) {
      const escape = new THREE.Vector3().subVectors(finalTarget, swarmCenter).normalize().multiplyScalar(160.0);
      steer.add(escape);
    }

    // 3. Dodge closest incoming drone (Emergency barrel-roll maneuver)
    let closestDrone = null;
    let closestDist = Infinity;
    drones.forEach(d => {
      const dDist = d.position.distanceTo(finalTarget);
      if (dDist < closestDist) {
        closestDist = dDist;
        closestDrone = d;
      }
    });

    if (closestDrone && closestDist < 120) {
      // Dash away from the incoming vector laterally
      const approachVec = new THREE.Vector3().subVectors(finalTarget, closestDrone.position);
      const dodgeDir = new THREE.Vector3(-approachVec.z, 0, approachVec.x).normalize(); // 90 degrees offset
      const dodgePower = (120 - closestDist) * 3.5;
      steer.add(dodgeDir.multiplyScalar(dodgePower));
      steer.y += (Math.random() - 0.2) * dodgePower * 0.5; // sudden altitude changes
    }

    // 4. Use obstacles as shields (Steer to keep drifting cylinders between target and swarm)
    if (obstacleActive) {
      obstacles.forEach(obs => {
        const obsDist = finalTarget.distanceTo(obs.position);
        if (obsDist < 250) {
          // Calculate vector pointing from swarm center to obstacle
          const swarmToObs = new THREE.Vector3().subVectors(obs.position, swarmCenter).normalize();
          // Steer behind the obstacle relative to the swarm center
          const shieldTarget = obs.position.clone().add(swarmToObs.multiplyScalar(obs.radius + 30));
          const shieldForce = new THREE.Vector3().subVectors(shieldTarget, finalTarget).normalize().multiplyScalar(130.0);
          steer.add(shieldForce);
        }
      });
    }

    // Evasion height constraints
    const terrainHeight = getTerrainHeight(finalTarget.x, finalTarget.z);
    const targetAlt = Math.max(terrainHeight + 45.0, Math.min(220, finalTarget.y + steer.y));
    steer.y = (targetAlt - finalTarget.y) * 5.0;

    enemyDroneVel.lerp(steer, 0.08);
    enemyDroneVel.clampLength(0, 160.0);
    finalTarget.add(enemyDroneVel.clone().multiplyScalar(dt));

    // World boundary limits
    const bounds = 420;
    if (finalTarget.x < -bounds) { finalTarget.x = -bounds; enemyDroneVel.x *= -0.8; wanderAngle += Math.PI; }
    if (finalTarget.x > bounds) { finalTarget.x = bounds; enemyDroneVel.x *= -0.8; wanderAngle += Math.PI; }
    if (finalTarget.z < -bounds) { finalTarget.z = -bounds; enemyDroneVel.z *= -0.8; wanderAngle += Math.PI; }
    if (finalTarget.z > bounds) { finalTarget.z = bounds; enemyDroneVel.z *= -0.8; wanderAngle += Math.PI; }

    targetVelocity.copy(enemyDroneVel);
    targetAdjustedTarget.copy(finalTarget);
  }

  adjustedTarget.lerp(targetAdjustedTarget, 0.05);

  adjustedTargetMesh.position.copy(adjustedTarget);
  adjustedTargetMesh.position.y = getTerrainHeight(adjustedTarget.x, adjustedTarget.z) + 1.2;

  // Render Hostile Target visual mesh (Align rotation along its velocity vector)
  finalTargetMesh.position.copy(finalTarget);
  const hostileSpeed = targetVelocity.length();
  if (hostileSpeed > 0.1) {
    const dir = targetVelocity.clone().normalize();
    finalTargetMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
  }

  // Calculate Swarm Centroid
  const sum = new THREE.Vector3(0, 0, 0);
  drones.forEach(d => sum.add(d.position));
  swarmCenter.copy(sum).divideScalar(drones.length);

  // Update Drones physics (Combined Layers)
  drones.forEach(drone => {
    drone.update(dt, finalTarget, obstacles, drones);
  });

  // Hit Interception game mode testing
  if (!cursorLeaderActive) {
    document.getElementById('intercept-status').style.display = 'block';
    document.getElementById('hud-score').innerText = totalInterceptHits;

    drones.forEach(d => {
      const dist = d.position.distanceTo(finalTarget);
      if (dist < 36) {
        const now = Date.now();
        if (now - lastHitTime > 300) {
          totalInterceptHits++;
          lastHitTime = now;
          explosionPos.copy(finalTarget);
          explosionOpacity = 1.0;
          logToConsole(`Strategic Intercept Locked! Hostile UAV hit. Score: ${totalInterceptHits}`, "warning");
        }
      }
    });
  } else {
    document.getElementById('intercept-status').style.display = 'none';
  }

  // Animate explosion sphere
  if (explosionOpacity > 0) {
    explosionOpacity -= 0.04;
    explosionMesh.position.copy(explosionPos);
    explosionMesh.scale.setScalar(40 * (2 - explosionOpacity));
    explosionMesh.material.opacity = explosionOpacity;
    explosionMesh.visible = true;
  } else {
    explosionMesh.visible = false;
  }

  // Swarm tracking pointlight follow
  if (swarmLight) {
    swarmLight.position.copy(swarmCenter);
    swarmLight.position.y += 12;
  }

  // Autonomous Drifting Obstacles physics (physics-driven terrain shifts)
  if (obstacleActive) {
    obstacles.forEach((obs, idx) => {
      // 1. Organic random walk forces
      const wander = new THREE.Vector3(
        (Math.random() - 0.5) * 14.0,
        0,
        (Math.random() - 0.5) * 14.0
      );
      obs.velocity.add(wander.multiplyScalar(dt));

      // 2. Avoid/bounce off other active cylinders
      obstacles.forEach(other => {
        if (other.id === obs.id) return;
        const diff = new THREE.Vector3().subVectors(obs.position, other.position);
        const dist = Math.hypot(diff.x, diff.z);
        const minDist = obs.radius + other.radius + 30; // buffer margin
        if (dist < minDist) {
          const pushStrength = (minDist - dist) * 2.0;
          obs.velocity.add(diff.normalize().multiplyScalar(pushStrength));
        }
      });

      // Clamp velocity values to prevent runaway acceleration
      obs.velocity.clampLength(0, 35.0);
      obs.position.add(obs.velocity.clone().multiplyScalar(dt));
      obs.position.y = 0; // lock base to flat grid plane

      // 3. Rebound off world borders
      const limit = 400;
      if (obs.position.x < -limit) { obs.position.x = -limit; obs.velocity.x *= -1.2; }
      if (obs.position.x > limit) { obs.position.x = limit; obs.velocity.x *= -1.2; }
      if (obs.position.z < -limit) { obs.position.z = -limit; obs.velocity.z *= -1.2; }
      if (obs.position.z > limit) { obs.position.z = limit; obs.velocity.z *= -1.2; }

      if (obstacleMeshes[idx]) {
        const tHeight = getTerrainHeight(obs.position.x, obs.position.z);
        obstacleMeshes[idx].position.set(obs.position.x, tHeight, obs.position.z);
        obstacleIndicatorMeshes[idx].position.set(obs.position.x, tHeight + 1.2, obs.position.z);
        
        // Animate/flash warning red light beacons on top of the bunkers
        const beacon = obstacleMeshes[idx].userData?.beaconMesh;
        if (beacon) {
          const flashScale = 1.0 + Math.sin(Date.now() * 0.012) * 0.3;
          beacon.scale.setScalar(flashScale);
        }

        obstacleMeshes[idx].rotation.y += 0.008;
        obstacleMeshes[idx].visible = true;
        obstacleIndicatorMeshes[idx].visible = true;
      }
    });
  } else {
    obstacleMeshes.forEach(mesh => mesh.visible = false);
    obstacleIndicatorMeshes.forEach(mesh => mesh.visible = false);
  }

  // Details HUD labels values update
  const totalSpeeds = drones.reduce((sum, d) => sum + d.velocity.length(), 0);
  const avgSpeed = totalSpeeds / drones.length;
  document.getElementById('disp-cohesion').innerText = avgSpeed.toFixed(1) + ' m/s';
  document.getElementById('disp-separation').innerText = `${statsActiveActive()}`;
  document.getElementById('disp-target').innerText = `[${Math.round(finalTarget.x)}, ${Math.round(finalTarget.y)}, ${Math.round(finalTarget.z)}]`;

  // 1. Calculate closest drone distance to hostile target
  let minDroneDist = Infinity;
  drones.forEach(d => {
    const dDist = d.position.distanceTo(finalTarget);
    if (dDist < minDroneDist) minDroneDist = dDist;
  });

  // 2. Calculate average battery charge
  const totalBattery = drones.reduce((sum, d) => sum + d.battery, 0);
  const avgBattery = totalBattery / drones.length;

  // 3. Update Full-Screen HUD UI elements (only active in DOM if in radar mode)
  if (document.body.classList.contains('radar-mode')) {
    const closestEl = document.getElementById('hud-closest-drone');
    if (closestEl) closestEl.innerText = minDroneDist.toFixed(1) + ' m';

    const velEl = document.getElementById('hud-hostile-vel');
    if (velEl) velEl.innerText = targetVelocity.length().toFixed(1) + ' m/s';

    const windEl = document.getElementById('hud-wind-val');
    if (windEl) windEl.innerText = currentWindSpeed + ' km/h';

    const calamityEl = document.getElementById('hud-calamity-val');
    if (calamityEl) {
      calamityEl.innerText = calamityActive ? 'TYPHOON ALERT' : 'NOMINAL';
      calamityEl.className = calamityActive ? 'hud-red' : 'hud-green';
    }

    const tacticEl = document.getElementById('hud-oracle-tactic');
    if (tacticEl) {
      const activeIntent = drones[0] ? drones[0].currentIntent : 'chase';
      tacticEl.innerText = activeIntent.toUpperCase();
    }

    const batEl = document.getElementById('hud-battery-avg');
    if (batEl) {
      batEl.innerText = avgBattery.toFixed(1) + '%';
      batEl.className = avgBattery < 20 ? 'hud-red' : 'hud-green';
    }

    const scoreEl = document.getElementById('hud-score-val');
    if (scoreEl) scoreEl.innerText = totalInterceptHits;

    const infEl = document.getElementById('hud-inf-type');
    if (infEl) {
      const queryingCount = drones.filter(d => d.isThinking).length;
      infEl.innerText = isLLMActive ? (queryingCount > 0 ? `QUERYING (${queryingCount})` : 'AGENT ACTIVE') : 'REACTIVE CORES';
      infEl.className = isLLMActive ? 'hud-purple' : 'hud-blue';
    }
  }
}

// ----------------------------------------------------
// UI Server Stats Fetch Helper
// ----------------------------------------------------
function statsActiveActive() {
  return drones.filter(d => d.isThinking).length + ' querying';
}

async function updateSwarmStatsDisplay() {
  try {
    const res = await fetch('/api/swarm/status');
    const status = await res.json();
    
    document.getElementById('metric-latency').innerText = (status.avgLatencyMs / 1000).toFixed(2) + 's';
    
    // Decisions per minute estimation
    const decisionsMin = status.totalApiCalls > 0 ? status.totalApiCalls : 0;
    document.getElementById('metric-tps').innerText = decisionsMin + ' api calls';
    
    const elapsedSec = lastSyncTimestamp > 0 ? Math.floor((Date.now() - lastSyncTimestamp) / 1000) : '-';
    document.getElementById('metrics-sync-info').innerText = `${status.activeAgents} active | avg ${status.avgLatencyMs}ms | last sync ${elapsedSec}s ago`;

    // Dynamic flash visual sync indicator in HUD console panel
    renderSwarmHUDList();
  } catch (err) {
    // quiet
  }
}

// ----------------------------------------------------
// UI Toggles
// ----------------------------------------------------
function toggleLLM() {
  isLLMActive = !isLLMActive;
  const toggleBtn = document.getElementById('llm-toggle');
  const toggleText = document.getElementById('llm-toggle-text');
  
  // Sync the control panel switch elements
  const panelToggle = document.getElementById('llm-panel-toggle');
  const panelLabel = document.getElementById('llm-panel-toggle-label');
  
  // Sync the prominent master toggle button
  const masterBtn = document.getElementById('api-master-toggle-btn');
  const masterText = document.getElementById('api-master-toggle-text');
  
  if (isLLMActive) {
    if (toggleBtn) {
      toggleBtn.classList.add('active');
      toggleText.innerText = "Cerebras Gemma 4 Loop: ACTIVE";
    }
    if (panelToggle) panelToggle.checked = true;
    if (panelLabel) panelLabel.innerText = "Active";
    
    if (masterBtn) {
      masterBtn.className = "api-master-btn online";
      masterBtn.style.borderColor = "rgba(16, 185, 129, 0.4)";
      masterBtn.style.background = "rgba(16, 185, 129, 0.12)";
      masterBtn.style.color = "#10b981";
      masterBtn.style.boxShadow = "0 4px 15px rgba(16, 185, 129, 0.15)";
      masterText.innerText = "CEREBRAS API: ONLINE";
      masterBtn.querySelector('i').style.color = "#10b981";
    }
    
    logToConsole("Strategic AeroWSE Cores Enabled.", "success");
    lastSyncTimestamp = Date.now();
  } else {
    if (toggleBtn) {
      toggleBtn.classList.remove('active');
      toggleText.innerText = "Cerebras Gemma 4 Loop: DISABLED";
    }
    if (panelToggle) panelToggle.checked = false;
    if (panelLabel) panelLabel.innerText = "Disabled";
    
    if (masterBtn) {
      masterBtn.className = "api-master-btn offline";
      masterBtn.style.borderColor = "rgba(239, 68, 68, 0.3)";
      masterBtn.style.background = "rgba(239, 68, 68, 0.08)";
      masterBtn.style.color = "#ef4444";
      masterBtn.style.boxShadow = "0 4px 15px rgba(239, 68, 68, 0.05)";
      masterText.innerText = "CEREBRAS API: OFFLINE";
      masterBtn.querySelector('i').style.color = "#ef4444";
    }
    
    logToConsole("Autopilot loop paused. Drones operating on Reactive layer.", "system");

    // Restore fallback defaults
    drones.forEach(d => {
      d.currentIntent = 'chase';
      d.targetOffset = { x: 0, y: 0, z: 0 };
      d.formationSlot = { x: 0, z: 0 };
      d.speedMultiplier = 1.0;
      d.thinkMessage = 'Reactive layer override';
    });
    renderSwarmHUDList();
  }
}

function toggleHUDMode() {
  hudMode = !hudMode;
  const hudBtn = document.getElementById('hud-mode-btn');
  
  if (hudMode) {
    hudBtn.style.background = "rgba(16, 185, 129, 0.25)";
    hudBtn.style.color = "#00ff66";
    hudBtn.style.boxShadow = "0 0 15px rgba(16, 185, 129, 0.4)";
    
    scene.background.setHex(0x000500);
    scene.fog.color.setHex(0x000500);
    
    terrainMesh.material.color.setHex(0x001a05);
    terrainMesh.material.specular.setHex(0x003300);
    terrainMesh.material.emissive.setHex(0x001100);
    terrainMesh.material.emissiveIntensity = 0.5;

    dirLight.color.setHex(0x00ff66);
    dirLight.intensity = 1.0;
    ambientLight.color.setHex(0x004411);
    
    logToConsole("TACTICAL SYSTEM: Synthetic Vision Mode (SVS HUD) ENABLED.", "success");
  } else {
    hudBtn.style.background = "";
    hudBtn.style.color = "#10b981";
    hudBtn.style.boxShadow = "";
    
    scene.background.setHex(0x030303);
    scene.fog.color.setHex(0x030303);
    
    terrainMesh.material.color.setHex(0x050505);
    terrainMesh.material.specular.setHex(0x111);
    terrainMesh.material.emissive.setHex(0x000000);
    terrainMesh.material.emissiveIntensity = 0;

    dirLight.color.setHex(0x3b82f6);
    dirLight.intensity = 0.8;
    ambientLight.color.setHex(0xffffff);
    
    logToConsole("TACTICAL SYSTEM: Standard Radar Vision Mode RESTORED.", "system");
  }
}

function toggleCursorLeader() {
  cursorLeaderActive = document.getElementById('cursor-leader-toggle').checked;
  document.getElementById('cursor-leader-label').innerText = cursorLeaderActive ? "Active" : "Disabled";
  logToConsole(`Hostile target controller set: ${cursorLeaderActive ? 'Manual Pilot' : 'Evasive AI'}`, "system");
}

function toggleRadarMode() {
  document.body.classList.toggle('radar-mode');
  const isRadar = document.body.classList.contains('radar-mode');
  const icon = document.getElementById('radar-toggle-icon');
  const text = document.getElementById('radar-toggle-text');
  
  if (isRadar) {
    icon.className = 'ri-fullscreen-exit-line';
    text.innerText = 'COLLAPSE HUD';
  } else {
    icon.className = 'ri-fullscreen-line';
    text.innerText = 'FULL RADAR';
  }
  setTimeout(resizeCanvas, 610);
}

function setPreset(type) {
  cursorLeaderActive = false;
  const toggle = document.getElementById('cursor-leader-toggle');
  if (toggle) toggle.checked = false;
  const label = document.getElementById('cursor-leader-label');
  if (label) label.innerText = "Disabled";

  const buttons = document.querySelectorAll('.preset-btn');
  buttons.forEach(btn => btn.classList.remove('active'));
  document.getElementById(`btn-${type}`).classList.add('active');

  if (type === 'normal') {
    battery = 85;
    windSpeed = 5;
    windDirection = 90;
    obstacleActive = false;
    calamityActive = false;
    logToConsole("Loaded preset: Standard Sky Transit", "system");
  } else if (type === 'wind') {
    battery = 85;
    windSpeed = 45;
    windDirection = 180;
    obstacleActive = false;
    calamityActive = false;
    logToConsole("Loaded preset: Wind Shear Test (45 km/h)", "system");
  } else if (type === 'obstacle') {
    battery = 70;
    windSpeed = 5;
    windDirection = 90;
    obstacleActive = true;
    calamityActive = false;
    logToConsole("Loaded preset: Obstacle Dome Active", "system");
  } else if (type === 'battery') {
    battery = 12;
    windSpeed = 8;
    windDirection = 0;
    obstacleActive = false;
    calamityActive = false;
    logToConsole("Loaded preset: Critical Power Alarm", "system");
  } else if (type === 'calamity') {
    battery = 90;
    windSpeed = 50;
    windDirection = 45;
    obstacleActive = true;
    calamityActive = true;
    logToConsole("URGENT: Typhoon weather shear presets loaded.", "warning");
  }

  document.getElementById('battery-slider').value = battery;
  document.getElementById('battery-val').innerText = battery + '%';
  document.getElementById('wind-slider').value = windSpeed;
  document.getElementById('wind-val').innerText = windSpeed + ' km/h';
  document.getElementById('obstacle-toggle').checked = obstacleActive;
  document.getElementById('obstacle-label').innerText = obstacleActive ? "Active" : "Disabled";

  // Force all drones to re-sync parameters instantly
  if (isLLMActive) {
    drones.forEach(d => { d.lastThinkTime = 0; });
  }
}

function updateTelemetryFromUI() {
  calamityActive = false;
  battery = parseInt(document.getElementById('battery-slider').value);
  document.getElementById('battery-val').innerText = battery + '%';
  
  windSpeed = parseInt(document.getElementById('wind-slider').value);
  document.getElementById('wind-val').innerText = windSpeed + ' km/h';
  currentWindSpeed = windSpeed;
  
  obstacleActive = document.getElementById('obstacle-toggle').checked;
  document.getElementById('obstacle-label').innerText = obstacleActive ? "Active" : "Disabled";
}

function togglePasswordVisibility() {
  const passwordField = document.getElementById('api-key');
  const eyeIcon = document.getElementById('eye-icon');
  if (passwordField.type === 'password') {
    passwordField.type = 'text';
    eyeIcon.className = 'ri-eye-off-line';
  } else {
    passwordField.type = 'password';
    eyeIcon.className = 'ri-eye-line';
  }
}

function resizeCanvas() {
  const container = canvas.parentElement;
  camera.aspect = container.clientWidth / container.clientHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(container.clientWidth, container.clientHeight);
}

function logToConsole(message, type = "system") {
  const consoleLogs = document.getElementById('console-logs');
  if (!consoleLogs) return;
  const div = document.createElement('div');
  div.className = `console-line ${type}`;
  const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  div.innerText = `[${timeStr}] ${message}`;
  consoleLogs.appendChild(div);
  consoleLogs.scrollTop = consoleLogs.scrollHeight;
}

// ----------------------------------------------------
// UI Strategic Intel Panel (Oracle HUD)
// ----------------------------------------------------
function updateOracleHUD(oracle) {
  document.getElementById('oracle-situation').innerText = `TACTICAL SITUATION: ${oracle.battlefieldAssessment || 'Processing...'}`;
  document.getElementById('oracle-command').innerText = `RECOMMENDED COMMAND: ${oracle.commandBroadcast || 'None'}`;
  
  const threatBadge = document.getElementById('oracle-threat-badge');
  const threat = (oracle.threatLevel || 'LOW').toUpperCase();
  threatBadge.innerText = threat;
  threatBadge.className = 'threat-badge';
  
  if (threat === 'LOW') threatBadge.classList.add('low');
  else if (threat === 'MEDIUM') threatBadge.classList.add('medium');
  else if (threat === 'HIGH') threatBadge.classList.add('high');
  else if (threat === 'CRITICAL') threatBadge.classList.add('critical');

  // Fill in reasoning strategy card
  document.getElementById('reasoning-content').innerText = `Tactic: ${oracle.dominantTactic || 'None'}. Formation: ${oracle.suggestedFormation || 'wedge'}. Broadcast: "${oracle.commandBroadcast || 'nominal'}"`;
}

// ----------------------------------------------------
// LAYER 3: Strategic Vision loop (Multimodal, runs every 10s)
// ----------------------------------------------------
setInterval(async () => {
  if (!isLLMActive) return;

  // Capture frame
  renderer.render(scene, camera);
  const rawData = renderer.domElement.toDataURL('image/png');
  const imageBase64 = rawData.substring(rawData.indexOf(",") + 1);

  logToConsole("ORACLE multimodal network scanning battlefield screenshot...", "command");

  try {
    const res = await fetch('/api/swarm/vision', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageBase64: imageBase64,
        swarmStats: {
          droneCount: drones.length,
          totalHits: totalInterceptHits,
          huntModeActive: huntModeActive
        }
      })
    });
    const oracle = await res.json();
    
    // Broadcast instruction context to all drones
    drones.forEach(d => {
      d.oracleCommand = oracle.commandBroadcast || '';
    });

    updateOracleHUD(oracle);
    logToConsole(`ORACLE Broadcast Updated: "${oracle.commandBroadcast}"`, "success");
    lastSyncTimestamp = Date.now();

  } catch (err) {
    console.error("ORACLE Multimodal analysis failed:", err);
  }
}, 10000);

// ----------------------------------------------------
// Main animation tick
// ----------------------------------------------------
let lastTime = 0;
function tick(timestamp) {
  if (!lastTime) lastTime = timestamp;
  const dt = Math.min((timestamp - lastTime) / 1000, 0.1); // cap elapsed frame time delta
  lastTime = timestamp;

  // Run physics & combat updates
  updateSwarmPhysics(dt);

  // Smoothly translate camera target and position to lock on evasive enemy target
  const prevTarget = controls.target.clone();
  controls.target.copy(finalTarget);
  
  const targetDelta = new THREE.Vector3().subVectors(finalTarget, prevTarget);
  camera.position.add(targetDelta);

  // Animate orbital camera controls
  controls.update();

  // Severe typhoon weather visuals
  if (calamityActive) {
    camera.position.x += (Math.random() - 0.5) * 1.5;
    camera.position.y += (Math.random() - 0.5) * 1.5;
    camera.position.z += (Math.random() - 0.5) * 1.5;
    
    if (Math.random() < 0.006) {
      lightningFlashTimer = 6;
      logToConsole("WARNING: Sector static discharge / lightning strike!", "warning");
    }
  }

  if (lightningFlashTimer > 0) {
    lightningFlashTimer--;
    dirLight.intensity = 3.5;
    dirLight.color.setHex(0xffffff);
    ambientLight.intensity = 2.0;
    ambientLight.color.setHex(0xffffff);
  } else {
    dirLight.color.setHex(hudMode ? 0x00ff66 : 0x3b82f6);
    dirLight.intensity = hudMode ? 1.0 : 0.8;
    ambientLight.color.setHex(hudMode ? 0x004411 : 0xffffff);
    ambientLight.intensity = 0.3;
  }

  // Render scene
  renderer.render(scene, camera);

  // Rotate target indicator rings
  adjustedTargetMesh.rotation.y += 0.02;
  cursorIndicatorMesh.rotation.y += 0.03;

  // Battery drain check (every 8 seconds)
  if (timestamp - lastBatteryTick > 8000) {
    if (battery > 1) {
      battery--;
      document.getElementById('battery-slider').value = battery;
      document.getElementById('battery-val').innerText = battery + '%';
    }
    lastBatteryTick = timestamp;
    updateSwarmStatsDisplay();
  }

  requestAnimationFrame(tick);
}

// Start visual engine
init3D();
window.addEventListener('resize', resizeCanvas);
requestAnimationFrame(tick);

logToConsole("AeroWSE Swarm Simulator Online.", "system");
