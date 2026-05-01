"""
BlendIQ Combo Generation Engine
Rule-based scoring for cohesive makeup combinations.
"""
from typing import List, Dict, Any, Tuple
import itertools
import math

# ─── Color Harmony Utilities ──────────────────────────────────────────────────

def hex_to_hsl(hex_color: str) -> Tuple[float, float, float]:
    """Convert hex to HSL (H: 0-360, S: 0-1, L: 0-1)."""
    hex_color = hex_color.lstrip("#")
    r, g, b = [int(hex_color[i:i+2], 16) / 255.0 for i in (0, 2, 4)]
    max_c, min_c = max(r, g, b), min(r, g, b)
    delta = max_c - min_c
    l = (max_c + min_c) / 2

    if delta == 0:
        h = s = 0.0
    else:
        s = delta / (1 - abs(2 * l - 1))
        if max_c == r:
            h = 60 * (((g - b) / delta) % 6)
        elif max_c == g:
            h = 60 * (((b - r) / delta) + 2)
        else:
            h = 60 * (((r - g) / delta) + 4)

    return h, s, l

def hue_distance(h1: float, h2: float) -> float:
    """Smallest angular distance between two hues (0–180)."""
    d = abs(h1 - h2) % 360
    return min(d, 360 - d)

def color_harmony_score(products: List[Dict]) -> float:
    """
    Score color harmony across selected products.
    Rewards analogous (close hues) or complementary (opposite hues) palettes.
    Penalizes clashing mid-distance hues.
    Returns 0.0 – 1.0.
    """
    hues = []
    for p in products:
        h, s, l = hex_to_hsl(p["color_hex"])
        if s > 0.1:  # skip near-neutral colors (foundation, nude lips)
            hues.append(h)

    if len(hues) < 2:
        return 0.85  # neutrals always safe

    pairs = list(itertools.combinations(hues, 2))
    scores = []
    for h1, h2 in pairs:
        d = hue_distance(h1, h2)
        if d <= 30:
            scores.append(1.0)   # analogous — very cohesive
        elif d <= 60:
            scores.append(0.8)   # near-analogous
        elif 150 <= d <= 210:
            scores.append(0.9)   # complementary — bold but intentional
        elif 60 < d < 150:
            scores.append(0.3)   # clashing
        else:
            scores.append(0.5)   # triadic (acceptable)

    return sum(scores) / len(scores)

# ─── Undertone Consistency ────────────────────────────────────────────────────

def undertone_score(products: List[Dict]) -> float:
    """All products should share the same undertone, or include neutral."""
    tones = set(p["undertone"] for p in products)
    if len(tones) == 1:
        return 1.0
    if "neutral" in tones and len(tones) == 2:
        return 0.85
    if tones == {"warm", "cool"}:
        return 0.2   # direct clash
    return 0.5

# ─── Finish Balance ───────────────────────────────────────────────────────────

FINISH_WEIGHTS = {"matte": 0, "satin": 1, "shimmer": 2, "gloss": 2}

def finish_balance_score(products: List[Dict]) -> float:
    """
    Penalize all-matte or all-gloss combos.
    Reward mixing finishes for texture variety.
    """
    finishes = [p["finish"] for p in products]
    unique = set(finishes)
    if len(unique) == 1:
        return 0.4 if finishes[0] in ("gloss", "shimmer") else 0.6
    if len(unique) >= 3:
        return 1.0
    # Check if there's at least one matte grounding element
    has_matte_or_satin = any(f in ("matte", "satin") for f in finishes)
    has_glow = any(f in ("shimmer", "gloss") for f in finishes)
    if has_matte_or_satin and has_glow:
        return 0.95
    return 0.7

# ─── Intensity Balance ────────────────────────────────────────────────────────

INTENSITY_SCORE = {"light": 0, "medium": 1, "bold": 2}

def intensity_balance_score(products: List[Dict]) -> float:
    """
    Penalize all-bold combos.
    Prefer a mix: at most 1 bold statement piece, rest medium/light.
    """
    intensities = [p["intensity"] for p in products]
    bold_count = intensities.count("bold")
    if bold_count > 1:
        return max(0.0, 1.0 - (bold_count - 1) * 0.3)
    if bold_count == 1:
        return 1.0   # one statement piece is ideal
    if all(i == "light" for i in intensities):
        return 0.7   # very subtle — still valid but less impact
    return 0.9

# ─── Region Coverage ──────────────────────────────────────────────────────────

def coverage_score(products: List[Dict], active_regions: List[str]) -> float:
    """Reward combos that cover more of the selected active regions."""
    covered = set(p["category"] for p in products)
    active = set(active_regions)
    if not active:
        return 0.5
    return len(covered & active) / len(active)

# ─── Combo Naming ─────────────────────────────────────────────────────────────

def generate_combo_name(products: List[Dict], undertone: str) -> str:
    finishes = set(p["finish"] for p in products)
    intensities = set(p["intensity"] for p in products)
    categories = set(p["category"] for p in products)

    tone_adj = {"warm": "Golden", "cool": "Icy", "neutral": "Balanced"}[undertone]

    if "shimmer" in finishes and "bold" in intensities:
        style = "Glam"
    elif "matte" in finishes and "bold" in intensities:
        style = "Powerhouse"
    elif all(f in ("matte", "satin") for f in finishes) and "bold" not in intensities:
        style = "Everyday Chic"
    elif "gloss" in finishes and "light" in intensities:
        style = "Dewy Flush"
    elif "shimmer" in finishes:
        style = "Luminous Glow"
    elif len(categories) >= 3:
        style = "Full Face"
    else:
        style = "Editorial"

    return f"{tone_adj} {style} Look"

# ─── Application Instructions ─────────────────────────────────────────────────

STEPS = {
    "face": "Apply {name} ({brand}) foundation to face with a damp sponge using light, blending strokes.",
    "cheeks": "Smile gently and sweep {name} ({brand}) blush onto the apples of your cheeks, blending upward.",
    "eyes": "Pat {name} ({brand}) eyeshadow onto lids, blending edges softly outward.",
    "lips": "Line lips first, then apply {name} ({brand}) for a {finish} finish.",
    "hair": "Apply {name} ({brand}) hair color per package instructions.",
}

REGION_ORDER = ["face", "cheeks", "eyes", "lips", "hair"]

def build_instructions(products: List[Dict]) -> List[str]:
    by_region = {p["category"]: p for p in products}
    steps = []
    for region in REGION_ORDER:
        if region in by_region:
            p = by_region[region]
            template = STEPS.get(region, "Apply {name} ({brand}).")
            steps.append(template.format(**p))
    return steps

# ─── Main Combo Generator ─────────────────────────────────────────────────────

def generate_combos(
    products: List[Dict],
    active_regions: List[str],
    top_n: int = 3,
) -> List[Dict[str, Any]]:
    """
    Generate top N makeup combinations from the given product pool.

    Strategy:
    1. Group products by category (region)
    2. For each active region, select 1 product
    3. Score all possible cross-region combinations
    4. Return top_n best-scoring combos with metadata
    """
    if not products:
        return []

    # Filter products to only active regions
    filtered = [p for p in products if p["category"] in active_regions]
    if not filtered:
        return []

    # Group by category
    by_category: Dict[str, List[Dict]] = {}
    for p in filtered:
        by_category.setdefault(p["category"], []).append(p)

    active_cats = [c for c in active_regions if c in by_category]
    if not active_cats:
        return []

    # Generate all possible 1-per-category combinations
    category_lists = [by_category[cat] for cat in active_cats]
    all_combos = list(itertools.product(*category_lists))

    scored = []
    for combo_tuple in all_combos:
        combo_products = list(combo_tuple)

        # Determine dominant undertone
        tone_counts = {}
        for p in combo_products:
            tone_counts[p["undertone"]] = tone_counts.get(p["undertone"], 0) + 1
        dominant_tone = max(tone_counts, key=tone_counts.get)

        # Score components
        harmony = color_harmony_score(combo_products)
        undertone = undertone_score(combo_products)
        finish = finish_balance_score(combo_products)
        intensity = intensity_balance_score(combo_products)
        coverage = coverage_score(combo_products, active_regions)

        # Weighted total
        total = (
            harmony * 0.30 +
            undertone * 0.30 +
            finish * 0.20 +
            intensity * 0.15 +
            coverage * 0.05
        )

        scored.append({
            "products": combo_products,
            "scores": {
                "total": round(total, 3),
                "harmony": round(harmony, 3),
                "undertone": round(undertone, 3),
                "finish": round(finish, 3),
                "intensity": round(intensity, 3),
            },
            "dominant_tone": dominant_tone,
        })

    # Sort by total score, take top N
    scored.sort(key=lambda x: x["scores"]["total"], reverse=True)
    top = scored[:top_n]

    # Build output
    results = []
    seen_names = set()
    for entry in top:
        combo_products = entry["products"]
        name = generate_combo_name(combo_products, entry["dominant_tone"])
        # Ensure unique names
        if name in seen_names:
            name += f" {len(seen_names) + 1}"
        seen_names.add(name)

        by_region = {}
        for p in combo_products:
            by_region[p["category"]] = {
                "id": p["id"],
                "name": p["name"],
                "brand": p["brand"],
                "color_hex": p["color_hex"],
                "finish": p["finish"],
                "intensity": p["intensity"],
            }

        why = _explain_combo(entry)

        results.append({
            "name": name,
            "score": entry["scores"]["total"],
            "scores_breakdown": entry["scores"],
            "by_region": by_region,
            "instructions": build_instructions(combo_products),
            "why_it_works": why,
            "undertone": entry["dominant_tone"],
        })

    return results


def _explain_combo(entry: Dict) -> str:
    s = entry["scores"]
    reasons = []

    if s["undertone"] >= 0.85:
        reasons.append("undertones are perfectly harmonized")
    elif s["undertone"] >= 0.5:
        reasons.append("undertones blend well with neutral anchors")
    else:
        reasons.append("bold undertone contrast for an editorial edge")

    if s["harmony"] >= 0.85:
        reasons.append("colors sit in analogous or complementary harmony")
    elif s["harmony"] >= 0.6:
        reasons.append("colors complement each other without competing")

    if s["finish"] >= 0.9:
        reasons.append("finish mix balances matte depth with luminous glow")
    elif s["finish"] >= 0.7:
        reasons.append("finishes are balanced across the face")

    if s["intensity"] >= 0.95:
        reasons.append("one statement piece anchors the rest of the look")
    elif s["intensity"] >= 0.7:
        reasons.append("intensity is evenly distributed for a wearable result")

    return "This combination works because: " + ", ".join(reasons) + "."
