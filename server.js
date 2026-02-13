// ==================== FPS Game Server - Socket.io + SQLite ====================

import express from 'express';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import sqlite3 from 'sqlite3';
import { open } from 'sqlite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const app = express();
const server = createServer(app);
const io = new Server(server, {
  connectionStateRecovery: {},
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

const PORT = process.env.PORT || 8080;

// 静的ファイルの配信
app.use(express.static(__dirname));

// ==================== Database Setup ====================
let db;

async function initDatabase() {
  db = await open({
    filename: 'game.db',
    driver: sqlite3.Database
  });

  // ゲームイベントテーブル
  await db.exec(`
    CREATE TABLE IF NOT EXISTS game_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      server_id TEXT,
      event_type TEXT,
      player_id TEXT,
      data TEXT,
      timestamp INTEGER,
      client_offset TEXT UNIQUE
    );
  `);

  // プレイヤー統計テーブル
  await db.exec(`
    CREATE TABLE IF NOT EXISTS player_stats (
      player_id TEXT PRIMARY KEY,
      total_kills INTEGER DEFAULT 0,
      total_deaths INTEGER DEFAULT 0,
      games_played INTEGER DEFAULT 0,
      last_seen INTEGER
    );
  `);

  console.log('✅ Database initialized');
}

// ==================== Game Server State ====================
const GameServers = new Map();
const Players = new Map();

const MAX_PLAYERS_PER_SERVER = 16;
const UPDATE_RATE = 50; // 20 updates per second

class GameServer {
  constructor(id, gameMode) {
    this.id = id;
    this.gameMode = gameMode;
    this.players = new Map();
    this.createdAt = Date.now();
    this.maxPlayers = MAX_PLAYERS_PER_SERVER;
    this.isPrivate = gameMode.startsWith('ai-');
    this.name = this.generateServerName();
    this.lastUpdate = Date.now();
    this.aiEnemies = [];
    
    if (this.isPrivate) {
      this.initAIEnemies();
    }
  }
  
  generateServerName() {
    const adjectives = ['Epic', 'Legendary', 'Extreme', 'Ultimate', 'Pro', 'Elite', 'Mega'];
    const nouns = ['Arena', 'Battlefield', 'Warzone', 'Combat', 'Showdown', 'Clash'];
    const random = (arr) => arr[Math.floor(Math.random() * arr.length)];
    
    if (this.gameMode.startsWith('ai-')) {
      const difficulty = this.gameMode.split('-')[1].toUpperCase();
      return `AI ${difficulty} Training`;
    }
    
    return `${random(adjectives)} ${random(nouns)} #${Math.floor(Math.random() * 1000)}`;
  }
  
  initAIEnemies() {
    const config = {
      easy: { count: 5, speed: 0.01, accuracy: 0.3, hp: 80 },
      medium: { count: 8, speed: 0.02, accuracy: 0.5, hp: 100 },
      hard: { count: 12, speed: 0.03, accuracy: 0.7, hp: 120 }
    };
    
    const difficulty = this.gameMode.split('-')[1];
    const settings = config[difficulty];
    
    for (let i = 0; i < settings.count; i++) {
      this.aiEnemies.push({
        id: `ai_${this.id}_${i}`,
        position: [
          Math.random() * 160 - 80,
          0.9,
          Math.random() * 160 - 80
        ],
        rotation: [0, Math.random() * Math.PI * 2, 0],
        hp: settings.hp,
        maxHp: settings.hp,
        speed: settings.speed,
        accuracy: settings.accuracy,
        lastShot: 0,
        target: null
      });
    }
  }
  
  addPlayer(socketId, playerData) {
    if (this.players.size >= this.maxPlayers && !this.isPrivate) {
      return false;
    }
    
    this.players.set(socketId, {
      id: socketId,
      name: playerData.name || `Player${Math.floor(Math.random() * 1000)}`,
      position: [0, 1.6, 0],
      rotation: [0, 0, 0],
      health: 100,
      maxHealth: 100,
      kills: 0,
      deaths: 0,
      weapon: 'rifle',
      lastUpdate: Date.now(),
      lastShot: 0
    });
    
    console.log(`✅ Player ${socketId} joined ${this.name} (${this.players.size}/${this.maxPlayers})`);
    return true;
  }
  
  removePlayer(socketId) {
    const removed = this.players.delete(socketId);
    if (removed) {
      console.log(`❌ Player ${socketId} left ${this.name} (${this.players.size}/${this.maxPlayers})`);
    }
    
    if (this.players.size === 0 && !this.isPrivate) {
      this.shouldDelete = true;
    }
    
    return removed;
  }
  
  updatePlayer(socketId, data) {
    const player = this.players.get(socketId);
    if (!player) return false;
    
    if (data.position) player.position = data.position;
    if (data.rotation) player.rotation = data.rotation;
    if (data.health !== undefined) player.health = Math.max(0, Math.min(100, data.health));
    if (data.weapon) player.weapon = data.weapon;
    
    player.lastUpdate = Date.now();
    return true;
  }
  
  updateAI(deltaTime) {
    if (!this.isPrivate || this.players.size === 0) return;
    
    const playerArray = Array.from(this.players.values());
    
    this.aiEnemies.forEach(enemy => {
      if (enemy.hp <= 0) return;
      
      // ターゲット選択
      if (!enemy.target || Math.random() < 0.01) {
        enemy.target = playerArray[Math.floor(Math.random() * playerArray.length)];
      }
      
      if (enemy.target) {
        const dx = enemy.target.position[0] - enemy.position[0];
        const dz = enemy.target.position[2] - enemy.position[2];
        const distance = Math.sqrt(dx * dx + dz * dz);
        
        // 移動
        if (distance > 5) {
          const moveX = (dx / distance) * enemy.speed;
          const moveZ = (dz / distance) * enemy.speed;
          enemy.position[0] += moveX;
          enemy.position[2] += moveZ;
        }
        
        // 回転
        enemy.rotation[1] = Math.atan2(dx, dz);
        
        // 射撃判定
        const now = Date.now();
        if (distance < 30 && now - enemy.lastShot > 1000 && Math.random() < enemy.accuracy * 0.05) {
          enemy.lastShot = now;
          
          // ダメージ判定
          if (Math.random() < enemy.accuracy) {
            const damage = 10;
            enemy.target.health -= damage;
            
            // プレイヤーに通知
            io.to(this.id).emit('ai-shot', {
              enemyId: enemy.id,
              targetId: enemy.target.id,
              damage: damage,
              position: enemy.position
            });
            
            if (enemy.target.health <= 0) {
              enemy.target.deaths++;
              enemy.target.health = 100;
              enemy.target.position = [0, 1.6, 0];
              
              io.to(this.id).emit('player-died', {
                playerId: enemy.target.id,
                killerId: enemy.id
              });
            }
          }
        }
      }
    });
  }
  
  damageAI(enemyId, damage) {
    const enemy = this.aiEnemies.find(e => e.id === enemyId);
    if (!enemy) return null;
    
    enemy.hp -= damage;
    
    if (enemy.hp <= 0) {
      // リスポーン
      setTimeout(() => {
        enemy.hp = enemy.maxHp;
        enemy.position = [
          Math.random() * 160 - 80,
          0.9,
          Math.random() * 160 - 80
        ];
      }, 3000);
      
      return { killed: true, enemyId };
    }
    
    return { killed: false, enemyId, hp: enemy.hp };
  }
  
  getState() {
    return {
      id: this.id,
      name: this.name,
      gameMode: this.gameMode,
      players: Array.from(this.players.values()),
      aiEnemies: this.aiEnemies,
      playerCount: this.players.size,
      maxPlayers: this.maxPlayers,
      isPrivate: this.isPrivate
    };
  }
}

// ==================== Server Management ====================
function findOrCreateServer(gameMode) {
  if (gameMode.startsWith('ai-')) {
    const serverId = `server_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const server = new GameServer(serverId, gameMode);
    GameServers.set(serverId, server);
    console.log(`🆕 Created AI server: ${serverId}`);
    return server;
  }
  
  for (const [serverId, server] of GameServers) {
    if (server.gameMode === gameMode && 
        server.players.size < server.maxPlayers && 
        !server.isPrivate) {
      return server;
    }
  }
  
  const serverId = `server_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  const server = new GameServer(serverId, gameMode);
  GameServers.set(serverId, server);
  console.log(`🆕 Created multiplayer server: ${serverId}`);
  return server;
}

function getAvailableServers() {
  const servers = [];
  GameServers.forEach(server => {
    if (!server.isPrivate) {
      servers.push({
        id: server.id,
        name: server.name,
        players: server.players.size,
        maxPlayers: server.maxPlayers,
        gameMode: server.gameMode
      });
    }
  });
  return servers;
}

// ==================== Socket.io Events ====================
io.on('connection', (socket) => {
  console.log(`🔌 Client connected: ${socket.id}`);
  
  let currentServer = null;
  let playerData = null;
  
  // プレイヤー参加
  socket.on('join-game', async (data, callback) => {
    try {
      const { gameMode, playerName } = data;
      
      // サーバー検索または作成
      currentServer = findOrCreateServer(gameMode);
      
      // サーバーが満員の場合
      if (!currentServer.addPlayer(socket.id, { name: playerName })) {
        currentServer = findOrCreateServer(gameMode);
        currentServer.addPlayer(socket.id, { name: playerName });
        
        socket.emit('server-full', {
          message: 'Server was full, joined new server'
        });
      }
      
      // ソケットをサーバールームに追加
      socket.join(currentServer.id);
      
      playerData = currentServer.players.get(socket.id);
      Players.set(socket.id, currentServer.id);
      
      // プレイヤー統計を更新
      await db.run(
        `INSERT INTO player_stats (player_id, games_played, last_seen) 
         VALUES (?, 1, ?) 
         ON CONFLICT(player_id) DO UPDATE SET 
         games_played = games_played + 1, 
         last_seen = ?`,
        socket.id, Date.now(), Date.now()
      );
      
      // クライアントに応答
      callback({
        success: true,
        serverId: currentServer.id,
        serverName: currentServer.name,
        playerId: socket.id,
        playerData: playerData,
        serverState: currentServer.getState()
      });
      
      // 他のプレイヤーに通知
      socket.to(currentServer.id).emit('player-joined', {
        playerId: socket.id,
        playerData: playerData
      });
      
      console.log(`✅ ${socket.id} joined server ${currentServer.name}`);
      
    } catch (error) {
      console.error('Join error:', error);
      callback({ success: false, error: error.message });
    }
  });
  
  // プレイヤー移動
  socket.on('player-move', (data) => {
    if (!currentServer) return;
    
    currentServer.updatePlayer(socket.id, {
      position: data.position,
      rotation: data.rotation
    });
    
    // 他のプレイヤーに同期
    socket.to(currentServer.id).emit('player-moved', {
      playerId: socket.id,
      position: data.position,
      rotation: data.rotation
    });
  });
  
  // プレイヤー射撃
  socket.on('player-shoot', async (data) => {
    if (!currentServer) return;
    
    const player = currentServer.players.get(socket.id);
    if (!player) return;
    
    // イベントをデータベースに記録
    try {
      await db.run(
        'INSERT INTO game_events (server_id, event_type, player_id, data, timestamp) VALUES (?, ?, ?, ?, ?)',
        currentServer.id, 'shoot', socket.id, JSON.stringify(data), Date.now()
      );
    } catch (e) {
      // エラーは無視（重複オフセットなど）
    }
    
    // 他のプレイヤーに同期
    socket.to(currentServer.id).emit('player-shot', {
      playerId: socket.id,
      position: data.position,
      direction: data.direction,
      weapon: data.weapon
    });
  });
  
  // プレイヤーヒット
  socket.on('player-hit', async (data) => {
    if (!currentServer) return;
    
    const { targetId, damage, isAI } = data;
    
    if (isAI) {
      // AI敵へのダメージ
      const result = currentServer.damageAI(targetId, damage);
      
      if (result && result.killed) {
        const player = currentServer.players.get(socket.id);
        if (player) {
          player.kills++;
          
          // 統計更新
          await db.run(
            'UPDATE player_stats SET total_kills = total_kills + 1 WHERE player_id = ?',
            socket.id
          );
        }
        
        io.to(currentServer.id).emit('enemy-killed', {
          killerId: socket.id,
          enemyId: targetId
        });
      } else if (result) {
        io.to(currentServer.id).emit('enemy-damaged', {
          enemyId: targetId,
          hp: result.hp
        });
      }
      
    } else {
      // プレイヤーへのダメージ
      const targetPlayer = currentServer.players.get(targetId);
      if (!targetPlayer) return;
      
      targetPlayer.health -= damage;
      
      // ターゲットに通知
      io.to(targetId).emit('took-damage', {
        damage: damage,
        health: targetPlayer.health,
        shooterId: socket.id
      });
      
      if (targetPlayer.health <= 0) {
        targetPlayer.deaths++;
        targetPlayer.health = 100;
        targetPlayer.position = [0, 1.6, 0];
        
        const shooter = currentServer.players.get(socket.id);
        if (shooter) {
          shooter.kills++;
          
          // 統計更新
          await db.run(
            'UPDATE player_stats SET total_kills = total_kills + 1 WHERE player_id = ?',
            socket.id
          );
        }
        
        await db.run(
          'UPDATE player_stats SET total_deaths = total_deaths + 1 WHERE player_id = ?',
          targetId
        );
        
        // 全員に通知
        io.to(currentServer.id).emit('player-killed', {
          killerId: socket.id,
          victimId: targetId
        });
      }
    }
  });
  
  // 武器変更
  socket.on('weapon-change', (data) => {
    if (!currentServer) return;
    
    currentServer.updatePlayer(socket.id, {
      weapon: data.weapon
    });
    
    socket.to(currentServer.id).emit('player-weapon-changed', {
      playerId: socket.id,
      weapon: data.weapon
    });
  });
  
  // チャットメッセージ
  socket.on('chat-message', async (data, callback) => {
    if (!currentServer) return;
    
    const player = currentServer.players.get(socket.id);
    if (!player) return;
    
    try {
      const result = await db.run(
        'INSERT INTO game_events (server_id, event_type, player_id, data, timestamp, client_offset) VALUES (?, ?, ?, ?, ?, ?)',
        currentServer.id, 'chat', socket.id, JSON.stringify({ message: data.message }), Date.now(), data.clientOffset
      );
      
      // 全員に配信
      io.to(currentServer.id).emit('chat-message', {
        playerId: socket.id,
        playerName: player.name,
        message: data.message,
        id: result.lastID
      });
      
      callback({ success: true });
      
    } catch (e) {
      if (e.message.includes('UNIQUE')) {
        // 重複メッセージは無視
        callback({ success: false, error: 'duplicate' });
      }
    }
  });
  
  // サーバーリスト要求
  socket.on('request-server-list', () => {
    socket.emit('server-list', {
      servers: getAvailableServers()
    });
  });
  
  // サーバー切り替え
  socket.on('switch-server', (data, callback) => {
    const targetServer = GameServers.get(data.serverId);
    
    if (!targetServer) {
      callback({ success: false, error: 'Server not found' });
      return;
    }
    
    if (targetServer.isPrivate) {
      callback({ success: false, error: 'Cannot join AI server' });
      return;
    }
    
    // 現在のサーバーから退出
    if (currentServer) {
      socket.leave(currentServer.id);
      currentServer.removePlayer(socket.id);
      
      socket.to(currentServer.id).emit('player-left', {
        playerId: socket.id
      });
    }
    
    // 新しいサーバーに参加
    if (targetServer.addPlayer(socket.id, playerData || {})) {
      socket.join(targetServer.id);
      currentServer = targetServer;
      Players.set(socket.id, currentServer.id);
      
      callback({
        success: true,
        serverState: currentServer.getState()
      });
      
      socket.to(currentServer.id).emit('player-joined', {
        playerId: socket.id,
        playerData: currentServer.players.get(socket.id)
      });
    } else {
      callback({ success: false, error: 'Server full' });
    }
  });
  
  // 切断
  socket.on('disconnect', () => {
    console.log(`🔌 Client disconnected: ${socket.id}`);
    
    if (currentServer) {
      currentServer.removePlayer(socket.id);
      socket.to(currentServer.id).emit('player-left', {
        playerId: socket.id
      });
    }
    
    Players.delete(socket.id);
  });
});

// ==================== Game Loop ====================
function gameLoop() {
  const now = Date.now();
  
  GameServers.forEach(server => {
    const deltaTime = (now - server.lastUpdate) / 1000;
    server.lastUpdate = now;
    
    // AIの更新
    if (server.isPrivate) {
      server.updateAI(deltaTime);
      
      // AI状態を送信
      io.to(server.id).emit('ai-update', {
        enemies: server.aiEnemies
      });
    }
    
    // 空のサーバーを削除
    if (server.shouldDelete && server.players.size === 0) {
      GameServers.delete(server.id);
      console.log(`🗑️ Deleted empty server: ${server.id}`);
    }
  });
}

setInterval(gameLoop, UPDATE_RATE);

// ==================== HTTP Routes ====================
app.get('/', (req, res) => {
  res.sendFile(join(__dirname, 'index.html'));
});

app.get('/api/servers', (req, res) => {
  res.json({
    servers: getAvailableServers(),
    totalServers: GameServers.size,
    totalPlayers: Players.size
  });
});

app.get('/api/stats/:playerId', async (req, res) => {
  try {
    const stats = await db.get(
      'SELECT * FROM player_stats WHERE player_id = ?',
      req.params.playerId
    );
    res.json(stats || { error: 'Player not found' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ==================== Server Start ====================
async function startServer() {
  await initDatabase();
  
  server.listen(PORT, () => {
    console.log('='.repeat(60));
    console.log('🎮 FPS ARENA - Game Server');
    console.log('='.repeat(60));
    console.log(`✅ Server running on port ${PORT}`);
    console.log(`🌐 HTTP: http://localhost:${PORT}`);
    console.log(`🔌 Socket.io: Ready`);
    console.log(`💾 Database: Connected`);
    console.log('='.repeat(60));
  });
}

startServer();

// ==================== Graceful Shutdown ====================
process.on('SIGTERM', async () => {
  console.log('SIGTERM signal received: closing server');
  
  GameServers.forEach(server => {
    io.to(server.id).emit('server-shutdown', {
      message: 'Server is shutting down'
    });
  });
  
  await db.close();
  server.close(() => {
    console.log('Server closed');
    process.exit(0);
  });
});
