// Token-ul JWT se ține criptat pe telefon (Keychain pe iOS, Keystore pe Android),
// ca să rămâi logat după ce închizi aplicația. Lângă el, o copie a contului (nume, email, tema),
// ca aplicația să pornească și când serverul nu răspunde.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

const KEY = 'rovelo.token';
const USER_KEY = 'rovelo.user';

// SecureStore nu există pe web; acolo ținem token-ul doar în memorie.
let memory: string | null = null;

export async function getToken() {
  try {
    return await SecureStore.getItemAsync(KEY);
  } catch {
    return memory;
  }
}

export async function setToken(token: string) {
  memory = token;
  try {
    await SecureStore.setItemAsync(KEY, token);
  } catch {
    // web: rămâne în memorie
  }
}

export async function clearToken() {
  memory = null;
  try {
    await SecureStore.deleteItemAsync(KEY);
  } catch {
    // web
  }
  try {
    await AsyncStorage.removeItem(USER_KEY);
  } catch {
    // nimic de șters
  }
}

/** Ultimul cont văzut de la server (JSON-ul de la /api/me), sau null. */
export async function getCachedUser<T>(): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export async function setCachedUser(user: unknown) {
  try {
    await AsyncStorage.setItem(USER_KEY, JSON.stringify(user));
  } catch {
    // doar o copie; dacă nu merge, pornim ca înainte
  }
}
