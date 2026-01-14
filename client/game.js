// Canvas game logic and rendering

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

const WIDTH = canvas.width;
const HEIGHT = canvas.height;
const CENTER_X = WIDTH / 2;
const CENTER_Y = HEIGHT / 2;

let currentCheesePoints = [];
let currentSelection = null;
let isLocked = false;

// Convert canvas coordinates to cartesian coordinates
function canvasToCartesian(canvasX, canvasY) {
  return {
    x: canvasX - CENTER_X,
    y: CENTER_Y - canvasY  // Flip y-axis (canvas y increases downward)
  };
}

// Convert cartesian coordinates to canvas coordinates
function cartesianToCanvas(x, y) {
  return {
    canvasX: x + CENTER_X,
    canvasY: CENTER_Y - y
  };
}

// Draw the cartesian plane
function drawPlane() {
  ctx.clearRect(0, 0, WIDTH, HEIGHT);

  // Draw grid
  ctx.strokeStyle = '#e0e0e0';
  ctx.lineWidth = 1;

  // Vertical lines
  for (let x = 0; x <= WIDTH; x += 50) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, HEIGHT);
    ctx.stroke();
  }

  // Horizontal lines
  for (let y = 0; y <= HEIGHT; y += 50) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(WIDTH, y);
    ctx.stroke();
  }

  // Draw axes
  ctx.strokeStyle = '#333';
  ctx.lineWidth = 2;

  // X-axis
  ctx.beginPath();
  ctx.moveTo(0, CENTER_Y);
  ctx.lineTo(WIDTH, CENTER_Y);
  ctx.stroke();

  // Y-axis
  ctx.beginPath();
  ctx.moveTo(CENTER_X, 0);
  ctx.lineTo(CENTER_X, HEIGHT);
  ctx.stroke();

  // Draw origin marker (The Cat)
  ctx.fillStyle = '#ff0000';
  ctx.beginPath();
  ctx.arc(CENTER_X, CENTER_Y, 7, 0, 2 * Math.PI);
  ctx.fill();

  // Label origin
  ctx.fillStyle = '#000';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText('CAT', CENTER_X + 10, CENTER_Y - 10);
}

// Draw a point on the plane
function drawPoint(x, y, color = '#0000ff', radius = 6, label = '') {
  const pos = cartesianToCanvas(x, y);

  // Draw point
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(pos.canvasX, pos.canvasY, radius, 0, 2 * Math.PI);
  ctx.fill();

  // Draw label
  if (label) {
    ctx.fillStyle = '#000';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText(label, pos.canvasX + 10, pos.canvasY - 10);
  }
}

// Draw cheese points
function drawCheesePoints(cheesePoints) {
  cheesePoints.forEach((cheese, index) => {
    drawPoint(cheese.x, cheese.y, '#FFD700', 8, `C${index + 1}`);
  });
}

// Draw player's current selection
function drawSelection(point) {
  if (!point) return;

  const pos = cartesianToCanvas(point.x, point.y);

  // Draw selection circle
  ctx.strokeStyle = '#00ff00';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(pos.canvasX, pos.canvasY, 10, 0, 2 * Math.PI);
  ctx.stroke();

  // Draw crosshair
  ctx.fillStyle = '#00ff00';
  ctx.beginPath();
  ctx.arc(pos.canvasX, pos.canvasY, 4, 0, 2 * Math.PI);
  ctx.fill();

  // Draw coordinates
  ctx.fillStyle = '#000';
  ctx.font = 'bold 12px sans-serif';
  ctx.fillText(`(${point.x}, ${point.y})`, pos.canvasX + 15, pos.canvasY - 15);
}

// Redraw entire scene
function redrawScene() {
  drawPlane();
  if (currentCheesePoints.length > 0) {
    drawCheesePoints(currentCheesePoints);
  }
  if (currentSelection && !isLocked) {
    drawSelection(currentSelection);
  }
}

// Handle canvas click
canvas.addEventListener('click', (event) => {
  // Don't allow selection if eliminated or locked in
  if (isLocked || window.gameSocket.isEliminated()) return;

  const rect = canvas.getBoundingClientRect();
  const canvasX = event.clientX - rect.left;
  const canvasY = event.clientY - rect.top;

  const point = canvasToCartesian(canvasX, canvasY);

  // Round to nearest integer
  point.x = Math.round(point.x);
  point.y = Math.round(point.y);

  console.log('Point selected:', point);

  currentSelection = point;
  redrawScene();

  // Send to server
  window.gameSocket.emitPoint(point);

  // Enable lock-in button
  document.getElementById('lockInBtn').disabled = false;
});

// Clear canvas function
function clearCanvas() {
  currentCheesePoints = [];
  currentSelection = null;
  isLocked = false;
  drawPlane();
}

// Function to start a new round
function startRound(cheesePoints, isSpectator = false) {
  currentCheesePoints = cheesePoints;
  currentSelection = null;
  isLocked = false;
  redrawScene();

  if (!isSpectator) {
    document.getElementById('lockInBtn').disabled = true;
  }
}

// Function to lock in selection
function lockInSelection() {
  if (currentSelection && !isLocked) {
    isLocked = true;
    document.getElementById('lockInBtn').disabled = true;
    window.gameSocket.lockIn();
  }
}

// Function to display round results
function displayRoundResults(result) {
  redrawScene();

  // Draw all player selections
  Object.keys(result.playerSelections).forEach((playerId, index) => {
    const point = result.playerSelections[playerId];
    const colors = ['#3498db', '#e74c3c', '#9b59b6', '#f39c12', '#2ecc71', '#1abc9c', '#34495e', '#e67e22', '#95a5a6', '#d35400'];
    drawPoint(point.x, point.y, colors[index], 8, playerId);
  });
}

// Function to show spectator selections (for eliminated players)
function showSpectatorSelections(selections) {
  redrawScene();

  // Draw current selections from active players
  Object.keys(selections).forEach((playerId, index) => {
    const point = selections[playerId];
    const colors = ['#3498db', '#e74c3c', '#9b59b6', '#f39c12', '#2ecc71', '#1abc9c', '#34495e', '#e67e22', '#95a5a6', '#d35400'];
    // Draw with slight transparency to indicate they're not final
    drawPoint(point.x, point.y, colors[index], 6, playerId);
  });
}

// Initialize
drawPlane();

// Export functions for socket-client to use
window.gameCanvas = {
  startRound,
  lockInSelection,
  displayRoundResults,
  showSpectatorSelections,
  clearCanvas,
  redrawScene
};
