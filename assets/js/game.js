(function () {
    "use strict";

    const S = window.PongShared;
    const { ARENA } = S;

    const FIRE_SPEED_MULTIPLIER = 1.68;
    const SERVE_PAUSE_SECONDS = 0.85;
    const INITIAL_SERVE_PAUSE_SECONDS = 1.0;
    const RING_CIRCUMFERENCE = 2 * Math.PI * 26; // Matches r="26" in game.html SVG rings

    // Detect touch/mobile devices to tune pixel density & particle budget for locked 60/120fps
    const isCoarsePointer = window.matchMedia("(pointer: coarse)").matches;
    const MAX_PARTICLES = isCoarsePointer ? 42 : 76;
    const MAX_SHOCKWAVES = 8;
    const MAX_TRAIL = 18;

    // Load validated settings from localStorage
    const settings = S.loadSettings();
    const isInvisibleMode = settings.gameMode === "invisibleBall";
    const isBotMode = settings.playersMode === "bot";

    // DOM references
    const body = document.body;
    const touchSurface = document.getElementById("touch-surface");
    const canvas = document.getElementById("pong-canvas");
    // alpha:false avoids expensive per-frame canvas alpha compositing; desynchronized lowers touch latency
    const ctx = canvas.getContext("2d", { alpha: false, desynchronized: true }) || canvas.getContext("2d");
    const arenaFrame = document.getElementById("arena-frame");
    const arenaBanner = document.getElementById("arena-banner");
    const bannerTitle = document.getElementById("banner-title");
    const bannerSub = document.getElementById("banner-sub");

    const leftScoreEl = document.getElementById("left-player-score");
    const rightScoreEl = document.getElementById("right-player-score");
    const leftLabelEl = document.getElementById("left-player-label");
    const rightLabelEl = document.getElementById("right-player-label");
    const modeBadgeEl = document.getElementById("game-mode-badge");
    const limitBadgeEl = document.getElementById("points-limit-badge");
    const rallyCounterEl = document.getElementById("rally-counter");
    const hudRallyValueEl = document.getElementById("hud-rally-value");

    const fullscreenBtn = document.getElementById("fullscreen-btn");
    const fsEnterIcon = document.getElementById("fs-enter-icon");
    const fsExitIcon = document.getElementById("fs-exit-icon");
    const pauseBtn = document.getElementById("pause-btn");
    const pauseIcon = document.getElementById("pause-icon");
    const playIcon = document.getElementById("play-icon");
    const muteBtn = document.getElementById("mute-btn");
    const soundOnIcon = document.getElementById("sound-on-icon");
    const soundOffIcon = document.getElementById("sound-off-icon");
    const settingsBtn = document.getElementById("settings-btn");

    const abilitiesBar = document.getElementById("abilities-bar");
    const leftAbilityFrame = document.getElementById("left-ability-frame");
    const leftAbilityFill = document.getElementById("left-ability-fill");
    const leftAbilityStatus = document.getElementById("left-ability-status");
    const leftRingLabel = document.getElementById("left-ring-label");
    const leftRingProgress = document.getElementById("left-ring-progress");
    const rightAbilityFrame = document.getElementById("right-ability-frame");
    const rightAbilityFill = document.getElementById("right-ability-fill");
    const rightAbilityStatus = document.getElementById("right-ability-status");
    const rightRingLabel = document.getElementById("right-ring-label");
    const rightRingProgress = document.getElementById("right-ring-progress");
    const rightAbilityKey = document.getElementById("right-ability-key");
    const rightHintEl = document.getElementById("right-hint");
    const rotateMenuBtn = document.getElementById("rotate-menu-btn");

    const pauseOverlay = document.getElementById("pause-overlay");
    const pausePaddleSpeedInput = document.getElementById("pause-paddle-speed");
    const pausePaddleSpeedValue = document.getElementById("pause-paddle-speed-value");
    const pausePaddleDecBtn = document.getElementById("pause-paddle-dec");
    const pausePaddleIncBtn = document.getElementById("pause-paddle-inc");
    const resumeBtn = document.getElementById("resume-btn");
    const pauseRestartBtn = document.getElementById("pause-restart-btn");
    const pauseMenuBtn = document.getElementById("pause-menu-btn");

    const gameOverOverlay = document.getElementById("game-over-overlay");
    const winnerNameEl = document.getElementById("player-name");
    const finalScoreEl = document.getElementById("final-score");
    const statRallyEl = document.getElementById("stat-rally");
    const statFiresEl = document.getElementById("stat-fires");
    const restartBtn = document.getElementById("restart-btn");
    const menuBtn = document.getElementById("menu-btn");

    // Pre-computed trail color tables (0 per-frame rgba() string allocations)
    const normalTrailColors = S.precomputeTrailColors(settings.ballColor, MAX_TRAIL, 0.3);
    const fireTrailColors = new Array(MAX_TRAIL);
    for (let i = 0; i < MAX_TRAIL; i++) {
        const t = (i + 1) / MAX_TRAIL;
        fireTrailColors[i] = t > 0.72
            ? `rgba(254, 240, 138, ${(t * 0.68).toFixed(3)})`
            : t > 0.36
                ? `rgba(249, 115, 22, ${(t * 0.56).toFixed(3)})`
                : `rgba(239, 68, 68, ${(t * 0.4).toFixed(3)})`;
    }

    const FIRE_PALETTE = ["#fef08a", "#facc15", "#f97316", "#ef4444"];
    const HIT_PALETTE = [settings.paddleColor, isInvisibleMode ? settings.lightColor : settings.ballColor, "#f8fafc"];
    const WALL_FIRE_PALETTE = ["#facc15", "#f97316"];
    const WALL_NORMAL_PALETTE = [settings.paddleColor];
    const WIN_PALETTE = ["#38bdf8", "#facc15", "#f97316", "#22c55e", "#f8fafc"];

    // Offscreen sprite caches (rebuilt only on resize -> 0 per-frame shadowBlur or gradients!)
    let bgCache = null;
    let lightSprite = null;
    let paddleSprites = null;
    let ballSprites = null;
    let canvasRect = { top: 0, left: 0, width: ARENA.width, height: ARENA.height };
    let scaleX = 1;
    let scaleY = 1;

    // Procedural Web Audio API sound effects (100% offline, zero asset dependencies)
    const SoundFX = (function () {
        let audioCtx = null;
        let enabled = settings.soundEnabled;

        function ensureContext() {
            if (!enabled) return null;
            try {
                if (!audioCtx) {
                    const AudioCtx = window.AudioContext || window.webkitAudioContext;
                    if (!AudioCtx) return null;
                    audioCtx = new AudioCtx();
                }
                if (audioCtx.state === "suspended") {
                    audioCtx.resume().catch(() => {});
                }
                return audioCtx;
            } catch (_) {
                return null;
            }
        }

        function tone(type, startFreq, endFreq, duration, volume, delay) {
            const ac = ensureContext();
            if (!ac) return;
            const now = ac.currentTime + (delay || 0);
            const osc = ac.createOscillator();
            const gain = ac.createGain();
            osc.type = type;
            osc.frequency.setValueAtTime(startFreq, now);
            if (endFreq !== startFreq) {
                osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
            }
            gain.gain.setValueAtTime(0.0001, now);
            gain.gain.linearRampToValueAtTime(volume, now + 0.01);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
            osc.connect(gain);
            gain.connect(ac.destination);
            osc.start(now);
            osc.stop(now + duration + 0.02);
        }

        return {
            unlock: ensureContext,
            isEnabled: () => enabled,
            setEnabled(val) {
                enabled = Boolean(val);
                S.writeSetting("soundEnabled", enabled);
                if (enabled) ensureContext();
            },
            paddleHit(rallyRatio) {
                const pitch = 300 + Math.min(220, rallyRatio * 20);
                tone("triangle", pitch, pitch * 0.72, 0.075, 0.14);
            },
            wallHit() {
                tone("sine", 210, 145, 0.055, 0.08);
            },
            fireArm() {
                tone("sawtooth", 240, 620, 0.14, 0.08);
                tone("sine", 480, 960, 0.16, 0.06, 0.04);
            },
            fireLaunch() {
                tone("sawtooth", 200, 58, 0.24, 0.16);
                tone("triangle", 760, 190, 0.2, 0.12);
                tone("square", 120, 42, 0.28, 0.06, 0.02);
            },
            score(byLeft) {
                const base = byLeft ? 392 : 349;
                tone("triangle", base, base * 1.25, 0.16, 0.12);
                tone("triangle", base * 1.5, base * 1.5, 0.22, 0.11, 0.11);
            },
            win() {
                const notes = [523.25, 659.25, 783.99, 1046.5];
                for (let i = 0; i < notes.length; i++) {
                    tone("triangle", notes[i], notes[i], 0.22, 0.12, i * 0.1);
                }
            }
        };
    })();

    // Configure physics speeds in logical pixels per second (frame-rate independent!)
    const baseBallSpeed = 420 * settings.gameSpeed;
    const baseSpeedIncrement = 26 * settings.gameSpeed;
    const maxNormalSpeed = baseBallSpeed * 1.85;
    const maxFireSpeed = baseBallSpeed * 2.7;
    const basePaddleSpeed = 520 * (0.68 + settings.gameSpeed * 0.42);
    let playerPaddleSpeed = basePaddleSpeed * settings.paddleSpeed;

    // Build continuous Bot AI profile directly from 20%..100% difficulty (85% = Hard, 100% = Impossible / 1.0× max)
    function buildBotProfile(percent) {
        const x = S.clampInt(percent, 20, 100, 70) / 100; // 0.20 .. 1.00
        const t = Math.max(0, Math.min(1, (x - 0.5) / 0.5)); // 0 at 50% (Easy), 0.4 at 70%, 0.7 at 85% (Hard), 1 at 100% (Impossible)
        const lowPenalty = x < 0.5 ? (0.5 - x) : 0;

        return {
            percent: Math.round(x * 100),
            maxSpeed: basePaddleSpeed * x,
            accel: Math.max(4.5, 6.0 + t * 8.5 - lowPenalty * 4),
            predictBlend: Math.max(0, Math.min(0.92, ((x - 0.45) / 0.55) * 0.92)),
            errorPx: Math.round(4 + Math.pow(1 - t, 1.35) * 38 + lowPenalty * 32),
            reactInterval: Math.max(0.038, 0.22 - t * 0.18 + lowPenalty * 0.12),
            hitReactDelay: Math.max(0.06, 0.24 - t * 0.18 + lowPenalty * 0.12),
            aimAggression: t * 0.76,
            fireChance: x <= 0.52 ? 0 : Math.min(0.9, ((x - 0.52) / 0.48) * 0.9),
            idleReturn: Math.max(0.2, 0.3 + t * 0.6 - lowPenalty * 0.25)
        };
    }

    const botProfile = buildBotProfile(settings.botDifficultyPercent);

    // Input state
    const pressedKeys = new Set();
    const activePointers = new Map(); // pointerId -> { side: "left" | "right", targetY: number }
    let leftTouchActive = false;
    let rightTouchActive = false;

    // Rotate-to-landscape guard on portrait phones
    const rotateMediaQuery = window.matchMedia("(max-width: 820px) and (orientation: portrait), (pointer: coarse) and (orientation: portrait)");
    let isRotateBlocked = rotateMediaQuery.matches;

    // Game state
    let leftScore = 0;
    let rightScore = 0;
    let currentRally = 0;
    let bestRally = 0;
    let fireShotsUsed = 0;
    let rallySpeed = baseBallSpeed;
    let speedIncrement = baseSpeedIncrement;
    let isPaused = false;
    let isGameOver = false;
    let serveTimer = INITIAL_SERVE_PAUSE_SECONDS;
    let serveDirection = Math.random() > 0.5 ? 1 : -1;
    let bannerTimer = 0;
    let shakeTime = 0;
    let shakeMagnitude = 0;
    let fireFlashTimer = 0;
    let goalFlashTimer = 0;
    let goalFlashColor = "#38bdf8";
    let elapsedTime = 0;
    let botTargetY = ARENA.height / 2 - ARENA.paddleHeight / 2;
    let botDecisionTimer = 0;
    let needsStaticRedraw = true;
    let rafId = 0;

    const leftPaddle = {
        side: "left",
        x: ARENA.paddleMargin,
        y: ARENA.height / 2 - ARENA.paddleHeight / 2,
        vy: 0,
        abilityCharge: 0,
        abilityArmed: false,
        hitFlash: 0,
        uiLastPct: -1,
        uiLastState: ""
    };

    const rightPaddle = {
        side: "right",
        x: ARENA.width - ARENA.paddleMargin - ARENA.paddleWidth,
        y: ARENA.height / 2 - ARENA.paddleHeight / 2,
        vy: 0,
        abilityCharge: 0,
        abilityArmed: false,
        hitFlash: 0,
        uiLastPct: -1,
        uiLastState: ""
    };

    const ball = {
        x: ARENA.width / 2,
        y: ARENA.height / 2,
        dx: 0,
        dy: 0,
        radius: ARENA.ballRadius,
        isFire: false
    };

    // Zero-allocation fixed-capacity Ring Buffer for ball trail
    const trailBuf = new Array(MAX_TRAIL);
    for (let i = 0; i < MAX_TRAIL; i++) {
        trailBuf[i] = { x: 0, y: 0, isFire: false };
    }
    let trailHead = 0;
    let trailCount = 0;

    function clearTrail() {
        trailHead = 0;
        trailCount = 0;
    }

    function pushTrail(x, y, isFire) {
        const limit = isFire ? MAX_TRAIL : 11;
        const slot = trailBuf[trailHead];
        slot.x = x;
        slot.y = y;
        slot.isFire = isFire;
        trailHead = (trailHead + 1) % MAX_TRAIL;
        if (trailCount < limit) {
            trailCount++;
        } else if (trailCount > limit) {
            trailCount = limit;
        }
    }

    // Zero-allocation Pre-allocated Particle Pool (swap-with-last removal)
    const particlePool = new Array(MAX_PARTICLES);
    for (let i = 0; i < MAX_PARTICLES; i++) {
        particlePool[i] = { x: 0, y: 0, vx: 0, vy: 0, size: 2, color: "#fff", life: 0, maxLife: 0.3 };
    }
    let particleCount = 0;

    function addParticle(x, y, vx, vy, size, color, maxLife) {
        let p;
        if (particleCount < MAX_PARTICLES) {
            p = particlePool[particleCount++];
        } else {
            // Recycle oldest/first slot cleanly when full
            p = particlePool[0];
        }
        p.x = x;
        p.y = y;
        p.vx = vx;
        p.vy = vy;
        p.size = size;
        p.color = color;
        p.life = 0;
        p.maxLife = maxLife;
    }

    // Zero-allocation Shockwave Pool
    const shockwavePool = new Array(MAX_SHOCKWAVES);
    for (let i = 0; i < MAX_SHOCKWAVES; i++) {
        shockwavePool[i] = { x: 0, y: 0, radius: 10, maxRadius: 40, lineWidth: 3, color: "#fff", life: 0, maxLife: 0.35 };
    }
    let shockwaveCount = 0;

    function spawnShockwave(x, y, color, maxRadius, lineWidth) {
        const sw = shockwaveCount < MAX_SHOCKWAVES
            ? shockwavePool[shockwaveCount++]
            : shockwavePool[0];
        sw.x = x;
        sw.y = y;
        sw.radius = 10;
        sw.maxRadius = maxRadius;
        sw.lineWidth = lineWidth || 4;
        sw.color = color;
        sw.life = 0;
        sw.maxLife = 0.36;
    }

    function spawnParticles(x, y, count, palette, speedMin, speedMax, sizeMin, sizeMax, lifeMin, lifeMax) {
        const scaledCount = isCoarsePointer ? Math.max(4, Math.round(count * 0.68)) : count;
        const pLen = palette.length;
        for (let i = 0; i < scaledCount; i++) {
            const angle = Math.random() * Math.PI * 2;
            const speed = speedMin + Math.random() * (speedMax - speedMin);
            addParticle(
                x,
                y,
                Math.cos(angle) * speed,
                Math.sin(angle) * speed,
                sizeMin + Math.random() * (sizeMax - sizeMin),
                palette[Math.floor(Math.random() * pLen)],
                lifeMin + Math.random() * (lifeMax - lifeMin)
            );
        }
    }

    function spawnDirectionalSparks(x, y, dirX, count, isFire) {
        const palette = isFire ? FIRE_PALETTE : HIT_PALETTE;
        const pLen = palette.length;
        const scaledCount = isCoarsePointer ? Math.max(5, Math.round(count * 0.65)) : count;
        for (let i = 0; i < scaledCount; i++) {
            const spread = (Math.random() - 0.5) * 1.65;
            const speed = (isFire ? 170 : 100) + Math.random() * (isFire ? 320 : 180);
            addParticle(
                x,
                y,
                Math.cos(spread) * speed * dirX,
                Math.sin(spread) * speed,
                (isFire ? 3 : 2) + Math.random() * (isFire ? 3.8 : 2.2),
                palette[Math.floor(Math.random() * pLen)],
                (isFire ? 0.26 : 0.17) + Math.random() * (isFire ? 0.32 : 0.18)
            );
        }
    }

    function rebuildCaches() {
        const s = Math.max(scaleX, scaleY);
        bgCache = S.buildArenaCache(settings, canvas.width, canvas.height);
        paddleSprites = S.buildPaddleSprites(settings.paddleColor, s);
        ballSprites = S.buildBallSprites(settings.ballColor, isInvisibleMode, settings.gameColor, s);
        lightSprite = isInvisibleMode ? S.buildLightZoneSprite(settings, s) : null;
        needsStaticRedraw = true;
    }

    function refreshCanvasMetrics() {
        const rect = canvas.getBoundingClientRect();
        if (rect.width > 10 && rect.height > 10) {
            canvasRect = rect;
        }

        // Match physical display pixels capped to 1.5x on mobile (huge GPU win) and 2x on desktop
        const maxDpr = isCoarsePointer ? 1.5 : 2;
        const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
        const cssW = canvasRect.width > 10 ? canvasRect.width : Math.min(window.innerWidth, ARENA.width);
        const targetW = Math.max(460, Math.min(Math.round(ARENA.width * maxDpr), Math.round(cssW * dpr)));
        const targetH = Math.round(targetW * (ARENA.height / ARENA.width));

        if (canvas.width !== targetW || canvas.height !== targetH || !bgCache) {
            canvas.width = targetW;
            canvas.height = targetH;
            scaleX = canvas.width / ARENA.width;
            scaleY = canvas.height / ARENA.height;
            rebuildCaches();
        }
    }

    // Apply theme & labels once on load
    function initThemeAndHUD() {
        body.style.backgroundColor = settings.bgColor;
        body.classList.toggle("light-bg", S.getLuminance(settings.bgColor) > 0.45);
        canvas.style.backgroundColor = settings.gameColor;

        const glowColor = isInvisibleMode ? settings.lightColor : settings.ballColor;
        arenaFrame.style.setProperty("--arena-glow", S.rgba(glowColor, 0.24));

        modeBadgeEl.textContent = isInvisibleMode ? "INVISIBLE BALL" : "NORMAL";
        modeBadgeEl.classList.toggle("is-invisible", isInvisibleMode);
        limitBadgeEl.textContent = `FIRST TO ${settings.pointsLimit}`;

        body.classList.toggle("is-bot-mode", isBotMode);
        body.classList.toggle("is-2p-mode", !isBotMode);

        leftLabelEl.textContent = "LEFT";
        rightLabelEl.textContent = isBotMode ? `BOT (${botProfile.percent}%)` : "RIGHT";
        abilitiesBar.classList.toggle("is-disabled", !settings.abilityEnabled);

        if (isBotMode) {
            rightAbilityKey.textContent = "AUTO";
            rightAbilityFrame.title = "Bot controls Fire Shot automatically";
            rightHintEl.innerHTML = `Bot: AI (${botProfile.percent}%)`;
        }

        // Initialize SVG progress ring dasharray once
        if (leftRingProgress) {
            leftRingProgress.style.strokeDasharray = `${RING_CIRCUMFERENCE}`;
            leftRingProgress.style.strokeDashoffset = `${RING_CIRCUMFERENCE}`;
        }
        if (rightRingProgress) {
            rightRingProgress.style.strokeDasharray = `${RING_CIRCUMFERENCE}`;
            rightRingProgress.style.strokeDashoffset = `${RING_CIRCUMFERENCE}`;
        }

        updateMuteIcon();
        syncPaddleSpeedUI();
        refreshCanvasMetrics();
    }

    function syncPaddleSpeedUI() {
        playerPaddleSpeed = basePaddleSpeed * settings.paddleSpeed;
        if (pausePaddleSpeedInput) pausePaddleSpeedInput.value = String(settings.paddleSpeed);
        if (pausePaddleSpeedValue) pausePaddleSpeedValue.textContent = `${settings.paddleSpeed.toFixed(1)}×`;
    }

    function setPaddleSpeed(nextVal) {
        const clamped = S.clampNumber(Math.round(nextVal * 10) / 10, 0.4, 2.5, 1);
        settings.paddleSpeed = clamped;
        S.writeSetting("paddleSpeed", clamped);
        syncPaddleSpeedUI();
    }

    function getFullscreenElement() {
        return document.fullscreenElement || document.webkitFullscreenElement || null;
    }

    function updateFullscreenUI() {
        const isFs = Boolean(getFullscreenElement());
        if (fullscreenBtn) {
            fullscreenBtn.classList.toggle("is-active", isFs);
            fullscreenBtn.title = isFs ? "Exit Fullscreen (F)" : "Fullscreen (F)";
            fullscreenBtn.setAttribute("aria-label", isFs ? "Exit fullscreen" : "Enter fullscreen");
        }
        if (fsEnterIcon) fsEnterIcon.hidden = isFs;
        if (fsExitIcon) fsExitIcon.hidden = !isFs;
        refreshCanvasMetrics();
    }

    function tryLockLandscape() {
        if (window.screen && screen.orientation && typeof screen.orientation.lock === "function") {
            screen.orientation.lock("landscape").catch(() => {});
        }
    }

    async function toggleFullscreen() {
        const root = document.documentElement;
        const req = root.requestFullscreen || root.webkitRequestFullscreen;
        const exit = document.exitFullscreen || document.webkitExitFullscreen;

        if (!req) {
            showBanner("FULLSCREEN", "Share → Add to Home Screen", 2.6);
            return;
        }

        try {
            if (getFullscreenElement()) {
                if (exit) await exit.call(document);
            } else {
                const promise = root.requestFullscreen
                    ? root.requestFullscreen({ navigationUI: "hide" }).catch(() => req.call(root))
                    : req.call(root);
                await promise;
                tryLockLandscape();
            }
        } catch (_) {
            showBanner("FULLSCREEN", "Share → Add to Home Screen", 2.4);
        } finally {
            updateFullscreenUI();
        }
    }

    function updateMuteIcon() {
        const on = SoundFX.isEnabled();
        muteBtn.classList.toggle("is-muted", !on);
        muteBtn.setAttribute("aria-label", on ? "Mute sound" : "Unmute sound");
        if (soundOnIcon) soundOnIcon.hidden = !on;
        if (soundOffIcon) soundOffIcon.hidden = on;
    }

    function showBanner(title, subtitle, duration) {
        bannerTitle.textContent = title;
        bannerSub.textContent = subtitle || "";
        arenaBanner.classList.add("is-visible");
        bannerTimer = duration;
    }

    function hideBanner() {
        arenaBanner.classList.remove("is-visible");
        bannerTimer = 0;
    }

    function triggerShake(magnitude, duration) {
        shakeMagnitude = Math.max(shakeMagnitude, magnitude);
        shakeTime = Math.max(shakeTime, duration);
    }

    function serveBall(direction) {
        rallySpeed = baseBallSpeed;
        speedIncrement = baseSpeedIncrement;
        currentRally = 0;
        updateRallyUI();

        ball.x = ARENA.width / 2;
        ball.y = ARENA.height / 2;
        ball.isFire = false;
        clearTrail();

        const angle = (Math.random() * 2 - 1) * (Math.PI * 0.13);
        const dir = direction || (Math.random() > 0.5 ? 1 : -1);
        ball.dx = Math.cos(angle) * rallySpeed * dir;
        ball.dy = Math.sin(angle) * rallySpeed;
    }

    function popElement(el) {
        el.classList.remove("pop");
        void el.offsetWidth;
        el.classList.add("pop");
        setTimeout(() => el.classList.remove("pop"), 220);
    }

    function updateScoresUI() {
        leftScoreEl.textContent = String(leftScore);
        rightScoreEl.textContent = String(rightScore);
    }

    function updateRallyUI() {
        const text = String(currentRally);
        rallyCounterEl.textContent = text;
        if (hudRallyValueEl) hudRallyValueEl.textContent = text;
    }

    // Dirty-checked HUD update: touches DOM only when integer % or state actually changes!
    function updateAbilityUIFor(paddle, frameEl, fillEl, statusEl, ringLabelEl, ringProgressEl, force) {
        const pct = Math.round(Math.min(1, paddle.abilityCharge) * 100);
        const state = !settings.abilityEnabled
            ? "off"
            : paddle.abilityArmed
                ? "armed"
                : paddle.abilityCharge >= 1
                    ? "ready"
                    : "charging";

        if (!force && pct === paddle.uiLastPct && state === paddle.uiLastState) {
            return;
        }

        if (force || pct !== paddle.uiLastPct) {
            const ratio = pct / 100;
            fillEl.style.transform = `scaleX(${ratio})`;
            if (ringProgressEl) {
                ringProgressEl.style.strokeDashoffset = `${(RING_CIRCUMFERENCE * (1 - ratio)).toFixed(2)}`;
            }
            if (state === "charging") {
                const label = `${pct}%`;
                statusEl.textContent = label;
                if (ringLabelEl) ringLabelEl.textContent = label;
            }
            paddle.uiLastPct = pct;
        }

        if (force || state !== paddle.uiLastState) {
            frameEl.classList.toggle("is-ready", state === "ready");
            frameEl.classList.toggle("is-armed", state === "armed");

            if (state === "off") {
                statusEl.textContent = "OFF";
                if (ringLabelEl) ringLabelEl.textContent = "OFF";
            } else if (state === "armed") {
                statusEl.textContent = "ARMED!";
                if (ringLabelEl) ringLabelEl.textContent = "FIRE!";
            } else if (state === "ready") {
                statusEl.textContent = "READY";
                if (ringLabelEl) ringLabelEl.textContent = "RDY";
            } else {
                const label = `${pct}%`;
                statusEl.textContent = label;
                if (ringLabelEl) ringLabelEl.textContent = label;
            }
            paddle.uiLastState = state;
        }
    }

    function updateAbilitiesUI(force) {
        updateAbilityUIFor(leftPaddle, leftAbilityFrame, leftAbilityFill, leftAbilityStatus, leftRingLabel, leftRingProgress, force);
        updateAbilityUIFor(rightPaddle, rightAbilityFrame, rightAbilityFill, rightAbilityStatus, rightRingLabel, rightRingProgress, force);
    }

    function tryArmFireAbility(paddle) {
        if (!settings.abilityEnabled || isPaused || isGameOver || isRotateBlocked) return false;
        if (paddle.abilityCharge < 1 || paddle.abilityArmed) return false;
        paddle.abilityArmed = true;
        SoundFX.fireArm();
        spawnParticles(
            paddle.x + ARENA.paddleWidth / 2,
            paddle.y + ARENA.paddleHeight / 2,
            10,
            FIRE_PALETTE,
            40,
            140,
            2,
            4,
            0.2,
            0.38
        );
        updateAbilitiesUI(false);
        return true;
    }

    function handlePointScored(scoredByLeft) {
        if (scoredByLeft) {
            leftScore++;
            popElement(leftScoreEl);
        } else {
            rightScore++;
            popElement(rightScoreEl);
        }
        updateScoresUI();
        SoundFX.score(scoredByLeft);

        const goalX = scoredByLeft ? ARENA.width - 12 : 12;
        const burstColor = scoredByLeft ? "#38bdf8" : "#fb923c";
        goalFlashColor = burstColor;
        goalFlashTimer = 0.24;
        spawnParticles(goalX, ball.y, 24, [burstColor, "#f8fafc", "#facc15"], 90, 320, 2.5, 5.2, 0.32, 0.68);
        spawnShockwave(goalX, ball.y, burstColor, 95, 4);
        triggerShake(5, 0.16);

        // Disarm unspent fire shots on point reset while preserving 100% charge
        leftPaddle.abilityArmed = false;
        rightPaddle.abilityArmed = false;
        ball.isFire = false;
        clearTrail();
        updateAbilitiesUI(false);

        if (leftScore >= settings.pointsLimit) {
            finishGame("Left");
            return;
        }
        if (rightScore >= settings.pointsLimit) {
            finishGame(isBotMode ? "Bot" : "Right");
            return;
        }

        serveDirection = scoredByLeft ? -1 : 1;
        serveTimer = SERVE_PAUSE_SECONDS;
        serveBall(serveDirection);

        const scorerText = scoredByLeft
            ? "LEFT SCORES!"
            : (isBotMode ? "BOT SCORES!" : "RIGHT SCORES!");
        showBanner(scorerText, `${leftScore} — ${rightScore}`, SERVE_PAUSE_SECONDS);
    }

    function finishGame(winnerLabel) {
        isGameOver = true;
        isPaused = false;
        pauseOverlay.classList.remove("is-open");
        hideBanner();

        winnerNameEl.textContent = winnerLabel;
        finalScoreEl.textContent = `${leftScore} — ${rightScore}`;
        statRallyEl.textContent = String(bestRally);
        statFiresEl.textContent = String(fireShotsUsed);
        gameOverOverlay.classList.add("is-open");

        SoundFX.win();
        spawnParticles(
            ARENA.width / 2,
            ARENA.height / 2,
            40,
            WIN_PALETTE,
            80,
            340,
            3,
            5.8,
            0.55,
            1.2
        );
        needsStaticRedraw = true;
    }

    function togglePause() {
        if (isGameOver) return;
        isPaused = !isPaused;
        if (isPaused) {
            activePointers.clear();
            syncTouchFlags();
            syncPaddleSpeedUI();
        }
        pauseOverlay.classList.toggle("is-open", isPaused);
        pauseBtn.setAttribute("aria-label", isPaused ? "Resume game" : "Pause game");
        if (pauseIcon) pauseIcon.hidden = isPaused;
        if (playIcon) playIcon.hidden = !isPaused;
        if (!isPaused) {
            lastTime = performance.now();
        }
        needsStaticRedraw = true;
    }

    function restartGame() {
        leftScore = 0;
        rightScore = 0;
        bestRally = 0;
        fireShotsUsed = 0;
        currentRally = 0;
        isPaused = false;
        isGameOver = false;
        shakeTime = 0;
        shakeMagnitude = 0;
        fireFlashTimer = 0;
        goalFlashTimer = 0;
        particleCount = 0;
        shockwaveCount = 0;
        clearTrail();

        leftPaddle.y = ARENA.height / 2 - ARENA.paddleHeight / 2;
        leftPaddle.vy = 0;
        leftPaddle.abilityCharge = 0;
        leftPaddle.abilityArmed = false;
        leftPaddle.hitFlash = 0;

        rightPaddle.y = ARENA.height / 2 - ARENA.paddleHeight / 2;
        rightPaddle.vy = 0;
        rightPaddle.abilityCharge = 0;
        rightPaddle.abilityArmed = false;
        rightPaddle.hitFlash = 0;

        pauseOverlay.classList.remove("is-open");
        gameOverOverlay.classList.remove("is-open");
        if (pauseIcon) pauseIcon.hidden = false;
        if (playIcon) playIcon.hidden = true;

        updateScoresUI();
        updateRallyUI();
        updateAbilitiesUI(true);

        serveDirection = Math.random() > 0.5 ? 1 : -1;
        serveTimer = INITIAL_SERVE_PAUSE_SECONDS;
        serveBall(serveDirection);
        showBanner("GET READY", `FIRST TO ${settings.pointsLimit}`, INITIAL_SERVE_PAUSE_SECONDS);
        needsStaticRedraw = true;
    }

    function backToMenu() {
        window.location.href = "index.html";
    }

    function syncTouchFlags() {
        let l = false;
        let r = false;
        activePointers.forEach((entry) => {
            if (entry.side === "left") l = true;
            else r = true;
        });
        leftTouchActive = l;
        rightTouchActive = r;
    }

    function findPointerTarget(side) {
        let target = null;
        activePointers.forEach((entry) => {
            if (entry.side === side) target = entry.targetY;
        });
        return target;
    }

    function clampPaddleY(y) {
        return Math.max(0, Math.min(ARENA.height - ARENA.paddleHeight, y));
    }

    // Uses cached canvasRect -> exact 1:1 mapping from screen Y to arena Y with ZERO layout thrash!
    function mapClientYToPaddleY(clientY) {
        if (!canvasRect.height) return leftPaddle.y;
        const ratio = (clientY - canvasRect.top) / canvasRect.height;
        return clampPaddleY(ratio * ARENA.height - ARENA.paddleHeight / 2);
    }

    function updateLeftPaddleInput() {
        if (leftTouchActive) {
            const pointerTarget = findPointerTarget("left");
            if (pointerTarget !== null) {
                leftPaddle.y = pointerTarget;
                leftPaddle.vy = 0;
                return;
            }
        }

        const up = pressedKeys.has("KeyW");
        const down = pressedKeys.has("KeyS");
        if (up && !down) leftPaddle.vy = -playerPaddleSpeed;
        else if (down && !up) leftPaddle.vy = playerPaddleSpeed;
        else leftPaddle.vy = 0;
    }

    // Exact O(1) analytical multi-bounce trajectory predictor for right paddle X plane
    function predictBallInterceptY(targetX) {
        if (ball.dx <= 0) return ARENA.height * 0.5;
        const timeToReach = (targetX - ball.x) / ball.dx;
        if (timeToReach <= 0) return ball.y;

        const minY = ball.radius;
        const maxY = ARENA.height - ball.radius;
        const span = maxY - minY;
        const period = span * 2;
        let raw = (ball.y - minY) + ball.dy * timeToReach;
        raw = ((raw % period) + period) % period;
        const reflected = raw <= span ? raw : (period - raw);
        return minY + reflected;
    }

    function updateRightPaddleInput(dt) {
        if (!isBotMode) {
            if (rightTouchActive) {
                const pointerTarget = findPointerTarget("right");
                if (pointerTarget !== null) {
                    rightPaddle.y = pointerTarget;
                    rightPaddle.vy = 0;
                    return;
                }
            }

            const up = pressedKeys.has("ArrowUp");
            const down = pressedKeys.has("ArrowDown");
            if (up && !down) rightPaddle.vy = -playerPaddleSpeed;
            else if (down && !up) rightPaddle.vy = playerPaddleSpeed;
            else rightPaddle.vy = 0;
            return;
        }

        botDecisionTimer -= dt;
        if (botDecisionTimer <= 0) {
            botDecisionTimer = botProfile.reactInterval;

            if (ball.dx > 0 && serveTimer <= 0) {
                const interceptX = rightPaddle.x - ball.radius;
                const predictedY = predictBallInterceptY(interceptX);
                const blendedY = ball.y + (predictedY - ball.y) * botProfile.predictBlend;

                // Offensive corner aiming: strike with upper/lower paddle edge to send steep shots away from player!
                let aimOffset = 0;
                if (botProfile.aimAggression > 0) {
                    const playerCenterY = leftPaddle.y + ARENA.paddleHeight * 0.5;
                    const aimDown = playerCenterY < ARENA.height * 0.5 ? 1 : -1;
                    // Positive aimDown wants ball.y > paddleCenter -> shift paddle UP (negative) so bottom edge hits ball
                    const edgeStrength = ARENA.paddleHeight * 0.42 * botProfile.aimAggression;
                    const jitter = (1 - botProfile.aimAggression) * (Math.random() - 0.5) * 14;
                    aimOffset = -aimDown * edgeStrength + jitter;
                }

                const error = botProfile.errorPx > 0 ? (Math.random() * 2 - 1) * botProfile.errorPx : 0;
                botTargetY = clampPaddleY(blendedY - ARENA.paddleHeight * 0.5 + aimOffset + error);

                // Tactical Fire Shot arming (Impossible arms immediately; Hard arms eagerly on approach)
                if (
                    settings.abilityEnabled &&
                    rightPaddle.abilityCharge >= 1 &&
                    !rightPaddle.abilityArmed &&
                    ball.x > ARENA.width * (botProfile.fireChance >= 1 ? 0.18 : 0.4) &&
                    Math.random() < botProfile.fireChance
                ) {
                    tryArmFireAbility(rightPaddle);
                }
            } else {
                // Defensive anticipation while ball moves toward player
                const centerY = ARENA.height * 0.5 - ARENA.paddleHeight * 0.5;
                const playerBias = (leftPaddle.y - centerY) * 0.22 * botProfile.aimAggression;
                const restTarget = clampPaddleY(centerY - playerBias);
                botTargetY = rightPaddle.y + (restTarget - rightPaddle.y) * botProfile.idleReturn;
            }
        }

        const diff = botTargetY - rightPaddle.y;
        const deadZone = botProfile.errorPx <= 5 ? 2.5 : 5;
        if (Math.abs(diff) <= deadZone) {
            rightPaddle.vy = 0;
        } else {
            rightPaddle.vy = Math.sign(diff) * Math.min(botProfile.maxSpeed, Math.abs(diff) * botProfile.accel);
        }
    }

    function movePaddle(paddle, dt) {
        if (paddle.vy !== 0) {
            paddle.y += paddle.vy * dt;
            if (paddle.y < 0) paddle.y = 0;
            else if (paddle.y + ARENA.paddleHeight > ARENA.height) {
                paddle.y = ARENA.height - ARENA.paddleHeight;
            }
        }
        if (paddle.hitFlash > 0) {
            paddle.hitFlash = Math.max(0, paddle.hitFlash - dt * 5);
        }
    }

    function reflectFromPaddle(paddle, outgoingSignX) {
        const relativeHit = (ball.y - (paddle.y + ARENA.paddleHeight / 2)) / (ARENA.paddleHeight / 2);
        const clampedHit = Math.max(-1, Math.min(1, relativeHit));
        const angle = clampedHit * (Math.PI * 0.29);

        currentRally++;
        if (currentRally > bestRally) bestRally = currentRally;
        updateRallyUI();

        rallySpeed = Math.min(maxNormalSpeed, rallySpeed + speedIncrement);
        speedIncrement *= 0.94;
        paddle.hitFlash = 1;

        let outgoingSpeed = rallySpeed;
        if (settings.abilityEnabled && paddle.abilityArmed) {
            paddle.abilityArmed = false;
            paddle.abilityCharge = 0;
            outgoingSpeed = Math.min(maxFireSpeed, rallySpeed * FIRE_SPEED_MULTIPLIER);
            ball.isFire = true;
            fireShotsUsed++;
            fireFlashTimer = 0.26;
            triggerShake(6.5, 0.2);
            showBanner("FIRE SHOT!", "", 0.45);
            spawnShockwave(ball.x, ball.y, "#f97316", 86, 5);
            spawnDirectionalSparks(ball.x, ball.y, outgoingSignX, 24, true);
            SoundFX.fireLaunch();
        } else {
            ball.isFire = false;
            spawnShockwave(ball.x, ball.y, isInvisibleMode ? settings.lightColor : settings.paddleColor, 38, 2.5);
            spawnDirectionalSparks(ball.x, ball.y, outgoingSignX, 10, false);
            SoundFX.paddleHit(currentRally);
        }

        ball.dx = Math.cos(angle) * outgoingSpeed * outgoingSignX;
        ball.dy = Math.sin(angle) * outgoingSpeed;
        // Apply realistic tier-based reflex delay when the player strikes the ball toward the bot
        if (isBotMode && outgoingSignX === 1) {
            botDecisionTimer = botProfile.hitReactDelay;
        }
        updateAbilitiesUI(false);
    }

    function stepBall(dt) {
        const travel = Math.max(Math.abs(ball.dx * dt), Math.abs(ball.dy * dt));
        const substeps = Math.max(1, Math.ceil(travel / (ball.radius * 0.55)));
        const subDt = dt / substeps;

        for (let i = 0; i < substeps; i++) {
            ball.x += ball.dx * subDt;
            ball.y += ball.dy * subDt;

            if (ball.y - ball.radius <= 0) {
                ball.y = ball.radius;
                ball.dy = Math.abs(ball.dy);
                spawnParticles(ball.x, 2, 5, ball.isFire ? WALL_FIRE_PALETTE : WALL_NORMAL_PALETTE, 45, 130, 1.5, 2.8, 0.14, 0.26);
                SoundFX.wallHit();
            } else if (ball.y + ball.radius >= ARENA.height) {
                ball.y = ARENA.height - ball.radius;
                ball.dy = -Math.abs(ball.dy);
                spawnParticles(ball.x, ARENA.height - 2, 5, ball.isFire ? WALL_FIRE_PALETTE : WALL_NORMAL_PALETTE, 45, 130, 1.5, 2.8, 0.14, 0.26);
                SoundFX.wallHit();
            }

            if (
                ball.dx < 0 &&
                ball.x - ball.radius <= leftPaddle.x + ARENA.paddleWidth &&
                ball.x + ball.radius >= leftPaddle.x &&
                ball.y + ball.radius >= leftPaddle.y &&
                ball.y - ball.radius <= leftPaddle.y + ARENA.paddleHeight
            ) {
                ball.x = leftPaddle.x + ARENA.paddleWidth + ball.radius;
                reflectFromPaddle(leftPaddle, 1);
            }

            if (
                ball.dx > 0 &&
                ball.x + ball.radius >= rightPaddle.x &&
                ball.x - ball.radius <= rightPaddle.x + ARENA.paddleWidth &&
                ball.y + ball.radius >= rightPaddle.y &&
                ball.y - ball.radius <= rightPaddle.y + ARENA.paddleHeight
            ) {
                ball.x = rightPaddle.x - ball.radius;
                reflectFromPaddle(rightPaddle, -1);
            }

            if (ball.x + ball.radius < 0) {
                handlePointScored(false);
                return;
            }
            if (ball.x - ball.radius > ARENA.width) {
                handlePointScored(true);
                return;
            }
        }

        if (!isInvisibleMode) {
            pushTrail(ball.x, ball.y, ball.isFire);
            if (ball.isFire && Math.random() < (isCoarsePointer ? 0.55 : 0.8)) {
                addParticle(
                    ball.x + (Math.random() - 0.5) * 8,
                    ball.y + (Math.random() - 0.5) * 8,
                    -ball.dx * 0.12 + (Math.random() - 0.5) * 45,
                    -ball.dy * 0.12 + (Math.random() - 0.5) * 45,
                    2 + Math.random() * 3.2,
                    Math.random() > 0.45 ? "#f97316" : "#facc15",
                    0.2 + Math.random() * 0.2
                );
            }
        }
    }

    function emitArmedEmbers(paddle) {
        if (!paddle.abilityArmed || isPaused || isGameOver) return;
        if (Math.random() < (isCoarsePointer ? 0.26 : 0.4)) {
            addParticle(
                paddle.x + Math.random() * ARENA.paddleWidth,
                paddle.y + Math.random() * ARENA.paddleHeight,
                (Math.random() - 0.5) * 32,
                -35 - Math.random() * 50,
                1.8 + Math.random() * 2.5,
                Math.random() > 0.4 ? "#facc15" : "#ff6b1a",
                0.22 + Math.random() * 0.2
            );
        }
    }

    function updateEffects(dt) {
        if (bannerTimer > 0) {
            bannerTimer -= dt;
            if (bannerTimer <= 0) hideBanner();
        }

        if (shakeTime > 0) {
            shakeTime = Math.max(0, shakeTime - dt);
            if (shakeTime === 0) shakeMagnitude = 0;
        }

        if (fireFlashTimer > 0) {
            fireFlashTimer = Math.max(0, fireFlashTimer - dt);
        }

        if (goalFlashTimer > 0) {
            goalFlashTimer = Math.max(0, goalFlashTimer - dt);
        }

        // Single Math.pow damping factor shared across all particles this frame
        const drag = Math.pow(0.25, dt);
        for (let i = particleCount - 1; i >= 0; i--) {
            const p = particlePool[i];
            p.life += dt;
            if (p.life >= p.maxLife) {
                // Swap-with-last O(1) removal (zero GC, zero array shift)
                const last = particlePool[--particleCount];
                particlePool[i] = last;
                particlePool[particleCount] = p;
                continue;
            }
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.vx *= drag;
            p.vy *= drag;
        }

        for (let i = shockwaveCount - 1; i >= 0; i--) {
            const sw = shockwavePool[i];
            sw.life += dt;
            if (sw.life >= sw.maxLife) {
                const last = shockwavePool[--shockwaveCount];
                shockwavePool[i] = last;
                shockwavePool[shockwaveCount] = sw;
                continue;
            }
            const t = sw.life / sw.maxLife;
            const inv = 1 - t;
            sw.radius = 10 + (sw.maxRadius - 10) * (1 - inv * inv * inv);
        }
    }

    function update(dt) {
        elapsedTime += dt;
        if (isRotateBlocked) return;

        updateEffects(dt);

        if (isPaused || isGameOver) return;

        updateLeftPaddleInput();
        updateRightPaddleInput(dt);
        movePaddle(leftPaddle, dt);
        movePaddle(rightPaddle, dt);
        emitArmedEmbers(leftPaddle);
        emitArmedEmbers(rightPaddle);

        if (serveTimer > 0) {
            serveTimer = Math.max(0, serveTimer - dt);
            return;
        }

        if (settings.abilityEnabled) {
            const chargeStep = dt / settings.abilityCooldown;
            if (!leftPaddle.abilityArmed && leftPaddle.abilityCharge < 1) {
                leftPaddle.abilityCharge = Math.min(1, leftPaddle.abilityCharge + chargeStep);
            }
            if (!rightPaddle.abilityArmed && rightPaddle.abilityCharge < 1) {
                rightPaddle.abilityCharge = Math.min(1, rightPaddle.abilityCharge + chargeStep);
            }
            updateAbilitiesUI(false);
        }

        stepBall(dt);
    }

    function drawTrailAndBall() {
        if (!isInvisibleMode && trailCount > 0) {
            const start = (trailHead - trailCount + MAX_TRAIL) % MAX_TRAIL;
            for (let i = 0; i < trailCount; i++) {
                const pt = trailBuf[(start + i) % MAX_TRAIL];
                const colorIdx = Math.min(MAX_TRAIL - 1, Math.floor(((i + 1) / trailCount) * (MAX_TRAIL - 1)));
                const t = (i + 1) / trailCount;
                ctx.fillStyle = pt.isFire ? fireTrailColors[colorIdx] : normalTrailColors[colorIdx];
                ctx.beginPath();
                ctx.arc(
                    pt.x,
                    pt.y,
                    pt.isFire ? ball.radius * (0.4 + t * 0.85) : ball.radius * (0.45 + t * 0.45),
                    0,
                    Math.PI * 2
                );
                ctx.fill();
            }
        }

        // 1 ultra-fast drawImage() for the ball (with pre-baked soft glow!)
        const sprite = ball.isFire ? ballSprites.fire : ballSprites.normal;
        ctx.drawImage(
            sprite,
            ball.x - ballSprites.halfSize,
            ball.y - ballSprites.halfSize,
            ballSprites.logicalSize,
            ballSprites.logicalSize
        );
    }

    function drawPaddle(paddle) {
        const sprite = paddle.abilityArmed ? paddleSprites.armed : paddleSprites.normal;
        ctx.drawImage(
            sprite,
            paddle.x - paddleSprites.pad,
            paddle.y - paddleSprites.pad,
            paddleSprites.logicalW,
            paddleSprites.logicalH
        );

        // Crisp subtle impact flash overlay when ball strikes paddle
        if (paddle.hitFlash > 0.02) {
            ctx.globalAlpha = paddle.hitFlash * 0.55;
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(paddle.x, paddle.y + 3, ARENA.paddleWidth, ARENA.paddleHeight - 6);
            ctx.globalAlpha = 1;
        }
    }

    function drawEffects() {
        if (shockwaveCount > 0) {
            for (let i = 0; i < shockwaveCount; i++) {
                const sw = shockwavePool[i];
                const t = sw.life / sw.maxLife;
                ctx.globalAlpha = 1 - t;
                ctx.strokeStyle = sw.color;
                ctx.lineWidth = sw.lineWidth * (1 - t * 0.65);
                ctx.beginPath();
                ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
                ctx.stroke();
            }
        }

        if (particleCount > 0) {
            for (let i = 0; i < particleCount; i++) {
                const p = particlePool[i];
                const t = p.life / p.maxLife;
                ctx.globalAlpha = 1 - t;
                ctx.fillStyle = p.color;
                ctx.beginPath();
                ctx.arc(p.x, p.y, p.size * (1 - t * 0.45), 0, Math.PI * 2);
                ctx.fill();
            }
        }

        if (shockwaveCount > 0 || particleCount > 0) {
            ctx.globalAlpha = 1;
        }
    }

    function draw() {
        // Skip redrawing when paused or blocked by rotate screen and nothing is animating (0% GPU!)
        if ((isRotateBlocked || (isPaused && particleCount === 0 && shockwaveCount === 0 && shakeTime === 0)) && !needsStaticRedraw) {
            return;
        }
        needsStaticRedraw = false;

        // 1. Blit pre-rendered static background in native pixels (fastest possible clear + bg!)
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        if (bgCache) {
            ctx.drawImage(bgCache, 0, 0);
        } else {
            ctx.fillStyle = settings.gameColor;
            ctx.fillRect(0, 0, canvas.width, canvas.height);
        }

        // 2. Apply logical arena scale + optional screen shake
        let ox = 0;
        let oy = 0;
        if (shakeTime > 0) {
            const decay = Math.min(1, shakeTime / 0.22);
            ox = (Math.random() - 0.5) * 2 * shakeMagnitude * decay * scaleX;
            oy = (Math.random() - 0.5) * 2 * shakeMagnitude * decay * scaleY;
        }
        ctx.setTransform(scaleX, 0, 0, scaleY, ox, oy);

        // 3. Subtle active touch side edge indicator
        if (leftTouchActive) {
            ctx.fillStyle = "rgba(56, 189, 248, 0.4)";
            ctx.fillRect(0, 0, 5, ARENA.height);
        }
        if (!isBotMode && rightTouchActive) {
            ctx.fillStyle = "rgba(251, 146, 60, 0.4)";
            ctx.fillRect(ARENA.width - 5, 0, 5, ARENA.height);
        }

        // 4. Invisible Ball radial glow sprites (zero gradient alloc per frame!)
        if (isInvisibleMode && lightSprite) {
            const breathe = 1 + Math.sin(elapsedTime * 2.4) * 0.022;
            const r = lightSprite.radius * breathe;
            const d = r * 2;
            ctx.drawImage(
                lightSprite.canvas,
                leftPaddle.x + ARENA.paddleWidth / 2 - r,
                leftPaddle.y + ARENA.paddleHeight / 2 - r,
                d,
                d
            );
            ctx.drawImage(
                lightSprite.canvas,
                rightPaddle.x + ARENA.paddleWidth / 2 - r,
                rightPaddle.y + ARENA.paddleHeight / 2 - r,
                d,
                d
            );
        }

        // 5. Paddles, ball, and FX
        drawPaddle(leftPaddle);
        drawPaddle(rightPaddle);
        drawTrailAndBall();
        drawEffects();

        // 6. Lightweight in-canvas border flash on Fire Shot / Goal (replaces expensive CSS box-shadow transition!)
        if (fireFlashTimer > 0) {
            ctx.globalAlpha = (fireFlashTimer / 0.26) * 0.72;
            ctx.strokeStyle = "#f97316";
            ctx.lineWidth = 6;
            ctx.strokeRect(3, 3, ARENA.width - 6, ARENA.height - 6);
            ctx.globalAlpha = 1;
        } else if (goalFlashTimer > 0) {
            ctx.globalAlpha = (goalFlashTimer / 0.24) * 0.5;
            ctx.strokeStyle = goalFlashColor;
            ctx.lineWidth = 5;
            ctx.strokeRect(2.5, 2.5, ARENA.width - 5, ARENA.height - 5);
            ctx.globalAlpha = 1;
        }
    }

    let lastTime = performance.now();
    function gameLoop(now) {
        rafId = 0;
        if (document.hidden) return;
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;
        update(dt);
        draw();
        rafId = requestAnimationFrame(gameLoop);
    }

    function ensureLoopRunning() {
        if (!rafId && !document.hidden) {
            lastTime = performance.now();
            rafId = requestAnimationFrame(gameLoop);
        }
    }

    // Event Listeners
    let resizeRaf = 0;
    function scheduleResize() {
        if (resizeRaf) return;
        resizeRaf = requestAnimationFrame(() => {
            resizeRaf = 0;
            refreshCanvasMetrics();
        });
    }

    window.addEventListener("resize", scheduleResize);
    window.addEventListener("orientationchange", () => {
        setTimeout(refreshCanvasMetrics, 80);
    });

    document.addEventListener("visibilitychange", () => {
        if (document.hidden) {
            if (rafId) {
                cancelAnimationFrame(rafId);
                rafId = 0;
            }
            activePointers.clear();
            pressedKeys.clear();
            syncTouchFlags();
        } else {
            needsStaticRedraw = true;
            ensureLoopRunning();
        }
    });

    document.addEventListener("keydown", (e) => {
        SoundFX.unlock();

        if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) {
            e.preventDefault();
        }

        if (e.repeat) return;

        pressedKeys.add(e.code);

        if (e.code === "KeyP" || e.code === "Escape") {
            togglePause();
        } else if (e.code === "KeyR") {
            restartGame();
        } else if (e.code === "KeyF") {
            toggleFullscreen();
        } else if (e.code === "KeyM") {
            SoundFX.setEnabled(!SoundFX.isEnabled());
            updateMuteIcon();
        } else if (e.code === "KeyD") {
            tryArmFireAbility(leftPaddle);
        } else if (e.code === "ArrowLeft" && !isBotMode) {
            tryArmFireAbility(rightPaddle);
        }
    });

    document.addEventListener("keyup", (e) => {
        pressedKeys.delete(e.code);
    });

    function syncRotateState() {
        isRotateBlocked = rotateMediaQuery.matches;
        if (isRotateBlocked) {
            activePointers.clear();
            pressedKeys.clear();
            syncTouchFlags();
        } else {
            refreshCanvasMetrics();
        }
        needsStaticRedraw = true;
        lastTime = performance.now();
    }

    if (rotateMediaQuery.addEventListener) {
        rotateMediaQuery.addEventListener("change", syncRotateState);
    } else if (rotateMediaQuery.addListener) {
        rotateMediaQuery.addListener(syncRotateState);
    }
    window.addEventListener("orientationchange", syncRotateState);
    window.addEventListener("resize", syncRotateState);

    window.addEventListener("blur", () => {
        pressedKeys.clear();
        activePointers.clear();
        syncTouchFlags();
    });

    // Whole-screen left/right half multi-touch dragging (zero layout queries on move!)
    function handlePlayPointerDown(e) {
        if (isRotateBlocked || isPaused || isGameOver) return;
        if (e.pointerType === "mouse" && e.button !== 0) return;

        const isLeftHalf = e.clientX < window.innerWidth * 0.5;
        if (isBotMode && !isLeftHalf) return;

        SoundFX.unlock();
        e.preventDefault();
        try {
            e.currentTarget.setPointerCapture(e.pointerId);
        } catch (_) {}

        const side = isLeftHalf ? "left" : "right";
        const targetY = mapClientYToPaddleY(e.clientY);
        activePointers.set(e.pointerId, { side, targetY });
        // Immediate 1:1 tracking with finger/cursor (zero lag, zero sensitivity reduction)
        if (side === "left") {
            leftPaddle.y = targetY;
            leftPaddle.vy = 0;
        } else if (!isBotMode) {
            rightPaddle.y = targetY;
            rightPaddle.vy = 0;
        }
        syncTouchFlags();
    }

    function handlePlayPointerMove(e) {
        const entry = activePointers.get(e.pointerId);
        if (!entry) return;
        e.preventDefault();
        const targetY = mapClientYToPaddleY(e.clientY);
        entry.targetY = targetY;
        if (!isPaused && !isGameOver && !isRotateBlocked) {
            if (entry.side === "left") {
                leftPaddle.y = targetY;
                leftPaddle.vy = 0;
            } else if (!isBotMode) {
                rightPaddle.y = targetY;
                rightPaddle.vy = 0;
            }
        }
    }

    function handlePlayPointerUp(e) {
        if (activePointers.delete(e.pointerId)) {
            syncTouchFlags();
        }
    }

    [touchSurface, canvas].forEach((surface) => {
        surface.addEventListener("pointerdown", handlePlayPointerDown);
        surface.addEventListener("pointermove", handlePlayPointerMove);
        surface.addEventListener("pointerup", handlePlayPointerUp);
        surface.addEventListener("pointercancel", handlePlayPointerUp);
        surface.addEventListener("lostpointercapture", handlePlayPointerUp);
    });

    // Instant zero-delay Fire activation on pointerdown (never interrupts paddle drag!)
    leftAbilityFrame.addEventListener("pointerdown", (e) => {
        if (e.pointerType === "mouse" && e.button !== 0) return;
        e.preventDefault();
        SoundFX.unlock();
        tryArmFireAbility(leftPaddle);
    });

    leftAbilityFrame.addEventListener("click", (e) => {
        if (e.detail === 0) {
            SoundFX.unlock();
            tryArmFireAbility(leftPaddle);
        }
    });

    rightAbilityFrame.addEventListener("pointerdown", (e) => {
        if (isBotMode) return;
        if (e.pointerType === "mouse" && e.button !== 0) return;
        e.preventDefault();
        SoundFX.unlock();
        tryArmFireAbility(rightPaddle);
    });

    rightAbilityFrame.addEventListener("click", (e) => {
        if (!isBotMode && e.detail === 0) {
            SoundFX.unlock();
            tryArmFireAbility(rightPaddle);
        }
    });

    document.addEventListener("fullscreenchange", updateFullscreenUI);
    document.addEventListener("webkitfullscreenchange", updateFullscreenUI);

    if (fullscreenBtn) {
        fullscreenBtn.addEventListener("click", () => {
            SoundFX.unlock();
            toggleFullscreen();
        });
    }

    pauseBtn.addEventListener("click", () => {
        SoundFX.unlock();
        togglePause();
    });

    muteBtn.addEventListener("click", () => {
        SoundFX.setEnabled(!SoundFX.isEnabled());
        updateMuteIcon();
    });

    if (pausePaddleSpeedInput) {
        pausePaddleSpeedInput.addEventListener("input", () => {
            setPaddleSpeed(parseFloat(pausePaddleSpeedInput.value));
        });
    }

    if (pausePaddleDecBtn) {
        pausePaddleDecBtn.addEventListener("click", () => {
            setPaddleSpeed(settings.paddleSpeed - 0.1);
        });
    }

    if (pausePaddleIncBtn) {
        pausePaddleIncBtn.addEventListener("click", () => {
            setPaddleSpeed(settings.paddleSpeed + 0.1);
        });
    }

    settingsBtn.addEventListener("click", backToMenu);
    if (rotateMenuBtn) rotateMenuBtn.addEventListener("click", backToMenu);
    resumeBtn.addEventListener("click", togglePause);
    pauseRestartBtn.addEventListener("click", restartGame);
    pauseMenuBtn.addEventListener("click", backToMenu);
    restartBtn.addEventListener("click", restartGame);
    menuBtn.addEventListener("click", backToMenu);

    // Boot
    initThemeAndHUD();
    updateFullscreenUI();
    restartGame();
    requestAnimationFrame(refreshCanvasMetrics);
    ensureLoopRunning();
})();
