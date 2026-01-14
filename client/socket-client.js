// Socket.io client connection and event handlers

const socket = io();

let myRole = null;
let isEliminated = false;
let currentRoomCode = null;

// Parse URL parameters
const urlParams = new URLSearchParams(window.location.search);
currentRoomCode = urlParams.get('code');

if (!currentRoomCode) {
  alert('No room code provided');
  window.location.href = 'index.html';
}

// Get UI elements
const lockInBtn = document.getElementById('lockInBtn');
const continueBtn = document.getElementById('continueBtn');
const instructionsEl = document.getElementById('instructions');
const roundInfoEl = document.getElementById('round-info');

// Button event listeners
lockInBtn.addEventListener('click', () => {
  window.gameCanvas.lockInSelection();
});

continueBtn.addEventListener('click', () => {
  window.gameSocket.continueToNextRound();
});

// Connection events
socket.on('connect', () => {
  console.log('Connected to server');
  updateStatus('Connected! Loading game...');

  // Note: Players are already in the room from lobby, just waiting for roundStarted event
});

socket.on('disconnect', () => {
  console.log('Disconnected from server');
  updateStatus('Disconnected from server');
});

// Game events
socket.on('gameStateUpdate', (state) => {
  console.log('Game state update:', state);

  // Game in progress
  if (state.waitingFor.length > 0) {
    updateStatus(`Waiting for: ${state.waitingFor.join(', ')} to lock in...`);
  } else {
    updateStatus('All players locked in! Calculating...');
  }

  roundInfoEl.textContent = `Round ${state.roundNumber} | Active Players: ${state.activePlayers} | Locked In: ${state.lockedInCount}/${state.activePlayers}`;
});

socket.on('roundStarted', (roundInfo) => {
  console.log('Round started:', roundInfo);

  // Hide continue button for everyone when new round starts
  continueBtn.style.display = 'none';

  // Clear previous results
  const resultEl = document.getElementById('result');
  resultEl.textContent = '';
  resultEl.className = 'result';

  // Set myRole from active players list if not set yet
  if (!myRole && roundInfo.activePlayers.length > 0) {
    // We'll identify by checking if we're in the active players
    // This is a simplified approach - in production you'd want proper player identification
    myRole = 'Player'; // Generic role for now
  }

  // Check if we're still in the game
  if (isEliminated || (myRole && !roundInfo.activePlayers.includes(myRole))) {
    isEliminated = true;
    updateStatus(`Round ${roundInfo.roundNumber} started. You are spectating.`);
    instructionsEl.textContent = 'You are eliminated. Watching active players...';
    lockInBtn.style.display = 'none';
  } else {
    updateStatus(`Round ${roundInfo.roundNumber} started! Select your position.`);
    instructionsEl.textContent = 'Click on the plane to select a point, then lock in.';
    lockInBtn.style.display = 'inline-block';
  }

  roundInfoEl.textContent = `Round ${roundInfo.roundNumber} | Players: ${roundInfo.activePlayers.join(', ')}`;

  // Start the round on canvas
  window.gameCanvas.startRound(roundInfo.cheesePoints, isEliminated);
});

socket.on('selectionConfirmed', (point) => {
  console.log('Selection confirmed:', point);
});

socket.on('selectionsUpdate', (selections) => {
  // Show current selections to spectators
  if (isEliminated) {
    window.gameCanvas.showSpectatorSelections(selections);
  }
});

socket.on('roundResult', (result) => {
  console.log('Round result:', result);

  // Display results on canvas
  window.gameCanvas.displayRoundResults(result);

  // Show results text and continue button
  displayResult(result);

  // Show continue button (if not game over)
  const continueBtn = document.getElementById('continueBtn');
  if (continueBtn) {
    continueBtn.style.display = 'inline-block';
  }
});

socket.on('gameOver', (data) => {
  console.log('Game over:', data);

  const resultEl = document.getElementById('result');

  // Display winner and rankings
  let rankingsHTML = `<h2>🏆 GAME OVER! ${data.winner.toUpperCase()} WINS! 🏆</h2>`;
  rankingsHTML += '<h3>Final Rankings:</h3><ol>';

  data.rankings.forEach(ranking => {
    rankingsHTML += `<li>${ranking.name} - ${ranking.status}</li>`;
  });

  rankingsHTML += '</ol>';
  rankingsHTML += `<button class="btn" onclick="window.location.href='lobby.html?code=${currentRoomCode}'">Return to Lobby</button>`;

  resultEl.innerHTML = rankingsHTML;
  resultEl.className = 'result winner';

  updateStatus('Game finished!');
  instructionsEl.textContent = 'Check the rankings below!';

  lockInBtn.disabled = true;
  continueBtn.style.display = 'none';
});

// Helper functions
function updateStatus(message) {
  const statusEl = document.getElementById('status');
  statusEl.innerHTML = `<p>${message}</p>`;
}

function displayResult(result) {
  const resultEl = document.getElementById('result');

  // Build result message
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

  // Check if current player was eliminated
  if (result.eliminated.includes(myRole)) {
    resultEl.classList.add('loser');
    instructionsEl.textContent = 'You have been eliminated! Now spectating...';
    isEliminated = true;
    lockInBtn.style.display = 'none';
  } else if (result.eliminated.length > 0) {
    resultEl.classList.add('winner');
  }

  // Don't auto-clear result - wait for continue button
}

// Export for use in game.js
window.gameSocket = {
  emitPoint: (point) => {
    socket.emit('selectPoint', point);
  },
  lockIn: () => {
    socket.emit('lockIn');
  },
  continueToNextRound: () => {
    socket.emit('continueToNextRound');
    // Don't hide button locally - server will broadcast roundStarted which hides it for everyone
  },
  getMyRole: () => myRole,
  isEliminated: () => isEliminated
};
