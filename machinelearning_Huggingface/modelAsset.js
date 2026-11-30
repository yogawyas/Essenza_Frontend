import { Image, NativeModules, Platform } from 'react-native';
import { loadTensorflowModel } from 'react-native-fast-tflite';

export async function loadBundledModel(asset) {
  const { uri } = Image.resolveAssetSource(asset);
  if (Platform.OS === 'android' && !uri.includes(':')) {
    const url = await NativeModules.EssenzaModelAssets.copyBundledModel(uri);
    return loadTensorflowModel({ url }, []);
  }
  return loadTensorflowModel({ url: uri }, []);
}
