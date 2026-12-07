import { get, set, del } from 'idb-keyval';
import type { UserHandwritingProfile } from '@/types';

const PROFILE_STORAGE_KEY = 'scriptclone_active_profile_v1';
const DRAFT_TEXT_STORAGE_KEY = 'scriptclone_draft_text_v1';
const RENDER_CONFIG_STORAGE_KEY = 'scriptclone_render_config_v1';

export async function saveProfileToDB(profile: UserHandwritingProfile): Promise<void> {
  await set(PROFILE_STORAGE_KEY, profile);
}

export async function loadProfileFromDB(): Promise<UserHandwritingProfile | null> {
  try {
    const profile = await get<UserHandwritingProfile>(PROFILE_STORAGE_KEY);
    if (!profile || !profile.glyphs) return null;
    return profile;
  } catch (err) {
    console.error('Failed to load handwriting profile from IndexedDB:', err);
    return null;
  }
}

export async function deleteProfileFromDB(): Promise<void> {
  await del(PROFILE_STORAGE_KEY);
}

export async function saveDraftTextToDB(text: string): Promise<void> {
  try {
    await set(DRAFT_TEXT_STORAGE_KEY, text);
  } catch (err) {
    console.error('Failed to save draft text:', err);
  }
}

export async function loadDraftTextFromDB(): Promise<string | null> {
  try {
    const text = await get<string>(DRAFT_TEXT_STORAGE_KEY);
    return typeof text === 'string' ? text : null;
  } catch {
    return null;
  }
}

export async function saveRenderConfigToDB<T>(config: T): Promise<void> {
  try {
    await set(RENDER_CONFIG_STORAGE_KEY, config);
  } catch (err) {
    console.error('Failed to save render config:', err);
  }
}

export async function loadRenderConfigFromDB<T>(): Promise<T | null> {
  try {
    const cfg = await get<T>(RENDER_CONFIG_STORAGE_KEY);
    return cfg ?? null;
  } catch {
    return null;
  }
}

export function exportProfileAsJson(profile: UserHandwritingProfile): void {
  const json = JSON.stringify(profile, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName = profile.name.replace(/[^a-z0-9_-]/gi, '_').toLowerCase() || 'handwriting';
  a.href = url;
  a.download = `${safeName}_scriptclone_profile.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function parseImportedProfileJson(file: File): Promise<UserHandwritingProfile> {
  const text = await file.text();
  const parsed = JSON.parse(text) as Partial<UserHandwritingProfile>;
  if (
    !parsed ||
    typeof parsed.id !== 'string' ||
    typeof parsed.name !== 'string' ||
    typeof parsed.glyphs !== 'object' ||
    parsed.glyphs === null
  ) {
    throw new Error('Invalid ScriptClone profile JSON file.');
  }
  return {
    id: parsed.id,
    name: parsed.name,
    createdAt: typeof parsed.createdAt === 'number' ? parsed.createdAt : Date.now(),
    baselineOffset: typeof parsed.baselineOffset === 'number' ? parsed.baselineOffset : 0,
    letterSpacing: typeof parsed.letterSpacing === 'number' ? parsed.letterSpacing : 4,
    wordSpacing: typeof parsed.wordSpacing === 'number' ? parsed.wordSpacing : 28,
    glyphs: parsed.glyphs,
    isSampleProfile: Boolean(parsed.isSampleProfile),
  };
}
