const SESSION_UNLOCK_KEY = "drama_battle_session_ok_v2";
const PASS_SALT = "drama-battle-salt::v4";
const UNIFIED_PASS_HASH = "1eihtlr0mv7";

/**
 * Pure synchronous salted hash so HTTP (LAN / 127.0.0.1) and HTTPS behave identically
 * without relying on crypto.subtle availability.
 */
export function hashBattlePass(raw) {
  const input = `${PASS_SALT}::${String(raw || "")}`;
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

export function verifyBattlePass(input) {
  const raw = String(input || "").trim();
  if (!raw) return false;
  return hashBattlePass(raw) === UNIFIED_PASS_HASH;
}

export function markBattleUnlocked() {
  try {
    sessionStorage.setItem(SESSION_UNLOCK_KEY, "1");
  } catch (_e) {}
}

export function isBattleUnlocked() {
  try {
    return sessionStorage.getItem(SESSION_UNLOCK_KEY) === "1";
  } catch (_e) {
    return false;
  }
}

export function clearBattleUnlock() {
  try {
    sessionStorage.removeItem(SESSION_UNLOCK_KEY);
  } catch (_e) {}
}
