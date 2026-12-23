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
        pointsLimit: 10,
        gameMode: "normal",
        lightColor: "#22c55e",
        lightZone: 1,
        lightTransparency: 100,
        playersMode: "2p",
        botDifficulty: "medium",
        abilityEnabled: true,
        abilityCooldown: 8,
        soundEnabled: true
    };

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

        return {
            bgColor: normalizeHex(readRaw("bgColor"), PONG_DEFAULTS.bgColor),
            gameColor: normalizeHex(readRaw("gameColor"), PONG_DEFAULTS.gameColor),
            paddleColor: normalizeHex(readRaw("paddleColor"), PONG_DEFAULTS.paddleColor),
            ballColor: normalizeHex(readRaw("ballColor"), PONG_DEFAULTS.ballColor),
            gameSpeed: clampNumber(readRaw("gameSpeed"), 0.2, 3, PONG_DEFAULTS.gameSpeed),
            pointsLimit: clampInt(readRaw("pointsLimit"), 1, 99, PONG_DEFAULTS.pointsLimit),
            gameMode: rawMode === "invisibleBall" ? "invisibleBall" : "normal",
            lightColor: normalizeHex(readRaw("lightColor"), PONG_DEFAULTS.lightColor),
            lightZone: clampNumber(readRaw("lightZone"), 0.3, 2.5, PONG_DEFAULTS.lightZone),
            lightTransparency: clampInt(readRaw("lightTransparency"), 100, 300, PONG_DEFAULTS.lightTransparency),
            playersMode: rawPlayers === "bot" ? "bot" : "2p",
            botDifficulty: ["easy", "medium", "hard"].includes(rawBot) ? rawBot : PONG_DEFAULTS.botDifficulty,
            abilityEnabled: parseBool(readRaw("abilityEnabled"), PONG_DEFAULTS.abilityEnabled),
            abilityCooldown: clampNumber(readRaw("abilityCooldown"), 3, 20, PONG_DEFAULTS.abilityCooldown),
            soundEnabled: parseBool(readRaw("soundEnabled"), PONG_DEFAULTS.soundEnabled)
        };
    }

    function saveSettings(settings) {
        const clean = {
            bgColor: normalizeHex(settings.bgColor, PONG_DEFAULTS.bgColor),
            gameColor: normalizeHex(settings.gameColor, PONG_DEFAULTS.gameColor),
            paddleColor: normalizeHex(settings.paddleColor, PONG_DEFAULTS.paddleColor),
            ballColor: normalizeHex(settings.ballColor, PONG_DEFAULTS.ballColor),
            gameSpeed: clampNumber(settings.gameSpeed, 0.2, 3, PONG_DEFAULTS.gameSpeed),
            pointsLimit: clampInt(settings.pointsLimit, 1, 99, PONG_DEFAULTS.pointsLimit),
            gameMode: settings.gameMode === "invisibleBall" ? "invisibleBall" : "normal",
            lightColor: normalizeHex(settings.lightColor, PONG_DEFAULTS.lightColor),
            lightZone: clampNumber(settings.lightZone, 0.3, 2.5, PONG_DEFAULTS.lightZone),
            lightTransparency: clampInt(settings.lightTransparency, 100, 300, PONG_DEFAULTS.lightTransparency),
            playersMode: settings.playersMode === "bot" ? "bot" : "2p",
            botDifficulty: ["easy", "medium", "hard"].includes(settings.botDifficulty) ? settings.botDifficulty : PONG_DEFAULTS.botDifficulty,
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

        ctx.fillStyle = settings.gameColor;
        ctx.fillRect(0, 0, width, height);

        // Keep Invisible Ball arena flat so the ball truly vanishes outside the light zones
        if (settings.gameMode !== "invisibleBall") {
            const vig = ctx.createRadialGradient(
                width / 2, height / 2, height * 0.25,
                width / 2, height / 2, width * 0.68
            );
            vig.addColorStop(0, isDark ? "rgba(255, 255, 255, 0.035)" : "rgba(255, 255, 255, 0.08)");
            vig.addColorStop(1, isDark ? "rgba(0, 0, 0, 0.26)" : "rgba(0, 0, 0, 0.08)");
            ctx.fillStyle = vig;
            ctx.fillRect(0, 0, width, height);
        }

        // Center court markings
        const lineColor = isDark
            ? (settings.gameMode === "invisibleBall" ? "rgba(255, 255, 255, 0.09)" : "rgba(255, 255, 255, 0.14)")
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

    function drawPaddleLightZone(ctx, centerX, centerY, settings, pulseFactor) {
        const zone = clampNumber(settings.lightZone, 0.3, 2.5, 1);
        const transparency = clampInt(settings.lightTransparency, 100, 300, 100);
        const outerRadius = zone * 165 * (pulseFactor || 1);
        // Scale inner core safely between 18% and 88% of outerRadius so createRadialGradient never throws
        const innerRatio = Math.min(0.88, Math.max(0.18, 0.21 * (transparency / 100)));
        const innerRadius = outerRadius * innerRatio;
        // Boost opacity smoothly alongside transparency slider (0.62 -> 0.88) for clear ball visibility
        const coreAlpha = Math.min(0.9, 0.56 + ((transparency - 100) / 200) * 0.3);

        const gradient = ctx.createRadialGradient(
            centerX, centerY, innerRadius * 0.55,
            centerX, centerY, outerRadius
        );
        gradient.addColorStop(0, rgba(settings.lightColor, coreAlpha));
        gradient.addColorStop(Math.min(0.75, innerRatio + 0.12), rgba(settings.lightColor, coreAlpha * 0.55));
        gradient.addColorStop(1, rgba(settings.lightColor, 0));

        ctx.save();
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(centerX, centerY, outerRadius, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }

    function drawPaddleShape(ctx, x, y, width, height, color, isArmed, timeSec) {
        ctx.save();
        if (isArmed) {
            const pulse = 18 + Math.sin(timeSec * 14) * 6;
            ctx.shadowColor = "#ff6b1a";
            ctx.shadowBlur = pulse;
        } else {
            ctx.shadowColor = rgba(color, 0.32);
            ctx.shadowBlur = 10;
        }

        drawRoundedRect(ctx, x, y, width, height, ARENA.paddleRadius);
        ctx.fillStyle = color;
        ctx.fill();

        if (isArmed) {
            const fireGrad = ctx.createLinearGradient(x, y, x, y + height);
            fireGrad.addColorStop(0, "rgba(255, 224, 102, 0.88)");
            fireGrad.addColorStop(0.5, "rgba(255, 107, 26, 0.92)");
            fireGrad.addColorStop(1, "rgba(239, 68, 68, 0.88)");
            ctx.strokeStyle = fireGrad;
            ctx.lineWidth = 3;
            ctx.stroke();
        }

        // Subtle inner highlight strip for depth
        ctx.shadowBlur = 0;
        ctx.fillStyle = "rgba(255, 255, 255, 0.25)";
        drawRoundedRect(ctx, x + 2.5, y + 6, Math.max(2, width * 0.26), height - 12, 2);
        ctx.fill();
        ctx.restore();
    }

    global.PongShared = {
        ARENA,
        PONG_DEFAULTS,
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
        drawPaddleLightZone,
        drawPaddleShape
    };
})(window);
