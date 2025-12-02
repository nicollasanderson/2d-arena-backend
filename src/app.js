const WebSocket = require('ws');
const http = require('http');
const CONFIG = require('./config');

// ============================================
// EXTRAIR CONFIGURAÇÕES
// ============================================
const { server: SERVER_CONFIG, game: GAME_CONFIG, physics: PHYSICS_CONFIG,
    classes: CLASSES, maps: MAPS, combat: COMBAT_CONFIG, bots: BOTS_CONFIG } = CONFIG;

const PORT = SERVER_CONFIG.port;
const TICK_RATE = SERVER_CONFIG.tickRate;
const TICK_INTERVAL = SERVER_CONFIG.tickInterval;

// ============================================
// CLASSE ROOM (SALA)
// ============================================
class Room {
    constructor(id, name, maxPlayers, hostId) {
        this.id = id;
        this.name = name;
        this.maxPlayers = maxPlayers;
        this.hostId = hostId;
        this.players = {};
        this.bots = {};
        this.phase = 'waiting';
        this.currentMap = 'coliseum';
        this.projectiles = [];
        this.effects = [];
        this.roundNumber = 0;
        this.roundWinner = null;
        this.scores = {};
        this.countdown = 0;
        this.countdownInterval = null;
        this.roundTime = GAME_CONFIG.roundTime;
        this.timeRemaining = GAME_CONFIG.roundTime;
        this.nextBotId = 1;
    }

    getPlayerCount() {
        return Object.keys(this.players).length + Object.keys(this.bots).length;
    }

    getRealPlayerCount() {
        return Object.keys(this.players).length;
    }

    getAllPlayers() {
        return { ...this.players, ...this.bots };
    }

    canStart() {
        return this.getPlayerCount() >= GAME_CONFIG.minPlayersToStart;
    }

    addBot(classType = null) {
        if (this.getPlayerCount() >= this.maxPlayers) return null;

        const botId = `bot_${this.id}_${this.nextBotId++}`;
        const classKeys = Object.keys(CLASSES);
        const botClass = classType || classKeys[Math.floor(Math.random() * classKeys.length)];
        const botName = BOTS_CONFIG.names[Math.floor(Math.random() * BOTS_CONFIG.names.length)] + '_' + Math.floor(Math.random() * 100);
        const classData = CLASSES[botClass];
        const spawn = this.getSpawnPoint();

        this.bots[botId] = {
            id: botId,
            name: botName,
            class: botClass,
            isBot: true,
            x: spawn.x,
            y: spawn.y,
            vx: 0,
            vy: 0,
            health: classData.stats.health,
            maxHealth: classData.stats.health,
            facing: 1,
            state: 'idle',
            grounded: false,
            lastAttack: 0,
            lastAbility1: 0,
            lastAbility2: 0,
            statusEffects: [],
            kills: 0,
            deaths: 0,
            aiLastDecision: 0
        };

        this.scores[botId] = 0;
        return this.bots[botId];
    }

    removeBot(botId) {
        if (this.bots[botId]) {
            delete this.bots[botId];
            delete this.scores[botId];
            return true;
        }
        return false;
    }

    getSpawnPoint() {
        const map = MAPS[this.currentMap];
        const allPlayers = this.getAllPlayers();
        const usedSpawns = Object.values(allPlayers).map(p => ({ x: p.x, y: p.y }));

        for (const spawn of map.spawnPoints) {
            const isUsed = usedSpawns.some(used =>
                Math.abs(used.x - spawn.x) < 50 && Math.abs(used.y - spawn.y) < 50
            );
            if (!isUsed) return { ...spawn };
        }

        return { ...map.spawnPoints[Math.floor(Math.random() * map.spawnPoints.length)] };
    }

    broadcast(message, excludeId = null) {
        const data = JSON.stringify(message);
        for (const [id, playerData] of Object.entries(this.players)) {
            if (id !== excludeId && playerData.ws && playerData.ws.readyState === WebSocket.OPEN) {
                playerData.ws.send(data);
            }
        }
    }

    startCountdown() {
        if (this.phase !== 'waiting' || !this.canStart()) return;

        this.phase = 'countdown';
        this.countdown = GAME_CONFIG.countdownSeconds;

        this.broadcast({ type: 'countdownStart', countdown: this.countdown });

        this.countdownInterval = setInterval(() => {
            this.countdown--;
            this.broadcast({ type: 'countdown', value: this.countdown });

            if (this.countdown <= 0) {
                clearInterval(this.countdownInterval);
                this.countdownInterval = null;
                this.startRound();
            }
        }, 1000);
    }

    cancelCountdown() {
        if (this.countdownInterval) {
            clearInterval(this.countdownInterval);
            this.countdownInterval = null;
        }
        this.phase = 'waiting';
        this.countdown = 0;
        this.broadcast({ type: 'countdownCancelled' });
    }

    startRound() {
        const mapKeys = Object.keys(MAPS);
        this.currentMap = mapKeys[Math.floor(Math.random() * mapKeys.length)];
        this.roundNumber++;
        this.phase = 'playing';
        this.timeRemaining = this.roundTime;
        this.projectiles = [];
        this.effects = [];
        this.roundWinner = null;

        const allPlayers = this.getAllPlayers();
        const usedSpawns = [];

        for (const player of Object.values(allPlayers)) {
            const classData = CLASSES[player.class];
            const map = MAPS[this.currentMap];

            let spawn = null;
            for (const s of map.spawnPoints) {
                const isUsed = usedSpawns.some(used => Math.abs(used.x - s.x) < 50);
                if (!isUsed) {
                    spawn = { ...s };
                    usedSpawns.push(spawn);
                    break;
                }
            }
            if (!spawn) spawn = { ...map.spawnPoints[0] };

            player.x = spawn.x;
            player.y = spawn.y;
            player.vx = 0;
            player.vy = 0;
            player.health = classData.stats.health;
            player.maxHealth = classData.stats.health;
            player.state = 'idle';
            player.grounded = false;
            player.statusEffects = [];
            player.lastAttack = 0;
            player.lastAbility1 = 0;
            player.lastAbility2 = 0;
        }

        this.broadcast({
            type: 'roundStart',
            roundNumber: this.roundNumber,
            map: this.currentMap,
            players: this.getPlayersForBroadcast(),
            scores: this.scores
        });
    }

    endRound(reason = 'elimination') {
        if (this.phase === 'roundEnd') return;

        this.phase = 'roundEnd';
        let highestHealth = 0;
        let winner = null;
        const allPlayers = this.getAllPlayers();

        for (const [id, player] of Object.entries(allPlayers)) {
            if (player.health > highestHealth) {
                highestHealth = player.health;
                winner = id;
            }
        }

        if (winner) {
            this.roundWinner = winner;
            this.scores[winner] = (this.scores[winner] || 0) + GAME_CONFIG.pointsPerRoundWin;
        }

        this.broadcast({
            type: 'roundEnd',
            winner: this.roundWinner,
            scores: this.scores,
            reason
        });

        setTimeout(() => {
            if (this.getPlayerCount() >= GAME_CONFIG.minPlayersToStart) {
                this.startRound();
            } else {
                this.phase = 'waiting';
                this.broadcast({
                    type: 'waitingForPlayers',
                    needed: GAME_CONFIG.minPlayersToStart - this.getPlayerCount(),
                    players: this.getPlayersForBroadcast()
                });
            }
        }, 5000);
    }

    getPlayersForBroadcast() {
        const result = {};
        const allPlayers = this.getAllPlayers();
        for (const [id, player] of Object.entries(allPlayers)) {
            result[id] = {
                id: player.id,
                name: player.name,
                class: player.class,
                isBot: player.isBot,
                x: player.x,
                y: player.y,
                vx: player.vx,
                vy: player.vy,
                health: player.health,
                maxHealth: player.maxHealth,
                facing: player.facing,
                state: player.state,
                grounded: player.grounded,
                statusEffects: player.statusEffects,
                kills: player.kills,
                deaths: player.deaths,
                lastAttack: player.lastAttack,
                lastAbility1: player.lastAbility1,
                lastAbility2: player.lastAbility2
            };
        }
        return result;
    }

    getRoomInfo() {
        return {
            id: this.id,
            name: this.name,
            playerCount: this.getPlayerCount(),
            realPlayerCount: this.getRealPlayerCount(),
            maxPlayers: this.maxPlayers,
            phase: this.phase,
            hostId: this.hostId
        };
    }
}

// ============================================
// SERVIDOR HTTP E WEBSOCKET
// ============================================
const server = http.createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'Arena Combat Server Running', rooms: rooms.size }));
});

const wss = new WebSocket.Server({ server });

const rooms = new Map();
const clients = new Map();
let nextPlayerId = 1;
let nextRoomId = 1;

function generatePlayerId() {
    return `player_${nextPlayerId++}`;
}

function generateRoomId() {
    return `room_${nextRoomId++}`;
}

function distance(x1, y1, x2, y2) {
    return Math.sqrt((x2 - x1) ** 2 + (y2 - y1) ** 2);
}

function checkCollision(rect1, rect2) {
    return rect1.x < rect2.x + rect2.width &&
        rect1.x + rect1.width > rect2.x &&
        rect1.y < rect2.y + rect2.height &&
        rect1.y + rect1.height > rect2.y;
}

function getRoomsList() {
    const list = [];
    for (const room of rooms.values()) {
        list.push(room.getRoomInfo());
    }
    return list;
}

function broadcastRoomsList() {
    const list = getRoomsList();
    for (const client of clients.values()) {
        if (!client.roomId && client.ws.readyState === WebSocket.OPEN) {
            client.ws.send(JSON.stringify({ type: 'roomsList', rooms: list }));
        }
    }
}

// Preparar config para enviar ao cliente (dados públicos apenas)
function getClientConfig() {
    return {
        game: GAME_CONFIG,
        classes: CLASSES,
        maps: MAPS,
        physics: {
            gravity: PHYSICS_CONFIG.gravity,
            jumpForce: PHYSICS_CONFIG.jumpForce
        },
        combat: COMBAT_CONFIG
    };
}

// ============================================
// LÓGICA DE JOGO
// ============================================
function processPlayerInput(room, playerId, input) {
    const allPlayers = room.getAllPlayers();
    const player = allPlayers[playerId];
    if (!player || player.state === 'dead' || player.state === 'stunned') return;
    if (room.phase !== 'playing') return;

    const classData = CLASSES[player.class];
    const now = Date.now();

    // Movimento
    let moveX = 0;
    if (input.left) moveX -= 1;
    if (input.right) moveX += 1;

    if (moveX !== 0) {
        player.vx = moveX * classData.stats.speed;
        player.facing = moveX;
        if (player.state !== 'attacking') player.state = 'moving';
    } else {
        player.vx *= PHYSICS_CONFIG.knockbackDecay;
        if (Math.abs(player.vx) < 5) player.vx = 0;
        if (player.state === 'moving') player.state = 'idle';
    }

    // PULO - Validado no servidor
    if (input.jump && player.grounded) {
        player.vy = PHYSICS_CONFIG.jumpForce;
        player.grounded = false;
    }

    // ATAQUE - Cooldown validado no servidor
    if (input.attack && now - player.lastAttack > classData.stats.attackCooldown) {
        player.lastAttack = now;
        player.state = 'attacking';

        const attackDirection = input.up ? 'up' : 'horizontal';
        processBasicAttack(room, player, attackDirection);

        setTimeout(() => {
            if (player.state === 'attacking') player.state = 'idle';
        }, COMBAT_CONFIG.swordAnimationDuration);
    }

    // HABILIDADE 1 - Cooldown validado no servidor
    if (input.ability1 && now - player.lastAbility1 > classData.abilities.primary.cooldown) {
        player.lastAbility1 = now;
        processAbility(room, player, 'primary');
    }

    // HABILIDADE 2 - Cooldown validado no servidor
    if (input.ability2 && now - player.lastAbility2 > classData.abilities.secondary.cooldown) {
        player.lastAbility2 = now;
        processAbility(room, player, 'secondary');
    }
}

function processBasicAttack(room, attacker, attackDirection = 'horizontal') {
    const classData = CLASSES[attacker.class];

    room.effects.push({
        type: 'swordSlash',
        ownerId: attacker.id,
        facing: attacker.facing,
        direction: attackDirection,
        damage: classData.stats.attackDamage,
        duration: COMBAT_CONFIG.swordAnimationDuration,
        createdAt: Date.now(),
        hitPlayers: []
    });
}

function processSwordHits(room) {
    const allPlayers = room.getAllPlayers();

    for (const effect of room.effects) {
        if (effect.type !== 'swordSlash') continue;

        const attacker = allPlayers[effect.ownerId];
        if (!attacker || attacker.state === 'dead') continue;

        const age = Date.now() - effect.createdAt;
        const progress = age / effect.duration;

        if (progress > 0.7) continue;

        const swordLength = COMBAT_CONFIG.swordLength;
        let swordTipX, swordTipY;

        if (effect.direction === 'up') {
            const swordAngle = Math.PI + (progress * Math.PI);
            swordTipX = attacker.x + Math.cos(swordAngle) * swordLength * effect.facing;
            swordTipY = attacker.y + Math.sin(swordAngle) * swordLength * 0.8;
        } else {
            const swordAngle = -Math.PI / 2 + (progress * Math.PI * 0.9);
            swordTipX = attacker.x + Math.cos(swordAngle) * swordLength * effect.facing;
            swordTipY = attacker.y + Math.sin(swordAngle) * swordLength;
        }

        // Múltiplos pontos de colisão ao longo da lâmina
        const bladePoints = [
            { x: swordTipX, y: swordTipY },
            { x: attacker.x + (swordTipX - attacker.x) * 0.7, y: attacker.y + (swordTipY - attacker.y) * 0.7 },
            { x: attacker.x + (swordTipX - attacker.x) * 0.4, y: attacker.y + (swordTipY - attacker.y) * 0.4 },
            { x: attacker.x, y: attacker.y }
        ];

        for (const [id, target] of Object.entries(allPlayers)) {
            if (id === effect.ownerId || target.state === 'dead') continue;
            if (effect.hitPlayers.includes(id)) continue;

            let hit = false;
            for (const point of bladePoints) {
                const dist = Math.sqrt(
                    Math.pow(point.x - target.x, 2) +
                    Math.pow(point.y - target.y, 2)
                );

                if (dist < COMBAT_CONFIG.swordHitRadius) {
                    hit = true;
                    break;
                }
            }

            if (hit) {
                const hasShield = target.statusEffects.some(e => e.type === 'shield');
                if (!hasShield) {
                    dealDamage(room, target, effect.damage, attacker);

                    if (effect.direction === 'up') {
                        target.vx = effect.facing * COMBAT_CONFIG.knockback.vertical.x;
                        target.vy = COMBAT_CONFIG.knockback.vertical.y;
                    } else {
                        target.vx = effect.facing * COMBAT_CONFIG.knockback.horizontal.x;
                        target.vy = COMBAT_CONFIG.knockback.horizontal.y;
                    }
                } else {
                    room.effects.push({ type: 'block', x: target.x, y: target.y, duration: CONFIG.effects.block.duration, createdAt: Date.now() });
                }
                effect.hitPlayers.push(id);
            }
        }
    }
}

function processAbility(room, player, abilitySlot) {
    const classData = CLASSES[player.class];
    const ability = classData.abilities[abilitySlot];
    const allPlayers = room.getAllPlayers();

    switch (ability.type) {
        case 'dash':
            player.vx = player.facing * ability.dashSpeed;
            player.state = 'ability';
            setTimeout(() => {
                for (const [id, target] of Object.entries(room.getAllPlayers())) {
                    if (id === player.id || target.state === 'dead') continue;
                    if (distance(player.x, player.y, target.x, target.y) < 60) {
                        dealDamage(room, target, ability.damage, player);
                        target.vx = player.facing * 300;
                        target.vy = -150;
                    }
                }
                player.state = 'idle';
            }, ability.dashDuration);
            break;

        case 'shield':
            player.statusEffects.push({ type: 'shield', duration: ability.duration, startedAt: Date.now() });
            room.effects.push({ type: 'shield', playerId: player.id, duration: ability.duration, createdAt: Date.now() });
            break;

        case 'projectile':
            room.projectiles.push({
                id: `proj_${Date.now()}_${Math.random()}`,
                ownerId: player.id,
                x: player.x + (player.facing * 30),
                y: player.y,
                vx: player.facing * ability.speed,
                vy: 0,
                damage: ability.damage,
                type: ability.projectileType,
                createdAt: Date.now()
            });
            break;

        case 'teleport':
            const map = MAPS[room.currentMap];
            player.x = Math.max(30, Math.min(map.width - 30, player.x + (player.facing * ability.range)));
            room.effects.push({ type: 'teleport', x: player.x, y: player.y, duration: CONFIG.effects.teleport.duration, createdAt: Date.now() });
            break;

        case 'backstab':
            let backstabTarget = null;
            let closestDist = ability.range;
            for (const [id, target] of Object.entries(allPlayers)) {
                if (id === player.id || target.state === 'dead') continue;
                const dist = distance(player.x, player.y, target.x, target.y);
                if (dist < closestDist) { closestDist = dist; backstabTarget = target; }
            }
            if (backstabTarget) {
                const fromBehind = (player.x < backstabTarget.x && backstabTarget.facing > 0) ||
                    (player.x > backstabTarget.x && backstabTarget.facing < 0);
                const damage = fromBehind ? ability.damage * ability.backstabMultiplier : ability.damage;
                dealDamage(room, backstabTarget, damage, player);
                room.effects.push({ type: 'backstab', x: backstabTarget.x, y: backstabTarget.y, critical: fromBehind, duration: 400, createdAt: Date.now() });
            }
            break;

        case 'stealth':
            player.statusEffects.push({ type: 'stealth', duration: ability.duration, startedAt: Date.now() });
            break;

        case 'aoe':
            room.effects.push({ type: 'hammer', x: player.x, y: player.y, radius: ability.radius, duration: CONFIG.effects.hammer.duration, createdAt: Date.now() });
            for (const [id, target] of Object.entries(allPlayers)) {
                if (id === player.id || target.state === 'dead') continue;
                if (distance(player.x, player.y, target.x, target.y) < ability.radius) {
                    dealDamage(room, target, ability.damage, player);
                    target.vy = -200;
                }
            }
            break;

        case 'heal':
            const healAmount = Math.min(ability.healAmount, player.maxHealth - player.health);
            player.health = Math.min(player.maxHealth, player.health + ability.healAmount);
            room.effects.push({ type: 'heal', playerId: player.id, amount: healAmount, duration: CONFIG.effects.heal.duration, createdAt: Date.now() });
            break;
    }
}

function dealDamage(room, target, amount, attacker) {
    target.health -= amount;
    room.effects.push({ type: 'damage', x: target.x, y: target.y - 30, amount: Math.round(amount), duration: CONFIG.effects.damage.duration, createdAt: Date.now() });

    if (target.health <= 0) {
        target.health = 0;
        target.state = 'dead';
        target.deaths++;
        if (attacker) {
            attacker.kills++;
            room.scores[attacker.id] = (room.scores[attacker.id] || 0) + GAME_CONFIG.pointsPerKill;
        }
        room.effects.push({ type: 'death', x: target.x, y: target.y, duration: CONFIG.effects.death.duration, createdAt: Date.now() });

        setTimeout(() => {
            if (room.phase === 'playing') respawnPlayer(room, target);
        }, GAME_CONFIG.respawnDelay);

        checkRoundEnd(room);
    }
}

function respawnPlayer(room, player) {
    const classData = CLASSES[player.class];
    const spawn = room.getSpawnPoint();
    player.x = spawn.x;
    player.y = spawn.y;
    player.vx = 0;
    player.vy = 0;
    player.health = classData.stats.health;
    player.maxHealth = classData.stats.health;
    player.state = 'idle';
    player.grounded = false;
    player.statusEffects = [];
}

function checkRoundEnd(room) {
    const allPlayers = room.getAllPlayers();
    const alivePlayers = Object.values(allPlayers).filter(p => p.state !== 'dead');
    if (alivePlayers.length <= 1 && Object.keys(allPlayers).length > 1) {
        room.endRound('elimination');
    }
}

function updateBotAI(room, bot) {
    const now = Date.now();
    const ai = BOTS_CONFIG.ai;

    if (bot.aiLastDecision && now - bot.aiLastDecision < ai.decisionInterval.min + Math.random() * (ai.decisionInterval.max - ai.decisionInterval.min)) return;
    bot.aiLastDecision = now;

    const allPlayers = room.getAllPlayers();
    let nearestEnemy = null;
    let nearestDist = Infinity;

    for (const [id, player] of Object.entries(allPlayers)) {
        if (id === bot.id || player.state === 'dead') continue;
        const dist = distance(bot.x, bot.y, player.x, player.y);
        if (dist < nearestDist) { nearestDist = dist; nearestEnemy = player; }
    }

    const input = { left: false, right: false, jump: false, attack: false, ability1: false, ability2: false, up: false };

    if (nearestEnemy) {
        const dx = nearestEnemy.x - bot.x;
        const dy = nearestEnemy.y - bot.y;

        if (Math.abs(dx) > ai.attackRange) {
            input.left = dx < 0;
            input.right = dx > 0;
        }

        if ((dy < -60 || Math.random() < ai.jumpChance) && bot.grounded) {
            input.jump = true;
        }

        // Ataque para cima se inimigo está acima
        if (dy < -40 && nearestDist < 80) {
            input.up = true;
        }

        const classData = CLASSES[bot.class];
        if (nearestDist < classData.stats.attackRange + 35) {
            input.attack = Math.random() < ai.attackChance;
        }

        if (nearestDist < 180 && Math.random() < ai.ability1Chance) input.ability1 = true;
        if (bot.health < bot.maxHealth * ai.lowHealthThreshold && Math.random() < ai.ability2Chance) input.ability2 = true;
    } else {
        if (Math.random() < 0.25) {
            input.left = Math.random() < 0.5;
            input.right = !input.left;
        }
        if (Math.random() < 0.04 && bot.grounded) input.jump = true;
    }

    processPlayerInput(room, bot.id, input);
}

function updateRoomPhysics(room, deltaTime) {
    if (room.phase !== 'playing') return;

    const map = MAPS[room.currentMap];
    const gravity = PHYSICS_CONFIG.gravity;
    const allPlayers = room.getAllPlayers();

    // Processar hits de espada
    processSwordHits(room);

    for (const player of Object.values(allPlayers)) {
        if (player.state === 'dead') continue;

        if (player.isBot) updateBotAI(room, player);

        player.vy += gravity * deltaTime;
        if (player.vy > PHYSICS_CONFIG.maxFallSpeed) player.vy = PHYSICS_CONFIG.maxFallSpeed;

        player.x += player.vx * deltaTime;
        player.y += player.vy * deltaTime;

        if (player.grounded) player.vx *= PHYSICS_CONFIG.groundFriction;
        else player.vx *= PHYSICS_CONFIG.airFriction;

        player.grounded = false;

        // Colisão com paredes
        for (const wall of map.walls) {
            const playerBox = { x: player.x - 18, y: player.y - 18, width: 36, height: 36 };
            if (checkCollision(playerBox, wall)) {
                const overlapLeft = (playerBox.x + playerBox.width) - wall.x;
                const overlapRight = (wall.x + wall.width) - playerBox.x;
                const overlapTop = (playerBox.y + playerBox.height) - wall.y;
                const overlapBottom = (wall.y + wall.height) - playerBox.y;

                const minX = Math.min(overlapLeft, overlapRight);
                const minY = Math.min(overlapTop, overlapBottom);

                if (minX < minY) {
                    player.x = overlapLeft < overlapRight ? wall.x - 18 : wall.x + wall.width + 18;
                    player.vx = 0;
                } else {
                    if (overlapTop < overlapBottom) {
                        player.y = wall.y - 18;
                        player.vy = 0;
                        player.grounded = true;
                    } else {
                        player.y = wall.y + wall.height + 18;
                        player.vy = 0;
                    }
                }
            }
        }

        // Colisão com chão
        if (map.ground) {
            const playerBottom = player.y + 18;
            if (playerBottom >= map.ground.y && player.vy >= 0) {
                player.y = map.ground.y - 18;
                player.vy = 0;
                player.grounded = true;
            }
        }

        // Colisão com plataformas
        for (const platform of map.platforms) {
            const playerBottom = player.y + 18;
            const playerLeft = player.x - 18;
            const playerRight = player.x + 18;

            if (player.vy >= 0 &&
                playerBottom >= platform.y &&
                playerBottom <= platform.y + 20 &&
                playerRight > platform.x + 3 &&
                playerLeft < platform.x + platform.width - 3) {
                player.y = platform.y - 18;
                player.vy = 0;
                player.grounded = true;
            }
        }

        // Limite inferior do mapa
        if (!map.ground && player.y >= map.height - 25) {
            player.y = map.height - 25;
            player.vy = 0;
            player.grounded = true;
        }

        player.x = Math.max(25, Math.min(map.width - 25, player.x));

        // Hazards
        for (const hazard of map.hazards || []) {
            const playerBox = { x: player.x - 18, y: player.y - 18, width: 36, height: 36 };
            if (checkCollision(playerBox, hazard)) {
                if (hazard.type === 'pit') {
                    dealDamage(room, player, hazard.damage, null);
                } else if (hazard.type === 'lava') {
                    dealDamage(room, player, hazard.damage * deltaTime * 2, null);
                }
            }
        }

        const now = Date.now();
        player.statusEffects = player.statusEffects.filter(e => now - e.startedAt < e.duration);
    }

    // Projéteis
    for (let i = room.projectiles.length - 1; i >= 0; i--) {
        const proj = room.projectiles[i];
        proj.x += proj.vx * deltaTime;
        proj.y += proj.vy * deltaTime;

        let hit = false;
        for (const [id, player] of Object.entries(allPlayers)) {
            if (id === proj.ownerId || player.state === 'dead') continue;
            if (distance(proj.x, proj.y, player.x, player.y) < 30) {
                const hasShield = player.statusEffects.some(e => e.type === 'shield');
                if (!hasShield) dealDamage(room, player, proj.damage, allPlayers[proj.ownerId]);
                hit = true;
                room.effects.push({ type: 'explosion', x: proj.x, y: proj.y, duration: CONFIG.effects.explosion.duration, createdAt: Date.now() });
                break;
            }
        }

        for (const wall of map.walls) {
            if (proj.x > wall.x && proj.x < wall.x + wall.width && proj.y > wall.y && proj.y < wall.y + wall.height) {
                hit = true;
                break;
            }
        }

        if (hit || proj.x < 0 || proj.x > map.width || proj.y < 0 || proj.y > map.height) {
            room.projectiles.splice(i, 1);
        }
    }

    const now = Date.now();
    room.effects = room.effects.filter(e => now - e.createdAt < e.duration);

    room.timeRemaining -= deltaTime;
    if (room.timeRemaining <= 0) {
        room.endRound('timeout');
    }
}

// ============================================
// CONEXÕES WEBSOCKET
// ============================================
wss.on('connection', (ws) => {
    const playerId = generatePlayerId();
    clients.set(playerId, { ws, playerId, roomId: null, name: null, class: null });

    // Enviar configurações do jogo ao cliente
    ws.send(JSON.stringify({
        type: 'connected',
        playerId,
        rooms: getRoomsList(),
        config: getClientConfig()
    }));

    ws.on('message', (data) => {
        try {
            const message = JSON.parse(data);
            const client = clients.get(playerId);

            switch (message.type) {
                case 'createRoom': {
                    const roomId = generateRoomId();
                    const room = new Room(roomId, message.roomName || `Sala ${roomId}`, message.maxPlayers || GAME_CONFIG.maxPlayersPerRoom, playerId);
                    rooms.set(roomId, room);

                    const classData = CLASSES[message.class];
                    const spawn = room.getSpawnPoint();

                    room.players[playerId] = {
                        id: playerId,
                        name: message.name,
                        class: message.class,
                        isBot: false,
                        ws,
                        x: spawn.x,
                        y: spawn.y,
                        vx: 0,
                        vy: 0,
                        health: classData.stats.health,
                        maxHealth: classData.stats.health,
                        facing: 1,
                        state: 'idle',
                        grounded: false,
                        lastAttack: 0,
                        lastAbility1: 0,
                        lastAbility2: 0,
                        statusEffects: [],
                        kills: 0,
                        deaths: 0
                    };
                    room.scores[playerId] = 0;

                    client.roomId = roomId;
                    client.name = message.name;
                    client.class = message.class;

                    ws.send(JSON.stringify({
                        type: 'roomJoined',
                        room: room.getRoomInfo(),
                        players: room.getPlayersForBroadcast(),
                        scores: room.scores,
                        isHost: true
                    }));

                    broadcastRoomsList();
                    break;
                }

                case 'joinRoom': {
                    const room = rooms.get(message.roomId);
                    if (!room) {
                        ws.send(JSON.stringify({ type: 'error', message: 'Sala não encontrada' }));
                        break;
                    }
                    if (room.getPlayerCount() >= room.maxPlayers) {
                        ws.send(JSON.stringify({ type: 'error', message: 'Sala cheia' }));
                        break;
                    }

                    const classData = CLASSES[message.class];
                    const spawn = room.getSpawnPoint();

                    room.players[playerId] = {
                        id: playerId,
                        name: message.name,
                        class: message.class,
                        isBot: false,
                        ws,
                        x: spawn.x,
                        y: spawn.y,
                        vx: 0,
                        vy: 0,
                        health: classData.stats.health,
                        maxHealth: classData.stats.health,
                        facing: 1,
                        state: 'idle',
                        grounded: false,
                        lastAttack: 0,
                        lastAbility1: 0,
                        lastAbility2: 0,
                        statusEffects: [],
                        kills: 0,
                        deaths: 0
                    };
                    room.scores[playerId] = 0;

                    client.roomId = room.id;
                    client.name = message.name;
                    client.class = message.class;

                    ws.send(JSON.stringify({
                        type: 'roomJoined',
                        room: room.getRoomInfo(),
                        players: room.getPlayersForBroadcast(),
                        scores: room.scores,
                        isHost: room.hostId === playerId,
                        phase: room.phase,
                        currentMap: room.currentMap
                    }));

                    room.broadcast({
                        type: 'playerJoined',
                        player: room.getPlayersForBroadcast()[playerId],
                        players: room.getPlayersForBroadcast()
                    }, playerId);

                    broadcastRoomsList();

                    if (room.phase === 'waiting' && room.canStart()) {
                        room.startCountdown();
                    }
                    break;
                }

                case 'leaveRoom': {
                    const room = rooms.get(client.roomId);
                    if (room) {
                        delete room.players[playerId];
                        delete room.scores[playerId];

                        if (room.getRealPlayerCount() === 0) {
                            rooms.delete(room.id);
                        } else {
                            if (room.hostId === playerId) {
                                room.hostId = Object.keys(room.players)[0];
                            }
                            room.broadcast({
                                type: 'playerLeft',
                                playerId,
                                players: room.getPlayersForBroadcast(),
                                newHostId: room.hostId
                            });

                            if (room.phase === 'countdown' && !room.canStart()) {
                                room.cancelCountdown();
                            }
                        }
                    }

                    client.roomId = null;
                    ws.send(JSON.stringify({ type: 'leftRoom', rooms: getRoomsList() }));
                    broadcastRoomsList();
                    break;
                }

                case 'addBot': {
                    const room = rooms.get(client.roomId);
                    if (room && room.hostId === playerId) {
                        const bot = room.addBot(message.class);
                        if (bot) {
                            room.broadcast({
                                type: 'botAdded',
                                bot: room.getPlayersForBroadcast()[bot.id],
                                players: room.getPlayersForBroadcast()
                            });

                            if (room.phase === 'waiting' && room.canStart()) {
                                room.startCountdown();
                            }
                        }
                    }
                    break;
                }

                case 'removeBot': {
                    const room = rooms.get(client.roomId);
                    if (room && room.hostId === playerId) {
                        if (room.removeBot(message.botId)) {
                            room.broadcast({
                                type: 'botRemoved',
                                botId: message.botId,
                                players: room.getPlayersForBroadcast()
                            });

                            if (room.phase === 'countdown' && !room.canStart()) {
                                room.cancelCountdown();
                            }
                        }
                    }
                    break;
                }

                case 'startGame': {
                    const room = rooms.get(client.roomId);
                    if (room && room.hostId === playerId && room.phase === 'waiting' && room.canStart()) {
                        room.startCountdown();
                    }
                    break;
                }

                case 'input': {
                    const room = rooms.get(client.roomId);
                    if (room) {
                        processPlayerInput(room, playerId, message.input);
                    }
                    break;
                }

                case 'chat': {
                    const room = rooms.get(client.roomId);
                    if (room) {
                        room.broadcast({
                            type: 'chat',
                            playerId,
                            name: client.name,
                            message: message.text.substring(0, 100)
                        });
                    }
                    break;
                }

                case 'getRooms': {
                    ws.send(JSON.stringify({ type: 'roomsList', rooms: getRoomsList() }));
                    break;
                }
            }
        } catch (e) {
            console.error('Error processing message:', e);
        }
    });

    ws.on('close', () => {
        const client = clients.get(playerId);
        if (client && client.roomId) {
            const room = rooms.get(client.roomId);
            if (room) {
                delete room.players[playerId];
                delete room.scores[playerId];

                if (room.getRealPlayerCount() === 0) {
                    rooms.delete(room.id);
                } else {
                    if (room.hostId === playerId) {
                        room.hostId = Object.keys(room.players)[0];
                    }
                    room.broadcast({
                        type: 'playerLeft',
                        playerId,
                        players: room.getPlayersForBroadcast(),
                        newHostId: room.hostId
                    });

                    if (room.phase === 'countdown' && !room.canStart()) {
                        room.cancelCountdown();
                    }
                }
            }
        }
        clients.delete(playerId);
        broadcastRoomsList();
    });
});

// ============================================
// GAME LOOP
// ============================================
let lastUpdate = Date.now();

function gameLoop() {
    const now = Date.now();
    const deltaTime = Math.min((now - lastUpdate) / 1000, 0.05);
    lastUpdate = now;

    for (const room of rooms.values()) {
        if (room.phase === 'playing') {
            updateRoomPhysics(room, deltaTime);

            room.broadcast({
                type: 'gameUpdate',
                players: room.getPlayersForBroadcast(),
                projectiles: room.projectiles,
                effects: room.effects,
                timeRemaining: Math.ceil(room.timeRemaining),
                phase: room.phase
            });
        }
    }
}

setInterval(gameLoop, TICK_INTERVAL);

// ============================================
// INICIAR SERVIDOR
// ============================================
server.listen(PORT, () => {
    console.log(`🎮 Arena Combat Server v2.1 running on port ${PORT}`);
    console.log(`📡 WebSocket ready for connections`);
    console.log(`⚙️  Config loaded from config.js`);
    console.log(`🔒 All cooldowns validated server-side`);
});