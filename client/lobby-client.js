/**
 * Lobby client - handles lobby interactions and room management
 */

const socket = io();

// DOM elements
const gameCodeDisplay = document.getElementById('gameCode');
const playerNameInput = document.getElementById('playerNameInput');
const setNameBtn = document.getElementById('setNameBtn');
const playersList = document.getElementById('playersList');
const playerCount = document.getElementById('playerCount');
const startGameBtn = document.getElementById('startGameBtn');
const leaveLobbyBtn = document.getElementById('leaveLobbyBtn');
const lobbyStatus = document.getElementById('lobbyStatus');

// State
let mySocketId = null;
let currentRoomCode = null;
let isHost = false;
let myName = '';

// Parse URL parameters
const urlParams = new URLSearchParams(window.location.search);
const isHostMode = urlParams.get('host') === 'true';
const joinCode = urlParams.get('code');

// Initialize
socket.on('connect', () => {
  mySocketId = socket.id;

  if (isHostMode) {
    // Create new room
    socket.emit('createRoom');
  } else if (joinCode) {
    // Join existing room
    socket.emit('joinRoom', joinCode);
  } else {
    showError('Invalid lobby parameters');
    setTimeout(() => {
      window.location.href = 'index.html';
    }, 2000);
  }
});

// Room created successfully
socket.on('roomCreated', (data) => {
  currentRoomCode = data.code;
  myName = data.playerName;
  isHost = true;
  gameCodeDisplay.textContent = data.code;
  playerNameInput.value = myName;
  startGameBtn.style.display = 'inline-block';
  showStatus(`Room created! Share code: ${data.code}`);
});

// Room joined successfully
socket.on('roomJoined', (data) => {
  currentRoomCode = data.code;
  myName = data.playerName;
  isHost = data.isHost;
  gameCodeDisplay.textContent = data.code;
  playerNameInput.value = myName;

  if (isHost) {
    startGameBtn.style.display = 'inline-block';
  }

  showStatus(`Joined room ${data.code}`);
});

// Failed to join room
socket.on('joinFailed', (data) => {
  showError(data.reason || 'Failed to join room');
  setTimeout(() => {
    window.location.href = 'index.html';
  }, 2000);
});

// Lobby update (player list changed)
socket.on('lobbyUpdate', (data) => {
  updatePlayersList(data.players);

  // Update host status if needed
  const me = data.players.find(p => p.socketId === mySocketId);
  if (me && me.isHost && !isHost) {
    isHost = true;
    startGameBtn.style.display = 'inline-block';
    showStatus('You are now the host!');
  }
});

// Name change result
socket.on('nameChanged', (data) => {
  if (data.success) {
    myName = data.newName;
    playerNameInput.value = myName;
    showStatus('Name changed successfully');
  } else {
    showError(data.reason || 'Failed to change name');
    playerNameInput.value = myName; // Reset to current name
  }
});

// Player kicked
socket.on('kicked', () => {
  showError('You were kicked from the lobby');
  setTimeout(() => {
    window.location.href = 'index.html';
  }, 2000);
});

// Game starting
socket.on('gameStarting', (data) => {
  showStatus('Game starting...');

  // Hide lobby, show game
  document.querySelector('.lobby-page').style.display = 'none';
  document.getElementById('gameContainer').style.display = 'block';

  updateGameStatus('Game starting...');
});

// Error messages
socket.on('error', (data) => {
  showError(data.message || 'An error occurred');
});

// Set name button
setNameBtn.addEventListener('click', () => {
  const newName = playerNameInput.value.trim();
  if (newName.length === 0) {
    showError('Name cannot be empty');
    return;
  }
  if (newName.length > 20) {
    showError('Name must be 20 characters or less');
    return;
  }
  if (newName === myName) {
    showStatus('Name unchanged');
    return;
  }

  socket.emit('setPlayerName', { name: newName });
});

// Enter key on name input
playerNameInput.addEventListener('keypress', (e) => {
  if (e.key === 'Enter') {
    setNameBtn.click();
  }
});

// Start game button
startGameBtn.addEventListener('click', () => {
  socket.emit('startGame');
});

// Leave lobby button
leaveLobbyBtn.addEventListener('click', () => {
  socket.disconnect();
  window.location.href = 'index.html';
});

// Update players list UI
function updatePlayersList(players) {
  playerCount.textContent = players.length;

  playersList.innerHTML = '';

  players.forEach(player => {
    const playerItem = document.createElement('div');
    playerItem.className = 'player-item';

    const playerInfo = document.createElement('div');
    const playerNameSpan = document.createElement('span');
    playerNameSpan.className = 'player-name';
    playerNameSpan.textContent = player.name;
    playerInfo.appendChild(playerNameSpan);

    if (player.isHost) {
      const hostBadge = document.createElement('span');
      hostBadge.className = 'player-badge';
      hostBadge.textContent = 'HOST';
      playerInfo.appendChild(hostBadge);
    }

    playerItem.appendChild(playerInfo);

    // Show kick button if I'm host and this is not me
    if (isHost && player.socketId !== mySocketId) {
      const kickBtn = document.createElement('button');
      kickBtn.className = 'kick-btn';
      kickBtn.textContent = 'Kick';
      kickBtn.addEventListener('click', () => {
        socket.emit('kickPlayer', { socketId: player.socketId });
      });
      playerItem.appendChild(kickBtn);
    }

    playersList.appendChild(playerItem);
  });
}

// Show status message
function showStatus(message) {
  lobbyStatus.textContent = message;
  lobbyStatus.style.color = '#3498db';
  setTimeout(() => {
    lobbyStatus.textContent = '';
  }, 3000);
}

// Show error message
function showError(message) {
  lobbyStatus.textContent = message;
  lobbyStatus.style.color = '#e74c3c';
  setTimeout(() => {
    lobbyStatus.textContent = '';
  }, 5000);
}

// Game state
let isEliminated = false;

// Game event handlers
socket.on('roundStarted', (roundInfo) => {
  console.log('Round started:', roundInfo);

  // Hide continue button
  const continueBtn = document.getElementById('continueBtn');
  if (continueBtn) continueBtn.style.display = 'none';

  // Clear previous results
  const resultEl = document.getElementById('result');
  if (resultEl) {
    resultEl.textContent = '';
    resultEl.className = 'result';
  }

  // Check if we're in the active players
  const myPlayerName = myName;
  if (isEliminated || !roundInfo.activePlayers.includes(myPlayerName)) {
    isEliminated = true;
    updateGameStatus(`Round ${roundInfo.roundNumber} started. You are spectating.`);
    updateInstructions('You are eliminated. Watching active players...');
    const lockInBtn = document.getElementById('lockInBtn');
    if (lockInBtn) lockInBtn.style.display = 'none';
  } else {
    updateGameStatus(`Round ${roundInfo.roundNumber} started! Select your position.`);
    updateInstructions('Click on the plane to select a point, then lock in.');
    const lockInBtn = document.getElementById('lockInBtn');
    if (lockInBtn) lockInBtn.style.display = 'inline-block';
  }

  const roundInfoEl = document.getElementById('round-info');
  if (roundInfoEl) {
    roundInfoEl.textContent = `Round ${roundInfo.roundNumber} | Players: ${roundInfo.activePlayers.join(', ')}`;
  }

  // Start the round on canvas
  if (window.gameCanvas) {
    window.gameCanvas.startRound(roundInfo.cheesePoints, isEliminated);
  }
});

socket.on('selectionConfirmed', (point) => {
  console.log('Selection confirmed:', point);
});

socket.on('selectionsUpdate', (selections) => {
  // Show current selections to spectators
  if (isEliminated && window.gameCanvas) {
    window.gameCanvas.showSpectatorSelections(selections);
  }
});

socket.on('gameStateUpdate', (state) => {
  console.log('Game state update:', state);

  if (state.waitingFor.length > 0) {
    updateGameStatus(`Waiting for: ${state.waitingFor.join(', ')} to lock in...`);
  } else {
    updateGameStatus('All players locked in! Calculating...');
  }

  const roundInfoEl = document.getElementById('round-info');
  if (roundInfoEl) {
    roundInfoEl.textContent = `Round ${state.roundNumber} | Active Players: ${state.activePlayers} | Locked In: ${state.lockedInCount}/${state.activePlayers}`;
  }
});

socket.on('roundResult', (result) => {
  console.log('Round result:', result);

  // Display results on canvas
  if (window.gameCanvas) {
    window.gameCanvas.displayRoundResults(result);
  }

  // Show results text
  displayGameResult(result);

  // Show continue button
  const continueBtn = document.getElementById('continueBtn');
  if (continueBtn) {
    continueBtn.style.display = 'inline-block';
  }
});

socket.on('gameOver', (data) => {
  console.log('Game over:', data);

  const resultEl = document.getElementById('result');
  if (!resultEl) return;

  // Display winner and rankings
  let rankingsHTML = `<h2>🏆 GAME OVER! ${data.winner.toUpperCase()} WINS! 🏆</h2>`;
  rankingsHTML += '<h3>Final Rankings:</h3><ol>';

  data.rankings.forEach(ranking => {
    rankingsHTML += `<li>${ranking.name} - ${ranking.status}</li>`;
  });

  rankingsHTML += '</ol>';
  rankingsHTML += `<button class="btn" onclick="location.reload()">Return to Lobby</button>`;

  resultEl.innerHTML = rankingsHTML;
  resultEl.className = 'result winner';

  updateGameStatus('Game finished!');
  updateInstructions('Check the rankings below!');

  const lockInBtn = document.getElementById('lockInBtn');
  if (lockInBtn) lockInBtn.disabled = true;

  const continueBtn = document.getElementById('continueBtn');
  if (continueBtn) continueBtn.style.display = 'none';
});

// Game button handlers
document.addEventListener('DOMContentLoaded', () => {
  const lockInBtn = document.getElementById('lockInBtn');
  if (lockInBtn) {
    lockInBtn.addEventListener('click', () => {
      if (window.gameCanvas) {
        window.gameCanvas.lockInSelection();
      }
    });
  }

  const continueBtn = document.getElementById('continueBtn');
  if (continueBtn) {
    continueBtn.addEventListener('click', () => {
      socket.emit('continueToNextRound');
    });
  }
});

// Export for game.js
window.gameSocket = {
  emitPoint: (point) => {
    socket.emit('selectPoint', point);
  },
  lockIn: () => {
    socket.emit('lockIn');
  },
  isEliminated: () => isEliminated
};

// Helper functions for game UI
function updateGameStatus(message) {
  const statusEl = document.getElementById('status');
  if (statusEl) {
    statusEl.innerHTML = `<p>${message}</p>`;
  }
}

function updateInstructions(message) {
  const instructionsEl = document.getElementById('instructions');
  if (instructionsEl) {
    instructionsEl.textContent = message;
  }
}

function displayGameResult(result) {
  const resultEl = document.getElementById('result');
  if (!resultEl) return;

  let message = 'Round Results:\n';

  Object.keys(result.scores).forEach(playerId => {
    const score = result.scores[playerId];
    const eliminated = result.eliminated.includes(playerId);
    message += `${playerId}: ${score} point${score !== 1 ? 's' : ''}`;
    if (eliminated) {
      message += ' - ELIMINATED ❌';
    }
    message += '\n';
  });

  resultEl.innerHTML = message.replace(/\n/g, '<br>');
  resultEl.className = 'result';

  if (result.eliminated.includes(myName)) {
    resultEl.classList.add('loser');
    updateInstructions('You have been eliminated! Now spectating...');
    isEliminated = true;
    const lockInBtn = document.getElementById('lockInBtn');
    if (lockInBtn) lockInBtn.style.display = 'none';
  } else if (result.eliminated.length > 0) {
    resultEl.classList.add('winner');
  }
}
