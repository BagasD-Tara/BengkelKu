import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

export async function getStorageItem(key: string): Promise<string | null> {
  try {
    if (Platform.OS === 'web') {
      if (typeof globalThis.localStorage === 'undefined') {
        return null;
      }
      return globalThis.localStorage.getItem(key);
    }
    return await SecureStore.getItemAsync(key);
  } catch {
    return null;
  }
}

export async function setStorageItem(
  key: string,
  value: string,
): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      if (typeof globalThis.localStorage === 'undefined') {
        return;
      }
      globalThis.localStorage.setItem(key, value);
      return;
    }
    await SecureStore.setItemAsync(key, value);
  } catch {
    // Abaikan error penyimpanan di web/mode privat agar aplikasi tidak crash
  }
}

export async function deleteStorageItem(key: string): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      if (typeof globalThis.localStorage === 'undefined') {
        return;
      }
      globalThis.localStorage.removeItem(key);
      return;
    }
    await SecureStore.deleteItemAsync(key);
  } catch {
    // Abaikan error penghapusan jika key tidak ada
  }
}

