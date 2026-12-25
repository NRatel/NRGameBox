"""Convert game_chousi artwork to WebP and rebuild the static site."""

import argparse
import shutil
import subprocess
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from pathlib import Path

try:
    from PIL import Image
except ImportError:
    raise SystemExit("Install Pillow first: python -m pip install Pillow==12.2.0")


ROOT = Path(__file__).resolve().parents[1] / "game_chousi"
IMAGES = ROOT / "public/assets/images"
UI = ROOT / "src/ui"


def encode(path):
    lossless = path.suffix.lower() == ".png"
    output = BytesIO()
    with Image.open(path) as image:
        if getattr(image, "is_animated", False) or image.mode not in ("P", "RGB", "RGBA", "L", "LA"):
            raise ValueError(f"Unsupported image: {path}")
        pixels = image.convert("RGBA" if lossless else "RGB")
        pixels.save(output, "WEBP", method=6, lossless=lossless, exact=True,
                    quality=100 if lossless else 94, icc_profile=image.info.get("icc_profile", b""))
        with Image.open(output) as result:
            result.load()
            if result.size != image.size:
                raise ValueError(f"Size changed: {path}")
            if lossless and result.convert("RGBA").tobytes() != pixels.tobytes():
                raise ValueError(f"Pixels changed: {path}")
    data = output.getvalue()
    if len(data) >= path.stat().st_size:
        raise ValueError(f"WebP would not be smaller: {path}")
    return data


def rewrite_references(sources):
    # Game and editor construct some filenames at runtime.
    replacements = {}
    for path in sources:
        relative = path.relative_to(IMAGES if path.is_relative_to(IMAGES) else ROOT / "src")
        replacements[relative.as_posix()] = relative.with_suffix(".webp").as_posix()
        if path.parent == IMAGES / "backgrounds":
            replacements[path.name] = path.with_suffix(".webp").name
            replacements["bg${n}.jpg"] = "bg${n}.webp"
            replacements["L().ch}.jpg"] = "L().ch}.webp"
        if path.parent.name in ("characters", "items", "ui") and path.is_relative_to(IMAGES):
            replacements["${c}.png"] = "${c}.webp"
            replacements["C + c + '.png'"] = "C + c + '.webp'"
            replacements["U + u + '.png'"] = "U + u + '.webp'"

    changes = {}
    for name in ("src/main.js", "src/style.css", "editor/level-editor.html"):
        path = ROOT / name
        before = after = path.read_bytes()
        for old, new in replacements.items():
            after = after.replace(old.encode(), new.encode())
        if after != before:
            changes[path] = (before, after)
    return changes


def install(encoded, changes):
    # Keep originals until every output and reference has been written.
    created = []
    try:
        for source, data in encoded.items():
            target = source.with_suffix(".webp")
            with target.open("xb") as f:
                created.append(target)
                f.write(data)
        for path, (_, after) in changes.items():
            path.write_bytes(after)
    except BaseException:
        for path, (before, _) in changes.items():
            path.write_bytes(before)
        for target in created:
            target.unlink(missing_ok=True)
        raise
    for source in encoded:
        source.unlink()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true", help="Check savings without writing or building")
    args = parser.parse_args()
    npm = shutil.which("npm")
    if not args.dry_run and not npm:
        raise SystemExit("npm is required to build dist.")

    pngs = sorted(IMAGES.rglob("*.png")) + sorted(p for p in UI.glob("*.png") if not p.name.startswith("cur_"))
    backgrounds = sorted((IMAGES / "backgrounds").glob("*.jpg"))
    sources = pngs + backgrounds
    for path in sources:
        if path.with_suffix(".webp").exists():
            raise SystemExit(f"Both original and WebP exist. Resolve the conflict first: {path}")

    print(f"Lossless PNG: {len(pngs)}, JPEG backgrounds (q94): {len(backgrounds)}", flush=True)
    with ThreadPoolExecutor(max_workers=4) as pool:
        encoded = dict(zip(sources, pool.map(encode, sources)))
    changes = rewrite_references(sources)
    before = sum(p.stat().st_size for p in sources)
    after = sum(map(len, encoded.values()))
    print(f"Converted assets: {before:,} -> {after:,} bytes. Saved {before - after:,} bytes.", flush=True)
    for path in changes:
        print(f"Update references in {path.relative_to(ROOT)}", flush=True)
    if args.dry_run:
        return
    install(encoded, changes)
    subprocess.run([npm, "run", "build"], cwd=ROOT, check=True)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, subprocess.CalledProcessError) as error:
        raise SystemExit(str(error)) from error
