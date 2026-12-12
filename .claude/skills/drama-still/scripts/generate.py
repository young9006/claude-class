"""한국 드라마 톤 스틸 이미지를 fal.ai Nano Banana 3로 생성.

사용법:
  python3 generate.py --scene "장면 묘사(영어 권장)" --out 저장경로.png \
      [--subtitle "한국어 자막"] [--resolution 2K] [--aspect 16:9] [--num 1] [--seed 123]

API 키: 환경변수 FAL_KEY, 없으면 프로젝트 루트 .env 의 FAL_API_ALL_KEY 또는 FAL_KEY.
"""
import argparse, json, os, sys, urllib.request, urllib.error

ENDPOINT = "https://fal.run/google/nano-banana-3"

# 한국 프라임타임 드라마 방송 캡처 톤 (ref1.jpeg 분석 기반)
STYLE = (
    "Frame grab from a premium Korean primetime TV drama, broadcast quality, shot on ARRI Alexa "
    "with cinema prime lenses at wide aperture. Muted, desaturated cool color grade: teal-gray and "
    "slate-blue shadows, soft neutral skin tones, low contrast with lifted blacks, gentle highlight "
    "roll-off, slightly underexposed moody interior. Soft diffused window light from the side, dim "
    "practical lights. Very shallow depth of field: background strongly blurred into creamy bokeh, "
    "foreground elements out of focus. Subtle film grain, slight vignette. Not a stock photo, not "
    "bright, not evenly lit. Actors natural and polished, K-drama makeup and styling, restrained but "
    "intense expressions. No logos, no watermarks, no channel bug, no other on-screen text."
)

SUBTITLE = (
    " Burned-in Korean subtitle at the bottom center, white sans-serif text with a soft dark shadow, "
    "exactly: \"{}\""
)


def load_key():
    if os.environ.get("FAL_KEY"):
        return os.environ["FAL_KEY"]
    d = os.path.dirname(os.path.abspath(__file__))
    while d != os.path.dirname(d):
        env = os.path.join(d, ".env")
        if os.path.isfile(env):
            for line in open(env, encoding="utf-8"):
                k, _, v = line.strip().partition("=")
                if k in ("FAL_API_ALL_KEY", "FAL_KEY") and v:
                    return v.strip().strip("'\"")
        d = os.path.dirname(d)
    sys.exit("FAL_KEY 환경변수나 .env 의 FAL_API_ALL_KEY 가 필요해요.")


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--scene", required=True)
    p.add_argument("--out", required=True)
    p.add_argument("--subtitle")
    p.add_argument("--resolution", default="2K", choices=["1K", "2K", "4K", "8K"])
    p.add_argument("--aspect", default="16:9")
    p.add_argument("--num", type=int, default=1)
    p.add_argument("--seed", type=int)
    a = p.parse_args()

    prompt = STYLE + " Scene: " + a.scene
    if a.subtitle:
        prompt += SUBTITLE.format(a.subtitle)

    body = {"prompt": prompt, "aspect_ratio": a.aspect, "resolution": a.resolution,
            "output_format": "png", "num_images": a.num}
    if a.seed is not None:
        body["seed"] = a.seed

    req = urllib.request.Request(
        ENDPOINT, data=json.dumps(body).encode(),
        headers={"Authorization": f"Key {load_key()}", "Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=900) as r:
            data = json.load(r)
    except urllib.error.HTTPError as e:
        sys.exit(f"FAIL {e.code}: {e.read().decode()[:500]}")

    os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
    base, ext = os.path.splitext(a.out)
    for i, img in enumerate(data["images"]):
        path = a.out if len(data["images"]) == 1 else f"{base}_{i + 1}{ext}"
        urllib.request.urlretrieve(img["url"], path)
        print("OK", os.path.abspath(path))
    print("cost", (data.get("usage") or {}).get("cost"))


if __name__ == "__main__":
    main()
