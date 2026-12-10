(function () {
  function drawRoundRect(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  function wrapLines(ctx, text, maxWidth, maxLines) {
    const words = String(text || '').trim().split(/\s+/).filter(Boolean);
    if (!words.length) return [''];
    const lines = [];
    let current = '';
    for (const w of words) {
      const cand = current ? current + ' ' + w : w;
      if (ctx.measureText(cand).width <= maxWidth) {
        current = cand;
      } else {
        if (current) lines.push(current);
        current = w;
        if (lines.length >= maxLines) break;
      }
    }
    if (current && lines.length < maxLines) lines.push(current);
    return lines.slice(0, maxLines);
  }

  function downloadScoreCard(opts) {
    const {
      examBadge = 'LEARN LAB · BẢNG ĐIỂM',
      examTitle = 'Bài thi trực tuyến Learn Lab',
      mainScore = '0',
      maxLabel = '990 điểm',
      levelLabel = 'Hoàn thành',
      stats = [],
      filename = 'learnlab-bang-diem',
    } = opts || {};

    const W = 1080;
    const H = 1080;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Deep Jade Background Gradient
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, '#0F766E');
    grad.addColorStop(0.55, '#0D9488');
    grad.addColorStop(1, '#115E59');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Subtle Radial Ambient Circles
    ctx.save();
    ctx.fillStyle = 'rgba(153, 246, 228, 0.08)';
    ctx.beginPath();
    ctx.arc(920, 140, 260, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(153, 246, 228, 0.06)';
    ctx.beginPath();
    ctx.arc(140, 940, 240, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Inner Border Frame
    drawRoundRect(ctx, 36, 36, W - 72, H - 72, 40);
    ctx.strokeStyle = 'rgba(153, 246, 228, 0.30)';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Top Header Row: LearnLab Logo + Date
    drawRoundRect(ctx, 82, 82, 68, 68, 16);
    ctx.fillStyle = '#99F6E4';
    ctx.fill();

    // Crisp "L" inside badge
    ctx.fillStyle = '#0F766E';
    ctx.font = '900 42px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('L', 112, 117);
    ctx.fillStyle = '#0F766E';
    ctx.beginPath();
    ctx.arc(132, 128, 4.5, 0, Math.PI * 2);
    ctx.fill();

    // Brand Wordmark
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = '600 40px "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.fillText('Learn', 168, 129);
    const lw = ctx.measureText('Learn').width;
    ctx.font = '800 40px "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText('Lab', 168 + lw + 3, 129);
    const l2w = ctx.measureText('Lab').width;
    ctx.fillStyle = '#99F6E4';
    ctx.beginPath();
    ctx.arc(168 + lw + 3 + l2w + 9, 125, 6, 0, Math.PI * 2);
    ctx.fill();

    // Date Pill Top Right
    const dateStr = new Date().toLocaleDateString('vi-VN');
    ctx.font = '700 24px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(240, 253, 250, 0.85)';
    ctx.fillText(dateStr, W - 82, 125);

    // Exam Category Pill
    ctx.textAlign = 'left';
    ctx.font = '800 22px "Segoe UI", Arial, sans-serif';
    const badgeUpper = String(examBadge).toUpperCase();
    const bw = Math.min(ctx.measureText(badgeUpper).width + 44, W - 164);
    drawRoundRect(ctx, 82, 198, bw, 46, 23);
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(153,246,228,0.45)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#99F6E4';
    ctx.fillText(badgeUpper, 104, 229);

    // Exam Title (wrapped up to 2 lines)
    ctx.font = '800 44px "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = '#FFFFFF';
    const titleLines = wrapLines(ctx, examTitle, W - 164, 2);
    titleLines.forEach((line, idx) => {
      ctx.fillText(line, 82, 304 + idx * 56);
    });

    // Central Glowing Score Panel
    const cardTop = titleLines.length > 1 ? 410 : 380;
    const cardH = 330;
    drawRoundRect(ctx, 82, cardTop, W - 164, cardH, 32);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();

    // Score Value
    ctx.textAlign = 'center';
    ctx.font = '900 148px "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = '#0F766E';
    ctx.fillText(String(mainScore), W / 2, cardTop + 158);

    // Max label
    ctx.font = '700 28px "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = '#64748B';
    ctx.fillText(`/ ${maxLabel}`, W / 2, cardTop + 210);

    // Level Pill
    ctx.font = '800 24px "Segoe UI", Arial, sans-serif';
    const lvlStr = String(levelLabel || '');
    const lwPill = Math.min(ctx.measureText(lvlStr).width + 52, W - 240);
    drawRoundRect(ctx, (W - lwPill) / 2, cardTop + 240, lwPill, 52, 26);
    ctx.fillStyle = '#CCFBF1';
    ctx.fill();
    ctx.fillStyle = '#0F766E';
    ctx.fillText(lvlStr, W / 2, cardTop + 275);

    // 3-Column Metrics Strip
    const metricTop = cardTop + cardH + 28;
    const cols = stats.slice(0, 3);
    if (cols.length > 0) {
      const gap = 22;
      const totalW = W - 164;
      const colW = (totalW - gap * (cols.length - 1)) / cols.length;
      cols.forEach((st, i) => {
        const cx = 82 + i * (colW + gap);
        drawRoundRect(ctx, cx, metricTop, colW, 136, 22);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.13)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.textAlign = 'center';
        ctx.font = '700 20px "Segoe UI", Arial, sans-serif';
        ctx.fillStyle = '#99F6E4';
        ctx.fillText(String(st.label || '').toUpperCase(), cx + colW / 2, metricTop + 48);

        ctx.font = '800 36px "Segoe UI", Arial, sans-serif';
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(String(st.value || ''), cx + colW / 2, metricTop + 102);
      });
    }

    // Bottom Callout
    ctx.textAlign = 'center';
    ctx.font = '700 24px "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.90)';
    ctx.fillText('Luyện thi chuẩn phòng thi miễn phí tại learnlab.vn', W / 2, H - 72);

    // Trigger PNG Download
    const safeName = String(filename || 'learnlab-score')
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '');
    const link = document.createElement('a');
    link.download = `${safeName || 'learnlab-score'}.png`;
    link.href = canvas.toDataURL('image/png');
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  window.LearnLabScoreCard = { downloadScoreCard };
})();
