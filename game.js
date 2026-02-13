// ==================== FPS ARENA - Complete Edition ====================
// 3D Models, Animations, Advanced FPS Features

import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160/build/three.module.js';
import { GLTFLoader } from 'https://cdn.jsdelivr.net/npm/three@0.160/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'https://cdn.jsdelivr.net/npm/three@0.160/examples/jsm/loaders/DRACOLoader.js';
import { io } from 'https://cdn.socket.io/4.7.2/socket.io.esm.min.js';

// ==================== Constants ====================
const PLAYER_HEIGHT = 1.6;
const PLAYER_SPEED = 0.15;
const SPRINT_MULTIPLIER = 1.8;
const CROUCH_HEIGHT = 1.0;
const JUMP_FORCE = 0.3;
const GRAVITY = 0.015;
const MOUSE_SENSITIVITY = 0.002;

// ==================== Game State ====================
const GameState = {
  currentScreen: 'menu',
  gameMode: null,
  playerId: null,
  currentServer: null,
  serverList: [],
  kills: 0,
  deaths: 0,
  messageOffset: 0,
  isCrouching: false,
  isSprinting: false,
  isJumping: false,
  verticalVelocity: 0,
  onGround: true
};

// ==================== 3D Models ====================
const Models = {
  player: null,
  gun: null,
  map: null,
  loader: null,
  dracoLoader: null
};

// ==================== Socket.io Manager ====================
let socket = null;

function connectSocket() {
  socket = io(window.location.origin, {
    reconnection: true,
    reconnectionDelay: 1000,
    reconnectionAttempts: 5
  });
  
  setupSocketListeners();
}

function setupSocketListeners() {
  socket.on('connect', () => {
    console.log('✅ Connected:', socket.id);
  });
  
  socket.on('disconnect', () => {
    console.log('❌ Disconnected');
    showMessage('サーバーから切断されました');
  });
  
  socket.on('server-full', (data) => {
    showMessage(data.message);
  });
  
  socket.on('player-joined', (data) => {
    if (GameState.currentScreen === 'game') {
      addOtherPlayer(data.playerId, data.playerData);
      showMessage(`${data.playerData.name} が参加`);
    }
  });
  
  socket.on('player-left', (data) => {
    if (GameState.currentScreen === 'game') {
      removeOtherPlayer(data.playerId);
    }
  });
  
  socket.on('player-moved', (data) => {
    updateOtherPlayer(data.playerId, data.position, data.rotation);
  });
  
  socket.on('player-shot', (data) => {
    displayRemoteShot(data);
  });
  
  socket.on('took-damage', (data) => {
    takeDamage(data.damage);
    flashDamageIndicator();
  });
  
  socket.on('player-killed', (data) => {
    if (data.killerId === socket.id) {
      GameState.kills++;
      document.getElementById('kills').textContent = GameState.kills;
      addKillFeed('You', 'Enemy');
      playSound('kill');
    } else if (data.victimId === socket.id) {
      GameState.deaths++;
      document.getElementById('deaths').textContent = GameState.deaths;
      respawnPlayer();
    }
  });
  
  socket.on('enemy-killed', (data) => {
    if (data.killerId === socket.id) {
      GameState.kills++;
      document.getElementById('kills').textContent = GameState.kills;
      addKillFeed('You', 'AI Enemy');
      playSound('kill');
    }
  });
  
  socket.on('ai-update', (data) => {
    updateAIEnemies(data.enemies);
  });
  
  socket.on('ai-shot', (data) => {
    if (data.targetId === socket.id) {
      takeDamage(data.damage);
      flashDamageIndicator();
    }
  });
  
  socket.on('player-died', (data) => {
    if (data.playerId === socket.id) {
      respawnPlayer();
    }
  });
  
  socket.on('chat-message', (data) => {
    displayChatMessage(data);
  });
  
  socket.on('server-list', (data) => {
    updateServerList(data.servers);
  });
}

// ==================== UI Manager ====================
class UIManager {
  constructor() {
    this.initializeUI();
  }

  initializeUI() {
    this.setupMenuScreen();
    this.setupInfoScreen();
    this.setupLobbyScreen();
    this.setupGameUI();
  }

  setupMenuScreen() {
    const menuHTML = `
      <div id="menu-screen" class="screen active">
        <div class="top-bar">
          <button id="settings-btn" class="top-btn">⚙️ 設定</button>
          <button id="info-btn" class="top-btn">ℹ️ 情報</button>
        </div>
        
        <div class="menu-container">
          <h1 class="game-title">FPS ARENA</h1>
          <p class="game-subtitle">Elite Combat Experience</p>
          
          <div class="mode-selection">
            <h2>🎮 ゲームモード選択</h2>
            
            <div class="mode-category">
              <h3>🤖 AI BOT</h3>
              <button class="mode-btn" data-mode="ai-easy">
                <span class="mode-icon">🟢</span>
                <div>
                  <div class="mode-title">Easy</div>
                  <div class="mode-desc">初心者向け</div>
                </div>
              </button>
              <button class="mode-btn" data-mode="ai-medium">
                <span class="mode-icon">🟡</span>
                <div>
                  <div class="mode-title">Medium</div>
                  <div class="mode-desc">中級者向け</div>
                </div>
              </button>
              <button class="mode-btn" data-mode="ai-hard">
                <span class="mode-icon">🔴</span>
                <div>
                  <div class="mode-title">Hard</div>
                  <div class="mode-desc">上級者向け</div>
                </div>
              </button>
            </div>
            
            <div class="mode-category">
              <h3>👥 マルチプレイヤー</h3>
              <button class="mode-btn multiplayer" data-mode="multiplayer">
                <span class="mode-icon">🌐</span>
                <div>
                  <div class="mode-title">オンライン対戦</div>
                  <div class="mode-desc">最大16人</div>
                </div>
              </button>
            </div>
          </div>
        </div>
      </div>
    `;
    
    document.body.insertAdjacentHTML('beforeend', menuHTML);
    
    document.getElementById('info-btn').addEventListener('click', () => this.showInfo());
    document.getElementById('settings-btn').addEventListener('click', () => this.showSettings());
    
    document.querySelectorAll('.mode-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const mode = e.currentTarget.dataset.mode;
        this.selectGameMode(mode);
      });
    });
  }

  setupInfoScreen() {
    const infoHTML = `
      <div id="info-screen" class="screen">
        <div class="info-container">
          <h1>📖 ゲーム情報</h1>
          
          <div class="info-section">
            <h2>📋 ルール</h2>
            <ul>
              <li>敵を倒してキル数を稼ごう</li>
              <li>倒されるとリスポーンします</li>
              <li>武器は1, 2, 3キーで切り替え</li>
              <li>マルチプレイヤーは最大16人まで</li>
              <li>戦術的な立ち回りが勝利の鍵</li>
            </ul>
          </div>
          
          <div class="info-section">
            <h2>🎮 操作方法</h2>
            <div class="controls-grid">
              <div class="control-item">
                <strong>WASD</strong>
                <span>移動</span>
              </div>
              <div class="control-item">
                <strong>Shift</strong>
                <span>スプリント</span>
              </div>
              <div class="control-item">
                <strong>Ctrl</strong>
                <span>しゃがみ</span>
              </div>
              <div class="control-item">
                <strong>Space</strong>
                <span>ジャンプ</span>
              </div>
              <div class="control-item">
                <strong>マウス</strong>
                <span>視点移動</span>
              </div>
              <div class="control-item">
                <strong>左クリック</strong>
                <span>射撃</span>
              </div>
              <div class="control-item">
                <strong>右クリック</strong>
                <span>エイム</span>
              </div>
              <div class="control-item">
                <strong>R</strong>
                <span>リロード</span>
              </div>
              <div class="control-item">
                <strong>1/2/3</strong>
                <span>武器切替</span>
              </div>
              <div class="control-item">
                <strong>T</strong>
                <span>チャット</span>
              </div>
              <div class="control-item">
                <strong>Tab</strong>
                <span>スコア</span>
              </div>
              <div class="control-item">
                <strong>ESC</strong>
                <span>メニュー</span>
              </div>
            </div>
          </div>
          
          <div class="info-section">
            <h2>🔫 武器システム</h2>
            <div class="weapon-info">
              <div class="weapon-card">
                <h3>🔫 Rifle</h3>
                <p>弾薬: 30発</p>
                <p>ダメージ: 20</p>
                <p>連射速度: 高</p>
                <p>特徴: バランス型</p>
              </div>
              <div class="weapon-card">
                <h3>💥 Shotgun</h3>
                <p>弾薬: 8発</p>
                <p>ダメージ: 12×6</p>
                <p>連射速度: 低</p>
                <p>特徴: 近距離最強</p>
              </div>
              <div class="weapon-card">
                <h3>🎯 Sniper</h3>
                <p>弾薬: 5発</p>
                <p>ダメージ: 80</p>
                <p>連射速度: 最低</p>
                <p>特徴: 一撃必殺</p>
              </div>
            </div>
          </div>
          
          <button id="back-from-info" class="back-btn">⬅️ 戻る</button>
        </div>
      </div>
    `;
    
    document.body.insertAdjacentHTML('beforeend', infoHTML);
    
    document.getElementById('back-from-info').addEventListener('click', () => {
      this.showScreen('menu');
    });
  }

  setupLobbyScreen() {
    const lobbyHTML = `
      <div id="lobby-screen" class="screen">
        <div class="lobby-container">
          <h1 id="lobby-title">🎯 ロビー</h1>
          
          <div class="server-info">
            <div class="server-detail">
              <span>🖥️ サーバー:</span>
              <span id="server-name">-</span>
            </div>
            <div class="server-detail">
              <span>👥 プレイヤー:</span>
              <span id="player-count">0/16</span>
            </div>
            <div class="server-detail">
              <span>🎮 モード:</span>
              <span id="game-mode-display">-</span>
            </div>
          </div>
          
          <div id="server-list-container" class="server-list" style="display:none;">
            <h2>📡 利用可能なサーバー</h2>
            <div id="server-list"></div>
          </div>
          
          <div class="lobby-actions">
            <button id="start-game-btn" class="action-btn">▶️ ゲーム開始</button>
            <button id="back-from-lobby" class="back-btn">⬅️ 戻る</button>
          </div>
        </div>
      </div>
    `;
    
    document.body.insertAdjacentHTML('beforeend', lobbyHTML);
    
    document.getElementById('start-game-btn').addEventListener('click', () => {
      this.startGame();
    });
    
    document.getElementById('back-from-lobby').addEventListener('click', () => {
      if (socket && socket.connected) {
        socket.disconnect();
      }
      this.showScreen('menu');
    });
  }

  setupGameUI() {
    const gameHTML = `
      <div id="game-screen" class="screen">
        <div id="damage-indicator"></div>
        
        <div id="hud">
          <div class="hud-item">
            <span class="hud-label">🔫</span>
            <span id="weapon-name">Rifle</span>
          </div>
          <div class="hud-item">
            <span class="hud-label">📦</span>
            <span id="ammo">30/30</span>
          </div>
          <div class="hud-item">
            <span class="hud-label">❤️</span>
            <div id="health-bar">
              <div id="health-fill"></div>
            </div>
            <span id="health-value">100</span>
          </div>
          <div class="hud-item" id="status-indicators">
            <span id="sprint-indicator" style="display:none;">🏃 SPRINT</span>
            <span id="crouch-indicator" style="display:none;">⬇️ CROUCH</span>
          </div>
        </div>
        
        <div id="crosshair">
          <div class="crosshair-dot"></div>
          <div class="crosshair-line crosshair-top"></div>
          <div class="crosshair-line crosshair-bottom"></div>
          <div class="crosshair-line crosshair-left"></div>
          <div class="crosshair-line crosshair-right"></div>
        </div>
        
        <div id="scoreboard">
          <div class="score-item">
            <span>💀 キル:</span>
            <span id="kills">0</span>
          </div>
          <div class="score-item">
            <span>☠️ デス:</span>
            <span id="deaths">0</span>
          </div>
          <div class="score-item">
            <span>📊 K/D:</span>
            <span id="kd-ratio">0.00</span>
          </div>
        </div>
        
        <div id="minimap">
          <canvas id="minimap-canvas" width="150" height="150"></canvas>
        </div>
        
        <div id="kill-feed"></div>
        <div id="message-display"></div>
        
        <div id="chat-container" style="display:none;">
          <div id="chat-messages"></div>
          <input id="chat-input" type="text" placeholder="メッセージを入力..." maxlength="100" />
        </div>
        
        <div id="loading-screen">
          <div class="loading-spinner"></div>
          <div class="loading-text">ロード中...</div>
        </div>
      </div>
    `;
    
    document.body.insertAdjacentHTML('beforeend', gameHTML);
  }

  showScreen(screenName) {
    document.querySelectorAll('.screen').forEach(screen => {
      screen.classList.remove('active');
    });
    
    const targetScreen = document.getElementById(`${screenName}-screen`);
    if (targetScreen) {
      targetScreen.classList.add('active');
      GameState.currentScreen = screenName;
    }
  }

  showInfo() {
    this.showScreen('info');
  }

  showSettings() {
    alert('設定機能は開発中です\n\nマウス感度、サウンド設定などを追加予定');
  }

  selectGameMode(mode) {
    GameState.gameMode = mode;
    this.showScreen('lobby');
    
    if (mode === 'multiplayer') {
      document.getElementById('server-list-container').style.display = 'block';
      startServerListUpdate();
    } else {
      const difficulty = mode.split('-')[1];
      document.getElementById('game-mode-display').textContent = `AI - ${difficulty.toUpperCase()}`;
      document.getElementById('server-name').textContent = 'ローカルサーバー';
      document.getElementById('player-count').textContent = '1/1';
    }
  }

  startGame() {
    this.showScreen('game');
    
    if (GameState.gameMode === 'multiplayer') {
      document.getElementById('chat-container').style.display = 'block';
    }
    
    showLoadingScreen(true);
    joinGame();
  }
}

const uiManager = new UIManager();

// ==================== Model Loader ====================
function initModelLoaders() {
  Models.loader = new GLTFLoader();
  
  Models.dracoLoader = new DRACOLoader();
  Models.dracoLoader.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.6/');
  Models.loader.setDRACOLoader(Models.dracoLoader);
}

async function loadModels() {
  console.log('🎨 Loading 3D models...');
  
  try {
    // キャラクターモデル (Sketchfab)
    // const playerModel = await loadGLTFModel('https://sketchfab.com/models/780a299826d346908b5b93870e20ad1c/download');
    // Models.player = playerModel;
    
    // 銃モデル (Sketchfab)
    // const gunModel = await loadGLTFModel('https://sketchfab.com/models/bd37d31cbeb74cafa883f68509b04759/download');
    // Models.gun = gunModel;
    
    // マップモデル (Sketchfab)
    // const mapModel = await loadGLTFModel('https://sketchfab.com/models/d41a19f699ea421a9aa32b407cb7537b/download');
    // Models.map = mapModel;
    
    console.log('✅ Models loaded (fallback to procedural)');
    return true;
    
  } catch (error) {
    console.warn('⚠️ Model loading failed, using fallback:', error);
    return false;
  }
}

function loadGLTFModel(url) {
  return new Promise((resolve, reject) => {
    Models.loader.load(
      url,
      (gltf) => resolve(gltf),
      (progress) => {
        const percent = (progress.loaded / progress.total * 100).toFixed(0);
        updateLoadingProgress(percent);
      },
      (error) => reject(error)
    );
  });
}

// ==================== Server List Update ====================
let serverListInterval = null;

function startServerListUpdate() {
  if (serverListInterval) clearInterval(serverListInterval);
  
  serverListInterval = setInterval(() => {
    if (GameState.currentScreen === 'lobby' && socket && socket.connected) {
      socket.emit('request-server-list');
    }
  }, 1000);
}

function updateServerList(servers) {
  const serverListDiv = document.getElementById('server-list');
  if (!serverListDiv) return;
  
  serverListDiv.innerHTML = '';
  
  if (servers.length === 0) {
    serverListDiv.innerHTML = '<p class="no-servers">利用可能なサーバーがありません</p>';
    return;
  }
  
  servers.forEach(server => {
    const serverEl = document.createElement('div');
    serverEl.className = 'server-item';
    
    const playerPercent = (server.players / server.maxPlayers * 100);
    const statusClass = playerPercent >= 100 ? 'full' : playerPercent >= 75 ? 'busy' : 'available';
    
    serverEl.innerHTML = `
      <div class="server-info-left">
        <span class="server-status ${statusClass}">●</span>
        <span class="server-name">${server.name}</span>
      </div>
      <span class="server-players">${server.players}/${server.maxPlayers}</span>
      <button class="server-join-btn" data-server-id="${server.id}" ${playerPercent >= 100 ? 'disabled' : ''}>
        ${playerPercent >= 100 ? '満員' : '参加'}
      </button>
    `;
    
    const joinBtn = serverEl.querySelector('.server-join-btn');
    if (playerPercent < 100) {
      joinBtn.addEventListener('click', () => {
        joinSpecificServer(server.id);
      });
    }
    
    serverListDiv.appendChild(serverEl);
  });
}

function joinSpecificServer(serverId) {
  socket.emit('switch-server', { serverId }, (response) => {
    if (response.success) {
      showMessage('✅ サーバーに参加しました');
    } else {
      showMessage('❌ 参加できませんでした: ' + response.error);
    }
  });
}

// ==================== Game Engine ====================
let scene, camera, renderer;
let gun, gunModel;
let playerHealth = 100;
let shooting = false;
let aiming = false;
let keys = {};
let otherPlayers = new Map();
let aiEnemies = new Map();
let lastMoveTime = 0;
let clock = new THREE.Clock();
let mixer = null;

// Particle systems
let muzzleFlash = null;
let bulletHoles = [];

function joinGame() {
  if (!socket) {
    connectSocket();
  }
  
  socket.emit('join-game', {
    gameMode: GameState.gameMode,
    playerName: `Player${Math.floor(Math.random() * 1000)}`
  }, (response) => {
    if (response.success) {
      GameState.playerId = response.playerId;
      GameState.currentServer = response.serverId;
      
      document.getElementById('server-name').textContent = response.serverName;
      
      initGame(response.serverState);
    } else {
      alert('ゲームに参加できませんでした');
      uiManager.showScreen('menu');
    }
  });
}

async function initGame(serverState) {
  console.log('🎮 Initializing game...');
  
  // Initialize model loaders
  initModelLoaders();
  
  // Load 3D models (with fallback)
  await loadModels();
  
  // Scene setup
  scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x87ceeb, 50, 300);
  scene.background = new THREE.Color(0x87ceeb);
  
  // Camera
  camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
  camera.position.set(0, PLAYER_HEIGHT, 0);
  
  // Renderer
  renderer = new THREE.WebGLRenderer({ 
    antialias: true,
    powerPreference: 'high-performance'
  });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  
  document.getElementById('game-screen').appendChild(renderer.domElement);
  
  // Lighting
  setupLighting();
  
  // Map/Environment
  if (Models.map) {
    loadMapModel();
  } else {
    generateProceduralMap();
  }
  
  // Gun
  gun = new Gun();
  if (Models.gun) {
    loadGunModel();
  } else {
    createFallbackGun();
  }
  
  // AI Enemies
  if (serverState.aiEnemies && serverState.aiEnemies.length > 0) {
    serverState.aiEnemies.forEach(enemy => {
      addAIEnemy(enemy);
    });
  }
  
  // Other players
  if (serverState.players) {
    serverState.players.forEach(player => {
      if (player.id !== GameState.playerId) {
        addOtherPlayer(player.id, player);
      }
    });
  }
  
  // Controls
  setupControls();
  
  // Start animation loop
  animate();
  
  showLoadingScreen(false);
  console.log('✅ Game initialized');
}

function setupLighting() {
  // Hemisphere light (sky + ground)
  const hemiLight = new THREE.HemisphereLight(0xffffff, 0x444444, 0.6);
  hemiLight.position.set(0, 50, 0);
  scene.add(hemiLight);
  
  // Directional light (sun)
  const dirLight = new THREE.DirectionalLight(0xffffff, 1.0);
  dirLight.position.set(50, 100, 50);
  dirLight.castShadow = true;
  dirLight.shadow.camera.top = 100;
  dirLight.shadow.camera.bottom = -100;
  dirLight.shadow.camera.left = -100;
  dirLight.shadow.camera.right = 100;
  dirLight.shadow.camera.near = 0.1;
  dirLight.shadow.camera.far = 500;
  dirLight.shadow.mapSize.width = 2048;
  dirLight.shadow.mapSize.height = 2048;
  dirLight.shadow.bias = -0.0001;
  scene.add(dirLight);
  
  // Ambient light
  const ambientLight = new THREE.AmbientLight(0x404040, 0.5);
  scene.add(ambientLight);
}

function loadMapModel() {
  const mapScene = Models.map.scene;
  mapScene.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
  scene.add(mapScene);
}

function generateProceduralMap() {
  // Ground
  const groundGeometry = new THREE.PlaneGeometry(300, 300);
  const groundMaterial = new THREE.MeshStandardMaterial({ 
    color: 0x3a6b35,
    roughness: 0.8,
    metalness: 0.2
  });
  const ground = new THREE.Mesh(groundGeometry, groundMaterial);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
  
  // Grid helper (optional)
  const gridHelper = new THREE.GridHelper(300, 30, 0x000000, 0x000000);
  gridHelper.material.opacity = 0.1;
  gridHelper.material.transparent = true;
  scene.add(gridHelper);
  
  // Buildings and cover
  const buildingMaterial = new THREE.MeshStandardMaterial({ 
    color: 0x8b8b8b,
    roughness: 0.7,
    metalness: 0.3
  });
  
  for (let i = 0; i < 30; i++) {
    const width = Math.random() * 10 + 5;
    const height = Math.random() * 20 + 10;
    const depth = Math.random() * 10 + 5;
    
    const building = new THREE.Mesh(
      new THREE.BoxGeometry(width, height, depth),
      buildingMaterial
    );
    
    building.position.set(
      Math.random() * 260 - 130,
      height / 2,
      Math.random() * 260 - 130
    );
    
    building.castShadow = true;
    building.receiveShadow = true;
    scene.add(building);
  }
  
  // Walls (cover)
  const wallMaterial = new THREE.MeshStandardMaterial({ 
    color: 0x654321,
    roughness: 0.9
  });
  
  for (let i = 0; i < 20; i++) {
    const wall = new THREE.Mesh(
      new THREE.BoxGeometry(5, 3, 0.5),
      wallMaterial
    );
    
    wall.position.set(
      Math.random() * 200 - 100,
      1.5,
      Math.random() * 200 - 100
    );
    
    wall.rotation.y = Math.random() * Math.PI;
    wall.castShadow = true;
    wall.receiveShadow = true;
    scene.add(wall);
  }
  
  // Boundary walls
  const boundaryMaterial = new THREE.MeshStandardMaterial({ 
    color: 0x2c2c2c,
    roughness: 0.5
  });
  
  const boundaries = [
    { x: 0, z: -150, w: 300, h: 15, d: 2 },
    { x: 0, z: 150, w: 300, h: 15, d: 2 },
    { x: -150, z: 0, w: 2, h: 15, d: 300 },
    { x: 150, z: 0, w: 2, h: 15, d: 300 }
  ];
  
  boundaries.forEach(b => {
    const wall = new THREE.Mesh(
      new THREE.BoxGeometry(b.w, b.h, b.d),
      boundaryMaterial
    );
    wall.position.set(b.x, 7.5, b.z);
    wall.castShadow = true;
    wall.receiveShadow = true;
    scene.add(wall);
  });
  
  // Sky
  const skyGeometry = new THREE.SphereGeometry(400, 32, 32);
  const skyMaterial = new THREE.MeshBasicMaterial({ 
    color: 0x87ceeb,
    side: THREE.BackSide,
    fog: false
  });
  const sky = new THREE.Mesh(skyGeometry, skyMaterial);
  scene.add(sky);
}

function loadGunModel() {
  gunModel = Models.gun.scene.clone();
  gunModel.scale.set(0.5, 0.5, 0.5);
  gunModel.position.set(0.3, -0.2, -0.5);
  camera.add(gunModel);
  scene.add(camera);
  
  // Animations
  if (Models.gun.animations.length > 0) {
    mixer = new THREE.AnimationMixer(gunModel);
  }
}

function createFallbackGun() {
  const gunGroup = new THREE.Group();
  
  // Barrel
  const barrelGeometry = new THREE.CylinderGeometry(0.02, 0.02, 0.4, 8);
  const gunMaterial = new THREE.MeshStandardMaterial({ 
    color: 0x1a1a1a,
    metalness: 0.8,
    roughness: 0.2
  });
  const barrel = new THREE.Mesh(barrelGeometry, gunMaterial);
  barrel.rotation.z = Math.PI / 2;
  barrel.position.set(0.2, 0, 0);
  gunGroup.add(barrel);
  
  // Body
  const bodyGeometry = new THREE.BoxGeometry(0.15, 0.1, 0.3);
  const body = new THREE.Mesh(bodyGeometry, gunMaterial);
  body.position.set(0, -0.05, 0);
  gunGroup.add(body);
  
  // Sight
  const sightGeometry = new THREE.BoxGeometry(0.02, 0.05, 0.02);
  const sight = new THREE.Mesh(sightGeometry, gunMaterial);
  sight.position.set(0.1, 0.05, 0);
  gunGroup.add(sight);
  
  gunGroup.position.set(0.3, -0.2, -0.5);
  gunGroup.scale.set(1, 1, 1);
  
  camera.add(gunGroup);
  scene.add(camera);
  gunModel = gunGroup;
}

// ==================== Gun Class ====================
class Gun {
  constructor() {
    this.weapons = {
      rifle: { 
        rate: 90, 
        mag: 30, 
        dmg: 20, 
        spread: 0.02, 
        recoil: 0.05,
        name: 'Assault Rifle' 
      },
      shotgun: { 
        rate: 600, 
        mag: 8, 
        dmg: 12, 
        spread: 0.15, 
        bullets: 6,
        recoil: 0.15,
        name: 'Shotgun' 
      },
      sniper: { 
        rate: 1200, 
        mag: 5, 
        dmg: 80, 
        spread: 0, 
        recoil: 0.3,
        name: 'Sniper Rifle' 
      }
    };
    
    this.currentWeapon = 'rifle';
    this.ammo = 30;
    this.lastShot = 0;
    this.reloading = false;
    this.recoilAmount = 0;
    
    this.updateUI();
  }
  
  shoot() {
    const weapon = this.weapons[this.currentWeapon];
    
    if (Date.now() - this.lastShot < weapon.rate || this.reloading) return;
    if (this.ammo <= 0) return this.reload();
    
    this.lastShot = Date.now();
    this.ammo--;
    this.updateUI();
    
    // Recoil
    this.applyRecoil(weapon.recoil);
    
    // Muzzle flash
    createMuzzleFlash();
    
    // Sound
    playSound('shoot_' + this.currentWeapon);
    
    // Shoot bullets
    const bulletCount = weapon.bullets || 1;
    for (let i = 0; i < bulletCount; i++) {
      this.spawnBullet(weapon);
    }
    
    // Gun animation
    if (gunModel) {
      this.animateGunShoot();
    }
    
    // Network sync
    if (socket && socket.connected) {
      socket.emit('player-shoot', {
        position: camera.position.toArray(),
        direction: camera.getWorldDirection(new THREE.Vector3()).toArray(),
        weapon: this.currentWeapon
      });
    }
  }
  
  applyRecoil(amount) {
    this.recoilAmount = amount;
    
    // Camera kick
    camera.rotation.x -= amount * (Math.random() * 0.5 + 0.5);
    camera.rotation.y += (Math.random() - 0.5) * amount * 0.5;
  }
  
  animateGunShoot() {
    if (!gunModel) return;
    
    const originalPos = gunModel.position.clone();
    
    // Recoil animation
    gunModel.position.z += 0.1;
    gunModel.rotation.x += 0.1;
    
    // Return to original position
    setTimeout(() => {
      if (gunModel) {
        gunModel.position.copy(originalPos);
        gunModel.rotation.x = 0;
      }
    }, 100);
  }
  
  spawnBullet(weapon) {
    const bullet = new THREE.Mesh(
      new THREE.SphereGeometry(0.05),
      new THREE.MeshBasicMaterial({ color: 0xffff00 })
    );
    
    const direction = new THREE.Vector3();
    camera.getWorldDirection(direction);
    
    // Apply spread
    const spread = aiming ? weapon.spread * 0.3 : weapon.spread;
    direction.x += (Math.random() - 0.5) * spread;
    direction.y += (Math.random() - 0.5) * spread;
    direction.z += (Math.random() - 0.5) * spread;
    direction.normalize();
    
    bullet.position.copy(camera.position).add(direction.multiplyScalar(0.5));
    scene.add(bullet);
    
    // Tracer effect
    const tracerGeometry = new THREE.BufferGeometry().setFromPoints([
      bullet.position.clone(),
      bullet.position.clone().add(direction.multiplyScalar(2))
    ]);
    const tracerMaterial = new THREE.LineBasicMaterial({ 
      color: 0xffff00,
      transparent: true,
      opacity: 0.8
    });
    const tracer = new THREE.Line(tracerGeometry, tracerMaterial);
    scene.add(tracer);
    setTimeout(() => scene.remove(tracer), 50);
    
    const velocity = direction.multiplyScalar(4);
    const gravity = -0.02;
    let distance = 0;
    
    const updateBullet = () => {
      velocity.y += gravity;
      bullet.position.add(velocity);
      distance += velocity.length();
      
      let hit = false;
      
      // Check AI enemies
      aiEnemies.forEach((enemy, id) => {
        if (bullet.position.distanceTo(enemy.mesh.position) < 1.5) {
          if (socket && socket.connected) {
            socket.emit('player-hit', {
              targetId: id,
              damage: weapon.dmg,
              isAI: true
            });
          }
          createBulletImpact(bullet.position);
          hit = true;
        }
      });
      
      // Check other players
      otherPlayers.forEach((player, id) => {
        if (bullet.position.distanceTo(player.mesh.position) < 1.5) {
          if (socket && socket.connected) {
            socket.emit('player-hit', {
              targetId: id,
              damage: weapon.dmg,
              isAI: false
            });
          }
          createBulletImpact(bullet.position);
          hit = true;
        }
      });
      
      if (hit || distance > 500 || bullet.position.y < 0) {
        scene.remove(bullet);
        return;
      }
      
      requestAnimationFrame(updateBullet);
    };
    
    updateBullet();
  }
  
  reload() {
    if (this.reloading) return;
    
    this.reloading = true;
    playSound('reload');
    
    const ammoDisplay = document.getElementById('ammo');
    ammoDisplay.textContent = 'リロード中...';
    ammoDisplay.classList.add('reloading');
    
    setTimeout(() => {
      this.ammo = this.weapons[this.currentWeapon].mag;
      this.reloading = false;
      this.updateUI();
      ammoDisplay.classList.remove('reloading');
    }, 1500);
  }
  
  switchWeapon(weaponName) {
    if (this.weapons[weaponName] && !this.reloading) {
      this.currentWeapon = weaponName;
      this.ammo = this.weapons[weaponName].mag;
      this.updateUI();
      
      playSound('weapon_switch');
      
      if (socket && socket.connected) {
        socket.emit('weapon-change', { weapon: weaponName });
      }
    }
  }
  
  updateUI() {
    const weapon = this.weapons[this.currentWeapon];
    document.getElementById('weapon-name').textContent = weapon.name;
    document.getElementById('ammo').textContent = `${this.ammo}/${weapon.mag}`;
  }
}

// ==================== Effects ====================
function createMuzzleFlash() {
  if (!camera) return;
  
  const flashLight = new THREE.PointLight(0xffaa00, 2, 10);
  const flashPos = new THREE.Vector3();
  camera.getWorldDirection(flashPos);
  flashPos.multiplyScalar(0.5);
  flashPos.add(camera.position);
  flashLight.position.copy(flashPos);
  
  scene.add(flashLight);
  
  setTimeout(() => scene.remove(flashLight), 50);
}

function createBulletImpact(position) {
  // Spark particles
  const particleGeometry = new THREE.BufferGeometry();
  const particleCount = 10;
  const positions = new Float32Array(particleCount * 3);
  
  for (let i = 0; i < particleCount * 3; i += 3) {
    positions[i] = position.x + (Math.random() - 0.5) * 0.2;
    positions[i + 1] = position.y + (Math.random() - 0.5) * 0.2;
    positions[i + 2] = position.z + (Math.random() - 0.5) * 0.2;
  }
  
  particleGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  
  const particleMaterial = new THREE.PointsMaterial({
    color: 0xffaa00,
    size: 0.1,
    transparent: true,
    opacity: 1
  });
  
  const particles = new THREE.Points(particleGeometry, particleMaterial);
  scene.add(particles);
  
  // Animate and remove
  let opacity = 1;
  const animateParticles = () => {
    opacity -= 0.05;
    particleMaterial.opacity = opacity;
    
    if (opacity <= 0) {
      scene.remove(particles);
    } else {
      requestAnimationFrame(animateParticles);
    }
  };
  
  animateParticles();
}

function flashDamageIndicator() {
  const indicator = document.getElementById('damage-indicator');
  indicator.classList.add('show');
  
  setTimeout(() => {
    indicator.classList.remove('show');
  }, 200);
}

// ==================== Player Management ====================
function addOtherPlayer(playerId, playerData) {
  if (otherPlayers.has(playerId)) return;
  
  let playerMesh;
  
  if (Models.player) {
    playerMesh = Models.player.scene.clone();
    playerMesh.scale.set(1, 1, 1);
  } else {
    // Fallback player model
    const playerGeometry = new THREE.CapsuleGeometry(0.4, 1.2, 4, 8);
    const playerMaterial = new THREE.MeshStandardMaterial({ 
      color: 0x0066ff,
      roughness: 0.7,
      metalness: 0.3
    });
    playerMesh = new THREE.Mesh(playerGeometry, playerMaterial);
  }
  
  if (playerData.position) {
    playerMesh.position.fromArray(playerData.position);
  }
  
  playerMesh.castShadow = true;
  scene.add(playerMesh);
  
  // Nametag
  const nameTag = createNameTag(playerData.name || 'Player');
  nameTag.position.y = 2.5;
  playerMesh.add(nameTag);
  
  otherPlayers.set(playerId, {
    mesh: playerMesh,
    name: playerData.name,
    nameTag: nameTag
  });
}

function createNameTag(name) {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  canvas.width = 256;
  canvas.height = 64;
  
  context.fillStyle = 'rgba(0, 0, 0, 0.7)';
  context.fillRect(0, 0, canvas.width, canvas.height);
  
  context.font = 'Bold 24px Arial';
  context.fillStyle = 'white';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(name, canvas.width / 2, canvas.height / 2);
  
  const texture = new THREE.CanvasTexture(canvas);
  const spriteMaterial = new THREE.SpriteMaterial({ map: texture });
  const sprite = new THREE.Sprite(spriteMaterial);
  sprite.scale.set(2, 0.5, 1);
  
  return sprite;
}

function removeOtherPlayer(playerId) {
  const player = otherPlayers.get(playerId);
  if (player) {
    scene.remove(player.mesh);
    otherPlayers.delete(playerId);
  }
}

function updateOtherPlayer(playerId, position, rotation) {
  const player = otherPlayers.get(playerId);
  if (player && position) {
    player.mesh.position.fromArray(position);
    if (rotation) {
      player.mesh.rotation.fromArray(rotation);
    }
  }
}

function addAIEnemy(enemyData) {
  if (aiEnemies.has(enemyData.id)) return;
  
  // Enemy model
  const enemyGeometry = new THREE.CapsuleGeometry(0.4, 1.2, 4, 8);
  const enemyMaterial = new THREE.MeshStandardMaterial({ 
    color: 0xff0000,
    roughness: 0.7,
    metalness: 0.3
  });
  const enemyMesh = new THREE.Mesh(enemyGeometry, enemyMaterial);
  
  enemyMesh.position.fromArray(enemyData.position);
  enemyMesh.castShadow = true;
  scene.add(enemyMesh);
  
  aiEnemies.set(enemyData.id, {
    mesh: enemyMesh,
    hp: enemyData.hp,
    maxHp: enemyData.maxHp
  });
}

function updateAIEnemies(enemies) {
  enemies.forEach(enemyData => {
    let enemy = aiEnemies.get(enemyData.id);
    
    if (!enemy) {
      addAIEnemy(enemyData);
      enemy = aiEnemies.get(enemyData.id);
    }
    
    if (enemy && enemyData.position) {
      enemy.mesh.position.fromArray(enemyData.position);
      if (enemyData.rotation) {
        enemy.mesh.rotation.fromArray(enemyData.rotation);
      }
      enemy.hp = enemyData.hp;
      
      enemy.mesh.visible = enemyData.hp > 0;
    }
  });
}

function displayRemoteShot(data) {
  const flashPos = new THREE.Vector3().fromArray(data.position);
  const flashLight = new THREE.PointLight(0xff0000, 1.5, 5);
  flashLight.position.copy(flashPos);
  scene.add(flashLight);
  
  setTimeout(() => scene.remove(flashLight), 50);
  
  playSound('remote_shot');
}

function takeDamage(damage) {
  playerHealth -= damage;
  playerHealth = Math.max(0, playerHealth);
  
  document.getElementById('health-value').textContent = playerHealth;
  document.getElementById('health-fill').style.width = playerHealth + '%';
  
  // Health bar color
  const healthFill = document.getElementById('health-fill');
  if (playerHealth < 30) {
    healthFill.style.background = 'linear-gradient(90deg, #ff0000, #cc0000)';
  } else if (playerHealth < 60) {
    healthFill.style.background = 'linear-gradient(90deg, #ffaa00, #ff8800)';
  } else {
    healthFill.style.background = 'linear-gradient(90deg, #00ff00, #00cc00)';
  }
  
  if (playerHealth <= 0) {
    respawnPlayer();
  }
}

function respawnPlayer() {
  playerHealth = 100;
  GameState.deaths++;
  GameState.verticalVelocity = 0;
  
  document.getElementById('health-value').textContent = playerHealth;
  document.getElementById('health-fill').style.width = '100%';
  document.getElementById('health-fill').style.background = 'linear-gradient(90deg, #00ff00, #00cc00)';
  document.getElementById('deaths').textContent = GameState.deaths;
  
  updateKDRatio();
  
  camera.position.set(0, PLAYER_HEIGHT, 0);
  
  showMessage('💀 撃破された！');
  playSound('death');
}

function updateKDRatio() {
  const ratio = GameState.deaths > 0 ? (GameState.kills / GameState.deaths).toFixed(2) : GameState.kills.toFixed(2);
  document.getElementById('kd-ratio').textContent = ratio;
}

function addKillFeed(killer, victim) {
  const feed = document.getElementById('kill-feed');
  const message = document.createElement('div');
  message.className = 'kill-message';
  message.innerHTML = `<span class="killer">${killer}</span> 💀 <span class="victim">${victim}</span>`;
  feed.appendChild(message);
  
  setTimeout(() => message.remove(), 4000);
}

function showMessage(text) {
  let msgDiv = document.getElementById('message-display');
  if (!msgDiv) {
    msgDiv = document.createElement('div');
    msgDiv.id = 'message-display';
    document.getElementById('game-screen').appendChild(msgDiv);
  }
  
  const msg = document.createElement('div');
  msg.className = 'game-message';
  msg.textContent = text;
  msgDiv.appendChild(msg);
  
  setTimeout(() => msg.remove(), 3000);
}

// ==================== Controls ====================
function setupControls() {
  renderer.domElement.addEventListener('click', () => {
    renderer.domElement.requestPointerLock();
  });
  
  let yaw = 0, pitch = 0;
  
  document.addEventListener('mousemove', (e) => {
    if (document.pointerLockElement === renderer.domElement) {
      yaw -= e.movementX * MOUSE_SENSITIVITY;
      pitch -= e.movementY * MOUSE_SENSITIVITY;
      pitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, pitch));
      
      camera.rotation.set(pitch, yaw, 0, 'YXZ');
    }
  });
  
  document.addEventListener('keydown', (e) => {
    keys[e.key.toLowerCase()] = true;
    
    // Weapon controls
    if (e.key === 'r' || e.key === 'R') gun.reload();
    if (e.key === '1') gun.switchWeapon('rifle');
    if (e.key === '2') gun.switchWeapon('shotgun');
    if (e.key === '3') gun.switchWeapon('sniper');
    
    // Movement modifiers
    if (e.key === 'Shift') {
      GameState.isSprinting = true;
      document.getElementById('sprint-indicator').style.display = 'block';
    }
    
    if (e.key === 'Control') {
      GameState.isCrouching = true;
      camera.position.y = CROUCH_HEIGHT;
      document.getElementById('crouch-indicator').style.display = 'block';
    }
    
    if (e.key === ' ' && GameState.onGround) {
      GameState.verticalVelocity = JUMP_FORCE;
      GameState.isJumping = true;
      GameState.onGround = false;
    }
    
    // Chat
    if (e.key === 't' || e.key === 'T') {
      if (GameState.gameMode === 'multiplayer') {
        e.preventDefault();
        toggleChat();
      }
    }
    
    // Menu
    if (e.key === 'Escape') {
      if (chatOpen) {
        toggleChat();
      } else {
        exitGame();
      }
    }
  });
  
  document.addEventListener('keyup', (e) => {
    keys[e.key.toLowerCase()] = false;
    
    if (e.key === 'Shift') {
      GameState.isSprinting = false;
      document.getElementById('sprint-indicator').style.display = 'none';
    }
    
    if (e.key === 'Control') {
      GameState.isCrouching = false;
      camera.position.y = PLAYER_HEIGHT;
      document.getElementById('crouch-indicator').style.display = 'none';
    }
  });
  
  document.addEventListener('mousedown', (e) => {
    if (e.button === 0 && document.pointerLockElement === renderer.domElement) {
      shooting = true;
    }
    if (e.button === 2) {
      aiming = true;
    }
  });
  
  document.addEventListener('mouseup', (e) => {
    if (e.button === 0) shooting = false;
    if (e.button === 2) aiming = false;
  });
  
  document.addEventListener('contextmenu', (e) => e.preventDefault());
}

function exitGame() {
  if (confirm('ゲームを終了しますか？')) {
    if (socket) socket.disconnect();
    uiManager.showScreen('menu');
    
    if (renderer && renderer.domElement.parentNode) {
      renderer.domElement.parentNode.removeChild(renderer.domElement);
    }
    
    // Cleanup
    if (scene) {
      scene.traverse((object) => {
        if (object.geometry) object.geometry.dispose();
        if (object.material) {
          if (Array.isArray(object.material)) {
            object.material.forEach(mat => mat.dispose());
          } else {
            object.material.dispose();
          }
        }
      });
    }
    
    GameState.kills = 0;
    GameState.deaths = 0;
  }
}

function movePlayer() {
  const speed = GameState.isSprinting ? PLAYER_SPEED * SPRINT_MULTIPLIER : PLAYER_SPEED;
  const direction = new THREE.Vector3();
  camera.getWorldDirection(direction);
  direction.y = 0;
  direction.normalize();
  
  const right = new THREE.Vector3().crossVectors(direction, new THREE.Vector3(0, 1, 0));
  
  let moved = false;
  const oldPos = camera.position.clone();
  
  if (keys['w']) {
    camera.position.add(direction.clone().multiplyScalar(speed));
    moved = true;
  }
  if (keys['s']) {
    camera.position.add(direction.clone().multiplyScalar(-speed));
    moved = true;
  }
  if (keys['a']) {
    camera.position.add(right.clone().multiplyScalar(speed));
    moved = true;
  }
  if (keys['d']) {
    camera.position.add(right.clone().multiplyScalar(-speed));
    moved = true;
  }
  
  // Gravity
  if (!GameState.onGround) {
    GameState.verticalVelocity -= GRAVITY;
    camera.position.y += GameState.verticalVelocity;
    
    // Ground check
    const targetHeight = GameState.isCrouching ? CROUCH_HEIGHT : PLAYER_HEIGHT;
    if (camera.position.y <= targetHeight) {
      camera.position.y = targetHeight;
      GameState.verticalVelocity = 0;
      GameState.onGround = true;
      GameState.isJumping = false;
    }
  }
  
  // Boundaries
  camera.position.x = Math.max(-145, Math.min(145, camera.position.x));
  camera.position.z = Math.max(-145, Math.min(145, camera.position.z));
  
  // Network sync
  if (moved && socket && socket.connected) {
    const now = Date.now();
    if (now - lastMoveTime > 50) {
      socket.emit('player-move', {
        position: camera.position.toArray(),
        rotation: [camera.rotation.x, camera.rotation.y, camera.rotation.z]
      });
      lastMoveTime = now;
    }
  }
  
  // Update minimap
  updateMinimap();
}

// ==================== Minimap ====================
function updateMinimap() {
  const canvas = document.getElementById('minimap-canvas');
  if (!canvas) return;
  
  const ctx = canvas.getContext('2d');
  const size = 150;
  const scale = 0.5;
  
  ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
  ctx.fillRect(0, 0, size, size);
  
  // Grid
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 5; i++) {
    const pos = (size / 5) * i;
    ctx.beginPath();
    ctx.moveTo(pos, 0);
    ctx.lineTo(pos, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, pos);
    ctx.lineTo(size, pos);
    ctx.stroke();
  }
  
  // Center (player)
  const centerX = size / 2;
  const centerY = size / 2;
  
  // Player
  ctx.fillStyle = '#00ff00';
  ctx.beginPath();
  ctx.arc(centerX, centerY, 3, 0, Math.PI * 2);
  ctx.fill();
  
  // Player direction
  ctx.strokeStyle = '#00ff00';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(centerX, centerY);
  const angle = camera.rotation.y;
  ctx.lineTo(
    centerX + Math.sin(angle) * 10,
    centerY + Math.cos(angle) * 10
  );
  ctx.stroke();
  
  // Other players
  otherPlayers.forEach((player) => {
    const dx = (player.mesh.position.x - camera.position.x) * scale;
    const dz = (player.mesh.position.z - camera.position.z) * scale;
    
    const x = centerX + dx;
    const y = centerY + dz;
    
    if (x >= 0 && x <= size && y >= 0 && y <= size) {
      ctx.fillStyle = '#0066ff';
      ctx.beginPath();
      ctx.arc(x, y, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  
  // AI Enemies
  aiEnemies.forEach((enemy) => {
    if (!enemy.mesh.visible) return;
    
    const dx = (enemy.mesh.position.x - camera.position.x) * scale;
    const dz = (enemy.mesh.position.z - camera.position.z) * scale;
    
    const x = centerX + dx;
    const y = centerY + dz;
    
    if (x >= 0 && x <= size && y >= 0 && y <= size) {
      ctx.fillStyle = '#ff0000';
      ctx.beginPath();
      ctx.arc(x, y, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

// ==================== Chat System ====================
let chatOpen = false;

function toggleChat() {
  chatOpen = !chatOpen;
  const chatInput = document.getElementById('chat-input');
  
  if (chatOpen) {
    chatInput.style.display = 'block';
    chatInput.focus();
    document.exitPointerLock();
  } else {
    chatInput.style.display = 'none';
    chatInput.value = '';
  }
}

setTimeout(() => {
  const chatInput = document.getElementById('chat-input');
  if (chatInput) {
    chatInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const message = chatInput.value.trim();
        if (message && socket && socket.connected) {
          GameState.messageOffset++;
          socket.emit('chat-message', {
            message: message,
            clientOffset: `${socket.id}_${GameState.messageOffset}`
          }, (response) => {
            if (response && !response.success) {
              console.log('Message failed:', response.error);
            }
          });
          chatInput.value = '';
        }
        toggleChat();
      } else if (e.key === 'Escape') {
        toggleChat();
      }
    });
  }
}, 1000);

function displayChatMessage(data) {
  const messagesDiv = document.getElementById('chat-messages');
  const messageEl = document.createElement('div');
  messageEl.className = 'chat-message';
  messageEl.innerHTML = `<strong>${data.playerName}:</strong> ${data.message}`;
  messagesDiv.appendChild(messageEl);
  
  messagesDiv.scrollTop = messagesDiv.scrollHeight;
  
  setTimeout(() => messageEl.remove(), 5000);
}

// ==================== Sound System ====================
const sounds = {
  shoot_rifle: null,
  shoot_shotgun: null,
  shoot_sniper: null,
  reload: null,
  weapon_switch: null,
  kill: null,
  death: null,
  remote_shot: null
};

function playSound(soundName) {
  // Placeholder - implement actual audio
  console.log('🔊', soundName);
}

// ==================== Loading Screen ====================
function showLoadingScreen(show) {
  const loadingScreen = document.getElementById('loading-screen');
  if (loadingScreen) {
    loadingScreen.style.display = show ? 'flex' : 'none';
  }
}

function updateLoadingProgress(percent) {
  const loadingText = document.querySelector('.loading-text');
  if (loadingText) {
    loadingText.textContent = `ロード中... ${percent}%`;
  }
}

// ==================== Animation Loop ====================
function animate() {
  requestAnimationFrame(animate);
  
  if (GameState.currentScreen !== 'game' || !renderer || !scene || !camera) return;
  
  const delta = clock.getDelta();
  
  // Gun animations
  if (mixer) {
    mixer.update(delta);
  }
  
  // Recoil recovery
  if (gun && gun.recoilAmount > 0) {
    gun.recoilAmount *= 0.9;
    if (gun.recoilAmount < 0.001) gun.recoilAmount = 0;
  }
  
  // Shooting
  if (shooting && !chatOpen) {
    gun.shoot();
  }
  
  // Movement
  if (!chatOpen) {
    movePlayer();
  }
  
  // Render
  renderer.render(scene, camera);
}

// ==================== Window Resize ====================
window.addEventListener('resize', () => {
  if (camera && renderer) {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  }
});

// ==================== Initialize ====================
connectSocket();
console.log('🎮 FPS ARENA - Client Initialized');
