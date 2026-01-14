/**
 * Manages in-memory game state for Euclid's Cheese
 */
const { generateCheesePoints } = require('./gameLogic');

class GameState {
  constructor() {
    this.players = new Map(); // socketId -> {id: playerId, eliminated: boolean}
    this.activePlayers = new Set(); // Set of non-eliminated playerIds
    this.playerCounter = 0;

    this.currentRound = {
      number: 0,
      cheesePoints: [],
      playerSelections: new Map(), // playerId -> {x, y}
      lockedIn: new Set() // Set of playerIds who have locked in
    };

    this.gameStarted = false;
  }

  addPlayer(socketId) {
    if (this.players.has(socketId)) {
      return this.players.get(socketId).id;
    }

    // Don't allow joining after game starts
    if (this.gameStarted) {
      return 'spectator';
    }

    // Max 10 players
    if (this.playerCounter >= 10) {
      return 'spectator';
    }

    this.playerCounter++;
    const playerId = `player${this.playerCounter}`;

    this.players.set(socketId, {
      id: playerId,
      eliminated: false
    });

    this.activePlayers.add(playerId);

    return playerId;
  }

  removePlayer(socketId) {
    const playerData = this.players.get(socketId);
    if (playerData) {
      this.activePlayers.delete(playerData.id);
      this.players.delete(socketId);
    }
  }

  canStartGame() {
    return this.activePlayers.size >= 2 && !this.gameStarted;
  }

  startNewRound() {
    const numActivePlayers = this.activePlayers.size;

    if (numActivePlayers <= 1) {
      return null; // Game over
    }

    this.currentRound = {
      number: this.currentRound.number + 1,
      cheesePoints: generateCheesePoints(numActivePlayers),
      playerSelections: new Map(),
      lockedIn: new Set()
    };

    this.gameStarted = true;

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

    // Must have a selection to lock in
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

      // Mark player as eliminated
      for (let [socketId, playerData] of this.players.entries()) {
        if (playerData.id === playerId) {
          playerData.eliminated = true;
        }
      }
    });
  }

  getState() {
    return {
      gameStarted: this.gameStarted,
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
}

module.exports = GameState;
