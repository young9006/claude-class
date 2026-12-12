"""막장드라마 스틸 1컷을 두 모델로 생성해 비교.

레퍼런스(ref1.jpeg, 한국 드라마 방송 캡처)의 톤을 텍스트로 옮겨 사용.
레퍼런스에 실제 배우·방송사 로고가 있어 이미지는 모델에 넣지 않음.

사용법: FAL_KEY=... python3 generate_drama_still.py
"""
import json, os, sys, urllib.request, urllib.error, concurrent.futures

KEY = os.environ["FAL_KEY"]
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "막장드라마_스틸")
os.makedirs(OUT, exist_ok=True)

# 레퍼런스 톤 분석 → 공통 스타일
STYLE = (
    "Frame grab from a premium Korean primetime TV drama, broadcast quality, shot on ARRI Alexa "
    "with anamorphic-look lenses. Muted, desaturated cool color grade: teal-gray and slate-blue "
    "shadows, soft neutral skin tones, low contrast with lifted blacks, gentle highlight roll-off. "
    "Soft diffused window light from the side, practical lights glowing dimly. Shallow depth of field, "
    "creamy background bokeh, subtle film grain, slight vignette. Actors look natural and polished, "
    "K-drama makeup and styling, restrained but intense expressions. 16:9 TV frame. "
    "No logos, no watermarks, no channel bug, no title text other than the subtitle."
)

SCENE = (
    "Scene: a glass-walled corporate meeting room in a Seoul office tower at dusk, vertical blinds "
    "half closed, city lights blurred outside. Foreground left, out of focus: the shoulder and back of "
    "a middle-aged Korean manager in a navy suit, frozen in shock. Midground center-right, in sharp focus: "
    "a striking mysterious Korean woman in her 30s, sleek black tailored suit, slicked low bun, red lips, "
    "standing in the open doorway with one hand on the door frame, staring coldly at him — the moment of a "
    "shocking reveal. A young office worker woman in a cream blouse, soft-focus at the far right, hand over "
    "her mouth. Medium shot, eye level. "
    "Burned-in Korean subtitle at the bottom center, white sans-serif text with a soft dark shadow, "
    "exactly: \"제목은… 제가 만들었어요.\""
)

PROMPT = STYLE + " " + SCENE

MODELS = {
    "gpt_image_2_6_sunburst": (
        "https://fal.run/openai/gpt-image-2.6/sunburst/text-to-image",
        {"prompt": PROMPT, "image_size": {"width": 2560, "height": 1440},
         "quality": "high", "output_format": "png", "num_images": 1},
    ),
    "nano_banana_3": (
        "https://fal.run/google/nano-banana-3",
        {"prompt": PROMPT, "aspect_ratio": "16:9", "resolution": "2K",
         "output_format": "png", "num_images": 1},
    ),
}


def gen(name, url, body):
    req = urllib.request.Request(
        url, data=json.dumps(body).encode(),
        headers={"Authorization": f"Key {KEY}", "Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=900) as r:
            data = json.load(r)
    except urllib.error.HTTPError as e:
        return f"FAIL {name} {e.code}: {e.read().decode()[:400]}"
    path = os.path.join(OUT, f"3화_마크다운_등장_{name}.png")
    urllib.request.urlretrieve(data["images"][0]["url"], path)
    return f"OK {path}\n   usage {data.get('usage')}"


only = sys.argv[1:] or list(MODELS)
with concurrent.futures.ThreadPoolExecutor(len(only)) as ex:
    for res in ex.map(lambda n: gen(n, *MODELS[n]), only):
        print(res)
