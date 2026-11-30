"""Export and validate the multilingual E5 Small encoder used by Essenza."""

import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
from shutil import copyfile
from time import perf_counter

os.environ.setdefault("KERAS_BACKEND", "tensorflow")

import keras_hub
import numpy as np
import tensorflow as tf
from tensorflow.python.framework.convert_to_constants import convert_variables_to_constants_v2
from tokenizers import Tokenizer

SEQUENCE_LENGTH = 128
EMBEDDING_SIZE = 384
PAD_ID = 1
EOS_ID = 2
PRESET = "keras/multilingual_e5_small@bf0442b33836f6675dd17e81dd522d976f14d57d"
TOKENIZER = "intfloat/multilingual-e5-small@614241f622f53c4eeff9890bdc4f31cfecc418b3"
PRESET_WEIGHTS_SHA256 = "8bd1f6ce9e07cbea1defbb72cfffd642ef2b01fe4db3db7b87d706fb3bc804d3"
TOKENIZER_SHA256 = "0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39"
CHECKS = (
    ("query: a fresh floral perfume", "passage: An airy floral perfume with fresh rose and jasmine."),
    ("query: wangi bunga yang segar", "passage: An airy floral perfume with fresh rose and jasmine."),
    ("query: parfum fresh floral", "passage: An airy floral perfume with fresh rose and jasmine."),
    ("query: aroma jeruk cerah untuk siang hari", "passage: Sparkling lemon and orange zest with bergamot."),
    ("query: warm sweet vanilla for an evening out", "passage: Warm vanilla, caramel and soft amber."),
    ("query: wangi kayu kering yang berasap", "passage: Dry smoky cedar and sandalwood."),
)


def load_encoder(preset):
    backbone = keras_hub.models.Backbone.from_preset(str(preset))

    @tf.function(input_signature=[
        tf.TensorSpec([1, SEQUENCE_LENGTH], tf.int32, "input_ids"),
        tf.TensorSpec([1, SEQUENCE_LENGTH], tf.int32, "attention_mask"),
    ])
    def encode(input_ids, attention_mask):
        hidden = backbone(
            {
                "token_ids": input_ids,
                "padding_mask": attention_mask,
                "segment_ids": tf.zeros_like(input_ids),
            },
            training=False,
        )["sequence_output"]
        mask = tf.cast(attention_mask[..., None], hidden.dtype)
        mean = tf.reduce_sum(hidden * mask, axis=1) / tf.reduce_sum(mask, axis=1)
        return tf.math.l2_normalize(mean, axis=-1)

    return encode


def verify_source(path, expected):
    with path.open("rb") as file:
        actual = hashlib.file_digest(file, "sha256").hexdigest()
    if actual != expected:
        raise ValueError(f"{path} does not match the pinned multilingual E5 Small revision")


def export_model(encode, quantization):
    frozen = convert_variables_to_constants_v2(encode.get_concrete_function())
    converter = tf.lite.TFLiteConverter.from_concrete_functions([frozen], tf.Module())
    converter.target_spec.supported_ops = [tf.lite.OpsSet.TFLITE_BUILTINS]
    converter.optimizations = [tf.lite.Optimize.DEFAULT]
    if quantization == "float16":
        converter.target_spec.supported_types = [tf.float16]
    return converter.convert()


def tokenize(tokenizer, text):
    ids = tokenizer.encode(text).ids
    if not ids or ids[-1] != EOS_ID:
        raise ValueError("Unexpected special tokens in E5 tokenizer")
    length = min(len(ids), SEQUENCE_LENGTH)
    token_ids = np.full((1, SEQUENCE_LENGTH), PAD_ID, dtype=np.int32)
    token_ids[0, :length] = ids[:length]
    token_ids[0, length - 1] = EOS_ID
    mask = np.zeros((1, SEQUENCE_LENGTH), dtype=np.int32)
    mask[0, :length] = 1
    return {"input_ids": token_ids, "attention_mask": mask}


def open_model(binary):
    interpreter = tf.lite.Interpreter(model_content=binary, num_threads=4)
    interpreter.allocate_tensors()
    inputs = interpreter.get_input_details()
    output, = interpreter.get_output_details()
    tensor_keys = ("input_ids", "attention_mask")
    manifest_inputs = []
    for tensor in inputs:
        key, = (name for name in tensor_keys if name in tensor["name"])
        if tensor["dtype"] != np.int32 or tuple(tensor["shape"]) != (1, SEQUENCE_LENGTH):
            raise ValueError("Unexpected encoder input dtype or shape")
        manifest_inputs.append({"key": key, "name": tensor["name"]})
    if sorted(item["key"] for item in manifest_inputs) != sorted(tensor_keys):
        raise ValueError("Incompatible TFLite inputs")
    if output["dtype"] != np.float32 or tuple(output["shape"]) != (1, EMBEDDING_SIZE):
        raise ValueError("Incompatible TFLite output")

    def infer(tensors):
        for tensor, item in zip(inputs, manifest_inputs):
            interpreter.set_tensor(tensor["index"], tensors[item["key"]])
        interpreter.invoke()
        embedding = interpreter.get_tensor(output["index"])[0]
        return embedding / np.linalg.norm(embedding)

    return infer, manifest_inputs


def validate(tokenizer, encode, infer):
    passages = list(dict.fromkeys(passage for _, passage in CHECKS))
    texts = [query for query, _ in CHECKS] + passages
    vectors = {}
    similarities = []
    latencies = []
    for text in texts:
        tensors = tokenize(tokenizer, text)
        reference = encode(**tensors).numpy()[0]
        start = perf_counter()
        embedding = infer(tensors)
        latencies.append((perf_counter() - start) * 1000)
        similarities.append(float(reference @ embedding))
        vectors[text] = embedding

    hits = sum(
        max(passages, key=lambda passage: vectors[query] @ vectors[passage]) == expected
        for query, expected in CHECKS
    )
    minimum = min(similarities)
    p50_ms = round(float(np.median(latencies[1:])), 1)
    print(f"Minimum cosine to Keras: {minimum:.5f} | expected top result: {hits}/{len(CHECKS)} | desktop median: {p50_ms} ms", flush=True)
    if not np.all(np.isfinite(similarities)) or minimum < 0.95 or hits != len(CHECKS):
        raise ValueError("Converted encoder did not pass the numerical and retrieval checks")
    return {"minimumCosine": minimum, "retrievalHits": hits, "queries": len(CHECKS), "desktopMedianMs": p50_ms}


def build_index(catalog_path, tokenizer, infer):
    document = catalog_path.read_bytes()
    catalog = json.loads(document)
    matrix = np.empty((len(catalog), EMBEDDING_SIZE), np.int8)
    for row, (_, passage) in enumerate(catalog):
        vector = infer(tokenize(tokenizer, "passage: " + passage))
        magnitude = np.max(np.abs(vector))
        if not np.isfinite(magnitude) or magnitude <= 0:
            raise ValueError("Invalid catalog embedding")
        matrix[row] = np.rint((127 / magnitude) * vector).astype(np.int8)
        if (row + 1) % 100 == 0 or row + 1 == len(catalog):
            print(f"Indexed {row + 1}/{len(catalog)} perfumes", flush=True)
    return {
        "catalogDigest": hashlib.sha256(document).hexdigest(),
        "vectors": base64.b64encode(matrix.tobytes()).decode("ascii"),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--preset", type=Path, required=True)
    parser.add_argument("--tokenizer", type=Path, required=True)
    parser.add_argument("--catalog", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--quantization", choices=("dynamic-int8", "float16"), default="dynamic-int8")
    args = parser.parse_args()

    tokenizer_path = args.tokenizer / "tokenizer.json"
    verify_source(args.preset / "model.weights.h5", PRESET_WEIGHTS_SHA256)
    verify_source(tokenizer_path, TOKENIZER_SHA256)
    tokenizer = Tokenizer.from_file(str(tokenizer_path))
    encode = load_encoder(args.preset)
    print(f"Converting {args.quantization} encoder", flush=True)
    binary = export_model(encode, args.quantization)
    print(f"Converted model size: {len(binary) / 1e6:.1f} MB", flush=True)
    infer, inputs = open_model(binary)
    metrics = validate(tokenizer, encode, infer)
    model_hash = hashlib.sha256(binary).hexdigest()
    manifest = {
        "preset": PRESET,
        "tokenizerRevision": TOKENIZER,
        "modelSha256": model_hash,
        "quantization": args.quantization,
        "validation": metrics,
        "inputs": inputs,
        "padTokenId": PAD_ID,
        "endTokenId": EOS_ID,
        "tokenizerChecks": [
            {"text": text, "ids": tokenizer.encode(text).ids}
            for text, _ in CHECKS
        ],
    }
    args.output.mkdir(parents=True, exist_ok=True)
    (args.output / "encoder.tflite").write_bytes(binary)
    (args.output / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf8")
    copyfile(tokenizer_path, args.output / tokenizer_path.name)
    copyfile(args.tokenizer / "tokenizer_config.json", args.output / "tokenizer_config.json")
    index = build_index(args.catalog, tokenizer, infer)
    index["modelSha256"] = model_hash
    (args.output / "catalog-index.json").write_text(json.dumps(index, separators=(",", ":")), encoding="utf8")


if __name__ == "__main__":
    main()
