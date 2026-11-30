# Essenza offline semantic search

The Perfume tab uses [multilingual E5 Small](https://huggingface.co/intfloat/multilingual-e5-small) for semantic search and keeps exact name and brand matches ahead of semantic results. The model and tokenizer run on the device. The app uses keyword search during model setup or if the model is unavailable.

The validated INT8 demo model is 118.3 MB before APK compression. On the development computer, it matched the reference embeddings with a minimum cosine similarity of 0.99935 and ranked the expected passage first for all six evaluation queries. Median inference time was 12.8 ms on that computer. The packaged index contains 1,480 perfumes. Phone performance still requires a device test.

## Prepare the Android build

If a converted bundle is already available at `.essenza-model/bundle`, use `node machinelearning_Huggingface/prepare-bundle.cjs .essenza-model/bundle` to install it in the current checkout and then rebuild. Use the steps below to create a new bundle from the original weights.

Use Node.js 22 and Python 3.12. Install the locked JavaScript dependencies with `npm ci`. From the project root, set up conversion tools in a separate Python environment:

```powershell
uv venv --python 3.12 .essenza-model/venv
$python = '.essenza-model/venv/Scripts/python.exe'
uv pip install --python $python tensorflow==2.20.0 keras-hub==0.23.0 tokenizers==0.22.1 huggingface-hub==0.36.0
$hf = '.essenza-model/venv/Scripts/hf.exe'
& $hf download keras/multilingual_e5_small config.json metadata.json model.weights.h5 --revision bf0442b33836f6675dd17e81dd522d976f14d57d --local-dir .essenza-model/keras
& $hf download intfloat/multilingual-e5-small tokenizer.json tokenizer_config.json --revision 614241f622f53c4eeff9890bdc4f31cfecc418b3 --local-dir .essenza-model/tokenizer
node machinelearning_Huggingface/export-catalog.cjs .essenza-model/catalog.json
& $python machinelearning_Huggingface/build_model.py --preset .essenza-model/keras --tokenizer .essenza-model/tokenizer --catalog .essenza-model/catalog.json --output .essenza-model/bundle
node machinelearning_Huggingface/prepare-bundle.cjs .essenza-model/bundle
```

The exporter uses the [KerasHub checkpoint](https://huggingface.co/keras/multilingual_e5_small), which is built from the multilingual E5 Small weights. It exports a CPU TFLite model with two `int32[1,128]` inputs and one `float32[1,384]` output. The default conversion applies dynamic range quantization. It compares the embeddings to the float32 Keras output and checks retrieval on a small English, Indonesian, and mixed-language fixture set. It also records desktop timing. Measure performance and package size on the intended phone before setting a release target.

Restart Metro and rebuild the native application after installing the bundle. Keep the generated assets out of Git and run the preparation step for every checkout that builds with ML enabled. The download and model conversion happen only on the development machine. A packaged build runs inference with its bundled model and tokenizer.

## Reuse a converted bundle

Pass the directory containing `encoder.tflite`, `tokenizer.json`, `tokenizer_config.json`, and `manifest.json` to `prepare-bundle.cjs`. Include the generated `catalog-index.json` to load the precomputed vectors for the matching catalog. If the catalog changes, the app regenerates its local index. To refresh the packaged index, export the current catalog and regenerate the bundle.

The manifest records model provenance, input tensor order and names, padding and end token IDs, and reference tokenizer inputs. The installer checks the model digest, compares tokenizer fixtures against the JavaScript tokenizer, and ties the optional catalog index to the matching model file.
