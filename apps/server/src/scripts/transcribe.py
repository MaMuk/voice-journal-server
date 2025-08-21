#!/usr/bin/env python3
import argparse
import json
import sys
from faster_whisper import WhisperModel

GERMAN_PRIMELINE_MODEL = "primeline/whisper-large-v3-turbo-german"


def load_model_with_fallback(model_id: str, models_dir: str) -> tuple[WhisperModel, str, str | None]:
    try:
        return (
            WhisperModel(model_id, device="cpu", compute_type="int8", download_root=models_dir),
            model_id,
            None,
        )
    except RuntimeError as exc:
        # Some HF repos are not in CTranslate2 format (missing model.bin).
        # Keep the app runnable by falling back to large-v3 for this curated German option.
        if model_id == GERMAN_PRIMELINE_MODEL and "model.bin" in str(exc):
            warning = (
                f"Model '{model_id}' is not available in CTranslate2 format; "
                "falling back to 'large-v3'."
            )
            fallback = "large-v3"
            model = WhisperModel(fallback, device="cpu", compute_type="int8", download_root=models_dir)
            return (model, fallback, warning)
        raise


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True)
    parser.add_argument("--output-transcript", required=True)
    parser.add_argument("--output-segments", required=True)
    parser.add_argument("--model", required=True)
    parser.add_argument("--language", required=False, default="auto")
    parser.add_argument("--models-dir", required=False, default="/models")
    args = parser.parse_args()

    model, effective_model, warning = load_model_with_fallback(args.model, args.models_dir)
    language = None if args.language.lower() == "auto" else args.language
    segments, _ = model.transcribe(args.input, language=language, vad_filter=True)

    segment_rows = []
    text_parts = []
    for segment in segments:
        text = segment.text.strip()
        if not text:
            continue
        row = {
            "start": round(float(segment.start), 3),
            "end": round(float(segment.end), 3),
            "text": text,
        }
        segment_rows.append(row)
        text_parts.append(text)

    with open(args.output_transcript, "w", encoding="utf-8") as f:
        f.write("\n".join(text_parts).strip() + "\n")

    with open(args.output_segments, "w", encoding="utf-8") as f:
        json.dump(segment_rows, f, ensure_ascii=False, indent=2)

    result = {
        "requested_model": args.model,
        "effective_model": effective_model,
        "warning": warning,
    }
    print(json.dumps(result), flush=True)
    if warning:
        print(warning, file=sys.stderr, flush=True)


if __name__ == "__main__":
    main()
