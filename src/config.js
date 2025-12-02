// ============================================
// CONFIGURAÇÕES DO SERVIDOR ARENA COMBAT
// Todas as configurações do jogo em um só lugar
// O frontend recebe essas configs do servidor
// ============================================

module.exports = {
    // ============================================
    // SERVIDOR
    // ============================================
    server: {
        port: 3001,
        tickRate: 60, // Updates por segundo
        tickInterval: 1000 / 60
    },

    // ============================================
    // REGRAS DO JOGO
    // ============================================
    game: {
        minPlayersToStart: 2,
        maxPlayersPerRoom: 8,
        countdownSeconds: 5,
        roundTime: 90, // Segundos por round
        respawnDelay: 3000, // ms
        pointsPerKill: 1,
        pointsPerRoundWin: 3
    },

    // ============================================
    // FÍSICA
    // ============================================
    physics: {
        gravity: 1400,
        maxFallSpeed: 900,
        groundFriction: 0.85,
        airFriction: 0.98,
        jumpForce: -750,
        knockbackDecay: 0.7
    },

    // ============================================
    // CLASSES
    // ============================================
    classes: {
        warrior: {
            name: 'Guerreiro',
            description: 'Tanque corpo-a-corpo com alta vida e investida devastadora',
            icon: '⚔️',
            stats: {
                health: 150,
                speed: 280,
                attackDamage: 25,
                attackRange: 58,
                attackCooldown: 400
            },
            abilities: {
                primary: {
                    name: 'Investida',
                    key: 'Q',
                    icon: '💨',
                    description: 'Avança rapidamente causando dano',
                    cooldown: 3000,
                    damage: 40,
                    range: 200,
                    type: 'dash',
                    dashSpeed: 800,
                    dashDuration: 300
                },
                secondary: {
                    name: 'Escudo',
                    key: 'E',
                    icon: '🛡️',
                    description: 'Bloqueia o próximo ataque recebido',
                    cooldown: 8000,
                    duration: 2000,
                    type: 'shield'
                }
            },
            color: '#e74c3c'
        },

        mage: {
            name: 'Mago',
            description: 'Atacante à distância com bolas de fogo e teleporte',
            icon: '🔮',
            stats: {
                health: 80,
                speed: 250,
                attackDamage: 15,
                attackRange: 58,
                attackCooldown: 600
            },
            abilities: {
                primary: {
                    name: 'Bola de Fogo',
                    key: 'Q',
                    icon: '🔥',
                    description: 'Lança um projétil de fogo explosivo',
                    cooldown: 2000,
                    damage: 45,
                    range: 400,
                    speed: 600,
                    type: 'projectile',
                    projectileType: 'fireball'
                },
                secondary: {
                    name: 'Teleporte',
                    key: 'E',
                    icon: '✨',
                    description: 'Teleporta instantaneamente para frente',
                    cooldown: 6000,
                    range: 250,
                    type: 'teleport'
                }
            },
            color: '#9b59b6'
        },

        rogue: {
            name: 'Ladino',
            description: 'Assassino rápido com dano crítico nas costas',
            icon: '🗡️',
            stats: {
                health: 100,
                speed: 350,
                attackDamage: 35,
                attackRange: 58,
                attackCooldown: 300
            },
            abilities: {
                primary: {
                    name: 'Golpe nas Costas',
                    key: 'Q',
                    icon: '🎯',
                    description: 'Ataque que causa 50% mais dano pelas costas',
                    cooldown: 4000,
                    damage: 60,
                    range: 80,
                    type: 'backstab',
                    backstabMultiplier: 1.5
                },
                secondary: {
                    name: 'Invisibilidade',
                    key: 'E',
                    icon: '👻',
                    description: 'Fica invisível para os inimigos',
                    cooldown: 10000,
                    duration: 3000,
                    type: 'stealth'
                }
            },
            color: '#2ecc71'
        },

        paladin: {
            name: 'Paladino',
            description: 'Híbrido equilibrado com cura e dano em área',
            icon: '🛡️',
            stats: {
                health: 120,
                speed: 260,
                attackDamage: 20,
                attackRange: 58,
                attackCooldown: 500
            },
            abilities: {
                primary: {
                    name: 'Martelo Divino',
                    key: 'Q',
                    icon: '🔨',
                    description: 'Golpeia o chão causando dano em área',
                    cooldown: 5000,
                    damage: 35,
                    radius: 100,
                    type: 'aoe'
                },
                secondary: {
                    name: 'Cura Sagrada',
                    key: 'E',
                    icon: '💚',
                    description: 'Recupera pontos de vida',
                    cooldown: 12000,
                    healAmount: 50,
                    type: 'heal'
                }
            },
            color: '#f1c40f'
        }
    },

    // ============================================
    // MAPAS
    // ============================================
    maps: {
        coliseum: {
            name: 'Coliseu',
            description: 'Arena clássica de gladiadores',
            width: 1200,
            height: 700,
            theme: 'stone',
            bgColors: ['#2c3e50', '#34495e', '#1a252f'],
            spawnPoints: [
                { x: 100, y: 600 }, { x: 1100, y: 600 }, { x: 600, y: 250 }, { x: 300, y: 400 },
                { x: 900, y: 400 }, { x: 200, y: 600 }, { x: 1000, y: 600 }, { x: 600, y: 500 }
            ],
            platforms: [
                { x: 450, y: 300, width: 300, height: 20 },
                { x: 200, y: 450, width: 150, height: 20 },
                { x: 850, y: 450, width: 150, height: 20 },
                { x: 550, y: 550, width: 100, height: 20 },
                { x: 300, y: 200, width: 100, height: 20 },
                { x: 800, y: 200, width: 100, height: 20 }
            ],
            walls: [
                { x: 0, y: 0, width: 20, height: 700 },
                { x: 1180, y: 0, width: 20, height: 700 },
                { x: 0, y: 0, width: 1200, height: 20 },
                { x: 580, y: 320, width: 40, height: 80 }
            ],
            ground: { x: 0, y: 680, width: 1200, height: 20 },
            hazards: []
        },

        volcano: {
            name: 'Vulcão',
            description: 'Plataformas sobre lava ardente',
            width: 1200,
            height: 700,
            theme: 'fire',
            bgColors: ['#1a0a00', '#4a1a00', '#2d0f00'],
            spawnPoints: [
                { x: 100, y: 200 }, { x: 1100, y: 200 }, { x: 300, y: 450 }, { x: 900, y: 450 },
                { x: 600, y: 150 }, { x: 150, y: 550 }, { x: 1050, y: 550 }, { x: 600, y: 300 }
            ],
            platforms: [
                { x: 100, y: 250, width: 200, height: 20 },
                { x: 900, y: 250, width: 200, height: 20 },
                { x: 450, y: 350, width: 300, height: 20 },
                { x: 250, y: 500, width: 150, height: 20 },
                { x: 800, y: 500, width: 150, height: 20 },
                { x: 500, y: 200, width: 200, height: 20 },
                { x: 0, y: 600, width: 200, height: 100 },
                { x: 1000, y: 600, width: 200, height: 100 }
            ],
            walls: [
                { x: 0, y: 0, width: 20, height: 600 },
                { x: 1180, y: 0, width: 20, height: 600 },
                { x: 0, y: 0, width: 1200, height: 20 }
            ],
            ground: null,
            hazards: [
                { x: 200, y: 650, width: 800, height: 50, damage: 50, type: 'lava' }
            ]
        },

        castle: {
            name: 'Castelo',
            description: 'Salão do trono com fosso mortal',
            width: 1200,
            height: 700,
            theme: 'medieval',
            bgColors: ['#1a1a2e', '#16213e', '#0f0f23'],
            spawnPoints: [
                { x: 100, y: 600 }, { x: 1100, y: 600 }, { x: 200, y: 300 }, { x: 1000, y: 300 },
                { x: 600, y: 200 }, { x: 400, y: 350 }, { x: 800, y: 350 }, { x: 600, y: 450 }
            ],
            platforms: [
                { x: 0, y: 650, width: 350, height: 50 },
                { x: 850, y: 650, width: 350, height: 50 },
                { x: 150, y: 500, width: 200, height: 20 },
                { x: 850, y: 500, width: 200, height: 20 },
                { x: 100, y: 350, width: 250, height: 20 },
                { x: 850, y: 350, width: 250, height: 20 },
                { x: 400, y: 400, width: 400, height: 20 },
                { x: 500, y: 250, width: 200, height: 20 },
                { x: 300, y: 550, width: 100, height: 20 },
                { x: 800, y: 550, width: 100, height: 20 }
            ],
            walls: [
                { x: 0, y: 0, width: 20, height: 700 },
                { x: 1180, y: 0, width: 20, height: 700 },
                { x: 0, y: 0, width: 1200, height: 20 },
                { x: 350, y: 420, width: 20, height: 100 },
                { x: 830, y: 420, width: 20, height: 100 }
            ],
            ground: null,
            hazards: [
                { x: 350, y: 680, width: 500, height: 20, damage: 100, type: 'pit' }
            ]
        }
    },

    // ============================================
    // COMBATE
    // ============================================
    combat: {
        swordLength: 58,
        swordHitRadius: 38,
        swordAnimationDuration: 280,
        knockback: {
            horizontal: { x: 200, y: -100 },
            vertical: { x: 100, y: -250 }
        }
    },

    // ============================================
    // BOTS
    // ============================================
    bots: {
        names: [
            'ShadowBlade', 'FireMaster', 'IronWall', 'SwiftStrike',
            'DarkKnight', 'StormBringer', 'FrostBite', 'ThunderFist',
            'SilentArrow', 'DragonSlayer', 'NightHunter', 'BlazeFury'
        ],
        ai: {
            decisionInterval: { min: 120, max: 300 }, // ms
            aggroRange: 400,
            attackRange: 50,
            jumpChance: 0.06,
            attackChance: 0.45,
            ability1Chance: 0.1,
            ability2Chance: 0.08,
            lowHealthThreshold: 0.35
        }
    },

    // ============================================
    // EFEITOS VISUAIS (enviados ao cliente)
    // ============================================
    effects: {
        slash: { duration: 200 },
        swordSlash: { duration: 280 },
        explosion: { duration: 300 },
        damage: { duration: 800 },
        heal: { duration: 500 },
        block: { duration: 300 },
        teleport: { duration: 300 },
        death: { duration: 1000 },
        shield: { duration: 2000 },
        hammer: { duration: 500 }
    }
};