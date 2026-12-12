"""막장드라마 1화 장면 1(일기 쓰는 영은)을 fal.ai Nano Banana 3로 생성.

사용법: FAL_KEY=... python3 generate_drama_s1.py
"""
import json, os, urllib.request

KEY = os.environ["FAL_KEY"]
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "막장드라마_1화", "1_일기쓰는_영은_nanobanana3.png")
os.makedirs(os.path.dirname(OUT), exist_ok=True)

PROMPT = (
    "Cinematic still from a Korean melodrama (K-drama), episode 1, scene 1. "
    "A young Korean woman in her late 20s named Young-eun, long wavy chestnut-brown hair, "
    "cream silk blouse, small earrings, sits at her desk in a modern Seoul open-plan office. "
    "She is typing on a laptop with a shy, happy smile, as if writing a secret diary. "
    "The laptop screen clearly shows a simple document with exactly this Korean text, rendered sharply: "
    "\"클로드 수업 1일차 재밌다\" with a blinking cursor. "
    "Desk details: potted plants, pen holder, books, sticky notes, a tumbler, a cute bunny figurine. "
    "Warm golden-hour sunlight through large windows, city skyline in soft bokeh, "
    "blurred coworkers in the background. Over-the-shoulder three-quarter angle, 35mm, "
    "shallow depth of field, photorealistic, warm cinematic color grading, calm before the storm."
)

body = json.dumps({
    "prompt": PROMPT,
    "aspect_ratio": "16:9",
    "resolution": "2K",
    "output_format": "png",
    "num_images": 1,
}).encode()

req = urllib.request.Request(
    "https://fal.run/google/nano-banana-3",
    data=body,
    headers={"Authorization": f"Key {KEY}", "Content-Type": "application/json"},
)
try:
    with urllib.request.urlopen(req, timeout=600) as r:
        data = json.load(r)
except urllib.error.HTTPError as e:
    raise SystemExit(f"FAIL {e.code}: {e.read().decode()[:500]}")

urllib.request.urlretrieve(data["images"][0]["url"], OUT)
print("OK", OUT)
print("usage", data.get("usage"))
