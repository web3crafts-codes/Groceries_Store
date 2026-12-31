import base64
import io
import json
import os
import re
import time
from typing import List, Optional

import httpx
from fastapi import FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from huggingface_hub import InferenceClient
from PIL import Image

app = FastAPI(title="Groceries Store Backend Worker", version="1.0.0")

allowed_origins = [
    o.strip() for o in os.getenv("ALLOWED_ORIGINS", "").split(",") if o.strip()
] or ["http://localhost:3000"]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_methods=["GET", "POST"],
    allow_headers=["Authorization", "Content-Type", "x-worker-secret"],
)


def get_keys(plural_env: str, single_env: Optional[str] = None) -> List[str]:
    raw = ",".join(
        [
            os.getenv(plural_env, ""),
            os.getenv(single_env, "") if single_env else "",
        ]
    )
    keys = [
        re.sub(r"['\"\s]+", "", k)
        for k in re.split(r"[,\n]+", raw)
        if k.strip()
    ]
    seen = set()
    unique: List[str] = []
    for k in keys:
        if k and k not in seen:
            seen.add(k)
            unique.append(k)
    return unique


def verify_secret(x_worker_secret: Optional[str]):
    expected = os.getenv("WORKER_SECRET", "").strip()
    if not expected:
        raise HTTPException(
            status_code=503,
            detail="WORKER_SECRET is not configured on the worker (fail-closed).",
        )
    if x_worker_secret != expected:
        raise HTTPException(status_code=401, detail="Unauthorized worker request")


def to_studio_webp(image_bytes: bytes) -> bytes:
    img = Image.open(io.BytesIO(image_bytes)).convert("RGBA")
    size = 800
    canvas = Image.new("RGB", (size, size), (255, 255, 255))
    img.thumbnail((int(size * 0.88), int(size * 0.88)), Image.Resampling.LANCZOS)
    offset = ((size - img.width) // 2, (size - img.height) // 2)
    canvas.paste(img, offset, img if img.mode == "RGBA" else None)
    out = io.BytesIO()
    canvas.save(out, format="WEBP", quality=85, method=6)
    return out.getvalue()


async def upload_webp_to_supabase(webp_bytes: bytes, barcode: str) -> str:
    supabase_url = os.getenv("SUPABASE_URL") or os.getenv("NEXT_PUBLIC_SUPABASE_URL", "")
    service_key = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")
    if not supabase_url or not service_key:
        raise HTTPException(
            status_code=500,
            detail="SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set on the worker.",
        )

    safe_slug = re.sub(r"[^a-zA-Z0-9_-]", "", barcode) or "product"
    file_path = f"{safe_slug}-{int(time.time() * 1000)}.webp"
    upload_url = f"{supabase_url.rstrip('/')}/storage/v1/object/product-images/{file_path}"

    async with httpx.AsyncClient(timeout=30.0) as client:
        res = await client.post(
            upload_url,
            headers={
                "Authorization": f"Bearer {service_key}",
                "apikey": service_key,
                "Content-Type": "image/webp",
                "x-upsert": "true",
            },
            content=webp_bytes,
        )
        if res.status_code not in (200, 201):
            raise HTTPException(
                status_code=500,
                detail=f"Supabase upload failed ({res.status_code}): {res.text[:200]}",
            )

    return f"{supabase_url.rstrip('/')}/storage/v1/object/public/product-images/{file_path}"


@app.get("/health")
async def health():
    return {
        "ok": True,
        "hf_keys": len(get_keys("HF_TOKENS", "HF_TOKEN")),
        "gemini_keys": len(get_keys("GEMINI_API_KEYS", "GEMINI_API_KEY")),
        "groq_keys": len(get_keys("GROQ_API_KEYS", "GROQ_API_KEY")),
        "openai_keys": len(get_keys("OPENAI_API_KEYS", "OPENAI_API_KEY")),
    }


@app.get("/barcode/{code}")
async def lookup_external_barcode(
    code: str, x_worker_secret: Optional[str] = Header(default=None)
):
    verify_secret(x_worker_secret)
    clean = code.strip().replace(" ", "")
    if len(clean) < 4:
        raise HTTPException(status_code=400, detail="Invalid barcode")

    async with httpx.AsyncClient(timeout=12.0) as client:
        # 1. Open Food Facts + Open Prices
        for source_name, base_url in [
            ("openfoodfacts", "https://world.openfoodfacts.org"),
            ("openbeautyfacts", "https://world.openbeautyfacts.org"),
        ]:
            try:
                r = await client.get(f"{base_url}/api/v2/product/{clean}.json")
                if r.status_code == 200:
                    data = r.json()
                    p = data.get("product") or {}
                    name = p.get("product_name") or p.get("product_name_en") or p.get("generic_name")
                    if data.get("status") == 1 and name:
                        brand = (p.get("brands") or "").split(",")[0].strip()
                        full_name = f"{brand} {name}".strip() if brand and brand.lower() not in name.lower() else name
                        price = None
                        try:
                            pr = await client.get(
                                f"https://prices.openfoodfacts.org/api/v1/prices?product_code={clean}&page_size=5"
                            )
                            if pr.status_code == 200:
                                items = pr.json().get("items") or []
                                inr = next((i for i in items if i.get("currency") == "INR" and i.get("price")), None)
                                any_p = next((i for i in items if i.get("price")), None)
                                chosen = inr or any_p
                                if chosen:
                                    price = float(chosen["price"])
                        except Exception:
                            pass
                        return {
                            "found": True,
                            "source": source_name,
                            "barcode": clean,
                            "name": full_name,
                            "brand": p.get("brands") or "",
                            "unit": p.get("quantity") or "1 pack",
                            "categoryHint": p.get("categories") or "",
                            "description": p.get("generic_name") or f"{full_name} (Barcode: {clean})",
                            "imageUrl": p.get("image_front_url") or p.get("image_url") or "",
                            "price": price,
                            "mrp": price,
                        }
            except Exception:
                continue

        # 2. ISBN Books (Google Books + Open Library)
        if re.match(r"^97[89]\d{10}$", clean):
            try:
                gb = await client.get(f"https://www.googleapis.com/books/v1/volumes?q=isbn:{clean}")
                if gb.status_code == 200:
                    items = gb.json().get("items") or []
                    if items:
                        vol = items[0].get("volumeInfo") or {}
                        if vol.get("title"):
                            authors = ", ".join(vol.get("authors") or [])
                            return {
                                "found": True,
                                "source": "googlebooks",
                                "barcode": clean,
                                "name": f"{vol['title']} — {authors}" if authors else vol["title"],
                                "brand": vol.get("publisher") or authors or "Book",
                                "unit": f"{vol['pageCount']} pages" if vol.get("pageCount") else "1 book",
                                "categoryHint": "Books & Stationery",
                                "description": (vol.get("description") or "")[:180],
                                "imageUrl": (vol.get("imageLinks") or {}).get("thumbnail", "").replace("http://", "https://"),
                                "price": None,
                                "mrp": None,
                            }
            except Exception:
                pass

        # 3. UPCitemdb fallback
        try:
            upc = await client.get(f"https://api.upcitemdb.com/prod/trial/lookup?upc={clean}")
            if upc.status_code == 200:
                items = upc.json().get("items") or []
                if items and items[0].get("title"):
                    item = items[0]
                    mrp = float(item["highest_recorded_price"]) if item.get("highest_recorded_price") else None
                    price = float(item["lowest_recorded_price"]) if item.get("lowest_recorded_price") else mrp
                    return {
                        "found": True,
                        "source": "upcitemdb",
                        "barcode": clean,
                        "name": item["title"],
                        "brand": item.get("brand") or "",
                        "unit": item.get("size") or item.get("weight") or "1 unit",
                        "categoryHint": item.get("category") or "",
                        "description": (item.get("description") or "")[:180],
                        "imageUrl": (item.get("images") or [""])[0],
                        "price": price,
                        "mrp": mrp,
                    }
        except Exception:
            pass

    return {
        "found": False,
        "source": "none",
        "barcode": clean,
        "name": "",
        "brand": "",
        "unit": "1 unit",
        "categoryHint": "",
        "description": f"Barcode: {clean}",
        "imageUrl": "",
        "price": None,
        "mrp": None,
    }


@app.post("/recognize")
async def recognize_product(
    file: UploadFile = File(...),
    x_worker_secret: Optional[str] = Header(default=None),
):
    verify_secret(x_worker_secret)
    raw = await file.read()
    mime = file.content_type or "image/jpeg"
    b64 = base64.b64encode(raw).decode("utf-8")

    prompt = (
        "Act like Google Lens for retail/grocery products. "
        "1) Read ALL visible text, brand name, exact product title, edition, and weight/volume (e.g. 100g, 500ml). "
        "2) If there is NO text (e.g. loose fruit, vegetable, unlabeled soap/bottle), visually identify and guess the closest retail product. "
        'Return ONLY valid JSON: {"name":"","brand":"","unit":"","category":"","searchQuery":""}.'
    )

    async with httpx.AsyncClient(timeout=25.0) as client:
        for key in get_keys("GEMINI_API_KEYS", "GEMINI_API_KEY"):
            for model in ["gemini-3.5-flash-lite", "gemini-3.8-flash"]:
                try:
                    res = await client.post(
                        f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={key}",
                        json={
                            "contents": [
                                {
                                    "parts": [
                                        {"text": prompt},
                                        {"inlineData": {"mimeType": mime, "data": b64}},
                                    ]
                                }
                            ]
                        },
                    )
                    if res.status_code in (429, 401, 403):
                        break
                    if res.status_code != 200:
                        continue
                    text = res.json()["candidates"][0]["content"]["parts"][0]["text"]
                    m = re.search(r"\{[\s\S]*\}", text)
                    if m:
                        parsed = json.loads(m.group(0))
                        name = str(parsed.get("name", "")).strip()
                        if name:
                            return {
                                "recognized": True,
                                "name": name,
                                "brand": str(parsed.get("brand", "")).strip(),
                                "unit": str(parsed.get("unit", "")).strip(),
                                "category": str(parsed.get("category", "")).strip(),
                                "searchQuery": str(parsed.get("searchQuery") or name).strip(),
                            }
                except Exception:
                    continue

        for key in get_keys("GROQ_API_KEYS", "GROQ_API_KEY"):
            try:
                res = await client.post(
                    "https://api.groq.com/openai/v1/chat/completions",
                    headers={"Authorization": f"Bearer {key}"},
                    json={
                        "model": "llama-3.2-90b-vision-preview",
                        "messages": [
                            {
                                "role": "user",
                                "content": [
                                    {"type": "text", "text": prompt},
                                    {"type": "image_url", "image_url": {"url": f"data:{mime};base64,{b64}"}},
                                ],
                            }
                        ],
                        "temperature": 0.1,
                    },
                )
                if res.status_code != 200:
                    continue
                text = res.json()["choices"][0]["message"]["content"]
                m = re.search(r"\{[\s\S]*\}", text)
                if m:
                    parsed = json.loads(m.group(0))
                    name = str(parsed.get("name", "")).strip()
                    if name:
                        return {
                            "recognized": True,
                            "name": name,
                            "brand": str(parsed.get("brand", "")).strip(),
                            "unit": str(parsed.get("unit", "")).strip(),
                            "category": str(parsed.get("category", "")).strip(),
                            "searchQuery": str(parsed.get("searchQuery") or name).strip(),
                        }
            except Exception:
                continue

    return {"recognized": False, "name": "", "brand": "", "unit": "", "category": "", "searchQuery": ""}


@app.post("/generate-studio")
async def generate_studio(
    file: UploadFile = File(...),
    name: str = Form(default=""),
    barcode: str = Form(default="product"),
    x_worker_secret: Optional[str] = Header(default=None),
):
    verify_secret(x_worker_secret)
    sample_bytes = await file.read()
    sample_mime = file.content_type or "image/jpeg"

    studio_prompt = (
        f'Transform the retail product ({name or "packaged product"}) in this photo into a high-resolution commercial e-commerce studio packshot. '
        "Keep the exact brand name, logo, colors, and label text faithful to the original product. "
        "Erase any hands, desk, table, or clutter. Straighten it upright at a clean 3/4 studio angle on a pure white background (#FFFFFF) "
        "with bright softbox studio lighting and a subtle natural contact shadow."
    )

    generated_bytes: Optional[bytes] = None
    method: Optional[str] = None
    errors: List[str] = []

    # 1. Hugging Face FLUX.1-Kontext-dev / Qwen-Image-Edit (true image-to-image studio relighting)
    for token in get_keys("HF_TOKENS", "HF_TOKEN"):
        for model in ["black-forest-labs/FLUX.1-Kontext-dev", "Qwen/Qwen-Image-Edit"]:
            try:
                hf = InferenceClient(token=token)
                pil_out = hf.image_to_image(
                    sample_bytes,
                    prompt=studio_prompt,
                    model=model,
                )
                buf = io.BytesIO()
                pil_out.save(buf, format="PNG")
                generated_bytes = buf.getvalue()
                method = f"huggingface:{model}"
                break
            except Exception as exc:
                errors.append(f"HF({model}): {str(exc)[:120]}")
        if generated_bytes:
            break

    # 2. OpenAI gpt-image-1 fallback
    if not generated_bytes:
        async with httpx.AsyncClient(timeout=45.0) as client:
            for key in get_keys("OPENAI_API_KEYS", "OPENAI_API_KEY"):
                try:
                    res = await client.post(
                        "https://api.openai.com/v1/images/edits",
                        headers={"Authorization": f"Bearer {key}"},
                        files={"image": ("product.png", sample_bytes, sample_mime)},
                        data={"model": "gpt-image-1", "prompt": studio_prompt, "size": "1024x1024"},
                    )
                    if res.status_code == 200:
                        b64 = res.json()["data"][0]["b64_json"]
                        generated_bytes = base64.b64decode(b64)
                        method = "openai:gpt-image-1"
                        break
                    errors.append(f"OpenAI: HTTP {res.status_code}")
                except Exception as exc:
                    errors.append(f"OpenAI: {str(exc)[:100]}")

    # 3. Gemini image-generation fallback
    if not generated_bytes:
        b64_in = base64.b64encode(sample_bytes).decode("utf-8")
        async with httpx.AsyncClient(timeout=45.0) as client:
            for key in get_keys("GEMINI_API_KEYS", "GEMINI_API_KEY"):
                try:
                    res = await client.post(
                        f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent?key={key}",
                        json={
                            "contents": [
                                {
                                    "parts": [
                                        {"text": studio_prompt},
                                        {"inlineData": {"mimeType": sample_mime, "data": b64_in}},
                                    ]
                                }
                            ],
                            "generationConfig": {"responseModalities": ["IMAGE", "TEXT"]},
                        },
                    )
                    if res.status_code == 200:
                        parts = res.json()["candidates"][0]["content"]["parts"]
                        img_part = next((p for p in parts if p.get("inlineData", {}).get("data")), None)
                        if img_part:
                            generated_bytes = base64.b64decode(img_part["inlineData"]["data"])
                            method = "gemini:2.5-flash-image"
                            break
                    errors.append(f"Gemini: HTTP {res.status_code}")
                except Exception as exc:
                    errors.append(f"Gemini: {str(exc)[:100]}")

    if not generated_bytes:
        return {
            "processed": False,
            "canUseOriginal": True,
            "error": "; ".join(errors) or "No studio image generation keys (HF_TOKENS / OPENAI_API_KEYS / GEMINI_API_KEYS) succeeded.",
        }

    webp_bytes = to_studio_webp(generated_bytes)
    public_url = await upload_webp_to_supabase(webp_bytes, barcode)

    return {
        "processed": True,
        "url": public_url,
        "method": method,
        "bytes": len(webp_bytes),
        "format": "webp",
    }
