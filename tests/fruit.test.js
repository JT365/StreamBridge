const test = require("node:test");
const assert = require("node:assert/strict");
const { FruitGame, intersects } = require("../fruit/game.js");

test("a swipe hits fruit between touch samples and does not score twice", () => {
  const game = new FruitGame(800, 480);
  game.items = [{ x: 100, y: 100, vx: 0, vy: 0, radius: 15, color: "#f00", bomb: false }];
  game.touch(50, 100, true);
  game.touch(150, 100, true);
  game.touch(50, 100, true);
  assert.equal(game.score, 1);
  assert.equal(game.items.length, 0);
  assert.equal(game.slices.length, 2);
  game.update(0.61);
  assert.equal(game.slices.length, 0);
  assert.equal(intersects(0, 0, 10, 0, { x: 5, y: 20, radius: 5 }), false);
});

test("a new touch does not connect to the previous swipe", () => {
  const game = new FruitGame(800, 480);
  game.items = [{ x: 100, y: 100, radius: 15, bomb: false }];
  game.touch(50, 100, true);
  game.touch(50, 100, false);
  game.touch(150, 100, true);
  assert.equal(game.score, 0);
  assert.equal(game.items.length, 1);
});

test("a bomb ends the game and missed fruit costs lives", () => {
  const game = new FruitGame(800, 480);
  game.items = [{ x: 100, y: 100, radius: 15, bomb: true }];
  game.touch(50, 100, true);
  game.touch(150, 100, true);
  assert.equal(game.over, true);
  game.reset();
  game.spawnIn = 10;
  game.items = Array.from({ length: 3 }, () => ({ x: 0, y: 500, vx: 0, vy: 1, radius: 10, bomb: false }));
  game.update(0.01);
  assert.equal(game.lives, 0);
  assert.equal(game.over, true);
  game.reset();
  assert.equal(game.lives, 3);
  assert.equal(game.over, false);
  assert.equal(game.score, 0);
});
