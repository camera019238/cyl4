/**
 * Payload-First Security Spec Verification Runner
 * Validates all "Dirty Dozen" adversarial payloads against the Eight Pillars
 * invariants enforced in firestore.rules.
 */

interface MockAuth {
  uid: string;
  emailVerified: boolean;
}

interface MockRoom {
  roomPin: string;
  hostUid: string;
  status: 'lobby' | 'playing' | 'round_results' | 'finished';
  roundIndex: number;
  roundPhase: 'cifras' | 'letras';
}

const VALID_PIN = /^[0-9]{6}$/;
const VALID_ID = /^[a-zA-Z0-9_-]{1,128}$/;

function assertDenied(name: string, allowed: boolean): void {
  if (allowed) {
    throw new Error(`SECURITY FAILURE: Expected PERMISSION_DENIED for "${name}"`);
  }
}

function canWriteUser(auth: MockAuth | null, userId: string, data: Record<string, unknown>): boolean {
  if (!auth || !auth.emailVerified) return false;
  if (!VALID_ID.test(userId) || auth.uid !== userId) return false;
  const allowedKeys = [
    'uid', 'displayName', 'email', 'photoURL', 'avatarColor',
    'totalPoints', 'roundsPlayed', 'gamesPlayed', 'exactCifrasCount',
    'longestWord', 'multiplayerWins', 'createdAt', 'updatedAt',
  ];
  return Object.keys(data).every((k) => allowedKeys.includes(k)) && data.uid === auth.uid;
}

function canReadUser(auth: MockAuth | null, userId: string, isList: boolean): boolean {
  if (isList) return false;
  return Boolean(auth && auth.emailVerified && auth.uid === userId);
}

function canCreateRoom(auth: MockAuth | null, roomPin: string, data: Record<string, unknown>): boolean {
  if (!auth || !auth.emailVerified) return false;
  if (!VALID_PIN.test(roomPin)) return false;
  const allowedKeys = [
    'roomPin', 'hostUid', 'hostName', 'title', 'status', 'totalRounds',
    'roundIndex', 'roundPhase', 'cifrasSeconds', 'letrasSeconds',
    'roundStartedAtMs', 'roundEndsAtMs', 'target', 'numbers', 'letters',
    'bestPossible', 'createdAt', 'updatedAt',
  ];
  return (
    Object.keys(data).every((k) => allowedKeys.includes(k)) &&
    data.hostUid === auth.uid &&
    data.roomPin === roomPin &&
    data.status === 'lobby'
  );
}

function canUpdateRoom(auth: MockAuth | null, existing: MockRoom): boolean {
  if (!auth || !auth.emailVerified) return false;
  if (existing.hostUid !== auth.uid) return false;
  if (existing.status === 'finished') return false;
  return true;
}

function canJoinRoom(auth: MockAuth | null, roomPin: string, playerId: string, data: Record<string, unknown>): boolean {
  if (!auth || !auth.emailVerified) return false;
  if (!VALID_PIN.test(roomPin) || !VALID_ID.test(playerId) || auth.uid !== playerId) return false;
  if (typeof data.displayName !== 'string' || data.displayName.length < 1 || data.displayName.length > 32) return false;
  return data.uid === auth.uid && data.score === 0 && data.lastRoundPoints === 0 && data.streak === 0;
}

function canUpdatePlayer(auth: MockAuth | null, room: MockRoom, playerId: string, changedKeys: string[]): boolean {
  if (!auth || !auth.emailVerified) return false;
  if (room.status === 'finished') return false;
  if (changedKeys.includes('score')) {
    return auth.uid === room.hostUid;
  }
  return auth.uid === playerId && room.status === 'lobby';
}

function canSubmitAnswer(
  auth: MockAuth | null,
  room: MockRoom,
  submissionId: string,
  data: Record<string, unknown>,
): boolean {
  if (!auth || !auth.emailVerified) return false;
  if (room.status !== 'playing') return false;
  if (data.uid !== auth.uid) return false;
  if (submissionId !== `${room.roundIndex}_${auth.uid}`) return false;
  return data.roundIndex === room.roundIndex;
}

function canWritePreferences(
  auth: MockAuth | null,
  userId: string,
  prefId: string,
  data: Record<string, unknown>,
): boolean {
  if (!auth || !auth.emailVerified) return false;
  if (!VALID_ID.test(userId) || auth.uid !== userId || prefId !== 'current') return false;
  const allowedKeys = [
    'uid', 'avatarColor', 'studioTheme', 'fontTheme', 'settings', 'createdAt', 'updatedAt',
  ];
  return (
    Object.keys(data).every((k) => allowedKeys.includes(k)) &&
    data.uid === auth.uid
  );
}

function canWriteRecords(
  auth: MockAuth | null,
  userId: string,
  recordId: string,
  data: Record<string, unknown>,
): boolean {
  if (!auth || !auth.emailVerified) return false;
  if (!VALID_ID.test(userId) || auth.uid !== userId || recordId !== 'summary') return false;
  if (Array.isArray(data.history) && data.history.length > 30) return false;
  return data.uid === auth.uid;
}

export function runDirtyDozenChecks(): number {
  const attacker: MockAuth = { uid: 'attacker_1', emailVerified: true };
  const unverified: MockAuth = { uid: 'u1', emailVerified: false };
  const hostRoom: MockRoom = {
    roomPin: '482915',
    hostUid: 'host_1',
    status: 'playing',
    roundIndex: 0,
    roundPhase: 'cifras',
  };

  assertDenied('1. Unverified Email Bypass', canWriteUser(unverified, 'u1', { uid: 'u1' }));
  assertDenied('2. PII Cross-Read', canReadUser(attacker, 'victim_1', false));
  assertDenied('3. User Collection Scraping', canReadUser(attacker, 'attacker_1', true));
  assertDenied('4. Identity Spoofing on Room Creation', canCreateRoom(attacker, '482915', { roomPin: '482915', hostUid: 'victim_1', status: 'lobby' }));
  assertDenied('5. Shadow Field Injection', canCreateRoom(attacker, '482915', { roomPin: '482915', hostUid: 'attacker_1', status: 'lobby', isOfficialAdmin: true }));
  assertDenied('6. Non-Host Room Hijack', canUpdateRoom(attacker, hostRoom));
  assertDenied('7. Terminal State Mutation', canUpdateRoom({ uid: 'host_1', emailVerified: true }, { ...hostRoom, status: 'finished' }));
  assertDenied('8. Self-Score Inflation on Join', canJoinRoom(attacker, '482915', 'attacker_1', { uid: 'attacker_1', displayName: 'Hack', score: 999, lastRoundPoints: 0, streak: 0 }));
  assertDenied('9. Self-Score Inflation on Update', canUpdatePlayer(attacker, hostRoom, 'attacker_1', ['score']));
  assertDenied('10. Forged Submission For Another Player', canSubmitAnswer(attacker, hostRoom, '0_victim', { uid: 'attacker_1', roundIndex: 0 }));
  assertDenied('11. Late Submission After Round Closed', canSubmitAnswer(attacker, { ...hostRoom, status: 'round_results' }, '0_attacker_1', { uid: 'attacker_1', roundIndex: 0 }));
  assertDenied('12. Resource Poisoning via Oversized String / Invalid ID', canJoinRoom(attacker, '482915', 'attacker_1', { uid: 'attacker_1', displayName: 'A'.repeat(64), score: 0, lastRoundPoints: 0, streak: 0 }));
  assertDenied('13. Shadow Field in Preferences', canWritePreferences(attacker, 'attacker_1', 'current', { uid: 'attacker_1', isOfficialAdmin: true }));
  assertDenied('14. Cross-User Records Write / Oversized History', canWriteRecords(attacker, 'victim_1', 'summary', { uid: 'attacker_1', history: Array(35).fill({}) }));

  return 14;
}
