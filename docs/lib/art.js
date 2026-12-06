/**
 * Scene artwork — canvas port of the two compositions prototyped in Python
 * (worker/image.py and the corridor variant). Deterministic: the same prompt
 * always yields the same frame, so a scene's look is stable between previews.
 *
 * This is procedural storyboard art, not a generated image, and the studio
 * labels it as such.
 */
(function (global) {
  "use strict";

  function hash(str) {
    var h = 2166136261 >>> 0;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
  }

  function rngFrom(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function rgb(c, a) {
    return a === undefined
      ? "rgb(" + c[0] + "," + c[1] + "," + c[2] + ")"
      : "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + a + ")";
  }

  var noiseTile = null;
  function grainPattern(ctx) {
    if (!noiseTile) {
      var size = 160;
      var c = document.createElement("canvas");
      c.width = c.height = size;
      var g = c.getContext("2d");
      var img = g.createImageData(size, size);
      var rnd = rngFrom(99);
      for (var i = 0; i < img.data.length; i += 4) {
        var v = 150 + Math.floor(rnd() * 105);
        img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
        img.data[i + 3] = 16;
      }
      g.putImageData(img, 0, 0);
      noiseTile = c;
    }
    return ctx.createPattern(noiseTile, "repeat");
  }

  function finish(ctx, w, h, rnd) {
    ctx.fillStyle = grainPattern(ctx);
    ctx.fillRect(0, 0, w, h);
    var vg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.22, w / 2, h / 2, Math.max(w, h) * 0.74);
    vg.addColorStop(0, "rgba(0,0,0,0)");
    vg.addColorStop(1, "rgba(0,0,0,0.8)");
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, w, h);
  }

  /** Doorway with a figure standing in the light. */
  function drawDoorway(ctx, w, h, rnd, base, light, wall) {
    var horizon = h * 0.62;
    ctx.fillStyle = rgb([base[0] + 15, base[1] + 15, base[2] + 15]);
    ctx.fillRect(0, 0, w, horizon);
    ctx.fillStyle = rgb([Math.max(0, base[0] - 6), Math.max(0, base[1] - 6), Math.max(0, base[2] - 6)]);
    ctx.fillRect(0, horizon, w, h - horizon);

    var vx = w * (0.42 + rnd() * 0.16), vy = horizon - h * 0.1;
    ctx.strokeStyle = "rgba(255,255,255,0.05)";
    ctx.lineWidth = 1;
    for (var i = -4; i < 6; i++) {
      var x = w * 0.5 + i * w * 0.16;
      ctx.beginPath(); ctx.moveTo(vx, vy); ctx.lineTo(x, h); ctx.stroke();
    }

    var dw = w * (0.12 + rnd() * 0.07);
    var dh = h * (0.42 + rnd() * 0.14);
    var dx = vx - dw / 2 + (rnd() - 0.5) * w * 0.12;
    var dy = vy + h * 0.02;

    var glow = ctx.createRadialGradient(dx + dw / 2, dy + dh / 2, 0, dx + dw / 2, dy + dh / 2, dw * 1.6);
    glow.addColorStop(0, rgb(light, 0.34));
    glow.addColorStop(0.5, rgb(light, 0.12));
    glow.addColorStop(1, rgb(light, 0));
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.ellipse(dx + dw / 2, dy + dh / 2, dw * 1.6, dh * 1.35, 0, 0, Math.PI * 2);
    ctx.fill();

    // light spill on the floor
    ctx.fillStyle = rgb(light, 0.12);
    ctx.beginPath();
    ctx.moveTo(dx, dy + dh); ctx.lineTo(dx + dw, dy + dh);
    ctx.lineTo(dx + dw * 1.9, h); ctx.lineTo(dx - dw * 0.9, h);
    ctx.closePath(); ctx.fill();

    ctx.fillStyle = "rgb(8,8,10)";
    ctx.fillRect(dx - 7, dy - 7, dw + 14, dh + 14);
    var door = ctx.createLinearGradient(0, dy, 0, dy + dh);
    door.addColorStop(0, rgb([light[0] * 0.65 | 0, light[1] * 0.65 | 0, light[2] * 0.65 | 0]));
    door.addColorStop(1, rgb(light));
    ctx.fillStyle = door;
    ctx.fillRect(dx, dy, dw, dh);

    // figure
    var fx = dx + dw * (0.42 + rnd() * 0.16);
    var fh = dh * (0.66 + rnd() * 0.12);
    var headR = fh * 0.062;
    var fy = dy + dh - fh;
    var shoulderY = fy + headR * 2.15;
    var hipY = fy + fh * 0.58;
    ctx.fillStyle = "rgb(4,4,6)";
    ctx.beginPath(); ctx.arc(fx, fy + headR, headR, 0, Math.PI * 2); ctx.fill();
    ctx.fillRect(fx - headR * 0.42, fy + headR * 1.8, headR * 0.84, shoulderY - (fy + headR * 1.8) + 2);
    ctx.beginPath();
    ctx.moveTo(fx - headR * 2.6, shoulderY); ctx.lineTo(fx + headR * 2.6, shoulderY);
    ctx.lineTo(fx + headR * 1.95, hipY); ctx.lineTo(fx - headR * 1.95, hipY);
    ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(fx - headR * 2.0, hipY - 2); ctx.lineTo(fx + headR * 2.0, hipY - 2);
    ctx.lineTo(fx + headR * 1.8, dy + dh); ctx.lineTo(fx - headR * 1.8, dy + dh);
    ctx.closePath(); ctx.fill();

    // one framed detail on the wall
    if (rnd() > 0.35) {
      var px = w * (0.06 + rnd() * 0.12), py = h * (0.18 + rnd() * 0.14);
      ctx.strokeStyle = rgb(wall, 0.85);
      ctx.lineWidth = Math.max(1.5, w / 340);
      ctx.strokeRect(px, py, w * 0.07, h * 0.12);
    }

    // fog
    var fog = ctx.createLinearGradient(0, horizon - h * 0.08, 0, h);
    fog.addColorStop(0, rgb(light, 0));
    fog.addColorStop(0.4, rgb(light, 0.05));
    fog.addColorStop(1, rgb(light, 0.02));
    ctx.fillStyle = fog;
    ctx.fillRect(0, horizon - h * 0.08, w, h - horizon + h * 0.08);
  }

  /** Corridor receding to a lit end. */
  function drawCorridor(ctx, w, h, rnd, base, light, wall) {
    ctx.fillStyle = rgb([base[0] + 6, base[1] + 6, base[2] + 6]);
    ctx.fillRect(0, 0, w, h);

    var vy = h * 0.55;
    var vx = w * (0.45 + rnd() * 0.1);
    var nw = w * 0.06, nh = h * 0.12;

    ctx.fillStyle = rgb(wall, 0.8);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(vx - nw, vy - nh); ctx.lineTo(vx - nw, vy + nh); ctx.lineTo(0, h); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(w, 0); ctx.lineTo(vx + nw, vy - nh); ctx.lineTo(vx + nw, vy + nh); ctx.lineTo(w, h); ctx.closePath(); ctx.fill();

    ctx.fillStyle = rgb([Math.max(0, base[0] - 4), Math.max(0, base[1] - 4), Math.max(0, base[2] - 4)]);
    ctx.beginPath(); ctx.moveTo(0, h); ctx.lineTo(vx - nw, vy + nh); ctx.lineTo(vx + nw, vy + nh); ctx.lineTo(w, h); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(vx - nw, vy - nh); ctx.lineTo(vx + nw, vy - nh); ctx.lineTo(w, 0); ctx.closePath(); ctx.fill();

    var glow = ctx.createRadialGradient(vx, vy, 0, vx, vy, w * 0.34);
    glow.addColorStop(0, rgb(light, 0.4));
    glow.addColorStop(0.5, rgb(light, 0.12));
    glow.addColorStop(1, rgb(light, 0));
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.ellipse(vx, vy, w * 0.34, h * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();

    var door = ctx.createLinearGradient(0, vy - nh, 0, vy + nh);
    door.addColorStop(0, rgb([light[0] * 0.7 | 0, light[1] * 0.7 | 0, light[2] * 0.7 | 0]));
    door.addColorStop(1, rgb(light));
    ctx.fillStyle = door;
    ctx.fillRect(vx - w * 0.045, vy - h * 0.1, w * 0.09, h * 0.2);

    ctx.strokeStyle = "rgba(255,255,255,0.06)";
    ctx.lineWidth = 1;
    for (var i = 1; i < 9; i++) {
      var t = i / 9;
      var y = vy + nh + (h - (vy + nh)) * Math.pow(t, 1.6);
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }

    var fog = ctx.createLinearGradient(0, vy - h * 0.05, 0, h);
    fog.addColorStop(0, rgb(light, 0.06));
    fog.addColorStop(1, rgb(light, 0));
    ctx.fillStyle = fog;
    ctx.fillRect(0, vy - h * 0.05, w, h);
  }

  function draw(canvas, prompt) {
    var w = canvas.width, h = canvas.height;
    var ctx = canvas.getContext("2d");
    var seed = hash(prompt || "empty room");
    var rnd = rngFrom(seed);

    var base = [12 + (rnd() * 8 | 0), 12 + (rnd() * 6 | 0), 16 + (rnd() * 8 | 0)];
    var light = [150 + (rnd() * 60 | 0), 120 + (rnd() * 45 | 0), 85 + (rnd() * 40 | 0)];
    var wall = [18 + (rnd() * 16 | 0), 14 + (rnd() * 12 | 0), 16 + (rnd() * 12 | 0)];

    ctx.save();
    if (seed % 3 === 0) drawCorridor(ctx, w, h, rnd, base, light, wall);
    else drawDoorway(ctx, w, h, rnd, base, light, wall);
    finish(ctx, w, h, rnd);
    ctx.restore();
    return canvas;
  }

  /** Draws a scene frame with a slow push-in, used by the video renderer. */
  function drawFrame(canvas, source, progress, subtitle) {
    var ctx = canvas.getContext("2d");
    var w = canvas.width, h = canvas.height;
    var zoom = 1 + 0.05 * progress;
    var sw = source.width / zoom, sh = source.height / zoom;
    var sx = (source.width - sw) / 2, sy = (source.height - sh) / 2;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(source, sx, sy, sw, sh, 0, 0, w, h);

    if (subtitle) {
      var fs = Math.round(h * 0.031);
      ctx.font = "600 " + fs + "px ui-sans-serif, system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      var maxWidth = w * 0.82;
      var words = subtitle.split(" ");
      var lines = [], line = "";
      for (var i = 0; i < words.length; i++) {
        var test = line ? line + " " + words[i] : words[i];
        if (ctx.measureText(test).width > maxWidth && line) { lines.push(line); line = words[i]; }
        else line = test;
      }
      if (line) lines.push(line);
      lines = lines.slice(0, 3);
      var baseY = h - Math.round(h * 0.06);
      for (var l = lines.length - 1; l >= 0; l--) {
        var y = baseY - (lines.length - 1 - l) * fs * 1.35;
        ctx.lineWidth = Math.max(3, fs * 0.16);
        ctx.strokeStyle = "rgba(0,0,0,0.85)";
        ctx.strokeText(lines[l], w / 2, y);
        ctx.fillStyle = "#F2F0EC";
        ctx.fillText(lines[l], w / 2, y);
      }
    }
    return canvas;
  }

  global.HorrifyArt = { draw: draw, drawFrame: drawFrame, hash: hash };
})(typeof window !== "undefined" ? window : globalThis);
