import json, os, sys, urllib.request, concurrent.futures

KEY = os.environ["FAL_KEY"]
OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)

PROMPTS = {
    "01_cafe_dailylook": "A candid lifestyle portrait of a Korean woman in her mid-20s sitting by the window of a minimalist cafe in Seongsu-dong, Seoul. Natural soft daylight, beige and cream tones, oversized knit cardigan, holding an iced latte, gentle smile looking away from camera. Shot on Fujifilm, 35mm, shallow depth of field, film grain, Instagram aesthetic, photorealistic.",
    "02_hanriver_sunset": "Korean woman in her 20s walking along the Han River in Seoul at golden hour, wind in her long straight black hair, light linen dress, warm backlight, subtle lens flare, dreamy and soft mood, Korean Instagram influencer style, 50mm portrait, photorealistic.",
    "03_mens_fashion": "Stylish Korean man in his late 20s standing on a quiet street in Hannam-dong, Seoul. Wearing a long charcoal coat and a black turtleneck, clean two-block haircut, neutral expression, overcast soft light, muted color grading, editorial fashion street snap, 85mm, photorealistic.",
    "04_kbeauty_closeup": "Close-up beauty portrait of a Korean woman with glass skin, natural dewy makeup, coral lip tint, soft diffused light, clean white background, high detail natural skin texture, K-beauty Instagram style, photorealistic.",
    "05_hotel_staycation": "Korean woman in a white hotel robe sitting on a hotel bed by a large window overlooking the Busan city skyline and ocean, morning light, cozy and luxurious mood, candid lifestyle shot, soft pastel tones, photorealistic.",
}

def gen(name, prompt):
    body = json.dumps({
        "prompt": prompt,
        "image_size": "portrait_4_3",
        "num_inference_steps": 28,
        "guidance_scale": 3.5,
        "num_images": 1,
        "enable_safety_checker": True,
    }).encode()
    req = urllib.request.Request(
        "https://fal.run/fal-ai/flux/dev",
        data=body,
        headers={"Authorization": f"Key {KEY}", "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=180) as r:
        data = json.load(r)
    url = data["images"][0]["url"]
    path = os.path.join(OUT, f"{name}.jpg")
    urllib.request.urlretrieve(url, path)
    return path

with concurrent.futures.ThreadPoolExecutor(5) as ex:
    futs = {ex.submit(gen, n, p): n for n, p in PROMPTS.items()}
    for f in concurrent.futures.as_completed(futs):
        try:
            print("OK", f.result())
        except Exception as e:
            msg = e.read().decode() if hasattr(e, "read") else str(e)
            print("FAIL", futs[f], msg[:300])
