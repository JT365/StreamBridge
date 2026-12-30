(function (root) {
  "use strict";

  function intersects(x1, y1, x2, y2, item) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const length = dx * dx + dy * dy;
    const t = length ? Math.max(0, Math.min(1, ((item.x - x1) * dx + (item.y - y1) * dy) / length)) : 0;
    return Math.hypot(x1 + t * dx - item.x, y1 + t * dy - item.y) <= item.radius;
  }

  class FruitGame {
    constructor(width, height, random = Math.random) {
      this.width = width;
      this.height = height;
      this.random = random;
      this.reset();
    }

    reset() {
      this.items = [];
      this.slices = [];
      this.score = 0;
      this.lives = 3;
      this.over = false;
      this.spawnIn = 0.4;
      this.previousTouch = null;
      this.trail = [];
    }

    spawn() {
      const size = Math.min(this.width, this.height);
      const radius = size * (0.055 + this.random() * 0.02);
      this.items.push({
        x: this.width * (0.2 + this.random() * 0.6),
        y: this.height + radius,
        vx: (this.random() - 0.5) * this.width * 0.24,
        vy: -this.height * (1.05 + this.random() * 0.18),
        radius,
        bomb: this.random() < 0.16,
        color: ["#ff5252", "#ffae42", "#72d46b", "#f7d447"][Math.floor(this.random() * 4)]
      });
    }

    update(dt) {
      if (this.over) return;
      this.spawnIn -= dt;
      if (this.spawnIn <= 0) {
        this.spawn();
        this.spawnIn = Math.max(0.35, 0.85 - this.score * 0.008);
      }
      for (const item of this.items) {
        item.x += item.vx * dt;
        item.y += item.vy * dt;
        item.vy += this.height * 1.15 * dt;
      }
      for (const slice of this.slices) {
        slice.x += slice.vx * dt;
        slice.y += slice.vy * dt;
        slice.vy += this.height * 1.15 * dt;
        slice.age += dt;
      }
      this.slices = this.slices.filter((slice) => slice.age < 0.6);
      this.items = this.items.filter((item) => {
        if (item.y <= this.height + item.radius || item.vy < 0) return true;
        if (!item.bomb) this.lives--;
        return false;
      });
      if (this.lives <= 0) this.over = true;
      this.trail = this.trail.filter((point) => (point.age += dt) < 0.18);
    }

    touch(x, y, down) {
      if (!down || this.over) {
        this.previousTouch = null;
        return;
      }
      const previous = this.previousTouch;
      this.previousTouch = { x, y };
      if (!previous) this.trail = [];
      this.trail.push({ x, y, age: 0 });
      if (!previous || (previous.x === x && previous.y === y)) return;
      this.items = this.items.filter((item) => {
        if (!intersects(previous.x, previous.y, x, y, item)) return true;
        if (item.bomb) this.over = true;
        else {
          this.score++;
          for (const side of [-1, 1]) {
            this.slices.push({
              x: item.x, y: item.y, radius: item.radius, color: item.color, side,
              vx: item.vx + side * this.width * 0.12, vy: item.vy - this.height * 0.1, age: 0
            });
          }
        }
        return false;
      });
    }

    draw(ctx) {
      const w = this.width;
      const h = this.height;
      const unit = Math.min(w, h);
      ctx.fillStyle = "#10182b";
      ctx.fillRect(0, 0, w, h);
      ctx.textBaseline = "top";
      ctx.font = `bold ${Math.max(14, unit * 0.07)}px sans-serif`;
      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "left";
      ctx.fillText(`Score: ${this.score}`, unit * 0.04, unit * 0.04);
      ctx.textAlign = "right";
      ctx.fillText(`Lives: ${Math.max(0, this.lives)}`, w - unit * 0.04, unit * 0.04);
      for (const slice of this.slices) {
        ctx.beginPath();
        ctx.arc(slice.x, slice.y, slice.radius, slice.side < 0 ? Math.PI / 2 : -Math.PI / 2,
          slice.side < 0 ? Math.PI * 1.5 : Math.PI / 2);
        ctx.closePath();
        ctx.fillStyle = slice.color;
        ctx.fill();
      }
      for (const item of this.items) {
        ctx.beginPath();
        ctx.arc(item.x, item.y, item.radius, 0, Math.PI * 2);
        ctx.fillStyle = item.bomb ? "#343947" : item.color;
        ctx.fill();
        ctx.strokeStyle = item.bomb ? "#ffb14a" : "#43874d";
        ctx.lineWidth = Math.max(2, item.radius * 0.14);
        ctx.beginPath();
        ctx.moveTo(item.x, item.y - item.radius * 0.8);
        ctx.lineTo(item.x + item.radius * 0.25, item.y - item.radius * 1.25);
        ctx.stroke();
        if (item.bomb) {
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillStyle = "#fff";
          ctx.font = `bold ${item.radius}px sans-serif`;
          ctx.fillText("!", item.x, item.y);
        }
      }
      if (this.trail.length > 1) {
        ctx.beginPath();
        ctx.moveTo(this.trail[0].x, this.trail[0].y);
        for (const point of this.trail.slice(1)) ctx.lineTo(point.x, point.y);
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = Math.max(2, unit * 0.012);
        ctx.lineCap = "round";
        ctx.stroke();
      }
      if (this.over) {
        ctx.fillStyle = "rgba(0, 0, 0, 0.65)";
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = "#fff";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = `bold ${Math.max(18, unit * 0.12)}px sans-serif`;
        ctx.fillText("Game Over", w / 2, h / 2 - unit * 0.07);
        ctx.font = `${Math.max(14, unit * 0.07)}px sans-serif`;
        ctx.fillText(`Score: ${this.score}`, w / 2, h / 2 + unit * 0.08);
      }
    }
  }

  root.FruitGame = FruitGame;
  if (typeof module !== "undefined" && module.exports) module.exports = { FruitGame, intersects };
})(typeof window !== "undefined" ? window : globalThis);
