/**
 * Manages a single game room (lobby + active game)
 */
const { generateCheesePoints, calculateRoundScores } = require('./gameLogic');

function generateGameCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // Avoid confusing chars
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

class GameRoom {
  constructor(hostSocketId) {
    this.code = generateGameCode();
    this.hostSocketId = hostSocketId;
    this.players = new Map(); // socketId -> {name, eliminated, eliminationRound}
    this.gameState = null;
    this.gameStarted = false;
    this.eliminationOrder = []; // Track elimination order for rankings
  }

  addPlayer(socketId, defaultName) {
    if (this.players.size >= 10) {
      return { success: false, reason: 'Room is full' };
    }

    if (this.gameStarted) {
      return { success: false, reason: 'Game already started' };
    }

    // Generate unique default name
    let playerNum = this.players.size + 1;
    let name = defaultName || `Player${playerNum}`;

    // Ensure unique name
    while (this.isNameTaken(name)) {
      playerNum++;
      name = `Player${playerNum}`;
    }

    this.players.set(socketId, {
      name: name,
      eliminated: false,
      eliminationRound: null
    });

    return { success: true, name: name };
  }

  removePlayer(socketId) {
    this.players.delete(socketId);

    // If host leaves, assign new host
    if (socketId === this.hostSocketId && this.players.size > 0) {
      this.hostSocketId = Array.from(this.players.keys())[0];
    }
  }

  setPlayerName(socketId, newName) {
    if (newName.length > 20 || newName.length === 0) {
      return { success: false, reason: 'Name must be 1-20 characters' };
    }

    if (this.isNameTaken(newName, socketId)) {
      return { success: false, reason: 'Name already taken' };
    }

    const player = this.players.get(socketId);
    if (player) {
      player.name = newName;
      return { success: true };
    }

    return { success: false, reason: 'Player not found' };
  }

  isNameTaken(name, excludeSocketId = null) {
    for (const [socketId, player] of this.players.entries()) {
      if (socketId !== excludeSocketId && player.name === name) {
        return true;
      }
    }
    return false;
  }

  isHost(socketId) {
    return socketId === this.hostSocketId;
  }

  getPlayers() {
    const playerList = [];
    for (const [socketId, player] of this.players.entries()) {
      playerList.push({
        socketId,
        name: player.name,
        isHost: socketId === this.hostSocketId,
        eliminated: player.eliminated
      });
    }
    return playerList;
  }

  canStartGame() {
    return !this.gameStarted && this.players.size >= 2;
  }

  startGame() {
    if (!this.canStartGame()) {
      return null;
    }

    this.gameStarted = true;
    this.gameState = new GameState(this.players);
    this.eliminationOrder = [];

    return this.gameState.startNewRound();
  }

  eliminatePlayers(playerIds, roundNumber) {
    playerIds.forEach(playerId => {
      const player = this.players.get(playerId);
      if (player && !player.eliminated) {
        player.eliminated = true;
        player.eliminationRound = roundNumber;
        this.eliminationOrder.push({ playerId, name: player.name, round: roundNumber });
      }
    });

    if (this.gameState) {
      this.gameState.eliminatePlayers(playerIds);
    }
  }

  getRankings() {
    // Return players in reverse elimination order (winner first)
    const rankings = [];

    // Winner (last player standing)
    for (const [socketId, player] of this.players.entries()) {
      if (!player.eliminated) {
        rankings.push({
          rank: 1,
          name: player.name,
          status: 'Winner'
        });
      }
    }

    // Eliminated players in reverse order
    const eliminated = [...this.eliminationOrder].reverse();
    eliminated.forEach((elim, index) => {
      rankings.push({
        rank: index + 2,
        name: elim.name,
        status: `Eliminated Round ${elim.round}`
      });
    });

    return rankings;
  }

  resetForNewGame() {
    this.gameStarted = false;
    this.gameState = null;
    this.eliminationOrder = [];

    // Reset all players
    for (const player of this.players.values()) {
      player.eliminated = false;
      player.eliminationRound = null;
    }
  }
}

// Simplified GameState for room context
class GameState {
  constructor(playersMap) {
    this.players = new Map(); // socketId -> {id: playerName, eliminated: boolean}
    this.activePlayers = new Set();

    // Initialize from room's players
    for (const [socketId, playerData] of playersMap.entries()) {
      this.players.set(socketId, {
        id: playerData.name,
        eliminated: false
      });
      this.activePlayers.add(playerData.name);
    }

    this.currentRound = {
      number: 0,
      cheesePoints: [],
      playerSelections: new Map(),
      lockedIn: new Set()
    };
  }

  startNewRound() {
    const numActivePlayers = this.activePlayers.size;

    if (numActivePlayers <= 1) {
      return null;
    }

    this.currentRound = {
      number: this.currentRound.number + 1,
      cheesePoints: generateCheesePoints(numActivePlayers),
      playerSelections: new Map(),
      lockedIn: new Set()
    };

    return {
      roundNumber: this.currentRound.number,
      cheesePoints: this.currentRound.cheesePoints,
      activePlayers: Array.from(this.activePlayers)
    };
  }

  setPlayerSelection(socketId, point) {
    const playerData = this.players.get(socketId);
    if (!playerData || playerData.eliminated) {
      return false;
    }

    this.currentRound.playerSelections.set(playerData.id, point);
    return true;
  }

  lockInPlayer(socketId) {
    const playerData = this.players.get(socketId);
    if (!playerData || playerData.eliminated) {
      return false;
    }

    if (!this.currentRound.playerSelections.has(playerData.id)) {
      return false;
    }

    this.currentRound.lockedIn.add(playerData.id);
    return true;
  }

  allPlayersLockedIn() {
    return this.currentRound.lockedIn.size === this.activePlayers.size;
  }

  getPlayerSelections() {
    const selections = {};
    this.currentRound.playerSelections.forEach((point, playerId) => {
      selections[playerId] = point;
    });
    return selections;
  }

  eliminatePlayers(playerIds) {
    playerIds.forEach(playerId => {
      this.activePlayers.delete(playerId);

      for (let [socketId, playerData] of this.players.entries()) {
        if (playerData.id === playerId) {
          playerData.eliminated = true;
        }
      }
    });
  }

  getPlayerIdBySocket(socketId) {
    const playerData = this.players.get(socketId);
    return playerData ? playerData.id : null;
  }

  isPlayerEliminated(socketId) {
    const playerData = this.players.get(socketId);
    return playerData ? playerData.eliminated : true;
  }

  getWinner() {
    if (this.activePlayers.size === 1) {
      return Array.from(this.activePlayers)[0];
    }
    return null;
  }

  getState() {
    return {
      gameStarted: true,
      totalPlayers: this.players.size,
      activePlayers: this.activePlayers.size,
      roundNumber: this.currentRound.number,
      lockedInCount: this.currentRound.lockedIn.size,
      waitingFor: Array.from(this.activePlayers).filter(
        id => !this.currentRound.lockedIn.has(id)
      )
    };
  }

  getRoundInfo() {
    return {
      roundNumber: this.currentRound.number,
      cheesePoints: this.currentRound.cheesePoints,
      activePlayers: Array.from(this.activePlayers)
    };
  }
}

module.exports = GameRoom;
