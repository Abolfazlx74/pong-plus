(function () {
    "use strict";

    const S = window.PongShared;
    const { ARENA, PONG_DEFAULTS, THEME_PRESETS, BOT_PRESETS } = S;

    const isCoarsePointer = window.matchMedia("(pointer: coarse)").matches;
    const MAX_TRAIL = 12;

    const bgColorInput = document.getElementById("bg-color");
    const gameColorInput = document.getElementById("game-color");
    const paddleColorInput = document.getElementById("paddle-color");
    const ballColorInput = document.getElementById("ball-color");
    const ballColorField = document.getElementById("ball-color-field");
    const gameModeSelect = document.getElementById("game-mode");
    const playersModeSelect = document.getElementById("players-mode");
    const botDifficultyRow = document.getElementById("bot-difficulty-row");
    const botDifficultyBadge = document.getElementById("bot-difficulty-badge");
    const botDifficultyDesc = document.getElementById("bot-difficulty-desc");
    const botDifficultySlider = document.getElementById("bot-difficulty-slider");
    const diffButtons = document.querySelectorAll(".diff-btn");
    const stepButtons = document.querySelectorAll(".step-btn");

    const DIFFICULTY_META = {
        easy: {
            label: "Easy",
            desc: "Relaxed pace, reactive movement, no Fire Shots."
        },
        medium: {
            label: "Medium",
            desc: "Fair match with moderate bounce reads & occasional Fire Shots."
        },
        hard: {
            label: "Hard",
            desc: "Smart bounce reads, sharp angles & Fire Shots — tough but fair."
        },
        impossible: {
            label: "Impossible",
            desc: "Max speed (1.0×), near-perfect bounce prediction & relentless Fire Shots."
        }
    };
    const gameSpeedInput = document.getElementById("game-speed");
    const gameSpeedValue = document.getElementById("game-speed-value");
    const paddleSpeedInput = document.getElementById("paddle-speed");
    const paddleSpeedValue = document.getElementById("paddle-speed-value");
    const pointsLimitInput = document.getElementById("points-limit");
    const abilityEnabledInput = document.getElementById("ability-enabled");
    const abilityCooldownInput = document.getElementById("ability-cooldown");
    const abilityCooldownValue = document.getElementById("ability-cooldown-value");
    const abilityCooldownRow = document.getElementById("ability-cooldown-row");
    const soundEnabledInput = document.getElementById("sound-enabled");

    const lightSection = document.getElementById("more-settings");
    const lightStatusPill = document.getElementById("light-status-pill");
    const lightColorInput = document.getElementById("light-color");
    const lightZoneInput = document.getElementById("light-zone");
    const lightZoneValue = document.getElementById("light-zone-value");
    const lightTransparencyInput = document.getElementById("light-transparency");
    const lightTransparencyValue = document.getElementById("light-transparency-value");
    const lightInputs = lightSection.querySelectorAll("input");

    const previewStage = document.getElementById("preview-stage");
    const previewHint = document.getElementById("preview-hint");
    const modePill = document.getElementById("mode-pill");
    const previewLabelRight = document.getElementById("preview-label-right");
    const previewKeyRight = document.getElementById("preview-key-right");
    const previewAbilityStrip = document.getElementById("preview-ability-strip");
    const previewBarLeft = document.getElementById("preview-bar-left");
    const previewBarRight = document.getElementById("preview-bar-right");
    const legendRightTitle = document.getElementById("legend-right-title");
    const legendRightKeys = document.getElementById("legend-right-keys");
    const presetButtons = document.querySelectorAll(".preset-chip");

    const startBtn = document.getElementById("start-game");
    const resetBtn = document.getElementById("reset-settings");

    const hexLabels = {
        bgColor: document.getElementById("bg-color-hex"),
        gameColor: document.getElementById("game-color-hex"),
        paddleColor: document.getElementById("paddle-color-hex"),
        ballColor: document.getElementById("ball-color-hex"),
        lightColor: document.getElementById("light-color-hex")
    };

    const previewCanvas = document.getElementById("preview-canvas");
    const ctx = previewCanvas.getContext("2d", { alpha: false }) || previewCanvas.getContext("2d");

    // Preserve the real ball color separately so Invisible Ball mode never overwrites it
    let state = S.loadSettings();

    // Cached offscreen sprites & background for zero-blur 60fps preview
    let bgCache = null;
    let lightSprite = null;
    let paddleSprites = null;
    let ballSprites = null;
    let trailColors = [];
    let scaleX = 1;
    let scaleY = 1;
    let isPreviewVisible = true;
    let rafId = 0;

    function rebuildPreviewSprites() {
        const s = Math.max(scaleX, scaleY);
        const isInvisible = state.gameMode === "invisibleBall";
        bgCache = S.buildArenaCache(state, previewCanvas.width, previewCanvas.height);
        paddleSprites = S.buildPaddleSprites(state.paddleColor, s);
        ballSprites = S.buildBallSprites(state.ballColor, isInvisible, state.gameColor, s);
        lightSprite = isInvisible ? S.buildLightZoneSprite(state, s) : null;
        trailColors = S.precomputeTrailColors(state.ballColor, MAX_TRAIL, 0.28);
    }

    // Resize ONLY on init / window resize (never inside the per-frame rAF loop!)
    function resizePreviewCanvas() {
        const maxDpr = isCoarsePointer ? 1.5 : 2;
        const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
        const rect = previewCanvas.getBoundingClientRect();
        const cssW = rect.width > 10 ? rect.width : 480;
        const targetW = Math.max(320, Math.min(960, Math.round(cssW * dpr)));
        const targetH = Math.round(targetW * (ARENA.height / ARENA.width));
        if (previewCanvas.width !== targetW || previewCanvas.height !== targetH || !bgCache) {
            previewCanvas.width = targetW;
            previewCanvas.height = targetH;
            scaleX = previewCanvas.width / ARENA.width;
            scaleY = previewCanvas.height / ARENA.height;
            rebuildPreviewSprites();
        }
    }

    function syncPresetHighlight() {
        presetButtons.forEach((btn) => {
            const preset = THEME_PRESETS[btn.dataset.preset];
            const matches = Boolean(
                preset &&
                state.bgColor === preset.bgColor &&
                state.gameColor === preset.gameColor &&
                state.paddleColor === preset.paddleColor &&
                state.ballColor === preset.ballColor
            );
            btn.classList.toggle("is-active", matches);
        });
    }

    function applyStateToControls() {
        bgColorInput.value = state.bgColor;
        gameColorInput.value = state.gameColor;
        paddleColorInput.value = state.paddleColor;
        ballColorInput.value = state.ballColor;
        gameModeSelect.value = state.gameMode;
        playersModeSelect.value = state.playersMode;
        if (botDifficultySlider) botDifficultySlider.value = String(state.botDifficultyPercent);
        gameSpeedInput.value = state.gameSpeed;
        paddleSpeedInput.value = state.paddleSpeed;
        pointsLimitInput.value = state.pointsLimit;
        abilityEnabledInput.checked = state.abilityEnabled;
        abilityCooldownInput.value = state.abilityCooldown;
        soundEnabledInput.checked = state.soundEnabled;
        lightColorInput.value = state.lightColor;
        lightZoneInput.value = state.lightZone;
        lightTransparencyInput.value = state.lightTransparency;
        syncDerivedUI(true);
    }

    function syncDerivedUI(rebuildSprites) {
        const isInvisible = state.gameMode === "invisibleBall";
        const isBot = state.playersMode === "bot";

        hexLabels.bgColor.textContent = state.bgColor;
        hexLabels.gameColor.textContent = state.gameColor;
        hexLabels.paddleColor.textContent = state.paddleColor;
        hexLabels.ballColor.textContent = isInvisible ? state.gameColor : state.ballColor;
        hexLabels.lightColor.textContent = state.lightColor;

        gameSpeedValue.textContent = `${state.gameSpeed.toFixed(1)}×`;
        paddleSpeedValue.textContent = `${state.paddleSpeed.toFixed(1)}×`;
        abilityCooldownValue.textContent = `${Math.round(state.abilityCooldown)}s`;
        lightZoneValue.textContent = `${state.lightZone.toFixed(1)}×`;
        lightTransparencyValue.textContent = `${Math.round(state.lightTransparency)}%`;

        ballColorInput.disabled = isInvisible;
        ballColorField.classList.toggle("is-disabled", isInvisible);

        lightInputs.forEach((input) => {
            input.disabled = !isInvisible;
        });
        lightSection.classList.toggle("is-disabled", !isInvisible);
        lightSection.classList.toggle("is-active", isInvisible);
        lightStatusPill.textContent = isInvisible ? "Active in preview" : "Invisible mode only";

        modePill.textContent = isInvisible ? "Invisible Ball" : "Normal";
        modePill.classList.toggle("is-invisible", isInvisible);

        const pct = S.clampInt(state.botDifficultyPercent, 20, 100, PONG_DEFAULTS.botDifficultyPercent);
        state.botDifficultyPercent = pct;
        state.botDifficulty = S.getDifficultyTier(pct);
        const diffInfo = DIFFICULTY_META[state.botDifficulty] || DIFFICULTY_META.medium;

        let exactPresetName = null;
        Object.keys(BOT_PRESETS).forEach((key) => {
            if (BOT_PRESETS[key] === pct) exactPresetName = key;
        });

        botDifficultyRow.classList.toggle("is-hidden", !isBot);
        botDifficultyRow.dataset.level = state.botDifficulty;
        if (botDifficultySlider && Number(botDifficultySlider.value) !== pct) {
            botDifficultySlider.value = String(pct);
        }
        if (botDifficultyBadge) {
            const tag = exactPresetName ? DIFFICULTY_META[exactPresetName].label : "Custom";
            botDifficultyBadge.textContent = `${tag} · ${pct}%`;
        }
        if (botDifficultyDesc) botDifficultyDesc.textContent = diffInfo.desc;
        diffButtons.forEach((btn) => {
            const active = Number(btn.dataset.percent) === pct;
            btn.classList.toggle("is-active", active);
            btn.setAttribute("aria-pressed", active ? "true" : "false");
        });

        abilityCooldownRow.classList.toggle("is-hidden", !state.abilityEnabled);
        previewAbilityStrip.classList.toggle("is-hidden", !state.abilityEnabled);

        previewLabelRight.textContent = isBot ? `BOT (${pct}%)` : "RIGHT";
        previewKeyRight.textContent = isBot ? "AUTO" : "←";
        legendRightTitle.textContent = isBot ? "Bot Opponent" : "Right Player";
        legendRightKeys.innerHTML = isBot
            ? `AI (${pct}%) <span class="sep">·</span> Auto Fire`
            : `<kbd>↑</kbd><kbd>↓</kbd> Move <span class="sep">·</span> <kbd>←</kbd> Fire`;

        previewStage.style.backgroundColor = state.bgColor;
        previewStage.style.color = S.getContrastTextColor(state.bgColor);
        const arenaBorder = S.getLuminance(state.bgColor) > 0.5
            ? "rgba(15, 23, 42, 0.35)"
            : "rgba(255, 255, 255, 0.35)";
        previewCanvas.style.borderColor = isInvisible ? S.rgba(state.lightColor, 0.72) : arenaBorder;

        previewHint.textContent = isInvisible
            ? "Invisible mode active — ball disappears outside each paddle's light zone"
            : "Live simulation — tweak colors, speed, mode, or lighting to preview instantly";

        syncPresetHighlight();
        if (rebuildSprites && bgCache) {
            rebuildPreviewSprites();
        }
    }

    // Zero-allocation ring buffer for preview ball trail
    const trailBuf = new Array(MAX_TRAIL);
    for (let i = 0; i < MAX_TRAIL; i++) {
        trailBuf[i] = { x: ARENA.width * 0.5, y: ARENA.height * 0.5 };
    }
    let trailHead = 0;
    let trailCount = 0;

    // Animated mini-game preview state
    const sim = {
        ballX: ARENA.width * 0.5,
        ballY: ARENA.height * 0.5,
        vx: 310,
        vy: 145,
        leftY: ARENA.height / 2 - ARENA.paddleHeight / 2,
        rightY: ARENA.height / 2 - ARENA.paddleHeight / 2,
        time: 0,
        leftCharge: 0.35,
        rightCharge: 0.72
    };

    function stepPreview(dt) {
        sim.time += dt;
        const speedMult = 0.65 + state.gameSpeed * 0.38;

        sim.ballX += sim.vx * speedMult * dt;
        sim.ballY += sim.vy * speedMult * dt;

        if (sim.ballY - ARENA.ballRadius < 0) {
            sim.ballY = ARENA.ballRadius;
            sim.vy = Math.abs(sim.vy);
        } else if (sim.ballY + ARENA.ballRadius > ARENA.height) {
            sim.ballY = ARENA.height - ARENA.ballRadius;
            sim.vy = -Math.abs(sim.vy);
        }

        const leftTarget = sim.ballY - ARENA.paddleHeight / 2 + Math.sin(sim.time * 1.4) * 18;
        const rightTarget = sim.ballY - ARENA.paddleHeight / 2 + Math.cos(sim.time * 1.1) * 18;
        const paddleTrack = Math.min(1, dt * 6.5);
        sim.leftY += (leftTarget - sim.leftY) * paddleTrack;
        sim.rightY += (rightTarget - sim.rightY) * paddleTrack;

        sim.leftY = Math.max(8, Math.min(ARENA.height - ARENA.paddleHeight - 8, sim.leftY));
        sim.rightY = Math.max(8, Math.min(ARENA.height - ARENA.paddleHeight - 8, sim.rightY));

        const leftEdge = ARENA.paddleMargin + ARENA.paddleWidth;
        const rightEdge = ARENA.width - ARENA.paddleMargin - ARENA.paddleWidth;

        if (sim.vx < 0 && sim.ballX - ARENA.ballRadius <= leftEdge) {
            sim.ballX = leftEdge + ARENA.ballRadius;
            sim.vx = Math.abs(sim.vx);
            sim.vy += Math.sin(sim.time * 3.1) * 35;
        } else if (sim.vx > 0 && sim.ballX + ARENA.ballRadius >= rightEdge) {
            sim.ballX = rightEdge - ARENA.ballRadius;
            sim.vx = -Math.abs(sim.vx);
            sim.vy += Math.cos(sim.time * 2.7) * 35;
        }

        if (Math.abs(sim.vy) > 210) sim.vy = Math.sign(sim.vy) * 210;
        if (Math.abs(sim.vy) < 75) sim.vy = (sim.vy >= 0 ? 1 : -1) * 75;

        const slot = trailBuf[trailHead];
        slot.x = sim.ballX;
        slot.y = sim.ballY;
        trailHead = (trailHead + 1) % MAX_TRAIL;
        if (trailCount < MAX_TRAIL) trailCount++;

        if (state.abilityEnabled) {
            const fillRate = dt / Math.max(2.5, state.abilityCooldown * 0.55);
            sim.leftCharge = (sim.leftCharge + fillRate) % 1.2;
            sim.rightCharge = (sim.rightCharge + fillRate * 0.88) % 1.2;
            previewBarLeft.style.transform = `scaleX(${Math.min(1, sim.leftCharge).toFixed(3)})`;
            previewBarRight.style.transform = `scaleX(${Math.min(1, sim.rightCharge).toFixed(3)})`;
        }
    }

    function renderPreview() {
        if (!bgCache) resizePreviewCanvas();

        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.drawImage(bgCache, 0, 0);
        ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);

        const leftX = ARENA.paddleMargin;
        const rightX = ARENA.width - ARENA.paddleMargin - ARENA.paddleWidth;
        const isInvisible = state.gameMode === "invisibleBall";

        if (isInvisible && lightSprite) {
            const breathe = 1 + Math.sin(sim.time * 2.4) * 0.022;
            const r = lightSprite.radius * breathe;
            const d = r * 2;
            ctx.drawImage(lightSprite.canvas, leftX + ARENA.paddleWidth / 2 - r, sim.leftY + ARENA.paddleHeight / 2 - r, d, d);
            ctx.drawImage(lightSprite.canvas, rightX + ARENA.paddleWidth / 2 - r, sim.rightY + ARENA.paddleHeight / 2 - r, d, d);
        }

        if (!isInvisible && trailCount > 0) {
            const start = (trailHead - trailCount + MAX_TRAIL) % MAX_TRAIL;
            for (let i = 0; i < trailCount; i++) {
                const pt = trailBuf[(start + i) % MAX_TRAIL];
                const t = (i + 1) / trailCount;
                ctx.fillStyle = trailColors[Math.min(MAX_TRAIL - 1, Math.floor(t * (MAX_TRAIL - 1)))];
                ctx.beginPath();
                ctx.arc(pt.x, pt.y, ARENA.ballRadius * (0.45 + t * 0.45), 0, Math.PI * 2);
                ctx.fill();
            }
        }

        const leftArmed = state.abilityEnabled && sim.leftCharge > 0.96;
        const rightArmed = state.abilityEnabled && sim.rightCharge > 0.96;
        ctx.drawImage(
            leftArmed ? paddleSprites.armed : paddleSprites.normal,
            leftX - paddleSprites.pad,
            sim.leftY - paddleSprites.pad,
            paddleSprites.logicalW,
            paddleSprites.logicalH
        );
        ctx.drawImage(
            rightArmed ? paddleSprites.armed : paddleSprites.normal,
            rightX - paddleSprites.pad,
            sim.rightY - paddleSprites.pad,
            paddleSprites.logicalW,
            paddleSprites.logicalH
        );

        ctx.drawImage(
            ballSprites.normal,
            sim.ballX - ballSprites.halfSize,
            sim.ballY - ballSprites.halfSize,
            ballSprites.logicalSize,
            ballSprites.logicalSize
        );
    }

    let lastTimestamp = performance.now();
    function loop(now) {
        rafId = 0;
        if (document.hidden || !isPreviewVisible) return;
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTimestamp) / 1000));
        lastTimestamp = now;
        stepPreview(dt);
        renderPreview();
        rafId = requestAnimationFrame(loop);
    }

    function ensureLoop() {
        if (!rafId && !document.hidden && isPreviewVisible) {
            lastTimestamp = performance.now();
            rafId = requestAnimationFrame(loop);
        }
    }

    // Pause preview animation when scrolled off-screen on mobile (saves battery & keeps scroll silky)
    if ("IntersectionObserver" in window) {
        const observer = new IntersectionObserver((entries) => {
            isPreviewVisible = entries[0].isIntersecting;
            if (isPreviewVisible) {
                ensureLoop();
            } else if (rafId) {
                cancelAnimationFrame(rafId);
                rafId = 0;
            }
        }, { threshold: 0.05 });
        observer.observe(previewCanvas);
    }

    document.addEventListener("visibilitychange", () => {
        if (document.hidden) {
            if (rafId) {
                cancelAnimationFrame(rafId);
                rafId = 0;
            }
        } else {
            ensureLoop();
        }
    });

    // Event bindings
    presetButtons.forEach((btn) => {
        btn.addEventListener("click", () => {
            const preset = THEME_PRESETS[btn.dataset.preset];
            if (!preset) return;
            state.bgColor = preset.bgColor;
            state.gameColor = preset.gameColor;
            state.paddleColor = preset.paddleColor;
            state.ballColor = preset.ballColor;
            state.lightColor = preset.lightColor;
            applyStateToControls();
        });
    });

    bgColorInput.addEventListener("input", () => {
        state.bgColor = bgColorInput.value;
        syncDerivedUI(false);
    });

    gameColorInput.addEventListener("input", () => {
        state.gameColor = gameColorInput.value;
        syncDerivedUI(true);
    });

    paddleColorInput.addEventListener("input", () => {
        state.paddleColor = paddleColorInput.value;
        syncDerivedUI(true);
    });

    ballColorInput.addEventListener("input", () => {
        if (state.gameMode !== "invisibleBall") {
            state.ballColor = ballColorInput.value;
            syncDerivedUI(true);
        }
    });

    gameModeSelect.addEventListener("change", () => {
        state.gameMode = gameModeSelect.value === "invisibleBall" ? "invisibleBall" : "normal";
        ballColorInput.value = state.ballColor;
        syncDerivedUI(true);
    });

    playersModeSelect.addEventListener("change", () => {
        state.playersMode = playersModeSelect.value === "bot" ? "bot" : "2p";
        syncDerivedUI(false);
    });

    if (botDifficultySlider) {
        botDifficultySlider.addEventListener("input", () => {
            state.botDifficultyPercent = S.clampInt(botDifficultySlider.value, 20, 100, PONG_DEFAULTS.botDifficultyPercent);
            state.botDifficulty = S.getDifficultyTier(state.botDifficultyPercent);
            syncDerivedUI(false);
        });
    }

    diffButtons.forEach((btn) => {
        btn.addEventListener("click", () => {
            const pct = S.clampInt(btn.dataset.percent, 20, 100, PONG_DEFAULTS.botDifficultyPercent);
            state.botDifficultyPercent = pct;
            state.botDifficulty = S.getDifficultyTier(pct);
            if (botDifficultySlider) botDifficultySlider.value = String(pct);
            syncDerivedUI(false);
        });
    });

    stepButtons.forEach((btn) => {
        btn.addEventListener("click", () => {
            const input = document.getElementById(btn.dataset.target);
            if (!input || input.disabled) return;
            const delta = parseFloat(btn.dataset.step);
            const min = parseFloat(input.min);
            const max = parseFloat(input.max);
            const current = parseFloat(input.value);
            const next = Math.min(max, Math.max(min, Math.round((current + delta) * 10) / 10));
            input.value = String(next);
            input.dispatchEvent(new Event("input", { bubbles: true }));
        });
    });

    gameSpeedInput.addEventListener("input", () => {
        state.gameSpeed = S.clampNumber(gameSpeedInput.value, 0.2, 3, PONG_DEFAULTS.gameSpeed);
        syncDerivedUI(false);
    });

    paddleSpeedInput.addEventListener("input", () => {
        state.paddleSpeed = S.clampNumber(paddleSpeedInput.value, 0.4, 2.5, PONG_DEFAULTS.paddleSpeed);
        syncDerivedUI(false);
    });

    pointsLimitInput.addEventListener("input", () => {
        state.pointsLimit = S.clampInt(pointsLimitInput.value, 1, 99, PONG_DEFAULTS.pointsLimit);
    });

    pointsLimitInput.addEventListener("blur", () => {
        state.pointsLimit = S.clampInt(pointsLimitInput.value, 1, 99, PONG_DEFAULTS.pointsLimit);
        pointsLimitInput.value = state.pointsLimit;
    });

    abilityEnabledInput.addEventListener("change", () => {
        state.abilityEnabled = abilityEnabledInput.checked;
        syncDerivedUI(false);
    });

    abilityCooldownInput.addEventListener("input", () => {
        state.abilityCooldown = S.clampNumber(abilityCooldownInput.value, 3, 20, PONG_DEFAULTS.abilityCooldown);
        syncDerivedUI(false);
    });

    soundEnabledInput.addEventListener("change", () => {
        state.soundEnabled = soundEnabledInput.checked;
    });

    lightColorInput.addEventListener("input", () => {
        state.lightColor = lightColorInput.value;
        syncDerivedUI(true);
    });

    lightZoneInput.addEventListener("input", () => {
        state.lightZone = S.clampNumber(lightZoneInput.value, 0.3, 2.5, PONG_DEFAULTS.lightZone);
        syncDerivedUI(true);
    });

    lightTransparencyInput.addEventListener("input", () => {
        state.lightTransparency = S.clampInt(lightTransparencyInput.value, 100, 300, PONG_DEFAULTS.lightTransparency);
        syncDerivedUI(true);
    });

    resetBtn.addEventListener("click", () => {
        state = { ...PONG_DEFAULTS };
        S.saveSettings(state);
        applyStateToControls();
    });

    startBtn.addEventListener("click", () => {
        state.pointsLimit = S.clampInt(pointsLimitInput.value, 1, 99, PONG_DEFAULTS.pointsLimit);
        S.saveSettings(state);
        window.location.href = "game.html";
    });

    let resizeRaf = 0;
    window.addEventListener("resize", () => {
        if (resizeRaf) return;
        resizeRaf = requestAnimationFrame(() => {
            resizeRaf = 0;
            resizePreviewCanvas();
            renderPreview();
        });
    });

    applyStateToControls();
    resizePreviewCanvas();
    ensureLoop();
})();
