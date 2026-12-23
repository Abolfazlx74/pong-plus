(function () {
    "use strict";

    const S = window.PongShared;
    const { ARENA, PONG_DEFAULTS } = S;

    const bgColorInput = document.getElementById("bg-color");
    const gameColorInput = document.getElementById("game-color");
    const paddleColorInput = document.getElementById("paddle-color");
    const ballColorInput = document.getElementById("ball-color");
    const ballColorField = document.getElementById("ball-color-field");
    const gameModeSelect = document.getElementById("game-mode");
    const playersModeSelect = document.getElementById("players-mode");
    const botDifficultySelect = document.getElementById("bot-difficulty");
    const botDifficultyRow = document.getElementById("bot-difficulty-row");
    const gameSpeedInput = document.getElementById("game-speed");
    const gameSpeedValue = document.getElementById("game-speed-value");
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
    const ctx = previewCanvas.getContext("2d");

    // Preserve the real ball color separately so Invisible Ball mode never overwrites it
    let state = S.loadSettings();

    // HiDPI crisp preview canvas backed by virtual ARENA coordinates
    function resizePreviewCanvas() {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const rect = previewCanvas.getBoundingClientRect();
        const targetW = Math.max(320, Math.round(rect.width * dpr));
        const targetH = Math.round(targetW * (ARENA.height / ARENA.width));
        if (previewCanvas.width !== targetW || previewCanvas.height !== targetH) {
            previewCanvas.width = targetW;
            previewCanvas.height = targetH;
        }
    }

    function applyStateToControls() {
        bgColorInput.value = state.bgColor;
        gameColorInput.value = state.gameColor;
        paddleColorInput.value = state.paddleColor;
        ballColorInput.value = state.ballColor;
        gameModeSelect.value = state.gameMode;
        playersModeSelect.value = state.playersMode;
        botDifficultySelect.value = state.botDifficulty;
        gameSpeedInput.value = state.gameSpeed;
        pointsLimitInput.value = state.pointsLimit;
        abilityEnabledInput.checked = state.abilityEnabled;
        abilityCooldownInput.value = state.abilityCooldown;
        soundEnabledInput.checked = state.soundEnabled;
        lightColorInput.value = state.lightColor;
        lightZoneInput.value = state.lightZone;
        lightTransparencyInput.value = state.lightTransparency;
        syncDerivedUI();
    }

    function syncDerivedUI() {
        const isInvisible = state.gameMode === "invisibleBall";
        const isBot = state.playersMode === "bot";

        hexLabels.bgColor.textContent = state.bgColor;
        hexLabels.gameColor.textContent = state.gameColor;
        hexLabels.paddleColor.textContent = state.paddleColor;
        hexLabels.ballColor.textContent = isInvisible ? state.gameColor : state.ballColor;
        hexLabels.lightColor.textContent = state.lightColor;

        gameSpeedValue.textContent = `${state.gameSpeed.toFixed(1)}×`;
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

        botDifficultyRow.classList.toggle("is-hidden", !isBot);
        abilityCooldownRow.classList.toggle("is-hidden", !state.abilityEnabled);
        previewAbilityStrip.classList.toggle("is-hidden", !state.abilityEnabled);

        previewLabelRight.textContent = isBot ? `BOT (${state.botDifficulty.toUpperCase()})` : "RIGHT";
        previewKeyRight.textContent = isBot ? "AUTO" : "←";
        legendRightTitle.textContent = isBot ? "Bot Opponent" : "Right Player";
        legendRightKeys.innerHTML = isBot
            ? `AI (${state.botDifficulty}) <span class="sep">·</span> Auto Fire`
            : `<kbd>↑</kbd><kbd>↓</kbd> Move <span class="sep">·</span> <kbd>←</kbd> Fire`;

        // Outer preview stage mirrors the real page background with readable contrast text
        previewStage.style.backgroundColor = state.bgColor;
        previewStage.style.color = S.getContrastTextColor(state.bgColor);
        const arenaBorder = S.getLuminance(state.bgColor) > 0.5
            ? "rgba(15, 23, 42, 0.35)"
            : "rgba(255, 255, 255, 0.35)";
        previewCanvas.style.borderColor = isInvisible ? S.rgba(state.lightColor, 0.72) : arenaBorder;

        previewHint.textContent = isInvisible
            ? "Invisible mode active — ball disappears outside each paddle's light zone"
            : "Live simulation — tweak colors, speed, mode, or lighting to preview instantly";
    }

    // Animated mini-game preview state (virtual ARENA coordinates)
    const sim = {
        ballX: ARENA.width * 0.5,
        ballY: ARENA.height * 0.5,
        vx: 310,
        vy: 145,
        leftY: ARENA.height / 2 - ARENA.paddleHeight / 2,
        rightY: ARENA.height / 2 - ARENA.paddleHeight / 2,
        trail: [],
        time: 0,
        leftCharge: 0.35,
        rightCharge: 0.72
    };

    function stepPreview(dt) {
        sim.time += dt;
        const speedMult = 0.65 + state.gameSpeed * 0.38;

        sim.ballX += sim.vx * speedMult * dt;
        sim.ballY += sim.vy * speedMult * dt;

        // Top / bottom wall bounce
        if (sim.ballY - ARENA.ballRadius < 0) {
            sim.ballY = ARENA.ballRadius;
            sim.vy = Math.abs(sim.vy);
        } else if (sim.ballY + ARENA.ballRadius > ARENA.height) {
            sim.ballY = ARENA.height - ARENA.ballRadius;
            sim.vy = -Math.abs(sim.vy);
        }

        // Smooth AI paddles tracking the ball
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

        // Keep vertical speed lively but bounded
        if (Math.abs(sim.vy) > 210) sim.vy = Math.sign(sim.vy) * 210;
        if (Math.abs(sim.vy) < 75) sim.vy = (sim.vy >= 0 ? 1 : -1) * 75;

        sim.trail.push({ x: sim.ballX, y: sim.ballY });
        if (sim.trail.length > 14) sim.trail.shift();

        // Animate mini charge bars so users understand the charging fire ability immediately
        const fillRate = dt / Math.max(2.5, state.abilityCooldown * 0.55);
        sim.leftCharge = (sim.leftCharge + fillRate) % 1.2;
        sim.rightCharge = (sim.rightCharge + fillRate * 0.88) % 1.2;
        previewBarLeft.style.width = `${Math.min(100, sim.leftCharge * 100)}%`;
        previewBarRight.style.width = `${Math.min(100, sim.rightCharge * 100)}%`;
    }

    function renderPreview() {
        resizePreviewCanvas();
        const scaleX = previewCanvas.width / ARENA.width;
        const scaleY = previewCanvas.height / ARENA.height;

        ctx.save();
        ctx.scale(scaleX, scaleY);

        S.drawArenaBackground(ctx, state);

        const leftX = ARENA.paddleMargin;
        const rightX = ARENA.width - ARENA.paddleMargin - ARENA.paddleWidth;

        // Render exact paddle radial glow in Invisible Ball mode
        if (state.gameMode === "invisibleBall") {
            const breathe = 1 + Math.sin(sim.time * 2.4) * 0.025;
            S.drawPaddleLightZone(ctx, leftX + ARENA.paddleWidth / 2, sim.leftY + ARENA.paddleHeight / 2, state, breathe);
            S.drawPaddleLightZone(ctx, rightX + ARENA.paddleWidth / 2, sim.rightY + ARENA.paddleHeight / 2, state, breathe);
        }

        // Draw ball trail (normal mode only, matching real game rules)
        const isInvisible = state.gameMode === "invisibleBall";
        const previewBallColor = isInvisible ? state.gameColor : state.ballColor;

        if (!isInvisible) {
            for (let i = 0; i < sim.trail.length; i++) {
                const pt = sim.trail[i];
                const t = (i + 1) / sim.trail.length;
                ctx.fillStyle = S.rgba(previewBallColor, t * 0.28);
                ctx.beginPath();
                ctx.arc(pt.x, pt.y, ARENA.ballRadius * (0.45 + t * 0.45), 0, Math.PI * 2);
                ctx.fill();
            }
        }

        // Draw paddles
        const previewLeftArmed = state.abilityEnabled && sim.leftCharge > 0.96;
        const previewRightArmed = state.abilityEnabled && sim.rightCharge > 0.96;
        S.drawPaddleShape(ctx, leftX, sim.leftY, ARENA.paddleWidth, ARENA.paddleHeight, state.paddleColor, previewLeftArmed, sim.time);
        S.drawPaddleShape(ctx, rightX, sim.rightY, ARENA.paddleWidth, ARENA.paddleHeight, state.paddleColor, previewRightArmed, sim.time);

        // Draw ball (in Invisible Ball mode, it matches arena color so it shows up as a silhouette inside light zones!)
        ctx.save();
        if (!isInvisible) {
            ctx.shadowColor = S.rgba(previewBallColor, 0.7);
            ctx.shadowBlur = 14;
        }
        ctx.fillStyle = previewBallColor;
        ctx.beginPath();
        ctx.arc(sim.ballX, sim.ballY, ARENA.ballRadius, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        ctx.restore();
    }

    let lastTimestamp = performance.now();
    function loop(now) {
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTimestamp) / 1000));
        lastTimestamp = now;
        stepPreview(dt);
        renderPreview();
        requestAnimationFrame(loop);
    }

    // Event bindings
    bgColorInput.addEventListener("input", () => {
        state.bgColor = bgColorInput.value;
        syncDerivedUI();
    });

    gameColorInput.addEventListener("input", () => {
        state.gameColor = gameColorInput.value;
        syncDerivedUI();
    });

    paddleColorInput.addEventListener("input", () => {
        state.paddleColor = paddleColorInput.value;
        syncDerivedUI();
    });

    ballColorInput.addEventListener("input", () => {
        if (state.gameMode !== "invisibleBall") {
            state.ballColor = ballColorInput.value;
            syncDerivedUI();
        }
    });

    gameModeSelect.addEventListener("change", () => {
        state.gameMode = gameModeSelect.value === "invisibleBall" ? "invisibleBall" : "normal";
        // Always show the preserved normal ball color in the disabled input when switching back
        ballColorInput.value = state.ballColor;
        syncDerivedUI();
    });

    playersModeSelect.addEventListener("change", () => {
        state.playersMode = playersModeSelect.value === "bot" ? "bot" : "2p";
        syncDerivedUI();
    });

    botDifficultySelect.addEventListener("change", () => {
        state.botDifficulty = botDifficultySelect.value;
        syncDerivedUI();
    });

    gameSpeedInput.addEventListener("input", () => {
        state.gameSpeed = S.clampNumber(gameSpeedInput.value, 0.2, 3, PONG_DEFAULTS.gameSpeed);
        syncDerivedUI();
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
        syncDerivedUI();
    });

    abilityCooldownInput.addEventListener("input", () => {
        state.abilityCooldown = S.clampNumber(abilityCooldownInput.value, 3, 20, PONG_DEFAULTS.abilityCooldown);
        syncDerivedUI();
    });

    soundEnabledInput.addEventListener("change", () => {
        state.soundEnabled = soundEnabledInput.checked;
    });

    lightColorInput.addEventListener("input", () => {
        state.lightColor = lightColorInput.value;
        syncDerivedUI();
    });

    lightZoneInput.addEventListener("input", () => {
        state.lightZone = S.clampNumber(lightZoneInput.value, 0.3, 2.5, PONG_DEFAULTS.lightZone);
        syncDerivedUI();
    });

    lightTransparencyInput.addEventListener("input", () => {
        state.lightTransparency = S.clampInt(lightTransparencyInput.value, 100, 300, PONG_DEFAULTS.lightTransparency);
        syncDerivedUI();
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

    window.addEventListener("resize", renderPreview);

    applyStateToControls();
    requestAnimationFrame(loop);
})();
