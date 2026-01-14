const express = require('express');
const { createServer } = require('http');
const { Server } = require('socket.io');
const path = require('path');
const { calculateRoundScores } = require('./gameLogic');
const GameRoom = require('./GameRoom');

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer);

const PORT = process.env.PORT || 3000;

// Serve static files from client directory
app.use(express.static(path.join(__dirname, '../client')));

// Store active rooms: code -> GameRoom
const rooms = new Map();

// Helper to get room for a socket
function getRoomForSocket(socket) {
  for (const [code, room] of rooms.entries()) {
    if (room.players.has(socket.id)) {
      return { code, room };
    }
  }
  return null;
}

io.on('connection', (socket) => {
  console.log('Player connected:', socket.id);

  // Create new room (host)
  socket.on('createRoom', () => {
    const room = new GameRoom(socket.id);
    const result = room.addPlayer(socket.id);

    if (result.success) {
      rooms.set(room.code, room);
      socket.join(room.code);

      console.log(`Room created: ${room.code} by ${socket.id}`);

      socket.emit('roomCreated', {
        code: room.code,
        playerName: result.name
      });

      // Send initial lobby state
      io.to(room.code).emit('lobbyUpdate', {
        players: room.getPlayers()
      });
    }
  });

  // Join existing room
  socket.on('joinRoom', (code) => {
    const room = rooms.get(code);

    if (!room) {
      socket.emit('joinFailed', { reason: 'Room not found' });
      return;
    }

    const result = room.addPlayer(socket.id);

    if (result.success) {
      socket.join(code);

      console.log(`${socket.id} joined room ${code} as ${result.name}`);

      socket.emit('roomJoined', {
        code: code,
        playerName: result.name,
        isHost: room.isHost(socket.id)
      });

      // Notify all players in room
      io.to(code).emit('lobbyUpdate', {
        players: room.getPlayers()
      });
    } else {
      socket.emit('joinFailed', { reason: result.reason });
    }
  });

  // Set player name
  socket.on('setPlayerName', (data) => {
    const roomData = getRoomForSocket(socket);
    if (!roomData) return;

    const { code, room } = roomData;
    const result = room.setPlayerName(socket.id, data.name);

    if (result.success) {
      socket.emit('nameChanged', {
        success: true,
        newName: data.name
      });

      // Notify all players in room
      io.to(code).emit('lobbyUpdate', {
        players: room.getPlayers()
      });
    } else {
      socket.emit('nameChanged', {
        success: false,
        reason: result.reason
      });
    }
  });

  // Kick player (host only)
  socket.on('kickPlayer', (data) => {
    const roomData = getRoomForSocket(socket);
    if (!roomData) return;

    const { code, room } = roomData;

    // Only host can kick
    if (!room.isHost(socket.id)) {
      socket.emit('error', { message: 'Only host can kick players' });
      return;
    }

    const targetSocket = io.sockets.sockets.get(data.socketId);
    if (targetSocket) {
      targetSocket.emit('kicked');
      targetSocket.leave(code);
      room.removePlayer(data.socketId);

      console.log(`${data.socketId} kicked from room ${code}`);

      // Update lobby
      io.to(code).emit('lobbyUpdate', {
        players: room.getPlayers()
      });
    }
  });

  // Start game (host only)
  socket.on('startGame', () => {
    const roomData = getRoomForSocket(socket);
    if (!roomData) return;

    const { code, room } = roomData;

    // Only host can start
    if (!room.isHost(socket.id)) {
      socket.emit('error', { message: 'Only host can start the game' });
      return;
    }

    if (!room.canStartGame()) {
      socket.emit('error', { message: 'Cannot start game (need at least 2 players)' });
      return;
    }

    const roundInfo = room.startGame();
    if (roundInfo) {
      console.log(`Game started in room ${code}! Round ${roundInfo.roundNumber}`);
      io.to(code).emit('gameStarting', { code });

      // Send round info after a brief delay
      setTimeout(() => {
        io.to(code).emit('roundStarted', roundInfo);
      }, 1500);
    }
  });

  // Game play events (room-scoped)
  socket.on('selectPoint', (point) => {
    const roomData = getRoomForSocket(socket);
    if (!roomData) return;

    const { code, room } = roomData;
    if (!room.gameState) return;

    const playerId = room.gameState.getPlayerIdBySocket(socket.id);
    console.log(`${playerId} in room ${code} selected point:`, point);

    room.gameState.setPlayerSelection(socket.id, point);

    // Echo back to the player
    socket.emit('selectionConfirmed', point);

    // Broadcast current selections to spectators (eliminated players)
    const currentSelections = room.gameState.getPlayerSelections();
    io.to(code).emit('selectionsUpdate', currentSelections);
  });

  socket.on('lockIn', () => {
    const roomData = getRoomForSocket(socket);
    if (!roomData) return;

    const { code, room } = roomData;
    if (!room.gameState) return;

    const playerId = room.gameState.getPlayerIdBySocket(socket.id);

    if (room.gameState.lockInPlayer(socket.id)) {
      console.log(`${playerId} in room ${code} locked in`);

      // Notify all players about updated lock-in status
      io.to(code).emit('gameStateUpdate', room.gameState.getState());

      // Check if all players have locked in
      if (room.gameState.allPlayersLockedIn()) {
        console.log(`All players locked in room ${code}, calculating scores...`);

        const playerSelections = room.gameState.getPlayerSelections();
        const cheesePoints = room.gameState.currentRound.cheesePoints;

        const result = calculateRoundScores(playerSelections, cheesePoints);

        // Send round results to all players
        io.to(code).emit('roundResult', {
          scores: result.scores,
          eliminated: result.eliminated,
          details: result.details,
          playerSelections: playerSelections,
          cheesePoints: cheesePoints
        });

        // Eliminate players in both room and gameState
        room.eliminatePlayers(result.eliminated, room.gameState.currentRound.number);

        // Check for winner
        const winner = room.gameState.getWinner();
        if (winner) {
          console.log(`Game over in room ${code}! Winner: ${winner}`);
          const rankings = room.getRankings();
          io.to(code).emit('gameOver', { winner, rankings });
        }
      }
    }
  });

  socket.on('continueToNextRound', () => {
    const roomData = getRoomForSocket(socket);
    if (!roomData) return;

    const { code, room } = roomData;
    if (!room.gameState) return;

    const winner = room.gameState.getWinner();
    if (!winner) {
      const nextRound = room.gameState.startNewRound();
      if (nextRound) {
        console.log(`Starting round ${nextRound.roundNumber} in room ${code}`);
        io.to(code).emit('roundStarted', nextRound);
      }
    }
  });

  socket.on('disconnect', () => {
    console.log('Player disconnected:', socket.id);

    const roomData = getRoomForSocket(socket);
    if (roomData) {
      const { code, room } = roomData;
      const playerId = room.gameState ? room.gameState.getPlayerIdBySocket(socket.id) : null;

      room.removePlayer(socket.id);

      console.log(`Player ${playerId || socket.id} left room ${code}`);

      // If room is empty, delete it
      if (room.players.size === 0) {
        rooms.delete(code);
        console.log(`Room ${code} deleted (empty)`);
      } else {
        // Update remaining players
        io.to(code).emit('lobbyUpdate', {
          players: room.getPlayers()
        });

        if (room.gameState) {
          io.to(code).emit('gameStateUpdate', room.gameState.getState());
        }
      }
    }
  });
});

httpServer.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
