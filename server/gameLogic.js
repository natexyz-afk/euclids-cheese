/**
 * Game logic for Euclid's Cheese
 */

/**
 * Generate cheese points using 2D Gaussian distribution
 * @param {number} count - Number of cheese points to generate
 * @returns {Array} Array of {x, y} cheese points
 */
function generateCheesePoints(count) {
  const cheesePoints = [];
  const variance = 100 * 100; // 100^2
  const maxCoord = 300;

  for (let i = 0; i < count; i++) {
    let x, y;
    // Keep sampling until we get a point within bounds
    do {
      x = gaussianRandom(0, Math.sqrt(variance));
      y = gaussianRandom(0, Math.sqrt(variance));
    } while (Math.abs(x) > maxCoord || Math.abs(y) > maxCoord);

    cheesePoints.push({
      x: Math.round(x),
      y: Math.round(y)
    });
  }

  return cheesePoints;
}

/**
 * Box-Muller transform to generate Gaussian random numbers
 * @param {number} mean - Mean of distribution
 * @param {number} stdDev - Standard deviation
 * @returns {number} Random number from Gaussian distribution
 */
function gaussianRandom(mean, stdDev) {
  const u1 = Math.random();
  const u2 = Math.random();
  const z0 = Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
  return z0 * stdDev + mean;
}

/**
 * Calculate Euclidean distance between two points
 */
function distance(p1, p2) {
  return Math.sqrt((p1.x - p2.x) ** 2 + (p1.y - p2.y) ** 2);
}

/**
 * Calculate scores for all players based on cheese points and the cat (origin)
 * @param {Object} playerPoints - Map of playerId -> {x, y}
 * @param {Array} cheesePoints - Array of cheese point {x, y}
 * @returns {Object} Scoring results
 */
function calculateRoundScores(playerPoints, cheesePoints) {
  const playerIds = Object.keys(playerPoints);
  const scores = {};
  const origin = { x: 0, y: 0 };

  // Initialize scores
  playerIds.forEach(id => {
    scores[id] = 0;
  });

  const details = {
    cheeseWinners: {},
    catLosers: []
  };

  // Score each cheese point
  cheesePoints.forEach((cheese, cheeseIndex) => {
    let minDist = Infinity;
    let closestPlayers = [];

    // Find closest player(s) to this cheese
    playerIds.forEach(playerId => {
      const dist = distance(playerPoints[playerId], cheese);
      if (dist < minDist) {
        minDist = dist;
        closestPlayers = [playerId];
      } else if (dist === minDist) {
        closestPlayers.push(playerId);
      }
    });

    // Award point only if there's a unique closest player
    if (closestPlayers.length === 1) {
      scores[closestPlayers[0]] += 1;
      details.cheeseWinners[cheeseIndex] = closestPlayers[0];
    } else {
      details.cheeseWinners[cheeseIndex] = 'tie';
    }
  });

  // Penalize for being closest to the cat (origin)
  let minDistToCat = Infinity;
  let closestToCat = [];

  playerIds.forEach(playerId => {
    const dist = distance(playerPoints[playerId], origin);
    if (dist < minDistToCat) {
      minDistToCat = dist;
      closestToCat = [playerId];
    } else if (dist === minDistToCat) {
      closestToCat.push(playerId);
    }
  });

  // All closest players lose a point
  closestToCat.forEach(playerId => {
    scores[playerId] -= 1;
    details.catLosers.push(playerId);
  });

  // Determine eliminated players (score = 0)
  const eliminated = playerIds.filter(id => scores[id] === 0);

  return {
    scores,
    eliminated,
    details
  };
}

module.exports = {
  generateCheesePoints,
  calculateRoundScores
};
