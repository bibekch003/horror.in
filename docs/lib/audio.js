/**
 * Offline preview voice — JavaScript port of worker/tts_formant.py.
 *
 * Same phoneme table, same resonator maths, same WAV format, so a clip made in
 * the browser is indistinguishable from one made by the server worker. It is a
 * formant synthesiser, not a neural model: labelled "preview" everywhere.
 */
(function (global) {
  "use strict";
  var SR = 16000;

  var RULES = [
    ["tion","sh uh n"],["sion","zh uh n"],["ough","oh"],["tch","ch"],["dge","j"],["igh","ay"],["air","er"],
    ["ear","ee r"],["eer","ee r"],["our","ow er"],["sh","sh"],["ch","ch"],["th","th"],["ph","f"],["wh","w"],
    ["ck","k"],["ng","ng"],["qu","kw"],["gh",""],["oo","oo"],["ee","ee"],["ea","ee"],["ai","ay"],["ay","ay"],
    ["ou","ow"],["ow","ow"],["oi","oy"],["oy","oy"],["au","aw"],["aw","aw"],["ie","ee"],["ei","ay"],["oa","oh"],
    ["ue","oo"],["ui","oo"],["er","er"],["ir","er"],["ur","er"],["ar","aa r"],["or","oh r"],
    ["a","ae"],["b","b"],["c","k"],["d","d"],["e","eh"],["f","f"],["g","g"],["h","h"],["i","ih"],["j","j"],
    ["k","k"],["l","l"],["m","m"],["n","n"],["o","oh"],["p","p"],["q","k"],["r","r"],["s","s"],["t","t"],
    ["u","uh"],["v","v"],["w","w"],["x","ks"],["y","y"],["z","z"]
  ];

  var WORDS = {
    the:"dh uh", a:"uh", an:"ae n", of:"uh v", to:"t oo", and:"ae n d", is:"ih z", was:"w uh z", it:"ih t",
    in:"ih n", on:"oh n", at:"ae t", that:"dh ae t", this:"dh ih s", with:"w ih dh", for:"f oh r", his:"h ih z",
    her:"h er", they:"dh ay", we:"w ee", you:"y oo", i:"ay", he:"h ee", she:"sh ee", not:"n oh t", but:"b uh t",
    what:"w uh t", when:"w eh n", where:"w eh r", who:"h oo", why:"w ay", how:"h ow", there:"dh eh r",
    here:"h ee r", one:"w uh n", two:"t oo", three:"th r ee", said:"s eh d", have:"h ae v", from:"f r uh m",
    were:"w er", been:"b ih n", would:"w uh d", could:"k uh d", should:"sh uh d", their:"dh eh r", are:"aa r",
    no:"n oh", do:"d oo", so:"s oh", if:"ih f", my:"m ay", your:"y oh r", its:"ih t s", into:"ih n t oo",
    than:"dh ae n", then:"dh eh n", them:"dh eh m", because:"b ih k aw z", through:"th r oo", night:"n ay t",
    light:"l ay t", door:"d oh r", room:"r oo m", house:"h ow s", voice:"v oy s"
  };

  var VOWELS = {
    ae:[730,1090,2440], ah:[640,1190,2390], aw:[570,840,2410], ay:[480,1720,2520], eh:[530,1840,2480],
    ee:[270,2290,3010], er:[490,1350,1690], ih:[390,1990,2550], oh:[570,840,2410], oo:[300,870,2240],
    ow:[520,920,2560], oy:[470,900,2400], uh:[640,1190,2390], aa:[700,1220,2600]
  };

  var CONSONANTS = {
    p:[0,400,1100,2200,70], b:[1,350,900,2100,65], t:[0,400,1800,2600,65], d:[1,350,1700,2600,60],
    k:[0,400,2000,2800,70], g:[1,350,1900,2700,65], f:[0,400,1400,2400,90], v:[1,350,1300,2300,80],
    s:[0,400,1700,2600,100], z:[1,350,1600,2500,90], sh:[0,400,1900,2400,110], zh:[1,350,1800,2300,100],
    th:[0,400,1600,2500,90], dh:[1,350,1500,2400,80], h:[0,500,1500,2500,70], m:[1,300,1000,2200,80],
    n:[1,300,1500,2500,75], ng:[1,300,1700,2600,80], l:[1,350,1100,2600,75], r:[1,400,1200,1600,75],
    w:[1,300,700,2200,65], y:[1,300,2100,2900,65], ch:[0,400,1800,2500,100], j:[1,350,1700,2400,95],
    ks:[0,400,1900,2700,110]
  };

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function wordToPhonemes(word) {
    var w = word.toLowerCase();
    if (WORDS[w]) return WORDS[w].split(" ");
    var out = [], i = 0;
    while (i < w.length) {
      var matched = false;
      for (var r = 0; r < RULES.length; r++) {
        var g = RULES[r][0];
        if (w.startsWith(g, i)) {
          if (RULES[r][1]) out = out.concat(RULES[r][1].split(" "));
          i += g.length;
          matched = true;
          break;
        }
      }
      if (!matched) i++;
    }
    if (out.length > 1 && out[out.length - 1] === "eh" && /e$/.test(w)) out.pop();
    return out.length ? out : ["uh"];
  }

  function resonator(freq, bw, sr) {
    var r = Math.exp(-Math.PI * bw / sr);
    var theta = 2 * Math.PI * freq / sr;
    return { a1: 2 * r * Math.cos(theta), a2: -(r * r), g: (1 - r) * Math.sqrt(1 - r * r), y1: 0, y2: 0 };
  }

  function synthSegment(phones, params, rand) {
    // Preallocated buffer: pushing into a plain array then concatenating was
    // O(n^2) and made a one-minute clip take twenty seconds.
    var capacity = 0;
    for (var q = 0; q < phones.length; q++) {
      if (VOWELS[phones[q]]) capacity += Math.round(SR * (0.135 / Math.max(0.5, params.speed))) + 1;
      else if (CONSONANTS[phones[q]]) capacity += Math.round(SR * (CONSONANTS[phones[q]][4] / 1000) / Math.max(0.5, params.speed)) + 1;
    }
    capacity += phones.length * Math.round(SR * 0.012) + 16;
    var out = new Float32Array(capacity);
    var write = 0;
    var phase = 0, declination = 0;
    var f0 = Math.max(60, params.f0 * params.pitch);
    var gapSamples = Math.round(SR * 0.012);

    for (var p = 0; p < phones.length; p++) {
      var phone = phones[p], dur, voiced, f1, f2, f3, noiseMix;

      if (VOWELS[phone]) {
        var v = VOWELS[phone];
        f1 = v[0]; f2 = v[1]; f3 = v[2];
        dur = Math.round(SR * (0.135 / Math.max(0.5, params.speed)));
        voiced = true;
        noiseMix = params.breathiness * 0.12;
      } else if (CONSONANTS[phone]) {
        var c = CONSONANTS[phone];
        voiced = !!c[0]; f1 = c[1]; f2 = c[2]; f3 = c[3];
        dur = Math.round(SR * (c[4] / 1000) / Math.max(0.5, params.speed));
        noiseMix = voiced ? 0 : 0.95;
      } else continue;

      var r1 = resonator(f1, 90, SR), r2 = resonator(f2, 110, SR), r3 = resonator(f3, 160, SR);
      declination = Math.min(0.22, declination + 0.00004 * dur / SR);
      var period = SR / (f0 * (1 - declination));
      var useThird = voiced;

      for (var n = 0; n < dur; n++) {
        phase += 1;
        var glottal = 0;
        if (phase >= period) { phase -= period; glottal = 1; }

        var src;
        if (voiced) {
          src = glottal * 0.85 + 0.15;
          if (noiseMix) src = src * (1 - noiseMix) + rand() * noiseMix;
        } else {
          src = rand() * 2 - 1;
        }

        var y1 = r1.g * src + r1.a1 * r1.y1 + r1.a2 * r1.y2;
        r1.y2 = r1.y1; r1.y1 = y1;
        var y2 = r2.g * src + r2.a1 * r2.y1 + r2.a2 * r2.y2;
        r2.y2 = r2.y1; r2.y1 = y2;

        if (useThird) {
          var y3 = r3.g * src + r3.a1 * r3.y1 + r3.a2 * r3.y2;
          r3.y2 = r3.y1; r3.y1 = y3;
          out[write++] = y1 + y2 * 0.6 + y3 * 0.25;
        } else {
          out[write++] = y1 + y2 * 0.5;
        }
      }
      if (p < phones.length - 1) write += gapSamples; // already zeroed
    }
    return write === out.length ? out : out.subarray(0, write);
  }

  function synthesise(text, opts) {
    opts = opts || {};
    var params = {
      f0: opts.gender === "female" ? 186 : opts.gender === "neutral" ? 140 : 98,
      speed: opts.speed || 1,
      pitch: opts.pitch || 1,
      breathiness: typeof opts.breathiness === "number" ? opts.breathiness : 0.25
    };
    var rand = mulberry32(1234);
    var chunks = [];
    var words = text.replace(/\n/g, " . ").split(" ");

    for (var i = 0; i < words.length; i++) {
      var token = words[i].trim();
      if (!token) { chunks.push(silenceChunk(0.06)); continue; }

      var trailing = "";
      while (token && ",.;:!?—-\"'".indexOf(token[token.length - 1]) !== -1) {
        trailing = token[token.length - 1] + trailing;
        token = token.slice(0, -1);
      }
      var leading = "";
      while (token && "\"'—(".indexOf(token[0]) !== -1) { leading += token[0]; token = token.slice(1); }
      if (leading) chunks.push(silenceChunk(0.02));
      if (token) chunks.push(synthSegment(wordToPhonemes(token), params, rand));

      if (trailing) {
        if (".!?".indexOf(trailing[0]) !== -1) chunks.push(silenceChunk(0.36));
        else if (",;:".indexOf(trailing[0]) !== -1) chunks.push(silenceChunk(0.18));
        else chunks.push(silenceChunk(0.06));
      } else {
        chunks.push(silenceChunk(0.03));
      }
    }
    if (!chunks.length) chunks.push(silenceChunk(0.2));

    var length = 0;
    for (var c = 0; c < chunks.length; c++) length += chunks[c].length;
    var samples = new Float32Array(length);
    var offset = 0;
    for (var c2 = 0; c2 < chunks.length; c2++) {
      samples.set(chunks[c2], offset);
      offset += chunks[c2].length;
    }

    var fade = Math.round(SR * 0.01);
    for (var f = 0; f < Math.min(fade, samples.length); f++) {
      samples[f] *= f / fade;
      samples[samples.length - 1 - f] *= f / fade;
    }

    var peak = 0;
    for (var s = 0; s < samples.length; s++) {
      var a = samples[s] < 0 ? -samples[s] : samples[s];
      if (a > peak) peak = a;
    }
    var scale = peak > 0 ? 26000 / peak : 0;

    var pcm = new Int16Array(samples.length);
    for (var k = 0; k < samples.length; k++) {
      pcm[k] = Math.max(-32768, Math.min(32767, Math.round(samples[k] * scale)));
    }
    return { pcm: pcm, sampleRate: SR, seconds: samples.length / SR };
  }

  var silenceCache = {};
  function silenceChunk(seconds) {
    var n = Math.round(SR * seconds);
    if (!silenceCache[n]) silenceCache[n] = new Float32Array(n);
    return silenceCache[n];
  }

  function toWav(pcm, sampleRate) {
    var buffer = new ArrayBuffer(44 + pcm.length * 2);
    var view = new DataView(buffer);
    function str(off, s) { for (var i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); }
    str(0, "RIFF"); view.setUint32(4, 36 + pcm.length * 2, true); str(8, "WAVE");
    str(12, "fmt "); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true); view.setUint16(34, 16, true);
    str(36, "data"); view.setUint32(40, pcm.length * 2, true);
    for (var i = 0; i < pcm.length; i++) view.setInt16(44 + i * 2, pcm[i], true);
    return buffer;
  }

  /** Concatenates clips with a short breath between them. */
  function joinClips(clips, gapSeconds) {
    var gap = Math.round(SR * (gapSeconds || 0.28));
    var total = 0;
    clips.forEach(function (c) { total += c.pcm.length + gap; });
    var out = new Int16Array(total);
    var at = 0;
    clips.forEach(function (c, i) {
      out.set(c.pcm, at);
      at += c.pcm.length;
      if (i < clips.length - 1) at += gap;
    });
    return { pcm: out, sampleRate: SR, seconds: total / SR };
  }

  global.HorrifyAudio = { synthesise: synthesise, toWav: toWav, joinClips: joinClips, SR: SR };
})(typeof window !== "undefined" ? window : globalThis);
