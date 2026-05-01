/**
 * BlendIQ Makeup Renderer
 * Modular per-region rendering pipeline.
 * Each apply* function is independent and composable.
 */

import { FACE_REGIONS, getLandmarkPoints } from './landmarks.js'
import { applyFinish, fillPolyFeathered, hexToRgba } from './colorUtils.js'

const DEFAULT_OPACITY = 0.6

// ─── Lips ─────────────────────────────────────────────────────────────────────

export function applyLipstick(ctx, landmarks, W, H, product) {
  const { color_hex, finish, opacity = DEFAULT_OPACITY } = product

  const outer = getLandmarkPoints(landmarks, FACE_REGIONS.lips.outer, W, H)
  const inner = getLandmarkPoints(landmarks, FACE_REGIONS.lips.inner, W, H)

  ctx.save()
  // Create clipping region from outer lips
  ctx.beginPath()
  outer.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y))
  ctx.closePath()
  ctx.clip()

  applyFinish(ctx, outer, color_hex, finish, opacity)

  // Punch out inner (mouth cavity) if needed — subtle darkening
  ctx.globalCompositeOperation = 'multiply'
  ctx.beginPath()
  inner.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y))
  ctx.closePath()
  ctx.fillStyle = 'rgba(0,0,0,0.1)'
  ctx.fill()

  ctx.restore()
}

// ─── Eyes ─────────────────────────────────────────────────────────────────────

export function applyEyeshadow(ctx, landmarks, W, H, product) {
  const { color_hex, finish, opacity = DEFAULT_OPACITY * 0.85 } = product

  const leftLid = getLandmarkPoints(landmarks, FACE_REGIONS.eyes.left.lid, W, H)
  const rightLid = getLandmarkPoints(landmarks, FACE_REGIONS.eyes.right.lid, W, H)

  // Apply with slightly reduced opacity and more blur for natural eye look
  applyFinish(ctx, leftLid, color_hex, finish, opacity)
  applyFinish(ctx, rightLid, color_hex, finish, opacity)

  // Add subtle crease shadow (slightly darker)
  const darkened = darkenHex(color_hex, 0.3)
  fillPolyFeathered(ctx, getLandmarkPoints(landmarks, FACE_REGIONS.eyes.left.crease, W, H), darkened, opacity * 0.4, 10)
  fillPolyFeathered(ctx, getLandmarkPoints(landmarks, FACE_REGIONS.eyes.right.crease, W, H), darkened, opacity * 0.4, 10)
}

// ─── Cheeks ───────────────────────────────────────────────────────────────────

export function applyBlush(ctx, landmarks, W, H, product) {
  const { color_hex, finish, opacity = DEFAULT_OPACITY * 0.65 } = product

  const leftCheek = getLandmarkPoints(landmarks, FACE_REGIONS.cheeks.left, W, H)
  const rightCheek = getLandmarkPoints(landmarks, FACE_REGIONS.cheeks.right, W, H)

  // Blush needs very soft edges
  fillPolyFeathered(ctx, leftCheek, color_hex, opacity, 18)
  fillPolyFeathered(ctx, rightCheek, color_hex, opacity, 18)

  // Shimmer blush gets an extra specular hit
  if (finish === 'shimmer') {
    fillPolyFeathered(ctx, leftCheek, '#FFFFFF', opacity * 0.25, 20)
    fillPolyFeathered(ctx, rightCheek, '#FFFFFF', opacity * 0.25, 20)
  }
}

// ─── Foundation ───────────────────────────────────────────────────────────────

export function applyFoundation(ctx, landmarks, W, H, product) {
  const { color_hex, finish, opacity = 0.28 } = product
  const contour = getLandmarkPoints(landmarks, FACE_REGIONS.face.contour, W, H)

  // Foundation is always light — just a tint
  fillPolyFeathered(ctx, contour, color_hex, opacity, 20)

  if (finish === 'shimmer' || finish === 'satin') {
    // Highlight T-zone
    const nose = [landmarks[1], landmarks[2], landmarks[5]]
      .map(l => ({ x: l.x * W, y: l.y * H }))
    fillPolyFeathered(ctx, nose, '#FFFFFF', 0.06, 24)
  }
}

// ─── Hair ─────────────────────────────────────────────────────────────────────

export function applyHairColor(ctx, landmarks, W, H, product) {
  const { color_hex, opacity = 0.35 } = product

  // Use forehead landmarks to estimate top of head
  const foreheadPts = getLandmarkPoints(landmarks, FACE_REGIONS.hair.forehead, W, H)
  if (!foreheadPts.length) return

  const minY = Math.min(...foreheadPts.map(p => p.y))
  const minX = Math.min(...foreheadPts.map(p => p.x))
  const maxX = Math.max(...foreheadPts.map(p => p.x))
  const topY = minY - (maxX - minX) * 0.6 // extend above forehead

  // Simple overlay rectangle above forehead
  ctx.save()
  ctx.filter = 'blur(22px)'
  ctx.fillStyle = hexToRgba(color_hex, opacity)
  ctx.fillRect(minX - 20, topY, maxX - minX + 40, minY - topY + 10)
  ctx.filter = 'none'
  ctx.restore()
}

// ─── Master Render Frame ──────────────────────────────────────────────────────

/**
 * Main rendering pipeline. Processes only enabled regions.
 * @param {CanvasRenderingContext2D} ctx
 * @param {Array} landmarks - MediaPipe face landmarks
 * @param {number} W - canvas width
 * @param {number} H - canvas height
 * @param {Object} activeProducts - { lips: product, eyes: product, ... }
 * @param {Set<string>} enabledRegions - which regions to render
 */
export function renderMakeupFrame(ctx, landmarks, W, H, activeProducts, enabledRegions) {
  if (!landmarks || landmarks.length === 0) return

  if (enabledRegions.has('face') && activeProducts.face) {
    applyFoundation(ctx, landmarks, W, H, activeProducts.face)
  }
  if (enabledRegions.has('cheeks') && activeProducts.cheeks) {
    applyBlush(ctx, landmarks, W, H, activeProducts.cheeks)
  }
  if (enabledRegions.has('eyes') && activeProducts.eyes) {
    applyEyeshadow(ctx, landmarks, W, H, activeProducts.eyes)
  }
  if (enabledRegions.has('lips') && activeProducts.lips) {
    applyLipstick(ctx, landmarks, W, H, activeProducts.lips)
  }
  if (enabledRegions.has('hair') && activeProducts.hair) {
    applyHairColor(ctx, landmarks, W, H, activeProducts.hair)
  }
}

// ─── Utilities ────────────────────────────────────────────────────────────────

function darkenHex(hex, amount) {
  const c = hex.replace('#', '')
  const r = Math.max(0, parseInt(c.substring(0, 2), 16) - Math.round(255 * amount))
  const g = Math.max(0, parseInt(c.substring(2, 4), 16) - Math.round(255 * amount))
  const b = Math.max(0, parseInt(c.substring(4, 6), 16) - Math.round(255 * amount))
  return `#${r.toString(16).padStart(2,'0')}${g.toString(16).padStart(2,'0')}${b.toString(16).padStart(2,'0')}`
}
