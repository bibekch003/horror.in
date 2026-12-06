/**
 * Scene artwork — canvas port of worker/image.py PlaceholderArt.
 *
 * Deterministic: the same prompt always yields the same frame, so a scene's
 * look is stable between previews. This is procedural storyboard art, not a
 * generated image, and the studio labels it as such.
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

  var noiseTile = null;
  function grainPattern(ctx) {
    if (!noiseTile) {
      var size = 180;
      var c = document.createElement("canvas");
      c.width = c.height = size;
      var g = c.getContext("2d");
      var img = g.createImageData(size, size);
      var rnd = rngFrom(99);
      for (var i = 0; i < img.data.length; i += 4) {
        var v = 150 + Math.floor(rnd() * 105);
        img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
        img.data[i + 3] = 18;
      }
      g.putImageData(img, 0, 0);
      noiseTile = c;
    }
    return ctx.createPattern(noiseTile, "repeat");
  }

  function draw(canvas, prompt, opts) {
    opts = opts || {};
    var w = canvas.width, h = canvas.height;
    var ctx = canvas.getContext("2d");
    var seed = hash(prompt || "empty room");
    var rnd = rngFrom(seed);

    var base = [10 + Math.floor(rnd() * 12), 11 + Math.floor(rnd() * 10), 13 + Math.floor(rnd() * 12)];
    var accent = [40 + Math.floor(rnd() * 50), 14 + Math.floor(rnd() * 26), 16 + Math.floor(rnd() * 26)];
    var glow = [120 + Math.floor(rnd() * 70), 90 + Math.floor(rnd() * 50), 70 + Math.floor(rnd() * 40)];

    ctx.fillStyle = "rgb(" + base.join(",") + ")";
    ctx.fillRect(0, 0, w, h);

    // Vertical falloff.
    var grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, "rgba(255,255,255,0.05)");
    grad.addColorStop(1, "rgba(0,0,0,0.28)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Practical light.
    var cx = w * (0.2 + rnd() * 0.6);
    var cy = h * (0.15 + rnd() * 0.35);
    var radius = Math.min(w, h) * (0.25 + rnd() * 0.2);
    var rg = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
    rg.addColorStop(0, "rgba(" + glow.join(",") + ",0.34)");
    rg.addColorStop(0.45, "rgba(" + glow.join(",") + ",0.12)");
    rg.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.ellipse(cx, cy, radius, radius * 0.78, 0, 0, Math.PI * 2);
    ctx.fill();

    // Architectural silhouettes.
    var shapes = 3 + Math.floor(rnd() * 4);
    for (var i = 0; i < shapes; i++) {
      var bw = w * (0.05 + rnd() * 0.17);
      var bh = h * (0.25 + rnd() * 0.5);
      var bx = rnd() * (w - bw);
      var by = h * 0.25 + rnd() * Math.max(1, h - bh - h * 0.25);
      ctx.fillStyle = "rgba(" + accent.join(",") + "," + (0.35 + rnd() * 0.3) + ")";
      ctx.fillRect(bx, by, bw, bh);
    }

    // Floor line.
    var horizon = h * (0.62 + rnd() * 0.16);
    ctx.fillStyle = "rgba(0,0,0,0.22)";
    ctx.fillRect(0, horizon, w, h - horizon);
    ctx.strokeStyle = "rgba(" + glow.join(",") + ",0.16)";
    ctx.lineWidth = Math.max(1, h / 400);
    ctx.beginPath();
    ctx.moveTo(0, horizon);
    ctx.lineTo(w, horizon);
    ctx.stroke();

    // Grain and vignette.
    if (!opts.noGrain) {
      ctx.fillStyle = grainPattern(ctx);
      ctx.fillRect(0, 0, w, h);
    }
    var vg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.25, w / 2, h / 2, Math.max(w, h) * 0.72);
    vg.addColorStop(0, "rgba(0,0,0,0)");
    vg.addColorStop(1, "rgba(0,0,0,0.78)");
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, w, h);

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
      var fs = Math.round(h * 0.035);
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
