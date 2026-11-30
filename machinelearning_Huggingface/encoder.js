export const EMBEDDING_SIZE = 384;
export const SEQUENCE_LENGTH = 128;

export function normalizeEmbedding(vector) {
  if (vector.length !== EMBEDDING_SIZE) {
    throw new Error('Invalid sentence embedding size.');
  }
  const magnitude = Math.hypot(...vector);
  if (!Number.isFinite(magnitude) || magnitude === 0) {
    throw new Error('Invalid sentence embedding.');
  }
  return Float32Array.from(vector, value => value / magnitude);
}

export function encodeInputs(tokenizer, text, padTokenId, endTokenId) {
  const { ids } = tokenizer.encode(text, { add_special_tokens: true });
  if (!ids.length || ids[ids.length - 1] !== endTokenId) {
    throw new Error('The tokenizer did not produce the expected end token.');
  }
  const activeLength = Math.min(ids.length, SEQUENCE_LENGTH);
  const inputIds = new Int32Array(SEQUENCE_LENGTH).fill(padTokenId);
  inputIds.set(ids.slice(0, activeLength));
  inputIds[activeLength - 1] = endTokenId;
  const attentionMask = new Int32Array(SEQUENCE_LENGTH).fill(
    1,
    0,
    activeLength,
  );
  return { input_ids: inputIds, attention_mask: attentionMask };
}

export function createEncoder(model, tokenizer, manifest) {
  const { padTokenId, endTokenId, inputs } = manifest;
  const validTensor = ({ shape, dataType }, type, width) =>
    dataType === type &&
    shape.length === 2 &&
    shape[0] === 1 &&
    shape[1] === width;
  if (
    model.inputs.length !== 2 ||
    inputs.length !== 2 ||
    !model.inputs.every(
      (tensor, i) =>
        tensor.name === inputs[i].name &&
        validTensor(tensor, 'int32', SEQUENCE_LENGTH),
    ) ||
    model.outputs.length !== 1 ||
    !validTensor(model.outputs[0], 'float32', EMBEDDING_SIZE)
  ) {
    throw new Error('The bundled model has an incompatible tensor signature.');
  }

  let lastInference = Promise.resolve();
  return (text, role) => {
    const inference = lastInference.then(async () => {
      const tensors = encodeInputs(
        tokenizer,
        role + ': ' + text,
        padTokenId,
        endTokenId,
      );
      const [output] = await model.run(
        inputs.map(({ key }) => tensors[key].buffer),
      );
      return normalizeEmbedding(new Float32Array(output));
    });
    lastInference = inference.catch(() => {});
    return inference;
  };
}
