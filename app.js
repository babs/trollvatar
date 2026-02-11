const SIZE = 1000;
const HALF = SIZE / 2;
const LETTER_SPACING = 1.12;
const FADE_ANGLE = 0.22; // radians of alpha fade at each arc edge
const FONT_STACK = "system-ui, 'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji', sans-serif";

const canvas = document.getElementById("preview");
const ctx = canvas.getContext("2d");
const dropZone = document.getElementById("dropZone");
const fileInput = document.getElementById("fileInput");

// Controls
const bannerText = document.getElementById("bannerText");
const bannerColor = document.getElementById("bannerColor");
const textColor = document.getElementById("textColor");
const textSizeSlider = document.getElementById("textSize");
const textSizeNum = document.getElementById("textSizeNum");
const arcWidthSlider = document.getElementById("arcWidth");
const arcWidthNum = document.getElementById("arcWidthNum");
const textOffsetSlider = document.getElementById("textOffset");
const textOffsetNum = document.getElementById("textOffsetNum");
const arcPosSlider = document.getElementById("arcPosition");
const arcPosNum = document.getElementById("arcPositionNum");
const arcPadSlider = document.getElementById("arcPadding");
const arcPadNum = document.getElementById("arcPaddingNum");
const overlayAlphaSlider = document.getElementById("overlayAlpha");
const overlayAlphaNum = document.getElementById("overlayAlphaNum");
const downloadPng = document.getElementById("downloadPng");
const downloadJpg = document.getElementById("downloadJpg");

let avatarImg = null;

// --- Helpers ---

function hexToRgb(hex) {
    return [
        parseInt(hex.slice(1, 3), 16),
        parseInt(hex.slice(3, 5), 16),
        parseInt(hex.slice(5, 7), 16),
    ];
}

function degToRad(deg) {
    return (deg * Math.PI) / 180;
}

// Convert slider degrees (0=top, 180=bottom) to canvas angle (0=right)
function posToCanvasAngle(deg) {
    return degToRad(deg - 90);
}

function normalizeAngle(a) {
    return ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
}

// Measure total angular width of text at given radius and font size
function measureTextAngle(text, radius, fontSize) {
    ctx.font = `bold ${fontSize}px ${FONT_STACK}`;
    let total = 0;
    for (const ch of text) {
        total += ctx.measureText(ch).width * LETTER_SPACING;
    }
    return total / radius;
}

// --- Render ---

function render() {
    const text = bannerText.value;
    const color = bannerColor.value;
    const txtColor = textColor.value;
    const fontSize = parseInt(textSizeSlider.value) * 2; // scale for 1000px canvas
    const arcWidthPct = parseInt(arcWidthSlider.value) / 100;
    const positionDeg = parseInt(arcPosSlider.value);
    const paddingPct = parseInt(arcPadSlider.value) / 100;

    ctx.clearRect(0, 0, SIZE, SIZE);

    // Layer 1: Avatar or placeholder (clipped to circle)
    ctx.save();
    ctx.beginPath();
    ctx.arc(HALF, HALF, HALF, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();

    if (avatarImg) {
        drawCoverImage(ctx, avatarImg, 0, 0, SIZE, SIZE);
    } else {
        ctx.fillStyle = "#2a2a3e";
        ctx.fillRect(0, 0, SIZE, SIZE);
        ctx.fillStyle = "#555";
        ctx.font = `bold 40px ${FONT_STACK}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("Upload Photo", HALF, HALF);
    }
    ctx.restore();

    if (!text) return;

    // Arc geometry
    const bandWidth = SIZE * arcWidthPct;
    const outerR = HALF;
    const innerR = HALF - bandWidth;
    const bandRadius = (outerR + innerR) / 2; // text sits at center of band

    const textAngle = measureTextAngle(text, bandRadius, fontSize);
    const paddingAngle = textAngle * paddingPct;
    const totalArcAngle = textAngle + paddingAngle * 2 + FADE_ANGLE * 2;

    const centerAngle = posToCanvasAngle(positionDeg);
    const arcStart = centerAngle - totalArcAngle / 2;
    const arcEnd = centerAngle + totalArcAngle / 2;

    // Layer 2+3: Arc band + text, composited on offscreen canvas
    const arcLayer = document.createElement("canvas");
    arcLayer.width = SIZE;
    arcLayer.height = SIZE;
    const aCtx = arcLayer.getContext("2d");

    // Draw arc band using conic gradient for edge fades
    const overlayAlpha = parseInt(overlayAlphaSlider.value) / 100;
    drawArcBand(aCtx, HALF, HALF, innerR, outerR, arcStart, arcEnd, totalArcAngle, color, overlayAlpha);

    // Draw text along the arc on the same layer
    // Nudge text radius outward to optically center uppercase glyphs in the band
    const norm = normalizeAngle(centerAngle);
    const isBottom = norm > 0 && norm < Math.PI;
    const textNudge = fontSize * (parseInt(textOffsetSlider.value) / 100);
    const textRadius = isBottom ? bandRadius + textNudge : bandRadius - textNudge;
    drawArcText(aCtx, text, HALF, HALF, textRadius, centerAngle, fontSize, txtColor, isBottom);

    // Composite arc layer onto main canvas
    ctx.drawImage(arcLayer, 0, 0);

    // Layer 4: Subtle circle border
    ctx.beginPath();
    ctx.arc(HALF, HALF, HALF - 1, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.06)";
    ctx.lineWidth = 2;
    ctx.stroke();
}

function drawCoverImage(ctx, img, x, y, w, h) {
    const imgAspect = img.naturalWidth / img.naturalHeight;
    let sx, sy, sw, sh;
    if (imgAspect > 1) {
        sh = img.naturalHeight;
        sw = sh;
        sx = (img.naturalWidth - sw) / 2;
        sy = 0;
    } else {
        sw = img.naturalWidth;
        sh = sw;
        sx = 0;
        sy = (img.naturalHeight - sh) / 2;
    }
    ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

// Draw arc band as filled annular sector with conic gradient fades
function drawArcBand(ctx, cx, cy, innerR, outerR, startAngle, endAngle, totalAngle, color, fullAlpha) {
    const [r, g, b] = hexToRgb(color);

    // Build conic gradient centered at arc center, starting at arc start
    const grad = ctx.createConicGradient(startAngle, cx, cy);

    // Gradient stops (normalized 0-1 over full 2π)
    const fadeNorm = FADE_ANGLE / (Math.PI * 2);
    const arcNorm = totalAngle / (Math.PI * 2);

    const c0 = `rgba(${r},${g},${b},0)`;
    const c1 = `rgba(${r},${g},${b},${fullAlpha})`;

    grad.addColorStop(0, c0);
    grad.addColorStop(Math.min(fadeNorm, arcNorm * 0.49), c1);
    grad.addColorStop(Math.max(arcNorm - fadeNorm, arcNorm * 0.51), c1);
    grad.addColorStop(arcNorm, c0);
    // Rest of the circle: transparent
    if (arcNorm < 0.999) {
        grad.addColorStop(Math.min(arcNorm + 0.001, 1), "rgba(0,0,0,0)");
        grad.addColorStop(1, "rgba(0,0,0,0)");
    }

    // Draw annular sector path
    ctx.beginPath();
    ctx.arc(cx, cy, outerR, startAngle, endAngle);
    ctx.arc(cx, cy, innerR, endAngle, startAngle, true);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();
}

// Draw text along the arc, flipped for bottom half so it reads left-to-right
function drawArcText(ctx, text, cx, cy, radius, centerAngle, fontSize, color, isBottom) {
    ctx.save();
    ctx.font = `bold ${fontSize}px ${FONT_STACK}`;
    ctx.fillStyle = color;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    // Measure character widths (spread handles emoji/surrogate pairs)
    const chars = [...text];
    const charWidths = [];
    let totalWidth = 0;
    for (const ch of chars) {
        const w = ctx.measureText(ch).width * LETTER_SPACING;
        charWidths.push(w);
        totalWidth += w;
    }
    const totalTextAngle = totalWidth / radius;

    if (isBottom) {
        // Bottom half: iterate from left (larger angle) to right (smaller angle)
        // Characters go from high angle to low angle for left-to-right reading
        // Text tops point toward center (inward)
        let angle = centerAngle + totalTextAngle / 2;
        for (let i = 0; i < chars.length; i++) {
            const halfCharAngle = charWidths[i] / (2 * radius);
            const charAngle = angle - halfCharAngle;

            ctx.save();
            ctx.translate(
                cx + radius * Math.cos(charAngle),
                cy + radius * Math.sin(charAngle)
            );
            ctx.rotate(charAngle - Math.PI / 2);
            ctx.fillText(chars[i], 0, 0);
            ctx.restore();

            angle -= 2 * halfCharAngle;
        }
    } else {
        // Top half: iterate from left (smaller angle) to right (larger angle)
        // Text tops point outward (away from center)
        let angle = centerAngle - totalTextAngle / 2;
        for (let i = 0; i < chars.length; i++) {
            const halfCharAngle = charWidths[i] / (2 * radius);
            const charAngle = angle + halfCharAngle;

            ctx.save();
            ctx.translate(
                cx + radius * Math.cos(charAngle),
                cy + radius * Math.sin(charAngle)
            );
            ctx.rotate(charAngle + Math.PI / 2);
            ctx.fillText(chars[i], 0, 0);
            ctx.restore();

            angle += 2 * halfCharAngle;
        }
    }

    ctx.restore();
}

// --- Image loading ---

function loadImage(file) {
    const reader = new FileReader();
    reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
            avatarImg = img;
            dropZone.classList.add("has-image");
            dropZone.querySelector("p").textContent = file.name + " — click or drop to replace";
            render();
        };
        img.src = e.target.result;
    };
    reader.readAsDataURL(file);
}

// --- Drop zone events ---

dropZone.addEventListener("click", () => fileInput.click());

dropZone.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropZone.classList.add("drag-over");
});

dropZone.addEventListener("dragleave", () => {
    dropZone.classList.remove("drag-over");
});

dropZone.addEventListener("drop", (e) => {
    e.preventDefault();
    dropZone.classList.remove("drag-over");
    const file = e.dataTransfer.files[0];
    if (file && file.type.startsWith("image/")) {
        loadImage(file);
    }
});

fileInput.addEventListener("change", (e) => {
    if (e.target.files[0]) loadImage(e.target.files[0]);
});

// --- Synced slider + number input pairs ---

function syncPair(slider, numInput) {
    slider.addEventListener("input", () => {
        numInput.value = slider.value;
        render();
    });
    numInput.addEventListener("input", () => {
        const v = Math.max(+slider.min, Math.min(+slider.max, +numInput.value || 0));
        slider.value = v;
        render();
    });
}

syncPair(textOffsetSlider, textOffsetNum);
syncPair(textSizeSlider, textSizeNum);
syncPair(arcWidthSlider, arcWidthNum);
syncPair(arcPosSlider, arcPosNum);
syncPair(arcPadSlider, arcPadNum);
syncPair(overlayAlphaSlider, overlayAlphaNum);

// Non-slider controls
[bannerText, bannerColor, textColor].forEach((el) => {
    el.addEventListener("input", render);
});

// --- Download ---

downloadPng.addEventListener("click", () => {
    const link = document.createElement("a");
    link.download = "trollvatar.png";
    link.href = canvas.toDataURL("image/png");
    link.click();
});

downloadJpg.addEventListener("click", () => {
    const tmpCanvas = document.createElement("canvas");
    tmpCanvas.width = SIZE;
    tmpCanvas.height = SIZE;
    const tmpCtx = tmpCanvas.getContext("2d");
    tmpCtx.fillStyle = "#ffffff";
    tmpCtx.fillRect(0, 0, SIZE, SIZE);
    tmpCtx.drawImage(canvas, 0, 0);
    const link = document.createElement("a");
    link.download = "trollvatar.jpg";
    link.href = tmpCanvas.toDataURL("image/jpeg", 0.92);
    link.click();
});

// --- Init ---
render();
