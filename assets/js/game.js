(function () {
    "use strict";

    const S = window.PongShared;
    const { ARENA } = S;

    const FIRE_SPEED_MULTIPLIER = 1.68;
    const SERVE_PAUSE_SECONDS = 0.85;
    const INITIAL_SERVE_PAUSE_SECONDS = 1.0;

    // Load validated settings from localStorage
    const settings = S.loadSettings();
    const isInvisibleMode = settings.gameMode === "invisibleBall";
    const isBotMode = settings.playersMode === "bot";

    // DOM references
    const body = document.body;
    const touchSurface = document.getElementById("touch-surface");
    const canvas = document.getElementById("pong-canvas");
    const ctx = canvas.getContext("2d");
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
    const muteBtn = document.getElementById("mute-btn");
    const settingsBtn = document.getElementById("settings-btn");

    const abilitiesBar = document.getElementById("abilities-bar");
    const leftAbilityFrame = document.getElementById("left-ability-frame");
    const leftAbilityFill = document.getElementById("left-ability-fill");
    const leftAbilityStatus = document.getElementById("left-ability-status");
    const leftRingLabel = document.getElementById("left-ring-label");
    const rightAbilityFrame = document.getElementById("right-ability-frame");
    const rightAbilityFill = document.getElementById("right-ability-fill");
    const rightAbilityStatus = document.getElementById("right-ability-status");
    const rightRingLabel = document.getElementById("right-ring-label");
    const rightAbilityKey = document.getElementById("right-ability-key");
    const rightHintEl = document.getElementById("right-hint");
    const rotateMenuBtn = document.getElementById("rotate-menu-btn");

    const pauseOverlay = document.getElementById("pause-overlay");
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
                notes.forEach((freq, i) => {
                    tone("triangle", freq, freq, 0.22, 0.12, i * 0.1);
                });
            }
        };
    })();

    // Configure physics speeds in logical pixels per second (frame-rate independent!)
    const baseBallSpeed = 420 * settings.gameSpeed;
    const baseSpeedIncrement = 26 * settings.gameSpeed;
    const maxNormalSpeed = baseBallSpeed * 1.85;
    const maxFireSpeed = baseBallSpeed * 2.7;
    const paddleMoveSpeed = 520 * (0.68 + settings.gameSpeed * 0.42);

    const botProfiles = {
        easy: { maxSpeed: paddleMoveSpeed * 0.54, errorPx: 42, reactInterval: 0.24, fireChance: 0.0 },
        medium: { maxSpeed: paddleMoveSpeed * 0.78, errorPx: 20, reactInterval: 0.14, fireChance: 0.45 },
        hard: { maxSpeed: paddleMoveSpeed * 0.96, errorPx: 7, reactInterval: 0.07, fireChance: 0.8 }
    };
    const botProfile = botProfiles[settings.botDifficulty] || botProfiles.medium;

    // Input state using e.code so CapsLock/Shift and opposing key releases work cleanly
    const pressedKeys = new Set();

    // Multi-touch / pointer tracking (left half = left player, right half = right player in 2P)
    const activePointers = new Map(); // pointerId -> { side: "left" | "right", targetY: number }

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
    let elapsedTime = 0;
    let botTargetY = ARENA.height / 2 - ARENA.paddleHeight / 2;
    let botDecisionTimer = 0;

    const leftPaddle = {
        side: "left",
        x: ARENA.paddleMargin,
        y: ARENA.height / 2 - ARENA.paddleHeight / 2,
        vy: 0,
        abilityCharge: 0,
        abilityArmed: false
    };

    const rightPaddle = {
        side: "right",
        x: ARENA.width - ARENA.paddleMargin - ARENA.paddleWidth,
        y: ARENA.height / 2 - ARENA.paddleHeight / 2,
        vy: 0,
        abilityCharge: 0,
        abilityArmed: false
    };

    const ball = {
        x: ARENA.width / 2,
        y: ARENA.height / 2,
        dx: 0,
        dy: 0,
        radius: ARENA.ballRadius,
        isFire: false,
        fireOrigin: null
    };

    const trail = [];
    const particles = [];
    const shockwaves = [];

    // Apply theme & labels once on load
    function initThemeAndHUD() {
        body.style.backgroundColor = settings.bgColor;
        body.classList.toggle("light-bg", S.getLuminance(settings.bgColor) > 0.45);
        canvas.style.backgroundColor = settings.gameColor;

        const glowColor = isInvisibleMode ? settings.lightColor : settings.ballColor;
        arenaFrame.style.setProperty("--arena-glow", S.rgba(glowColor, 0.28));

        modeBadgeEl.textContent = isInvisibleMode ? "INVISIBLE BALL" : "NORMAL";
        modeBadgeEl.classList.toggle("is-invisible", isInvisibleMode);
        limitBadgeEl.textContent = `FIRST TO ${settings.pointsLimit}`;

        body.classList.toggle("is-bot-mode", isBotMode);
        body.classList.toggle("is-2p-mode", !isBotMode);

        leftLabelEl.textContent = "LEFT";
        rightLabelEl.textContent = isBotMode ? `BOT (${settings.botDifficulty.toUpperCase()})` : "RIGHT";
        abilitiesBar.classList.toggle("is-disabled", !settings.abilityEnabled);

        if (isBotMode) {
            rightAbilityKey.textContent = "AUTO";
            rightAbilityFrame.title = "Bot controls Fire Shot automatically";
            rightHintEl.innerHTML = `Bot: AI (${settings.botDifficulty})`;
        }

        updateMuteIcon();
        resizeCanvas();
    }

    function resizeCanvas() {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const targetW = Math.round(ARENA.width * dpr);
        const targetH = Math.round(ARENA.height * dpr);
        if (canvas.width !== targetW || canvas.height !== targetH) {
            canvas.width = targetW;
            canvas.height = targetH;
        }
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
            // iOS Safari fallback: Fullscreen API is unavailable on normal web pages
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
        muteBtn.textContent = on ? "🔊" : "🔇";
        muteBtn.classList.toggle("is-muted", !on);
        muteBtn.setAttribute("aria-label", on ? "Mute sound" : "Unmute sound");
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

    function spawnParticles(x, y, count, palette, speedMin, speedMax, sizeMin, sizeMax, lifeMin, lifeMax) {
        for (let i = 0; i < count; i++) {
            const angle = Math.random() * Math.PI * 2;
            const speed = speedMin + Math.random() * (speedMax - speedMin);
            particles.push({
                x,
                y,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                size: sizeMin + Math.random() * (sizeMax - sizeMin),
                color: palette[Math.floor(Math.random() * palette.length)],
                life: 0,
                maxLife: lifeMin + Math.random() * (lifeMax - lifeMin)
            });
        }
    }

    function spawnDirectionalSparks(x, y, dirX, count, isFire) {
        const palette = isFire
            ? ["#fef08a", "#facc15", "#f97316", "#ef4444"]
            : [settings.paddleColor, isInvisibleMode ? settings.lightColor : settings.ballColor, "#f8fafc"];

        for (let i = 0; i < count; i++) {
            const spread = (Math.random() - 0.5) * 1.65;
            const speed = (isFire ? 170 : 100) + Math.random() * (isFire ? 320 : 180);
            particles.push({
                x,
                y,
                vx: Math.cos(spread) * speed * dirX,
                vy: Math.sin(spread) * speed,
                size: (isFire ? 3 : 2) + Math.random() * (isFire ? 4 : 2.2),
                color: palette[Math.floor(Math.random() * palette.length)],
                life: 0,
                maxLife: (isFire ? 0.28 : 0.18) + Math.random() * (isFire ? 0.34 : 0.2)
            });
        }
    }

    function spawnShockwave(x, y, color, maxRadius, lineWidth) {
        shockwaves.push({
            x,
            y,
            radius: 10,
            maxRadius,
            lineWidth: lineWidth || 4,
            color,
            life: 0,
            maxLife: 0.38
        });
    }

    function serveBall(direction) {
        rallySpeed = baseBallSpeed;
        speedIncrement = baseSpeedIncrement;
        currentRally = 0;
        updateRallyUI();

        ball.x = ARENA.width / 2;
        ball.y = ARENA.height / 2;
        ball.isFire = false;
        ball.fireOrigin = null;
        trail.length = 0;

        // Pick a fair serve angle between -24 deg and +24 deg with exact speed magnitude = rallySpeed
        const angle = (Math.random() * 2 - 1) * (Math.PI * 0.13);
        const dir = direction || (Math.random() > 0.5 ? 1 : -1);
        ball.dx = Math.cos(angle) * rallySpeed * dir;
        ball.dy = Math.sin(angle) * rallySpeed;
    }

    function popElement(el) {
        el.classList.remove("pop");
        // Force reflow to retrigger transition cleanly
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

    function updateAbilityUIFor(paddle, frameEl, fillEl, statusEl, ringLabelEl) {
        const pct = Math.round(Math.min(1, paddle.abilityCharge) * 100);
        fillEl.style.width = `${pct}%`;
        frameEl.style.setProperty("--charge", `${pct}%`);

        const isReady = settings.abilityEnabled && paddle.abilityCharge >= 1 && !paddle.abilityArmed;
        const isArmed = settings.abilityEnabled && paddle.abilityArmed;

        frameEl.classList.toggle("is-ready", isReady);
        frameEl.classList.toggle("is-armed", isArmed);

        if (!settings.abilityEnabled) {
            statusEl.textContent = "OFF";
            if (ringLabelEl) ringLabelEl.textContent = "OFF";
        } else if (isArmed) {
            statusEl.textContent = "ARMED!";
            if (ringLabelEl) ringLabelEl.textContent = "ARM";
        } else if (isReady) {
            statusEl.textContent = "READY";
            if (ringLabelEl) ringLabelEl.textContent = "RDY";
        } else {
            statusEl.textContent = `${pct}%`;
            if (ringLabelEl) ringLabelEl.textContent = `${pct}%`;
        }
    }

    function updateAbilitiesUI() {
        updateAbilityUIFor(leftPaddle, leftAbilityFrame, leftAbilityFill, leftAbilityStatus, leftRingLabel);
        updateAbilityUIFor(rightPaddle, rightAbilityFrame, rightAbilityFill, rightAbilityStatus, rightRingLabel);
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
            ["#fef08a", "#f97316", "#ef4444"],
            40,
            140,
            2,
            4,
            0.2,
            0.4
        );
        updateAbilitiesUI();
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
        spawnParticles(goalX, ball.y, 26, [burstColor, "#f8fafc", "#facc15"], 90, 320, 2.5, 5.5, 0.35, 0.72);
        spawnShockwave(goalX, ball.y, burstColor, 95, 4);
        triggerShake(5, 0.16);

        // Disarm unspent fire shots on point reset while preserving 100% charge (fairness!)
        leftPaddle.abilityArmed = false;
        rightPaddle.abilityArmed = false;
        ball.isFire = false;
        ball.fireOrigin = null;
        trail.length = 0;

        if (leftScore >= settings.pointsLimit) {
            finishGame("Left");
            return;
        }
        if (rightScore >= settings.pointsLimit) {
            finishGame(isBotMode ? "Bot" : "Right");
            return;
        }

        // Next serve goes toward the player who just scored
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
            45,
            ["#38bdf8", "#facc15", "#f97316", "#22c55e", "#f8fafc"],
            80,
            340,
            3,
            6,
            0.6,
            1.3
        );
    }

    function togglePause() {
        if (isGameOver) return;
        isPaused = !isPaused;
        pauseOverlay.classList.toggle("is-open", isPaused);
        pauseBtn.textContent = isPaused ? "▶" : "⏸";
        pauseBtn.setAttribute("aria-label", isPaused ? "Resume game" : "Pause game");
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
        particles.length = 0;
        shockwaves.length = 0;
        trail.length = 0;

        leftPaddle.y = ARENA.height / 2 - ARENA.paddleHeight / 2;
        leftPaddle.vy = 0;
        leftPaddle.abilityCharge = 0;
        leftPaddle.abilityArmed = false;

        rightPaddle.y = ARENA.height / 2 - ARENA.paddleHeight / 2;
        rightPaddle.vy = 0;
        rightPaddle.abilityCharge = 0;
        rightPaddle.abilityArmed = false;

        pauseOverlay.classList.remove("is-open");
        gameOverOverlay.classList.remove("is-open");
        pauseBtn.textContent = "⏸";

        updateScoresUI();
        updateRallyUI();
        updateAbilitiesUI();

        serveDirection = Math.random() > 0.5 ? 1 : -1;
        serveTimer = INITIAL_SERVE_PAUSE_SECONDS;
        serveBall(serveDirection);
        showBanner("GET READY", `FIRST TO ${settings.pointsLimit}`, INITIAL_SERVE_PAUSE_SECONDS);
    }

    function backToMenu() {
        window.location.href = "index.html";
    }

    function findPointerTarget(side) {
        let target = null;
        activePointers.forEach((entry) => {
            if (entry.side === side) target = entry.targetY;
        });
        return target;
    }

    function steerToward(paddle, targetY) {
        const diff = targetY - paddle.y;
        const deadZone = 2.5;
        if (Math.abs(diff) <= deadZone) {
            paddle.vy = 0;
        } else {
            const maxTouchSpeed = paddleMoveSpeed * 1.65;
            paddle.vy = Math.sign(diff) * Math.min(maxTouchSpeed, Math.abs(diff) * 15);
        }
    }

    function clampPaddleY(y) {
        return Math.max(0, Math.min(ARENA.height - ARENA.paddleHeight, y));
    }

    function mapClientYToPaddleY(clientY) {
        const rect = canvas.getBoundingClientRect();
        if (!rect.height) return leftPaddle.y;
        const ratio = (clientY - rect.top) / rect.height;
        return clampPaddleY(ratio * ARENA.height - ARENA.paddleHeight / 2);
    }

    function updateLeftPaddleInput() {
        const pointerTarget = findPointerTarget("left");
        if (pointerTarget !== null) {
            steerToward(leftPaddle, pointerTarget);
            return;
        }

        const up = pressedKeys.has("KeyW");
        const down = pressedKeys.has("KeyS");
        if (up && !down) leftPaddle.vy = -paddleMoveSpeed;
        else if (down && !up) leftPaddle.vy = paddleMoveSpeed;
        else leftPaddle.vy = 0;
    }

    function updateRightPaddleInput(dt) {
        if (!isBotMode) {
            const pointerTarget = findPointerTarget("right");
            if (pointerTarget !== null) {
                steerToward(rightPaddle, pointerTarget);
                return;
            }

            const up = pressedKeys.has("ArrowUp");
            const down = pressedKeys.has("ArrowDown");
            if (up && !down) rightPaddle.vy = -paddleMoveSpeed;
            else if (down && !up) rightPaddle.vy = paddleMoveSpeed;
            else rightPaddle.vy = 0;
            return;
        }

        // Bot AI decision loop
        botDecisionTimer -= dt;
        if (botDecisionTimer <= 0) {
            botDecisionTimer = botProfile.reactInterval;
            if (ball.dx > 0 && serveTimer <= 0) {
                const offset = (Math.random() * 2 - 1) * botProfile.errorPx;
                botTargetY = ball.y - ARENA.paddleHeight / 2 + offset;
            } else {
                botTargetY = ARENA.height / 2 - ARENA.paddleHeight / 2;
            }

            // Tactical bot fire shot usage when ready and ball is coming toward it
            if (
                settings.abilityEnabled &&
                rightPaddle.abilityCharge >= 1 &&
                !rightPaddle.abilityArmed &&
                ball.dx > 0 &&
                ball.x > ARENA.width * 0.42 &&
                Math.random() < botProfile.fireChance
            ) {
                tryArmFireAbility(rightPaddle);
            }
        }

        const diff = botTargetY - rightPaddle.y;
        const deadZone = 6;
        if (Math.abs(diff) <= deadZone) {
            rightPaddle.vy = 0;
        } else {
            rightPaddle.vy = Math.sign(diff) * Math.min(botProfile.maxSpeed, Math.abs(diff) * 7.5);
        }
    }

    function movePaddle(paddle, dt) {
        paddle.y += paddle.vy * dt;
        if (paddle.y < 0) paddle.y = 0;
        if (paddle.y + ARENA.paddleHeight > ARENA.height) {
            paddle.y = ARENA.height - ARENA.paddleHeight;
        }
    }

    function reflectFromPaddle(paddle, outgoingSignX) {
        const relativeHit = (ball.y - (paddle.y + ARENA.paddleHeight / 2)) / (ARENA.paddleHeight / 2);
        const clampedHit = Math.max(-1, Math.min(1, relativeHit));
        const maxAngle = Math.PI * 0.29; // ~52 degrees for snappy strategic angles
        const angle = clampedHit * maxAngle;

        currentRally++;
        if (currentRally > bestRally) bestRally = currentRally;
        updateRallyUI();

        // Always update underlying rally speed smoothly, capped for playability
        rallySpeed = Math.min(maxNormalSpeed, rallySpeed + speedIncrement);
        speedIncrement *= 0.94;

        // Fire Ability applies ONLY for this single hit!
        let outgoingSpeed = rallySpeed;
        if (settings.abilityEnabled && paddle.abilityArmed) {
            paddle.abilityArmed = false;
            paddle.abilityCharge = 0;
            outgoingSpeed = Math.min(maxFireSpeed, rallySpeed * FIRE_SPEED_MULTIPLIER);
            ball.isFire = true;
            ball.fireOrigin = { x: ball.x, y: ball.y };
            fireShotsUsed++;
            fireFlashTimer = 0.28;
            arenaFrame.classList.add("fire-flash");
            triggerShake(7, 0.22);
            showBanner("FIRE SHOT!", "", 0.45);
            spawnShockwave(ball.x, ball.y, "#f97316", 85, 5);
            spawnDirectionalSparks(ball.x, ball.y, outgoingSignX, 26, true);
            SoundFX.fireLaunch();
        } else {
            // Returning a Fire Shot ends the speed boost and restores normal rally speed
            ball.isFire = false;
            ball.fireOrigin = null;
            spawnShockwave(ball.x, ball.y, isInvisibleMode ? settings.lightColor : settings.paddleColor, 38, 2.5);
            spawnDirectionalSparks(ball.x, ball.y, outgoingSignX, 11, false);
            SoundFX.paddleHit(currentRally);
        }

        ball.dx = Math.cos(angle) * outgoingSpeed * outgoingSignX;
        ball.dy = Math.sin(angle) * outgoingSpeed;
        updateAbilitiesUI();
    }

    function stepBall(dt) {
        const travel = Math.max(Math.abs(ball.dx * dt), Math.abs(ball.dy * dt));
        const substeps = Math.max(1, Math.ceil(travel / (ball.radius * 0.55)));
        const subDt = dt / substeps;

        for (let i = 0; i < substeps; i++) {
            ball.x += ball.dx * subDt;
            ball.y += ball.dy * subDt;

            // Top / bottom walls
            if (ball.y - ball.radius <= 0) {
                ball.y = ball.radius;
                ball.dy = Math.abs(ball.dy);
                spawnParticles(ball.x, 2, 6, ball.isFire ? ["#facc15", "#f97316"] : [settings.paddleColor], 45, 130, 1.5, 3, 0.14, 0.28);
                SoundFX.wallHit();
            } else if (ball.y + ball.radius >= ARENA.height) {
                ball.y = ARENA.height - ball.radius;
                ball.dy = -Math.abs(ball.dy);
                spawnParticles(ball.x, ARENA.height - 2, 6, ball.isFire ? ["#facc15", "#f97316"] : [settings.paddleColor], 45, 130, 1.5, 3, 0.14, 0.28);
                SoundFX.wallHit();
            }

            // Left paddle collision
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

            // Right paddle collision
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

            // Goal checks
            if (ball.x + ball.radius < 0) {
                handlePointScored(false);
                return;
            }
            if (ball.x - ball.radius > ARENA.width) {
                handlePointScored(true);
                return;
            }
        }

        // Update trail and fire embers
        trail.push({ x: ball.x, y: ball.y, isFire: ball.isFire });
        const maxTrail = ball.isFire ? 20 : 12;
        while (trail.length > maxTrail) trail.shift();

        if (ball.isFire && !isInvisibleMode && Math.random() < 0.85) {
            particles.push({
                x: ball.x + (Math.random() - 0.5) * 8,
                y: ball.y + (Math.random() - 0.5) * 8,
                vx: -ball.dx * 0.12 + (Math.random() - 0.5) * 45,
                vy: -ball.dy * 0.12 + (Math.random() - 0.5) * 45,
                size: 2.2 + Math.random() * 3.5,
                color: Math.random() > 0.45 ? "#f97316" : "#facc15",
                life: 0,
                maxLife: 0.22 + Math.random() * 0.22
            });
        }
    }

    function emitArmedEmbers(paddle) {
        if (!paddle.abilityArmed || isPaused || isGameOver) return;
        if (Math.random() < 0.4) {
            particles.push({
                x: paddle.x + Math.random() * ARENA.paddleWidth,
                y: paddle.y + Math.random() * ARENA.paddleHeight,
                vx: (Math.random() - 0.5) * 35,
                vy: -35 - Math.random() * 55,
                size: 1.8 + Math.random() * 2.8,
                color: Math.random() > 0.4 ? "#facc15" : "#ff6b1a",
                life: 0,
                maxLife: 0.25 + Math.random() * 0.22
            });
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
            fireFlashTimer -= dt;
            if (fireFlashTimer <= 0) arenaFrame.classList.remove("fire-flash");
        }

        for (let i = particles.length - 1; i >= 0; i--) {
            const p = particles[i];
            p.life += dt;
            if (p.life >= p.maxLife) {
                particles.splice(i, 1);
                continue;
            }
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.vx *= Math.pow(0.25, dt);
            p.vy *= Math.pow(0.25, dt);
        }

        for (let i = shockwaves.length - 1; i >= 0; i--) {
            const sw = shockwaves[i];
            sw.life += dt;
            if (sw.life >= sw.maxLife) {
                shockwaves.splice(i, 1);
                continue;
            }
            const t = sw.life / sw.maxLife;
            sw.radius = 10 + (sw.maxRadius - 10) * (1 - Math.pow(1 - t, 3));
        }
    }

    function update(dt) {
        elapsedTime += dt;
        if (isRotateBlocked) return;

        updateEffects(dt);

        if (isPaused || isGameOver) return;

        // Paddles remain responsive during serve pause so players can position early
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

        // Charge Fire Ability smoothly over time while ball is in play
        if (settings.abilityEnabled) {
            const chargeStep = dt / settings.abilityCooldown;
            if (!leftPaddle.abilityArmed && leftPaddle.abilityCharge < 1) {
                leftPaddle.abilityCharge = Math.min(1, leftPaddle.abilityCharge + chargeStep);
            }
            if (!rightPaddle.abilityArmed && rightPaddle.abilityCharge < 1) {
                rightPaddle.abilityCharge = Math.min(1, rightPaddle.abilityCharge + chargeStep);
            }
            updateAbilitiesUI();
        }

        stepBall(dt);
    }

    function drawBall() {
        const displayColor = isInvisibleMode ? settings.gameColor : settings.ballColor;

        // Motion trail (visible in Normal mode; in Invisible mode keep ball hidden outside light zones!)
        if (!isInvisibleMode) {
            for (let i = 0; i < trail.length; i++) {
                const pt = trail[i];
                const t = (i + 1) / trail.length;
                ctx.beginPath();
                if (pt.isFire) {
                    const fireColor = t > 0.7 ? `rgba(254, 240, 138, ${t * 0.65})`
                        : t > 0.35 ? `rgba(249, 115, 22, ${t * 0.55})`
                        : `rgba(239, 68, 68, ${t * 0.38})`;
                    ctx.fillStyle = fireColor;
                    ctx.arc(pt.x, pt.y, ball.radius * (0.4 + t * 0.85), 0, Math.PI * 2);
                } else {
                    ctx.fillStyle = S.rgba(displayColor, t * 0.28);
                    ctx.arc(pt.x, pt.y, ball.radius * (0.45 + t * 0.45), 0, Math.PI * 2);
                }
                ctx.fill();
            }
        }

        ctx.save();
        if (ball.isFire && !isInvisibleMode) {
            ctx.shadowColor = "#ff6b1a";
            ctx.shadowBlur = 24;
            const fireBallGrad = ctx.createRadialGradient(
                ball.x, ball.y, 1,
                ball.x, ball.y, ball.radius * 1.15
            );
            fireBallGrad.addColorStop(0, "#fef9c3");
            fireBallGrad.addColorStop(0.55, "#fb923c");
            fireBallGrad.addColorStop(1, "#dc2626");
            ctx.fillStyle = fireBallGrad;
            ctx.beginPath();
            ctx.arc(ball.x, ball.y, ball.radius * 1.1, 0, Math.PI * 2);
            ctx.fill();
        } else {
            if (!isInvisibleMode) {
                ctx.shadowColor = S.rgba(displayColor, 0.72);
                ctx.shadowBlur = 14;
            }
            ctx.fillStyle = displayColor;
            ctx.beginPath();
            ctx.arc(ball.x, ball.y, ball.radius, 0, Math.PI * 2);
            ctx.fill();

            // Subtle crisp ring when fire ball is passing near a light zone in invisible mode
            if (isInvisibleMode && ball.isFire) {
                ctx.strokeStyle = S.rgba(settings.gameColor, 0.9);
                ctx.lineWidth = 1.5;
                ctx.stroke();
            }
        }
        ctx.restore();
    }

    function drawEffects() {
        for (const sw of shockwaves) {
            const t = sw.life / sw.maxLife;
            ctx.save();
            ctx.globalAlpha = 1 - t;
            ctx.strokeStyle = sw.color;
            ctx.lineWidth = sw.lineWidth * (1 - t * 0.65);
            ctx.beginPath();
            ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
        }

        for (const p of particles) {
            const t = p.life / p.maxLife;
            ctx.save();
            ctx.globalAlpha = 1 - t;
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size * (1 - t * 0.45), 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        }
    }

    function draw() {
        const scaleX = canvas.width / ARENA.width;
        const scaleY = canvas.height / ARENA.height;

        ctx.save();
        ctx.scale(scaleX, scaleY);

        if (shakeTime > 0) {
            const decay = shakeTime / 0.22;
            const ox = (Math.random() - 0.5) * 2 * shakeMagnitude * Math.min(1, decay);
            const oy = (Math.random() - 0.5) * 2 * shakeMagnitude * Math.min(1, decay);
            ctx.translate(ox, oy);
        }

        S.drawArenaBackground(ctx, settings);

        // Subtle outer edge highlight when holding touch/drag on a side
        if (findPointerTarget("left") !== null) {
            ctx.fillStyle = "rgba(56, 189, 248, 0.34)";
            ctx.fillRect(0, 0, 5, ARENA.height);
        }
        if (!isBotMode && findPointerTarget("right") !== null) {
            ctx.fillStyle = "rgba(251, 146, 60, 0.34)";
            ctx.fillRect(ARENA.width - 5, 0, 5, ARENA.height);
        }

        // Draw Invisible Ball radial glow zones around both paddles
        if (isInvisibleMode) {
            const breathe = 1 + Math.sin(elapsedTime * 2.4) * 0.025;
            S.drawPaddleLightZone(ctx, leftPaddle.x + ARENA.paddleWidth / 2, leftPaddle.y + ARENA.paddleHeight / 2, settings, breathe);
            S.drawPaddleLightZone(ctx, rightPaddle.x + ARENA.paddleWidth / 2, rightPaddle.y + ARENA.paddleHeight / 2, settings, breathe);
        }

        S.drawPaddleShape(
            ctx, leftPaddle.x, leftPaddle.y, ARENA.paddleWidth, ARENA.paddleHeight,
            settings.paddleColor, leftPaddle.abilityArmed, elapsedTime
        );
        S.drawPaddleShape(
            ctx, rightPaddle.x, rightPaddle.y, ARENA.paddleWidth, ARENA.paddleHeight,
            settings.paddleColor, rightPaddle.abilityArmed, elapsedTime
        );

        drawBall();
        drawEffects();

        ctx.restore();
    }

    let lastTime = performance.now();
    function gameLoop(now) {
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;
        update(dt);
        draw();
        requestAnimationFrame(gameLoop);
    }

    // Event Listeners
    window.addEventListener("resize", resizeCanvas);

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
        }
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
    });

    // Whole-screen left/right half multi-touch dragging
    function handlePlayPointerDown(e) {
        if (isRotateBlocked || isPaused || isGameOver) return;
        if (e.pointerType === "mouse" && e.button !== 0) return;

        const isLeftHalf = e.clientX < window.innerWidth / 2;
        if (isBotMode && !isLeftHalf) return; // Right side reserved for Fire button in 1P vs Bot

        SoundFX.unlock();
        e.preventDefault();
        try {
            e.currentTarget.setPointerCapture(e.pointerId);
        } catch (_) {}

        activePointers.set(e.pointerId, {
            side: isLeftHalf ? "left" : "right",
            targetY: mapClientYToPaddleY(e.clientY)
        });
    }

    function handlePlayPointerMove(e) {
        const entry = activePointers.get(e.pointerId);
        if (!entry) return;
        e.preventDefault();
        entry.targetY = mapClientYToPaddleY(e.clientY);
    }

    function handlePlayPointerUp(e) {
        activePointers.delete(e.pointerId);
    }

    [touchSurface, canvas].forEach((surface) => {
        surface.addEventListener("pointerdown", handlePlayPointerDown);
        surface.addEventListener("pointermove", handlePlayPointerMove);
        surface.addEventListener("pointerup", handlePlayPointerUp);
        surface.addEventListener("pointercancel", handlePlayPointerUp);
        surface.addEventListener("lostpointercapture", handlePlayPointerUp);
    });

    // Instant zero-delay Fire activation on pointerdown (doesn't interrupt paddle drag!)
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
    requestAnimationFrame(gameLoop);
})();
