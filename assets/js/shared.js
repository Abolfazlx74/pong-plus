(function (global) {
    "use strict";

    const ARENA = {
        width: 920,
        height: 520,
        paddleWidth: 14,
        paddleHeight: 108,
        paddleMargin: 22,
        paddleRadius: 7,
        ballRadius: 9
    };

    const PONG_DEFAULTS = {
        bgColor: "#0b1020",
        gameColor: "#111827",
        paddleColor: "#f8fafc",
        ballColor: "#38bdf8",
        gameSpeed: 1,
        paddleSpeed: 1,
        pointsLimit: 10,
        gameMode: "normal",
        lightColor: "#22c55e",
        lightZone: 1,
        lightTransparency: 100,
        playersMode: "2p",
        botDifficulty: "medium",
        botDifficultyPercent: 70,
        abilityEnabled: true,
        abilityCooldown: 8,
        soundEnabled: true
    };

    const THEME_PRESETS = {
        cyber: {
            label: "Cyber",
            bgColor: "#0b1020",
            gameColor: "#111827",
            paddleColor: "#f8fafc",
            ballColor: "#38bdf8",
            lightColor: "#22c55e"
        },
        retro: {
            label: "Classic",
            bgColor: "#09090b",
            gameColor: "#000000",
            paddleColor: "#ffffff",
            ballColor: "#ffffff",
            lightColor: "#38bdf8"
        },
        stealth: {
            label: "Emerald",
            bgColor: "#04120e",
            gameColor: "#071a14",
            paddleColor: "#d1fae5",
            ballColor: "#34d399",
            lightColor: "#10b981"
        },
        sunset: {
            label: "Sunset",
            bgColor: "#1a0b1e",
            gameColor: "#1f1029",
            paddleColor: "#fef3c7",
            ballColor: "#fb7185",
            lightColor: "#f59e0b"
        }
    };

    const BOT_DIFFICULTIES = ["easy", "medium", "hard", "impossible"];
    const BOT_PRESETS = {
        easy: 50,
        medium: 70,
        hard: 85,
        impossible: 100
    };

    function getDifficultyTier(percent) {
        if (percent <= 57) return "easy";
        if (percent <= 77) return "medium";
        if (percent <= 94) return "hard";
        return "impossible";
    }

    const HEX_REGEX = /^#[0-9a-fA-F]{6}$/;
    const SHORT_HEX_REGEX = /^#([0-9a-fA-F])([0-9a-fA-F])([0-9a-fA-F])$/;

    function normalizeHex(value, fallback) {
        if (typeof value !== "string") return fallback;
        const trimmed = value.trim();
        if (HEX_REGEX.test(trimmed)) return trimmed.toLowerCase();
        const shortMatch = trimmed.match(SHORT_HEX_REGEX);
        if (shortMatch) {
            return `#${shortMatch[1]}${shortMatch[1]}${shortMatch[2]}${shortMatch[2]}${shortMatch[3]}${shortMatch[3]}`.toLowerCase();
        }
        return fallback;
    }

    function clampNumber(value, min, max, fallback) {
        const parsed = parseFloat(value);
        if (!Number.isFinite(parsed)) return fallback;
        return Math.min(max, Math.max(min, parsed));
    }

    function clampInt(value, min, max, fallback) {
        const parsed = parseInt(value, 10);
        if (!Number.isFinite(parsed)) return fallback;
        return Math.min(max, Math.max(min, parsed));
    }

    function parseBool(value, fallback) {
        if (value === null || value === undefined || value === "null" || value === "") {
            return fallback;
        }
        if (typeof value === "boolean") return value;
        return value === "true" || value === "1";
    }

    function readRaw(key) {
        try {
            const val = localStorage.getItem(key);
            if (val === null || val === "null" || val === "undefined") return null;
            return val;
        } catch (_) {
            return null;
        }
    }

    function writeRaw(key, value) {
        try {
            localStorage.setItem(key, String(value));
        } catch (_) {
            // Ignore storage errors (e.g. strict privacy modes)
        }
    }

    function loadSettings() {
        const rawMode = readRaw("gameMode");
        const rawPlayers = readRaw("playersMode");
        const rawBot = readRaw("botDifficulty");
        const rawBotPct = readRaw("botDifficultyPercent");
        const fallbackPct = BOT_DIFFICULTIES.includes(rawBot) ? BOT_PRESETS[rawBot] : PONG_DEFAULTS.botDifficultyPercent;
        const botDifficultyPercent = clampInt(rawBotPct, 20, 100, fallbackPct);

        return {
            bgColor: normalizeHex(readRaw("bgColor"), PONG_DEFAULTS.bgColor),
            gameColor: normalizeHex(readRaw("gameColor"), PONG_DEFAULTS.gameColor),
            paddleColor: normalizeHex(readRaw("paddleColor"), PONG_DEFAULTS.paddleColor),
            ballColor: normalizeHex(readRaw("ballColor"), PONG_DEFAULTS.ballColor),
            gameSpeed: clampNumber(readRaw("gameSpeed"), 0.2, 3, PONG_DEFAULTS.gameSpeed),
            paddleSpeed: clampNumber(readRaw("paddleSpeed"), 0.4, 2.5, PONG_DEFAULTS.paddleSpeed),
            pointsLimit: clampInt(readRaw("pointsLimit"), 1, 99, PONG_DEFAULTS.pointsLimit),
            gameMode: rawMode === "invisibleBall" ? "invisibleBall" : "normal",
            lightColor: normalizeHex(readRaw("lightColor"), PONG_DEFAULTS.lightColor),
            lightZone: clampNumber(readRaw("lightZone"), 0.3, 2.5, PONG_DEFAULTS.lightZone),
            lightTransparency: clampInt(readRaw("lightTransparency"), 100, 300, PONG_DEFAULTS.lightTransparency),
            playersMode: rawPlayers === "bot" ? "bot" : "2p",
            botDifficultyPercent,
            botDifficulty: getDifficultyTier(botDifficultyPercent),
            abilityEnabled: parseBool(readRaw("abilityEnabled"), PONG_DEFAULTS.abilityEnabled),
            abilityCooldown: clampNumber(readRaw("abilityCooldown"), 3, 20, PONG_DEFAULTS.abilityCooldown),
            soundEnabled: parseBool(readRaw("soundEnabled"), PONG_DEFAULTS.soundEnabled)
        };
    }

    function saveSettings(settings) {
        const fallbackPct = BOT_DIFFICULTIES.includes(settings.botDifficulty)
            ? BOT_PRESETS[settings.botDifficulty]
            : PONG_DEFAULTS.botDifficultyPercent;
        const botDifficultyPercent = clampInt(settings.botDifficultyPercent, 20, 100, fallbackPct);
        const clean = {
            bgColor: normalizeHex(settings.bgColor, PONG_DEFAULTS.bgColor),
            gameColor: normalizeHex(settings.gameColor, PONG_DEFAULTS.gameColor),
            paddleColor: normalizeHex(settings.paddleColor, PONG_DEFAULTS.paddleColor),
            ballColor: normalizeHex(settings.ballColor, PONG_DEFAULTS.ballColor),
            gameSpeed: clampNumber(settings.gameSpeed, 0.2, 3, PONG_DEFAULTS.gameSpeed),
            paddleSpeed: clampNumber(settings.paddleSpeed, 0.4, 2.5, PONG_DEFAULTS.paddleSpeed),
            pointsLimit: clampInt(settings.pointsLimit, 1, 99, PONG_DEFAULTS.pointsLimit),
            gameMode: settings.gameMode === "invisibleBall" ? "invisibleBall" : "normal",
            lightColor: normalizeHex(settings.lightColor, PONG_DEFAULTS.lightColor),
            lightZone: clampNumber(settings.lightZone, 0.3, 2.5, PONG_DEFAULTS.lightZone),
            lightTransparency: clampInt(settings.lightTransparency, 100, 300, PONG_DEFAULTS.lightTransparency),
            playersMode: settings.playersMode === "bot" ? "bot" : "2p",
            botDifficultyPercent,
            botDifficulty: getDifficultyTier(botDifficultyPercent),
            abilityEnabled: Boolean(settings.abilityEnabled),
            abilityCooldown: clampNumber(settings.abilityCooldown, 3, 20, PONG_DEFAULTS.abilityCooldown),
            soundEnabled: Boolean(settings.soundEnabled)
        };

        Object.keys(clean).forEach((key) => {
            writeRaw(key, clean[key]);
        });

        return clean;
    }

    function hexToRgb(hex) {
        const clean = normalizeHex(hex, "#ffffff");
        return {
            r: parseInt(clean.slice(1, 3), 16),
            g: parseInt(clean.slice(3, 5), 16),
            b: parseInt(clean.slice(5, 7), 16)
        };
    }

    function getLuminance(hex) {
        const { r, g, b } = hexToRgb(hex);
        const channel = (c) => {
            const s = c / 255;
            return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
        };
        return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
    }

    function getContrastTextColor(hex) {
        return getLuminance(hex) > 0.42 ? "#0f172a" : "#f8fafc";
    }

    function rgba(hex, alpha) {
        const { r, g, b } = hexToRgb(hex);
        return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }

    function makeOffscreenCanvas(width, height) {
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(width));
        c.height = Math.max(1, Math.round(height));
        return c;
    }

    function drawRoundedRect(ctx, x, y, width, height, radius) {
        const r = Math.min(radius, width / 2, height / 2);
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + width - r, y);
        ctx.quadraticCurveTo(x + width, y, x + width, y + r);
        ctx.lineTo(x + width, y + height - r);
        ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
        ctx.lineTo(x + r, y + height);
        ctx.quadraticCurveTo(x, y + height, x, y + height - r);
        ctx.lineTo(x, y + r);
        ctx.quadraticCurveTo(x, y, x + r, y);
        ctx.closePath();
    }

    function drawArenaBackground(ctx, settings) {
        const { width, height } = ARENA;
        const isDark = getLuminance(settings.gameColor) < 0.45;
        const isInvisible = settings.gameMode === "invisibleBall";

        ctx.fillStyle = settings.gameColor;
        ctx.fillRect(0, 0, width, height);

        // Keep Invisible Ball arena flat so the ball truly vanishes outside the light zones
        if (!isInvisible) {
            const vig = ctx.createRadialGradient(
                width / 2, height / 2, height * 0.22,
                width / 2, height / 2, width * 0.68
            );
            vig.addColorStop(0, isDark ? "rgba(255, 255, 255, 0.04)" : "rgba(255, 255, 255, 0.08)");
            vig.addColorStop(1, isDark ? "rgba(0, 0, 0, 0.28)" : "rgba(0, 0, 0, 0.08)");
            ctx.fillStyle = vig;
            ctx.fillRect(0, 0, width, height);

            // Subtle goal-edge accent lines (Left: cyan, Right: warm amber)
            ctx.fillStyle = isDark ? "rgba(56, 189, 248, 0.16)" : "rgba(14, 165, 233, 0.22)";
            ctx.fillRect(0, 24, 3, height - 48);
            ctx.fillStyle = isDark ? "rgba(251, 146, 60, 0.16)" : "rgba(234, 88, 12, 0.22)";
            ctx.fillRect(width - 3, 24, 3, height - 48);
        }

        // Center court markings
        const lineColor = isDark
            ? (isInvisible ? "rgba(255, 255, 255, 0.09)" : "rgba(255, 255, 255, 0.14)")
            : "rgba(15, 23, 42, 0.16)";

        ctx.save();
        ctx.strokeStyle = lineColor;
        ctx.lineWidth = 3;
        ctx.setLineDash([12, 14]);
        ctx.beginPath();
        ctx.moveTo(width / 2, 18);
        ctx.lineTo(width / 2, height - 18);
        ctx.stroke();

        ctx.setLineDash([]);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(width / 2, height / 2, 62, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = lineColor;
        ctx.beginPath();
        ctx.arc(width / 2, height / 2, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }

    // Offscreen cache of the static arena background -> 1 fast drawImage() per frame!
    function buildArenaCache(settings, pixelWidth, pixelHeight) {
        const cache = makeOffscreenCanvas(pixelWidth, pixelHeight);
        const cctx = cache.getContext("2d", { alpha: false });
        cctx.scale(cache.width / ARENA.width, cache.height / ARENA.height);
        drawArenaBackground(cctx, settings);
        return cache;
    }

    // Pre-rendered radial light sprite for Invisible Ball mode -> 0 per-frame gradient allocations!
    function buildLightZoneSprite(settings, scale) {
        const zone = clampNumber(settings.lightZone, 0.3, 2.5, 1);
        const transparency = clampInt(settings.lightTransparency, 100, 300, 100);
        const outerRadius = zone * 165;
        const innerRatio = Math.min(0.88, Math.max(0.18, 0.21 * (transparency / 100)));
        const innerRadius = outerRadius * innerRatio;
        const coreAlpha = Math.min(0.9, 0.56 + ((transparency - 100) / 200) * 0.3);

        // Render at slightly lower resolution (0.75x) because soft radial gradients scale seamlessly on GPU
        const s = Math.max(0.5, Math.min(1.5, (scale || 1) * 0.75));
        const pxRadius = Math.max(16, Math.ceil(outerRadius * s));
        const size = pxRadius * 2;
        const sprite = makeOffscreenCanvas(size, size);
        const sctx = sprite.getContext("2d");

        const gradient = sctx.createRadialGradient(
            pxRadius, pxRadius, innerRadius * 0.55 * s,
            pxRadius, pxRadius, pxRadius
        );
        gradient.addColorStop(0, rgba(settings.lightColor, coreAlpha));
        gradient.addColorStop(Math.min(0.75, innerRatio + 0.12), rgba(settings.lightColor, coreAlpha * 0.55));
        gradient.addColorStop(1, rgba(settings.lightColor, 0));

        sctx.fillStyle = gradient;
        sctx.beginPath();
        sctx.arc(pxRadius, pxRadius, pxRadius, 0, Math.PI * 2);
        sctx.fill();

        return { canvas: sprite, radius: outerRadius };
    }

    // Pre-rendered normal & fire-armed paddle sprites -> 0 per-frame shadowBlur!
    function buildPaddleSprites(paddleColor, scale) {
        const s = Math.max(0.75, Math.min(2, scale || 1));
        const pad = 26; // Logical glow margin around paddle
        const logicalW = ARENA.paddleWidth + pad * 2;
        const logicalH = ARENA.paddleHeight + pad * 2;

        function renderOne(isArmed) {
            const c = makeOffscreenCanvas(logicalW * s, logicalH * s);
            const pctx = c.getContext("2d");
            pctx.scale(c.width / logicalW, c.height / logicalH);

            // Soft layered glow baked once offscreen (zero runtime cost!)
            pctx.save();
            pctx.shadowColor = isArmed ? "#ff6b1a" : rgba(paddleColor, 0.42);
            pctx.shadowBlur = isArmed ? 20 : 12;
            drawRoundedRect(pctx, pad, pad, ARENA.paddleWidth, ARENA.paddleHeight, ARENA.paddleRadius);
            pctx.fillStyle = paddleColor;
            pctx.fill();
            pctx.restore();

            if (isArmed) {
                const fireGrad = pctx.createLinearGradient(pad, pad, pad, pad + ARENA.paddleHeight);
                fireGrad.addColorStop(0, "rgba(254, 240, 138, 0.96)");
                fireGrad.addColorStop(0.5, "rgba(255, 107, 26, 0.96)");
                fireGrad.addColorStop(1, "rgba(239, 68, 68, 0.95)");
                drawRoundedRect(pctx, pad, pad, ARENA.paddleWidth, ARENA.paddleHeight, ARENA.paddleRadius);
                pctx.strokeStyle = fireGrad;
                pctx.lineWidth = 3;
                pctx.stroke();
            }

            // Crisp specular edge highlight
            pctx.fillStyle = "rgba(255, 255, 255, 0.28)";
            drawRoundedRect(
                pctx,
                pad + 2.5,
                pad + 6,
                Math.max(2, ARENA.paddleWidth * 0.26),
                ARENA.paddleHeight - 12,
                2
            );
            pctx.fill();

            return c;
        }

        return {
            normal: renderOne(false),
            armed: renderOne(true),
            pad,
            logicalW,
            logicalH
        };
    }

    // Pre-rendered normal & fire ball sprites -> 0 per-frame shadowBlur & gradients!
    function buildBallSprites(ballColor, isInvisible, gameColor, scale) {
        const s = Math.max(0.75, Math.min(2, scale || 1));
        const r = ARENA.ballRadius;
        const pad = 22;
        const logicalSize = (r + pad) * 2;
        const center = r + pad;

        function renderNormal() {
            const c = makeOffscreenCanvas(logicalSize * s, logicalSize * s);
            const bctx = c.getContext("2d");
            bctx.scale(c.width / logicalSize, c.height / logicalSize);

            const fillColor = isInvisible ? gameColor : ballColor;
            if (!isInvisible) {
                const halo = bctx.createRadialGradient(center, center, r * 0.4, center, center, r + 15);
                halo.addColorStop(0, rgba(fillColor, 0.52));
                halo.addColorStop(0.45, rgba(fillColor, 0.2));
                halo.addColorStop(1, rgba(fillColor, 0));
                bctx.fillStyle = halo;
                bctx.beginPath();
                bctx.arc(center, center, r + 15, 0, Math.PI * 2);
                bctx.fill();
            }

            bctx.fillStyle = fillColor;
            bctx.beginPath();
            bctx.arc(center, center, r, 0, Math.PI * 2);
            bctx.fill();

            if (!isInvisible) {
                // Crisp subtle specular dot for polish
                bctx.fillStyle = "rgba(255, 255, 255, 0.45)";
                bctx.beginPath();
                bctx.arc(center - r * 0.28, center - r * 0.28, r * 0.3, 0, Math.PI * 2);
                bctx.fill();
            }
            return c;
        }

        function renderFire() {
            const c = makeOffscreenCanvas(logicalSize * s, logicalSize * s);
            const bctx = c.getContext("2d");
            bctx.scale(c.width / logicalSize, c.height / logicalSize);

            if (isInvisible) {
                bctx.fillStyle = gameColor;
                bctx.beginPath();
                bctx.arc(center, center, r, 0, Math.PI * 2);
                bctx.fill();
                bctx.strokeStyle = rgba(gameColor, 0.9);
                bctx.lineWidth = 1.5;
                bctx.stroke();
                return c;
            }

            const halo = bctx.createRadialGradient(center, center, r * 0.4, center, center, r + 20);
            halo.addColorStop(0, "rgba(255, 107, 26, 0.85)");
            halo.addColorStop(0.45, "rgba(239, 68, 68, 0.35)");
            halo.addColorStop(1, "rgba(239, 68, 68, 0)");
            bctx.fillStyle = halo;
            bctx.beginPath();
            bctx.arc(center, center, r + 20, 0, Math.PI * 2);
            bctx.fill();

            const core = bctx.createRadialGradient(center, center, 1, center, center, r * 1.15);
            core.addColorStop(0, "#fef9c3");
            core.addColorStop(0.55, "#fb923c");
            core.addColorStop(1, "#dc2626");
            bctx.fillStyle = core;
            bctx.beginPath();
            bctx.arc(center, center, r * 1.12, 0, Math.PI * 2);
            bctx.fill();

            return c;
        }

        return {
            normal: renderNormal(),
            fire: renderFire(),
            halfSize: center,
            logicalSize
        };
    }

    function precomputeTrailColors(hex, steps, maxAlpha) {
        const { r, g, b } = hexToRgb(hex);
        const list = new Array(steps);
        for (let i = 0; i < steps; i++) {
            const t = (i + 1) / steps;
            list[i] = `rgba(${r}, ${g}, ${b}, ${(t * maxAlpha).toFixed(3)})`;
        }
        return list;
    }

    global.PongShared = {
        ARENA,
        PONG_DEFAULTS,
        THEME_PRESETS,
        BOT_DIFFICULTIES,
        BOT_PRESETS,
        getDifficultyTier,
        normalizeHex,
        clampNumber,
        clampInt,
        loadSettings,
        saveSettings,
        writeSetting: writeRaw,
        hexToRgb,
        getLuminance,
        getContrastTextColor,
        rgba,
        drawRoundedRect,
        drawArenaBackground,
        buildArenaCache,
        buildLightZoneSprite,
        buildPaddleSprites,
        buildBallSprites,
        precomputeTrailColors
    };
})(window);
