"""Compress PNG and JPEG images in place without changing their format."""

import argparse
import tempfile
import zlib
from io import BytesIO
from pathlib import Path
from struct import pack, unpack_from

try:
    from PIL import Image, ImageChops, ImageStat
except ImportError:
    raise SystemExit("Install Pillow with python -m pip install Pillow==12.2.0")


ROOT = Path(__file__).resolve().parents[1] / "game_chousi"
PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"
JPEG_MARKER = b"NRGameBox: JPEG optimized"
PNG_METADATA = {b"cHRM", b"gAMA", b"iCCP", b"sRGB", b"pHYs", b"eXIf", b"tEXt", b"zTXt", b"iTXt"}
MAX_MSE = 255 ** 2 / 10 ** 4.4  # At least 44 dB PSNR.


def png_chunks(data):
    if not data.startswith(PNG_SIGNATURE):
        raise ValueError("Invalid PNG signature")
    offset = len(PNG_SIGNATURE)
    while offset < len(data):
        length, kind = unpack_from(">I4s", data, offset)
        next_offset = offset + 12 + length
        if next_offset > len(data):
            raise ValueError("Truncated PNG chunk")
        yield kind, offset, next_offset
        offset = next_offset


def png_image_data(data):
    start = end = None
    chunks = []
    for kind, offset, next_offset in png_chunks(data):
        if kind == b"acTL":
            return None
        if kind == b"IDAT":
            if start is None:
                start = offset
            elif offset != end:
                raise ValueError("Non-consecutive PNG image data")
            chunks.append(data[offset + 8:next_offset - 4])
            end = next_offset
    if start is None:
        raise ValueError("Missing PNG image data")
    return start, end, b"".join(chunks)


def replace_png_image_data(original, start, end, encoded):
    payload = b"IDAT" + encoded
    replacement = pack(">I", len(encoded)) + payload + pack(">I", zlib.crc32(payload))
    return original[:start] + replacement + original[end:]


def optimize_png(original):
    image_data = png_image_data(original)
    if image_data is None:
        return original
    start, end, encoded = image_data
    recompressed = replace_png_image_data(original, start, end, zlib.compress(zlib.decompress(encoded), 9))
    best = min(original, recompressed, key=len)

    # Try another per-row filter selection, keeping the original PNG chunks
    # outside IDAT, including the palette, transparency and metadata.
    with Image.open(BytesIO(original)) as source:
        output = BytesIO()
        source.save(output, format="PNG", optimize=True)
        refiltered = output.getvalue()
        if refiltered[:33] == original[:33]:
            _, _, filtered_data = png_image_data(refiltered)
            candidate = replace_png_image_data(original, start, end, filtered_data)
            if len(candidate) < len(best):
                with Image.open(BytesIO(candidate)) as result:
                    if source.tobytes() == result.tobytes():
                        best = candidate
    return best


def mean_squared_error(source, result):
    rms = ImageStat.Stat(ImageChops.difference(source, result)).rms
    return sum(value ** 2 for value in rms) / len(rms)


def quantize_png(original, quantizer):
    best = optimize_png(original)
    with Image.open(BytesIO(original)) as source:
        if source.mode not in ("RGB", "RGBA") or getattr(source, "is_animated", False):
            return best
        chunks = list(png_chunks(original))
        # Use the lossless result for chunks whose meaning may change with
        # the color type, or whose contents we cannot preserve safely.
        supported = PNG_METADATA | {b"IHDR", b"IDAT", b"IEND", b"PLTE", b"tRNS"}
        if any(kind not in supported for kind, _, _ in chunks):
            return best

        rgba = source.convert("RGBA")
        try:
            indexed = quantizer(rgba, min_quality=95, max_quality=100, dithering_level=0.5)
        except RuntimeError as error:
            if str(error) == "Quality too low":
                return best
            raise

        output = BytesIO()
        indexed.save(output, format="PNG", optimize=True)
        encoded = output.getvalue()
        metadata = b"".join(original[start:end] for kind, start, end in chunks if kind in PNG_METADATA)
        candidate = encoded[:33] + metadata + encoded[33:]
        if len(candidate) >= len(best):
            return best

        with Image.open(BytesIO(candidate)) as saved:
            result = saved.convert("RGBA")
        # Check alpha separately and compare over light and dark backgrounds.
        errors = [mean_squared_error(rgba.getchannel("A"), result.getchannel("A"))]
        for value in (0, 255):
            background = Image.new("RGBA", rgba.size, (value, value, value, 255))
            before = Image.alpha_composite(background, rgba).convert("RGB")
            after = Image.alpha_composite(background, result).convert("RGB")
            errors.append(mean_squared_error(before, after))
        return optimize_png(candidate) if max(errors) <= MAX_MSE else best


def optimize_jpeg(original):
    with Image.open(BytesIO(original)) as source:
        if source.format != "JPEG":
            raise ValueError("Invalid JPEG file")
        comment = source.info.get("comment", b"")
        if JPEG_MARKER in comment or source.mode not in ("L", "RGB"):
            return original
        metadata = {key: source.info[key] for key in ("exif", "icc_profile", "dpi", "xmp") if key in source.info}
        metadata["comment"] = b"\n".join(filter(None, (comment, JPEG_MARKER)))
        if len(metadata["comment"]) > 65533:
            return original
        for quality in (93, 95):
            output = BytesIO()
            source.save(output, format="JPEG", quality=quality, subsampling="keep",
                        optimize=True, progressive=True, **metadata)
            candidate = output.getvalue()
            if len(candidate) >= len(original):
                continue
            with Image.open(BytesIO(candidate)) as result:
                if result.size != source.size or result.info.get("comment") != metadata["comment"]:
                    continue
                if mean_squared_error(source, result) <= MAX_MSE:
                    return candidate
        return original


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true", help="Check savings without writing files")
    parser.add_argument("--lossless-png", action="store_true", help="Skip PNG color quantization")
    args = parser.parse_args()

    png_encoder = optimize_png
    if not args.lossless_png:
        try:
            from imagequant import quantize_pil_image
        except ImportError:
            raise SystemExit("Install imagequant with python -m pip install imagequant==1.1.6")

        def png_encoder(original):
            return quantize_png(original, quantize_pil_image)

    directories = ("public/assets/images", "public/ui", "src/ui")
    encoders = {".png": png_encoder, ".jpg": optimize_jpeg, ".jpeg": optimize_jpeg}
    sources = sorted(path for directory in directories for path in (ROOT / directory).rglob("*")
                     if path.suffix.lower() in encoders and not path.name.startswith("cur_") and path.is_file())
    changes = {}
    saved_bytes = {"PNG": 0, "JPEG": 0}
    for path in sources:
        original = path.read_bytes()
        extension = path.suffix.lower()
        optimized = encoders[extension](original)
        if len(optimized) < len(original):
            changes[path] = optimized
            image_format = "PNG" if extension == ".png" else "JPEG"
            saved_bytes[image_format] += len(original) - len(optimized)

    print(f"Images checked: {len(sources)}. Smaller: {len(changes)}.", flush=True)
    for image_format, size in saved_bytes.items():
        print(f"{image_format}: saved {size:,} bytes.", flush=True)
    if args.dry_run:
        return

    for path, data in changes.items():
        with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as temporary:
            target = Path(temporary.name)
        try:
            target.write_bytes(data)
            target.replace(path)
        finally:
            target.unlink(missing_ok=True)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, zlib.error) as error:
        raise SystemExit(str(error)) from error
