"""감바스 알 아히요 레시피 대표 이미지를 GPT Image 2.5 (fal.ai)로 생성.

사용법: FAL_KEY=... python3 generate_gambas_image.py <출력폴더>
"""
import json, os, sys, urllib.request

KEY = os.environ["FAL_KEY"]
OUT = sys.argv[1] if len(sys.argv) > 1 else "images"
os.makedirs(OUT, exist_ok=True)

ENDPOINT = "https://fal.run/openai/gpt-image-2.5/flare/text-to-image"

PROMPT = (
    "Overhead three-quarter food photograph of Spanish gambas al ajillo for two, "
    "served sizzling in a small black cast-iron skillet on a rustic wooden table. "
    "Plump pink-orange shrimp in golden olive oil with sliced and whole garlic cloves, "
    "crushed red peperoncino, halved cherry tomatoes, quartered button mushrooms, "
    "a few broccoli florets, sprinkled chopped parsley and a lemon wedge. "
    "Beside the skillet: toasted baguette slices on a board, two glasses of cold beer "
    "and a glass of white wine. Cozy Friday-night dinner with a friend, warm "
    "tungsten light, soft candle glow, shallow depth of field, steam rising, "
    "appetizing editorial food photography, photorealistic, no text, no people."
)

body = json.dumps({
    "prompt": PROMPT,
    "image_size": "landscape_4_3",
    "quality": "high",
    "num_images": 1,
}).encode()
req = urllib.request.Request(
    ENDPOINT,
    data=body,
    headers={"Authorization": f"Key {KEY}", "Content-Type": "application/json"},
)
try:
    with urllib.request.urlopen(req, timeout=300) as r:
        data = json.load(r)
except urllib.error.HTTPError as e:
    print("FAIL", e.code, e.read().decode()[:500])
    sys.exit(1)

url = data["images"][0]["url"]
ext = ".png" if ".png" in url else ".jpg"
path = os.path.join(OUT, f"gambas_al_ajillo{ext}")
urllib.request.urlretrieve(url, path)
print("OK", path)
