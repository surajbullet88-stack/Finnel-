// @ts-nocheck
import fs from './shims/fs';
import path from 'pathe';
import bcrypt from 'bcryptjs';
bcrypt.setRandomFallback((n: number) => {
  try { return Array.from(globalThis.crypto.getRandomValues(new Uint8Array(n))); }
  catch { return Array.from({ length: n }, () => Math.floor(Math.random() * 256)); }
});
import { v4 as uuidv4 } from 'uuid';
import { User, MediaFile, ApiKey, Like, Save, Comment, Share, Follow, ChatMessage, Notification, SearchHistoryItem, ReportItem, SupportTicket, PayoutTransaction, TransactionHistoryEntry, MonetizationData, VideoFeedItem, AdMobConfig } from '@/legacy-app/types';
import { buildQualityOptions } from './services/videoQuality';

const DATA_DIR = path.resolve('/', 'data');
const UPLOADS_DIR = path.resolve('/', 'uploads');
const DB_FILE = path.join(DATA_DIR, 'mastibash_db.json');

// Ensure directories exist
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

interface DatabaseSchema {
  users: User[];
  media_files: MediaFile[];
  api_keys: ApiKey[];
  likes: Like[];
  saves: Save[];
  comments: Comment[];
  shares: Share[];
  follows: Follow[];
  chats: ChatMessage[];
  notifications: Notification[];
  search_history: SearchHistoryItem[];
  reports: ReportItem[];
  support_tickets: SupportTicket[];
  payouts: PayoutTransaction[];
  transaction_history: TransactionHistoryEntry[];
  admob_config?: AdMobConfig;
}

class Database {
  private data: DatabaseSchema = {
    users: [],
    media_files: [],
    api_keys: [],
    likes: [],
    saves: [],
    comments: [],
    shares: [],
    follows: [],
    chats: [],
    notifications: [],
    search_history: [],
    reports: [],
    support_tickets: [],
    payouts: [],
    transaction_history: [],
    admob_config: {
      appId: 'ca-app-pub-3940256099942544~3347511713',
      bannerAdUnitId: 'ca-app-pub-3940256099942544/6300978111',
      interstitialAdUnitId: 'ca-app-pub-3940256099942544/1033173712',
      rewardedAdUnitId: 'ca-app-pub-3940256099942544/5224354917',
      nativeAdUnitId: 'ca-app-pub-3940256099942544/2247696110',
      appOpenAdUnitId: 'ca-app-pub-3940256099942544/9257395921',
      customAdUnits: [],
      isAdMobEnabled: true,
      isMonetizationEnabled: true,
      testMode: true,
      adFrequency: 4,
      reelsAdFrequency: 4,
      isVideoCallingEnabled: true,
      isAudioCallingEnabled: true,
      isVirtualGiftingEnabled: false,
      isBadgesEnabled: false,
      isSubscriptionsEnabled: false,
      isStarsEnabled: false,
      isPremiumGoldEnabled: false,
      isVerificationEnabled: true,
      isLiveStreamingEnabled: false,
      isReferralEnabled: false,
      isCoinStoreEnabled: false,
      isMaintenanceMode: false,
      minWithdrawalAmount: 500,
      earningRatePer1000Views: 10,
      announcementText: 'Welcome to Masti Video App! Earn coins by watching and creating reels.',
      isUploadAllowed: true,
      appVersion: '1.0.0',
      forceUpdate: false,
      updateUrl: 'https://play.google.com/store',
      theme: {
        primaryColor: '#6366f1', // Indigo
        secondaryColor: '#db2777', // Pink
        fontFamily: 'modern',
        borderRadius: 16,
        layoutType: 'reels',
        iconStyle: 'outline',
        isDarkMode: true,
        cameraEngine: 'expo'
      },
      updatedAt: new Date().toISOString()
    }
  };
  private liveViewers: Map<string, number> = new Map();
  private callSignals: Array<{ id: string; senderId: string; receiverId: string; type: string; payload: any; createdAt: string }> = [];
  private activeCallsList: Array<{ callId: string; callerId: string; receiverId: string; status: 'ringing' | 'connected' | 'ended'; callType: 'audio' | 'video'; createdAt: string }> = [];
  private isLoaded = false;

  constructor() {
    this.init();
  }

  private init() {
    const backupFile = `${DB_FILE}.backup`;
    let loaded = false;

    if (fs.existsSync(DB_FILE)) {
      try {
        const raw = fs.readFileSync(DB_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        this.data = {
          users: Array.isArray(parsed.users) ? parsed.users : [],
          media_files: Array.isArray(parsed.media_files) ? parsed.media_files : [],
          api_keys: Array.isArray(parsed.api_keys) ? parsed.api_keys : [],
          likes: Array.isArray(parsed.likes) ? parsed.likes : [],
          saves: Array.isArray(parsed.saves) ? parsed.saves : [],
          comments: Array.isArray(parsed.comments) ? parsed.comments : [],
          shares: Array.isArray(parsed.shares) ? parsed.shares : [],
          follows: Array.isArray(parsed.follows) ? parsed.follows : [],
          chats: Array.isArray(parsed.chats) ? parsed.chats : [],
          notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
          search_history: Array.isArray(parsed.search_history) ? parsed.search_history : [],
          reports: Array.isArray(parsed.reports) ? parsed.reports : [],
          support_tickets: Array.isArray(parsed.support_tickets) ? parsed.support_tickets : [],
          payouts: Array.isArray(parsed.payouts) ? parsed.payouts : [],
          transaction_history: Array.isArray(parsed.transaction_history) ? parsed.transaction_history : [],
          admob_config: parsed.admob_config ? { ...this.data.admob_config, ...parsed.admob_config } : this.data.admob_config
        };
        this.ensureOwnerUserExists();
        this.isLoaded = true;
        loaded = true;
        console.log(`[Database] Loaded permanent data: ${this.data.users.length} users, ${this.data.media_files.length} media files, ${this.data.chats.length} chats.`);
      } catch (err) {
        console.error('[Database] Error reading main database file:', err);
      }
    }

    // If main file failed to parse or was missing, attempt recovery from backup
    if (!loaded && fs.existsSync(backupFile)) {
      try {
        const rawBackup = fs.readFileSync(backupFile, 'utf-8');
        const parsed = JSON.parse(rawBackup);
        this.data = {
          users: Array.isArray(parsed.users) ? parsed.users : [],
          media_files: Array.isArray(parsed.media_files) ? parsed.media_files : [],
          api_keys: Array.isArray(parsed.api_keys) ? parsed.api_keys : [],
          likes: Array.isArray(parsed.likes) ? parsed.likes : [],
          saves: Array.isArray(parsed.saves) ? parsed.saves : [],
          comments: Array.isArray(parsed.comments) ? parsed.comments : [],
          shares: Array.isArray(parsed.shares) ? parsed.shares : [],
          follows: Array.isArray(parsed.follows) ? parsed.follows : [],
          chats: Array.isArray(parsed.chats) ? parsed.chats : [],
          notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
          search_history: Array.isArray(parsed.search_history) ? parsed.search_history : [],
          reports: Array.isArray(parsed.reports) ? parsed.reports : [],
          support_tickets: Array.isArray(parsed.support_tickets) ? parsed.support_tickets : [],
          payouts: Array.isArray(parsed.payouts) ? parsed.payouts : [],
          transaction_history: Array.isArray(parsed.transaction_history) ? parsed.transaction_history : [],
          admob_config: parsed.admob_config ? { ...this.data.admob_config, ...parsed.admob_config } : this.data.admob_config
        };
        this.ensureOwnerUserExists();
        this.isLoaded = true;
        loaded = true;
        console.log(`[Database] Recovered data from backup: ${this.data.users.length} users, ${this.data.media_files.length} media.`);
        this.persist();
      } catch (err2) {
        console.error('[Database] Error reading backup file:', err2);
      }
    }

    if (!loaded) {
      console.log('[Database] Initializing new database seed...');
      this.seedInitialData();
    }
  }

  private ensureOwnerUserExists() {
    this.purgeAllFakeUsersAndMedia();
    let changed = false;
    if (!Array.isArray(this.data.payouts)) {
      this.data.payouts = [];
      changed = true;
    }
    if (!Array.isArray(this.data.transaction_history)) {
      this.data.transaction_history = [];
      changed = true;
    }
    for (const p of this.data.payouts) {
      if (p.status === 'completed' && !this.data.transaction_history.some(t => t.payoutId === p.id)) {
        this.appendPermanentTransactionHistory(p, false);
        changed = true;
      }
    }
    const owner = this.data.users.find(
      u => u.id === 'usr_rajkali_owner' || (u.email && u.email.toLowerCase() === 'rajkalikumar8789@gmail.com')
    );
    const configuredMasterKey = 'mb_live_rajkali_8789_7b31a6fe89d24643';
    if (owner && !this.data.api_keys.some(k => k.key === configuredMasterKey)) {
      this.data.api_keys.push({
        id: 'key_rajkali_master',
        userId: owner.id,
        keyName: 'Masti Video Connected Master Key',
        key: configuredMasterKey,
        createdAt: owner.createdAt || new Date().toISOString()
      });
      changed = true;
    }
    if (changed) {
      this.persist();
    }
  }

  private seedInitialData() {
    const salt = bcrypt.genSaltSync(10);
    const initialAdminPwd = process.env['ADMIN_PASSWORD'];
    const primaryPasswordHash = initialAdminPwd ? bcrypt.hashSync(initialAdminPwd, salt) : '';

    const ownerEmail = 'rajkalikumar8789@gmail.com';
    const ownerId = 'usr_rajkali_owner';
    const ownerApiKey = 'mb_live_rajkali_8789_7b31a6fe89d24643';

    const ownerUser: User = {
      id: ownerId,
      name: 'Raj Kali Kumar',
      email: ownerEmail,
      passwordHash: primaryPasswordHash,
      role: 'admin',
      isVerified: true,
      apiKey: ownerApiKey,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    this.data.users = [ownerUser];

    this.data.api_keys = [
      {
        id: 'key_' + uuidv4().slice(0, 8),
        userId: ownerId,
        keyName: 'Masti Video Primary Production Key',
        key: ownerApiKey,
        createdAt: new Date().toISOString(),
        lastUsedAt: new Date().toISOString()
      }
    ];

    // Clean initial media files: only real user media
    this.data.media_files = [];
    this.data.chats = [];
    this.data.comments = [];
    this.data.likes = [];
    this.data.saves = [];
    this.data.follows = [];

    this.persist();
    this.isLoaded = true;
  }

  purgeAllFakeUsersAndMedia(): { removedUsers: number; remainingUsers: number; removedMedia: number } {
    const fakeEmails = new Set([
      'admin@mastibash.io',
      'creator@mastibash.io',
      'djrohit@mastibash.io',
      'pawan@mastibash.io',
      'comedy@mastibash.io',
      'tech@mastibash.io',
      'rohit@mastiapp.io',
      'priya@mastiapp.io',
      'deepak@mastiapp.io',
      'amit@mastiapp.io'
    ]);
    const fakeIds = [
      'usr_admin',
      'usr_creator',
      'usr_masti_cinema',
      'usr_dj_rohit',
      'usr_pawan_music',
      'usr_desi_comedy',
      'usr_tech_masti',
      'usr_rohit_masti',
      'usr_priya_dance',
      'usr_deepak_vlogs',
      'usr_amit_comedy',
      'usr_sample_rahul'
    ];

    const initialUserCount = this.data.users.length;
    const initialMediaCount = this.data.media_files.length;
    const removedFakeUserIds = new Set<string>();
    let changed = false;

    // Filter out ONLY the explicitly seeded fake demo users (preserve all real Masti Video App users)
    this.data.users = this.data.users.filter(u => {
      const emailLower = (u.email || '').toLowerCase();
      const isFakeId = fakeIds.some(id => u.id === id);
      const isFakeEmail = fakeEmails.has(emailLower);
      if (isFakeId || isFakeEmail) {
        if (u.id) removedFakeUserIds.add(u.id);
        return false;
      }
      return true;
    });
    if (this.data.users.length !== initialUserCount) changed = true;

    // Ensure primary owner exists
    const ownerExists = this.data.users.find(u => u.email.toLowerCase() === 'rajkalikumar8789@gmail.com');
    const configuredMasterKey = 'mb_live_rajkali_8789_7b31a6fe89d24643';
    if (!ownerExists) {
      const salt = bcrypt.genSaltSync(10);
      const initialAdminPwd = process.env['ADMIN_PASSWORD'];
      const primaryPasswordHash = initialAdminPwd ? bcrypt.hashSync(initialAdminPwd, salt) : '';
      const ownerId = 'usr_rajkali_owner';

      this.data.users.unshift({
        id: ownerId,
        name: 'Raj Kali Kumar',
        email: 'rajkalikumar8789@gmail.com',
        passwordHash: primaryPasswordHash,
        role: 'admin',
        isVerified: true,
        apiKey: configuredMasterKey,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });

      if (!this.data.api_keys.some(k => k.key === configuredMasterKey)) {
        this.data.api_keys.push({
          id: 'key_rajkali_master',
          userId: ownerId,
          keyName: 'Masti Video Connected Master Key',
          key: configuredMasterKey,
          createdAt: new Date().toISOString(),
          lastUsedAt: new Date().toISOString()
        });
      }
      changed = true;
    }

    const removedFakeMediaIds = new Set<string>();

    // Filter out ONLY seeded sample media or media belonging to removed fake users
    this.data.media_files = this.data.media_files.filter(m => {
      const isSampleFile = Boolean(m.storedName && m.storedName.startsWith('sample_')) ||
        Boolean(m.originalName && (
          m.originalName.includes('sample_') ||
          m.originalName.includes('masti_cinema_intro_4k') ||
          m.originalName.includes('nature_wildlife_teaser') ||
          m.originalName.includes('cyberpunk_neon_banner') ||
          m.originalName.includes('mountain_sunset_backdrop') ||
          m.originalName.includes('mobile_app_hero_poster')
        ));
      const isRemovedFakeOwner = Boolean(m.userId && removedFakeUserIds.has(m.userId));
      if (isSampleFile || isRemovedFakeOwner) {
        if (m.id) removedFakeMediaIds.add(m.id);
        return false;
      }
      return true;
    });
    if (this.data.media_files.length !== initialMediaCount) changed = true;

    const validMediaIds = new Set(this.data.media_files.map(m => m.id));

    const prevPayoutsLen = (this.data.payouts || []).length;
    const prevKeysLen = this.data.api_keys.length;
    const prevChatsLen = this.data.chats.length;
    const prevLikesLen = this.data.likes.length;
    const prevCommentsLen = (this.data.comments || []).length;
    const prevSharesLen = (this.data.shares || []).length;
    const prevSavesLen = (this.data.saves || []).length;
    const prevFollowsLen = this.data.follows.length;

    // Clean ONLY seeded sample artifacts or items explicitly linked to removed fake demo accounts/media
    this.data.payouts = (this.data.payouts || []).filter(p =>
      !removedFakeUserIds.has(p.userId) &&
      !String(p.id || '').startsWith('pay_sample') &&
      !String(p.userId || '').startsWith('usr_sample') &&
      !String(p.transactionRef || '').startsWith('MB_UPI_SAMPLE') &&
      String(p.upiId || '').toLowerCase() !== 'rahulmasti@oksbi'
    );
    this.data.api_keys = this.data.api_keys.filter(k => !removedFakeUserIds.has(k.userId));
    this.data.chats = this.data.chats.filter(c => !removedFakeUserIds.has(c.senderId) && (!c.receiverId || !removedFakeUserIds.has(c.receiverId)));
    this.data.likes = this.data.likes.filter(l => !removedFakeUserIds.has(l.userId) && (validMediaIds.has(l.mediaId) && !removedFakeMediaIds.has(l.mediaId)));
    this.data.comments = (this.data.comments || []).filter(c => !removedFakeUserIds.has(c.userId) && validMediaIds.has(c.mediaId));
    this.data.shares = (this.data.shares || []).filter(s => !removedFakeUserIds.has(s.userId) && validMediaIds.has(s.mediaId));
    this.data.saves = (this.data.saves || []).filter(s => !removedFakeUserIds.has(s.userId) && validMediaIds.has(s.mediaId));
    this.data.follows = this.data.follows.filter(f => !removedFakeUserIds.has(f.followerId) && !removedFakeUserIds.has(f.followingId));

    if (
      this.data.payouts.length !== prevPayoutsLen ||
      this.data.api_keys.length !== prevKeysLen ||
      this.data.chats.length !== prevChatsLen ||
      this.data.likes.length !== prevLikesLen ||
      this.data.comments.length !== prevCommentsLen ||
      this.data.shares.length !== prevSharesLen ||
      this.data.saves.length !== prevSavesLen ||
      this.data.follows.length !== prevFollowsLen
    ) {
      changed = true;
    }

    const removedUsers = initialUserCount - this.data.users.length;
    const removedMedia = initialMediaCount - this.data.media_files.length;

    if (changed) {
      this.persist();
    }

    return {
      removedUsers,
      remainingUsers: this.data.users.length,
      removedMedia
    };
  }

  __dirty = false;
  __hydrate(parsed: any) {
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.users)) { this.__dirty = true; return; }
    const prev: any = this.data;
    const next: any = {};
    for (const k of Object.keys(prev)) {
      if (k === 'admob_config') next[k] = parsed[k] ? { ...prev[k], ...parsed[k] } : prev[k];
      else next[k] = Array.isArray(parsed[k]) ? parsed[k] : [];
    }
    this.data = next;
    this.ensureOwnerUserExists();
  }
  __snapshot() { return this.data; }

  private persist() {
    this.__dirty = true;
    return;
    try {
      const dataStr = JSON.stringify(this.data, null, 2);
      const tmpFile = `${DB_FILE}.tmp.${Date.now()}`;
      const backupFile = `${DB_FILE}.backup`;

      // 1. Write to temporary file first
      fs.writeFileSync(tmpFile, dataStr, 'utf-8');

      // 2. Keep a secondary backup copy of last valid DB state
      if (fs.existsSync(DB_FILE)) {
        try {
          fs.copyFileSync(DB_FILE, backupFile);
        } catch {
          // ignore backup copy notice
        }
      }

      // 3. Atomically replace main database file
      fs.renameSync(tmpFile, DB_FILE);
    } catch (err) {
      console.error('[Database] Failed to atomically write database to disk:', err);
      try {
        fs.writeFileSync(DB_FILE, JSON.stringify(this.data, null, 2), 'utf-8');
      } catch (e2) {
        console.error('[Database] Direct fallback write failed:', e2);
      }
    }
  }

  // User Operations
  getUsers(): User[] {
    return this.data.users;
  }

  findUserByEmail(email: string): User | undefined {
    const clean = String(email || '').trim().toLowerCase();
    if (!clean) return undefined;
    return this.data.users.find(u => u.email && u.email.toLowerCase() === clean);
  }

  findUserById(id: string): User | undefined {
    return this.data.users.find(u => u.id === id);
  }

  findUserByFirebaseUid(firebaseUid: string): User | undefined {
    if (!firebaseUid) return undefined;
    return this.data.users.find(u => u.firebaseUid === firebaseUid);
  }

  findUserByIdentifier(identifier?: string): User | undefined {
    if (!identifier) return undefined;
    const clean = String(identifier).trim().toLowerCase();
    if (!clean || clean === 'usr_anonymous' || clean === 'anonymous') return undefined;
    return this.data.users.find(u =>
      u.id.toLowerCase() === clean ||
      (u.email && u.email.toLowerCase() === clean) ||
      (u.firebaseUid && u.firebaseUid.toLowerCase() === clean) ||
      (u.username && u.username.toLowerCase() === clean) ||
      (Array.isArray((u as any).previousIds) && (u as any).previousIds.some((pid: string) => String(pid).toLowerCase() === clean))
    );
  }

  resolveCanonicalUserId(rawIdentifier?: string): string {
    if (!rawIdentifier) return 'usr_anonymous';
    const trimmed = String(rawIdentifier).trim();
    if (!trimmed || trimmed === 'usr_anonymous') return 'usr_anonymous';
    const existing = this.findUserByIdentifier(trimmed);
    if (existing) return existing.id;
    if (trimmed.includes('@')) {
      return this.findOrCreateUserByEmail(trimmed.toLowerCase()).id;
    }
    return trimmed;
  }

  private getUserAliasIds(user?: User, fallbackIdentifier?: string): Set<string> {
    const aliases = new Set<string>();
    const add = (val?: string) => {
      const clean = String(val || '').trim().toLowerCase();
      if (clean && clean !== 'usr_anonymous' && clean !== 'anonymous') {
        aliases.add(clean);
      }
    };
    add(fallbackIdentifier);
    if (user) {
      add(user.id);
      add(user.firebaseUid);
      add(user.email);
      if (Array.isArray((user as any).previousIds)) {
        for (const pid of (user as any).previousIds) {
          add(pid);
        }
      }
    }
    return aliases;
  }

  ensureAppUser(params: { userId?: string; firebaseUid?: string; userName?: string; userAvatar?: string; email?: string; bio?: string; socialLinks?: any }): User | undefined {
    const rawId = params.userId ? String(params.userId).trim() : '';
    const rawFbUid = params.firebaseUid ? String(params.firebaseUid).trim() : '';
    const rawEmail = params.email && params.email.includes('@') ? params.email.trim().toLowerCase() : '';
    const existingById = rawId ? this.findUserByIdentifier(rawId) : undefined;
    const existingByFb = rawFbUid ? (this.findUserByFirebaseUid(rawFbUid) || this.findUserByIdentifier(rawFbUid)) : undefined;
    const existingByEmail = rawEmail ? this.findUserByEmail(rawEmail) : undefined;
    const existing = existingByEmail || existingById || existingByFb;

    const genericNames = new Set(['masti user', 'masti creator', 'masti app creator', 'creator', 'user', 'someone', 'a fan']);
    const incomingName = params.userName ? String(params.userName).trim() : '';
    const hasSpecificName = Boolean(incomingName && !genericNames.has(incomingName.toLowerCase()));

    if (existing) {
      let updated = false;
      const aliasIdsToLink = [rawId, rawFbUid].filter(
        v => v && v !== 'usr_anonymous' && v !== 'anonymous' && !v.includes('@') && v.toLowerCase() !== existing.id.toLowerCase()
      );
      for (const aliasId of aliasIdsToLink) {
        if (!existing.firebaseUid) {
          existing.firebaseUid = aliasId;
          updated = true;
        }
        const prev = Array.isArray((existing as any).previousIds) ? (existing as any).previousIds : [];
        if (!prev.some((p: string) => String(p).toLowerCase() === aliasId.toLowerCase())) {
          (existing as any).previousIds = [...prev, aliasId];
          updated = true;
        }
      }
      if (hasSpecificName && (!existing.name || genericNames.has(existing.name.toLowerCase()))) {
        existing.name = incomingName;
        updated = true;
      }
      if (params.userAvatar && !existing.avatarUrl) {
        existing.avatarUrl = String(params.userAvatar).trim();
        updated = true;
      }
      if (rawEmail && existing.email && (existing.email.endsWith('@mastiapp.io') || existing.email.endsWith('@users.mastibase.app') || existing.email.endsWith('@firebase.mastibash.io'))) {
        existing.email = rawEmail;
        updated = true;
      }
      if (updated) {
        existing.updatedAt = new Date().toISOString();
        this.persist();
      }
      return existing;
    }

    if ((!rawId || rawId === 'usr_anonymous' || rawId === 'anonymous') && !rawFbUid && !rawEmail) {
      return undefined;
    }

    const effectiveId = (rawId && rawId !== 'usr_anonymous' && rawId !== 'anonymous' && !rawId.includes('@'))
      ? rawId
      : (rawFbUid || `usr_${uuidv4().slice(0, 8)}`);
    const fallbackEmail = rawEmail || `${effectiveId}@users.mastibase.app`;
    const randomApiKey = 'mb_live_' + uuidv4().replace(/-/g, '').slice(0, 24);
    const newUser: User = {
      id: effectiveId,
      firebaseUid: rawFbUid || (!effectiveId.startsWith('usr_') ? effectiveId : undefined),
      name: hasSpecificName ? incomingName : (rawEmail ? rawEmail.split('@')[0] : `Creator ${effectiveId.slice(-5)}`),
      username: rawEmail ? rawEmail.split('@')[0].replace(/[^a-zA-Z0-9_]/g, '').toLowerCase() : effectiveId.replace(/[^a-zA-Z0-9_]/g, '').toLowerCase(),
      email: fallbackEmail,
      avatarUrl: params.userAvatar ? String(params.userAvatar).trim() : '',
      bio: params.bio ? String(params.bio).trim() : '',
      socialLinks: params.socialLinks && typeof params.socialLinks === 'object' ? params.socialLinks : {},
      followersCount: 0,
      followingCount: 0,
      role: 'user',
      isVerified: false,
      monetizationStatus: 'disabled',
      passwordHash: 'app_synced',
      apiKey: randomApiKey,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    this.data.users.push(newUser);
    this.data.api_keys.push({
      id: 'key_' + uuidv4().slice(0, 8),
      userId: effectiveId,
      keyName: `App User Key (${fallbackEmail})`,
      key: randomApiKey,
      createdAt: new Date().toISOString()
    });
    this.persist();
    return newUser;
  }

  resolveOrSyncActor(params: {
    userId?: string;
    firebaseUid?: string;
    email?: string;
    userName?: string;
    userAvatar?: string;
  }): User | undefined {
    const cleanEmail = params.email && params.email.includes('@') ? params.email.trim().toLowerCase() : '';
    const rawId = params.userId && params.userId !== 'usr_anonymous' && params.userId !== 'anonymous'
      ? String(params.userId).trim()
      : '';
    const rawFbUid = params.firebaseUid && params.firebaseUid !== 'usr_anonymous'
      ? String(params.firebaseUid).trim()
      : '';

    const emailUser = cleanEmail ? this.findUserByEmail(cleanEmail) : undefined;
    const idUser = (rawId ? this.findUserByIdentifier(rawId) : undefined) || (rawFbUid ? this.findUserByIdentifier(rawFbUid) : undefined);

    if (emailUser && idUser && emailUser.id !== idUser.id) {
      // Unify split alias user into the primary email user so all counts stay in one owner account
      const aliasSet = this.getUserAliasIds(idUser, idUser.id);
      const prev = Array.isArray((emailUser as any).previousIds) ? (emailUser as any).previousIds : [];
      (emailUser as any).previousIds = Array.from(new Set([...prev, idUser.id, ...(idUser.firebaseUid ? [idUser.firebaseUid] : [])]));
      if (!emailUser.firebaseUid && idUser.firebaseUid) emailUser.firebaseUid = idUser.firebaseUid;
      if (!emailUser.avatarUrl && (idUser as any).avatarUrl) emailUser.avatarUrl = (idUser as any).avatarUrl;
      if (!(emailUser as any).bio && (idUser as any).bio) (emailUser as any).bio = (idUser as any).bio;

      for (const m of this.data.media_files) {
        if (aliasSet.has(String(m.userId || '').toLowerCase())) {
          m.userId = emailUser.id;
          m.userEmail = emailUser.email;
          m.userName = emailUser.name;
          m.userAvatar = (emailUser as any).avatarUrl || m.userAvatar;
        }
      }
      for (const l of this.data.likes) {
        if (aliasSet.has(String(l.userId || '').toLowerCase())) l.userId = emailUser.id;
      }
      for (const s of this.data.saves) {
        if (aliasSet.has(String(s.userId || '').toLowerCase())) s.userId = emailUser.id;
      }
      for (const c of this.data.comments) {
        if (aliasSet.has(String(c.userId || '').toLowerCase())) c.userId = emailUser.id;
      }
      for (const f of this.data.follows) {
        if (aliasSet.has(String(f.followerId || '').toLowerCase())) f.followerId = emailUser.id;
        if (aliasSet.has(String(f.followingId || '').toLowerCase())) f.followingId = emailUser.id;
      }
      for (const n of this.data.notifications) {
        if (aliasSet.has(String(n.userId || '').toLowerCase())) n.userId = emailUser.id;
        if (aliasSet.has(String(n.actorId || '').toLowerCase())) n.actorId = emailUser.id;
      }
      for (const ch of this.data.chats) {
        if (aliasSet.has(String(ch.senderId || '').toLowerCase())) ch.senderId = emailUser.id;
        if (aliasSet.has(String(ch.receiverId || '').toLowerCase())) ch.receiverId = emailUser.id;
      }
      this.data.users = this.data.users.filter(u => u.id !== idUser.id);
      this.persist();
      return this.ensureAppUser({ ...params, userId: emailUser.id, email: cleanEmail });
    }

    if (cleanEmail) {
      const user = this.findOrCreateUserByEmail(cleanEmail, params.userName, params.userAvatar);
      return this.ensureAppUser({
        userId: user.id,
        firebaseUid: rawFbUid || (!rawId.includes('@') ? rawId : undefined),
        userName: params.userName,
        userAvatar: params.userAvatar,
        email: cleanEmail
      }) || user;
    }

    return this.ensureAppUser(params);
  }

  linkFirebaseUid(userId: string, firebaseUid: string): User | undefined {
    const user = this.findUserByIdentifier(userId);
    if (user) {
      user.firebaseUid = firebaseUid;
      user.updatedAt = new Date().toISOString();
      this.persist();
    }
    return user;
  }

  // Update Blue Tick / Verification Badge for a single user
  updateUserVerification(identifier: string, isVerified: boolean): { user?: User; success: boolean } {
    const cleanId = String(identifier || '').trim().toLowerCase();
    const user = this.data.users.find(
      u => u.id.toLowerCase() === cleanId || 
           u.email.toLowerCase() === cleanId || 
           (u.username && u.username.toLowerCase() === cleanId)
    );

    if (!user) {
      return { success: false };
    }

    user.isVerified = Boolean(isVerified);
    user.updatedAt = new Date().toISOString();
    this.persist();
    return { user, success: true };
  }

  // Update Avatar URL for a user
  updateUserAvatar(identifier: string, avatarUrl: string): { user?: User; success: boolean } {
    const cleanId = String(identifier || '').trim().toLowerCase();
    const user = this.data.users.find(
      u => u.id.toLowerCase() === cleanId || 
           u.email.toLowerCase() === cleanId || 
           (u.username && u.username.toLowerCase() === cleanId)
    );

    if (!user) {
      return { success: false };
    }

    const cleanAvatar = String(avatarUrl || '').trim();
    user.avatarUrl = cleanAvatar;
    user.updatedAt = new Date().toISOString();

    for (const m of this.data.media_files) {
      if (m.userId === user.id || (user.email && m.userEmail?.toLowerCase() === user.email.toLowerCase())) {
        m.userAvatar = cleanAvatar;
      }
    }

    this.persist();
    return { user, success: true };
  }

  updateUserIdentity(
    identifier: string,
    updates: { newUserId?: string; name?: string; username?: string; avatarUrl?: string; bio?: string }
  ): { success: boolean; user?: User; oldUserId?: string; error?: string } {
    const cleanLookup = String(identifier || '').trim().toLowerCase();
    const user = this.data.users.find(
      u => u.id.toLowerCase() === cleanLookup ||
           u.email.toLowerCase() === cleanLookup ||
           (u.username && u.username.toLowerCase() === cleanLookup)
    );

    if (!user) {
      return { success: false, error: 'User not found' };
    }

    const oldId = user.id;

    if (updates.newUserId !== undefined) {
      const nextId = String(updates.newUserId).trim();
      if (!/^[a-zA-Z0-9_-]{3,48}$/.test(nextId)) {
        return {
          success: false,
          error: 'User ID 3 se 48 characters ka hona chahiye (sirf letters, numbers, _ ya - allowed hain).'
        };
      }
      if (nextId !== oldId) {
        const conflict = this.data.users.find(u => u !== user && u.id.toLowerCase() === nextId.toLowerCase());
        if (conflict) {
          return { success: false, error: `User ID "${nextId}" pehle se kisi aur user ke paas hai.` };
        }

        const prevList: string[] = Array.isArray((user as any).previousIds) ? (user as any).previousIds : [];
        if (!prevList.includes(oldId)) {
          (user as any).previousIds = [...prevList, oldId];
        }

        user.id = nextId;
        for (const m of this.data.media_files) {
          if (m.userId === oldId) m.userId = nextId;
          if (Array.isArray(m.likedBy)) {
            m.likedBy = m.likedBy.map(uid => (uid === oldId ? nextId : uid));
          }
        }
        for (const k of this.data.api_keys) {
          if (k.userId === oldId) k.userId = nextId;
        }
        for (const l of this.data.likes) {
          if (l.userId === oldId) l.userId = nextId;
        }
        for (const s of this.data.saves) {
          if (s.userId === oldId) s.userId = nextId;
        }
        for (const c of this.data.comments) {
          if (c.userId === oldId) c.userId = nextId;
        }
        for (const sh of this.data.shares) {
          if (sh.userId === oldId) sh.userId = nextId;
        }
        for (const f of this.data.follows) {
          if (f.followerId === oldId) f.followerId = nextId;
          if (f.followingId === oldId) f.followingId = nextId;
        }
        for (const ch of this.data.chats) {
          if (ch.senderId === oldId) ch.senderId = nextId;
          if (ch.receiverId === oldId) ch.receiverId = nextId;
        }
        for (const n of this.data.notifications) {
          if (n.userId === oldId) n.userId = nextId;
          if (n.actorId === oldId) n.actorId = nextId;
        }
        for (const p of (this.data.payouts || [])) {
          if (p.userId === oldId) p.userId = nextId;
        }
        for (const tx of (this.data.transaction_history || [])) {
          if (tx.userId === oldId) tx.userId = nextId;
        }
        for (const r of (this.data.reports || [])) {
          if ((r as any).reporterId === oldId) (r as any).reporterId = nextId;
        }
        for (const t of (this.data.support_tickets || [])) {
          if (t.userId === oldId) t.userId = nextId;
        }
      }
    }

    if (updates.name !== undefined && String(updates.name).trim()) {
      const nextName = String(updates.name).trim();
      user.name = nextName;
      for (const m of this.data.media_files) {
        if (m.userId === user.id) m.userName = nextName;
      }
    }

    if (updates.username !== undefined) {
      const cleanUsername = String(updates.username).trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
      if (cleanUsername) {
        user.username = cleanUsername;
      }
    }

    if (updates.avatarUrl !== undefined) {
      const nextAvatar = String(updates.avatarUrl).trim();
      user.avatarUrl = nextAvatar;
      for (const m of this.data.media_files) {
        if (m.userId === user.id || (user.email && m.userEmail?.toLowerCase() === user.email.toLowerCase())) {
          m.userAvatar = nextAvatar;
        }
      }
      for (const c of this.data.comments) {
        if (c.userId === user.id) c.userAvatar = nextAvatar;
      }
    }

    if (updates.bio !== undefined) {
      user.bio = String(updates.bio).trim();
    }

    user.updatedAt = new Date().toISOString();
    this.persist();
    return { success: true, user, oldUserId: oldId };
  }

  // Bulk update Blue Tick for multiple users at once
  bulkSetVerification(userIds: string[], isVerified: boolean): { updatedCount: number; success: boolean } {
    if (!Array.isArray(userIds) || userIds.length === 0) {
      return { updatedCount: 0, success: true };
    }

    const idSet = new Set(userIds.map(id => String(id || '').trim().toLowerCase()));
    let updatedCount = 0;

    for (const u of this.data.users) {
      if (idSet.has(u.id.toLowerCase()) || (u.email && idSet.has(u.email.toLowerCase()))) {
        u.isVerified = Boolean(isVerified);
        u.updatedAt = new Date().toISOString();
        updatedCount++;
      }
    }

    if (updatedCount > 0) {
      this.persist();
    }

    return { updatedCount, success: true };
  }

  createUserWithFirebase(params: {
    firebaseUid: string;
    email?: string;
    name?: string;
    avatarUrl?: string;
    phoneNumber?: string;
    username?: string;
  }): User {
    // Check if user already exists by firebaseUid or id or email
    const existingByUid = this.findUserByFirebaseUid(params.firebaseUid) || this.findUserByIdentifier(params.firebaseUid);
    if (existingByUid) {
      let updated = false;
      if (!existingByUid.firebaseUid) {
        existingByUid.firebaseUid = params.firebaseUid;
        updated = true;
      }
      if (params.email && (!existingByUid.email || existingByUid.email.endsWith('@firebase.mastibash.io') || existingByUid.email.endsWith('@mastiapp.io') || existingByUid.email.endsWith('@users.mastibase.app'))) {
        existingByUid.email = params.email.toLowerCase();
        updated = true;
      }
      if (params.name && !existingByUid.name) {
        existingByUid.name = params.name;
        updated = true;
      }
      if (params.avatarUrl && !(existingByUid as any).avatarUrl) {
        (existingByUid as any).avatarUrl = params.avatarUrl;
        updated = true;
      }
      if (params.phoneNumber && !existingByUid.phoneNumber) {
        existingByUid.phoneNumber = params.phoneNumber;
        updated = true;
      }
      if (updated) {
        existingByUid.updatedAt = new Date().toISOString();
        this.persist();
      }
      return existingByUid;
    }

    // Check if user exists by email (includes recovery when Firebase account was deleted & re-registered with same Gmail)
    if (params.email) {
      const existingByEmail = this.findUserByEmail(params.email);
      if (existingByEmail) {
        if (existingByEmail.firebaseUid && existingByEmail.firebaseUid !== params.firebaseUid) {
          const prevIds: string[] = Array.isArray((existingByEmail as any).previousIds)
            ? (existingByEmail as any).previousIds
            : [];
          if (!prevIds.includes(existingByEmail.firebaseUid)) {
            (existingByEmail as any).previousIds = [...prevIds, existingByEmail.firebaseUid];
          }
        }
        existingByEmail.firebaseUid = params.firebaseUid;
        if (!existingByEmail.apiKey) {
          existingByEmail.apiKey = 'mb_live_' + uuidv4().replace(/-/g, '').slice(0, 24);
        }
        if (!this.data.api_keys.some(k => k.key === existingByEmail.apiKey)) {
          this.data.api_keys.push({
            id: 'key_' + uuidv4().slice(0, 8),
            userId: existingByEmail.id,
            keyName: `Primary API Key (${existingByEmail.email})`,
            key: existingByEmail.apiKey,
            createdAt: existingByEmail.createdAt || new Date().toISOString()
          });
        }
        if (params.name && !existingByEmail.name) existingByEmail.name = params.name;
        if (params.avatarUrl && !(existingByEmail as any).avatarUrl) (existingByEmail as any).avatarUrl = params.avatarUrl;
        if (params.phoneNumber && !existingByEmail.phoneNumber) existingByEmail.phoneNumber = params.phoneNumber;
        existingByEmail.updatedAt = new Date().toISOString();
        this.persist();
        return existingByEmail;
      }
    }

    const id = 'usr_' + uuidv4().slice(0, 8);
    const apiKey = 'mb_live_' + uuidv4().replace(/-/g, '').slice(0, 24);
    const email = (params.email || `${params.firebaseUid}@users.mastibase.app`).toLowerCase();
    const displayName = params.name || params.email?.split('@')[0] || `Masti Creator ${params.firebaseUid.slice(0, 5)}`;
    const username = params.username || (params.email ? params.email.split('@')[0].replace(/[^a-zA-Z0-9_]/g, '') : `user_${params.firebaseUid.slice(0, 6)}`);

    const newUser: User = {
      id,
      firebaseUid: params.firebaseUid,
      username,
      name: displayName,
      email,
      phoneNumber: params.phoneNumber,
      authProvider: 'firebase',
      avatarUrl: params.avatarUrl || '',
      bio: '',
      socialLinks: {},
      followersCount: 0,
      followingCount: 0,
      totalLikes: 0,
      totalVideos: 0,
      isVerified: false,
      monetizationStatus: 'disabled',
      passwordHash: '',
      role: 'user',
      apiKey,
      privacySettings: {
        isPrivate: false,
        allowComments: true,
        allowDuet: true,
        allowDirectMessages: true
      },
      notificationSettings: {
        likes: true,
        comments: true,
        follows: true,
        directMessages: true,
        monetization: true
      },
      blockedUsers: [],
      mutedUsers: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    this.data.users.push(newUser);
    this.data.api_keys.push({
      id: 'key_' + uuidv4().slice(0, 8),
      userId: id,
      keyName: `Firebase API Key (${email})`,
      key: apiKey,
      createdAt: new Date().toISOString()
    });

    this.persist();
    return newUser;
  }

  updateUserProfile(userId: string, updates: Partial<User>): User | null {
    const user = this.findUserByIdentifier(userId);
    if (!user) return null;

    if (updates.name !== undefined && String(updates.name).trim()) {
      const nextName = String(updates.name).trim();
      user.name = nextName;
      for (const m of this.data.media_files) {
        if (m.userId === user.id || (user.email && m.userEmail?.toLowerCase() === user.email.toLowerCase())) {
          m.userName = nextName;
        }
      }
      for (const c of this.data.comments) {
        if (c.userId === user.id) c.userName = nextName;
      }
    }
    if (updates.username !== undefined) {
      const cleanUsername = String(updates.username).trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
      if (cleanUsername) user.username = cleanUsername;
    }
    if (updates.avatarUrl !== undefined) {
      const nextAvatar = String(updates.avatarUrl || '').trim();
      user.avatarUrl = nextAvatar;
      for (const m of this.data.media_files) {
        if (m.userId === user.id || (user.email && m.userEmail?.toLowerCase() === user.email.toLowerCase())) {
          m.userAvatar = nextAvatar;
        }
      }
      for (const c of this.data.comments) {
        if (c.userId === user.id) c.userAvatar = nextAvatar;
      }
    }
    if (updates.bio !== undefined) user.bio = String(updates.bio).trim();
    if (updates.socialLinks !== undefined && updates.socialLinks && typeof updates.socialLinks === 'object') {
      user.socialLinks = {
        ...(user.socialLinks || {}),
        ...updates.socialLinks
      };
    }
    if (updates.phoneNumber !== undefined) user.phoneNumber = String(updates.phoneNumber).trim();
    if (updates.privacySettings !== undefined) user.privacySettings = { ...user.privacySettings, ...updates.privacySettings };
    if (updates.notificationSettings !== undefined) user.notificationSettings = { ...user.notificationSettings, ...updates.notificationSettings };
    if (updates.blockedUsers !== undefined) user.blockedUsers = updates.blockedUsers;
    if (updates.mutedUsers !== undefined) user.mutedUsers = updates.mutedUsers;
    
    user.updatedAt = new Date().toISOString();
    this.persist();
    return user;
  }

  findUserByApiKey(apiKey: string): User | undefined {
    // Check primary user key
    const directUser = this.data.users.find(u => u.apiKey === apiKey);
    if (directUser) return directUser;

    // Check registered api_keys table (do NOT dirty DB on read-only auth check)
    const keyRecord = this.data.api_keys.find(k => k.key === apiKey);
    if (keyRecord) {
      keyRecord.lastUsedAt = new Date().toISOString();
      return this.findUserById(keyRecord.userId);
    }
    return undefined;
  }

  findUserByPhone(phone: string): User | undefined {
    return this.data.users.find(u => u.phoneNumber === phone || (u.email && u.email.startsWith(`phone_${phone.replace(/\D/g, '')}`)));
  }

  createUser(userData: { 
    name: string; 
    email: string; 
    password?: string; 
    phoneNumber?: string; 
    authProvider?: 'email' | 'google' | 'phone';
    role?: 'admin' | 'user' 
  }): User {
    const salt = bcrypt.genSaltSync(10);
    const passwordHash = userData.password ? bcrypt.hashSync(userData.password, salt) : '';
    const id = 'usr_' + uuidv4().slice(0, 8);
    const apiKey = 'mb_live_' + uuidv4().replace(/-/g, '').slice(0, 24);

    const newUser: User = {
      id,
      name: userData.name,
      email: userData.email.toLowerCase(),
      phoneNumber: userData.phoneNumber,
      authProvider: userData.authProvider || 'email',
      passwordHash,
      role: userData.role || 'user',
      apiKey,
      isVerified: false,
      monetizationStatus: 'disabled',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    this.data.users.push(newUser);

    // Also register default API key
    this.data.api_keys.push({
      id: 'key_' + uuidv4().slice(0, 8),
      userId: id,
      keyName: 'Default API Key',
      key: apiKey,
      createdAt: new Date().toISOString()
    });

    this.persist();
    return newUser;
  }

  findOrCreateUserByEmail(email: string, name?: string, avatarUrl?: string, role: 'admin' | 'user' = 'user'): User {
    const cleanEmail = email.trim().toLowerCase();
    let user = this.data.users.find(u => u.email && u.email.toLowerCase() === cleanEmail);
    if (!user) {
      const id = 'usr_' + uuidv4().slice(0, 8);
      const apiKey = 'mb_live_' + uuidv4().replace(/-/g, '').slice(0, 24);
      const derivedName = name && String(name).trim() ? String(name).trim() : cleanEmail.split('@')[0];
      user = {
        id,
        name: derivedName,
        username: cleanEmail.split('@')[0].replace(/[^a-zA-Z0-9_]/g, '').toLowerCase(),
        email: cleanEmail,
        authProvider: 'email',
        passwordHash: '',
        role,
        apiKey,
        bio: '',
        socialLinks: {},
        followersCount: 0,
        followingCount: 0,
        isVerified: false,
        monetizationStatus: 'disabled',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      if (avatarUrl) (user as any).avatarUrl = avatarUrl;
      this.data.users.push(user);
      this.data.api_keys.push({
        id: 'key_' + uuidv4().slice(0, 8),
        userId: id,
        keyName: 'Default API Key (' + cleanEmail + ')',
        key: apiKey,
        createdAt: new Date().toISOString()
      });
      this.persist();
    } else {
      let updated = false;
      if (name && user.name !== name && name !== cleanEmail.split('@')[0]) {
        user.name = name;
        updated = true;
      }
      if (avatarUrl && (user as any).avatarUrl !== avatarUrl) {
        (user as any).avatarUrl = avatarUrl;
        updated = true;
      }
      if (updated) {
        user.updatedAt = new Date().toISOString();
        this.persist();
      }
    }
    return user;
  }

  deleteUser(userId: string): boolean {
    const initialLen = this.data.users.length;
    this.data.users = this.data.users.filter(u => u.id !== userId);
    this.data.api_keys = this.data.api_keys.filter(k => k.userId !== userId);
    this.data.chats = this.data.chats.filter(c => c.senderId !== userId && c.receiverId !== userId);
    this.data.notifications = this.data.notifications.filter(n => n.userId !== userId);
    this.data.likes = this.data.likes.filter(l => l.userId !== userId);
    this.data.follows = this.data.follows.filter(f => f.followerId !== userId && f.followingId !== userId);
    
    if (this.data.users.length !== initialLen) {
      this.persist();
      return true;
    }
    return false;
  }

  purgeAllFakeUsers(): { removedUsers: number; remainingUsers: number; removedMedia?: number } {
    return this.purgeAllFakeUsersAndMedia();
  }

  getUserFolderName(userIdOrEmail: string): string {
    const user = this.findUserById(userIdOrEmail) || this.findUserByEmail(userIdOrEmail);
    if (user && user.name) {
      return user.name.trim().replace(/[\/\\:*?"<>|]/g, '_');
    }
    if (userIdOrEmail.includes('@')) {
      return userIdOrEmail.split('@')[0].replace(/[\/\\:*?"<>|]/g, '_');
    }
    return 'General';
  }

  getAllFoldersWithStats(): Array<{ 
    name: string; 
    isUserFolder: boolean; 
    userId?: string; 
    userName?: string;
    userEmail?: string; 
    userAvatar?: string; 
    count: number; 
    totalSize: number;
    videoCount: number;
    audioCount: number;
    imageCount: number;
  }> {
    const folderMap = new Map<string, {
      name: string;
      isUserFolder: boolean;
      userId?: string;
      userName?: string;
      userEmail?: string;
      userAvatar?: string;
      count: number;
      totalSize: number;
      videoCount: number;
      audioCount: number;
      imageCount: number;
    }>();

    // 1. Initialize user dedicated folders for all registered users
    for (const u of this.data.users) {
      const folderName = (u.name || u.email.split('@')[0]).trim().replace(/[\/\\:*?"<>|]/g, '_');
      if (!folderMap.has(folderName)) {
        folderMap.set(folderName, {
          name: folderName,
          isUserFolder: true,
          userId: u.id,
          userName: u.name,
          userEmail: u.email,
          userAvatar: (u as any).avatarUrl || '',
          count: 0,
          totalSize: 0,
          videoCount: 0,
          audioCount: 0,
          imageCount: 0
        });
      }
    }

    // 2. Tally all media files into their respective folders
    for (const m of this.data.media_files) {
      let fName = (m.folder || '').trim().replace(/[\/\\:*?"<>|]/g, '_');
      if (!fName || fName === 'general' || fName === 'all') {
        if (m.userName) {
          fName = m.userName.trim().replace(/[\/\\:*?"<>|]/g, '_');
        } else if (m.userEmail) {
          fName = m.userEmail.split('@')[0].replace(/[\/\\:*?"<>|]/g, '_');
        } else {
          fName = 'General';
        }
      }

      let entry = folderMap.get(fName);
      if (!entry) {
        // Check if matching user exists
        const matchedUser = this.data.users.find(u => u.name?.toLowerCase() === fName.toLowerCase() || u.id === m.userId);
        entry = {
          name: fName,
          isUserFolder: Boolean(matchedUser || m.userId),
          userId: matchedUser?.id || m.userId,
          userName: matchedUser?.name || m.userName || fName,
          userEmail: matchedUser?.email || m.userEmail,
          userAvatar: (matchedUser as any)?.avatarUrl || m.userAvatar,
          count: 0,
          totalSize: 0,
          videoCount: 0,
          audioCount: 0,
          imageCount: 0
        };
        folderMap.set(fName, entry);
      }

      entry.count += 1;
      entry.totalSize += (m.fileSize || 0);
      if (m.mediaType === 'video') entry.videoCount += 1;
      else if (m.mediaType === 'audio') entry.audioCount += 1;
      else if (m.mediaType === 'image') entry.imageCount += 1;
    }

    return Array.from(folderMap.values());
  }

  // Media Operations
  getAllMedia(filter?: { userId?: string; userEmail?: string; mediaType?: 'image' | 'video' | 'audio'; search?: string; folder?: string; sort?: string }): MediaFile[] {
    let result = [...this.data.media_files];

    if (filter?.userEmail) {
      const targetEmail = filter.userEmail.toLowerCase().trim();
      const targetUser = this.findUserByEmail(targetEmail);
      const aliasSet = this.getUserAliasIds(targetUser, targetEmail);
      result = result.filter(m => {
        if (m.userEmail && m.userEmail.toLowerCase() === targetEmail) return true;
        if (aliasSet.has(String(m.userId || '').toLowerCase())) return true;
        const creator = this.findUserByIdentifier(m.userId);
        return creator && creator.email && creator.email.toLowerCase() === targetEmail;
      });
    }

    if (filter?.userId) {
      const targetUser = this.findUserByIdentifier(filter.userId);
      const aliasSet = this.getUserAliasIds(targetUser, filter.userId);
      result = result.filter(m =>
        aliasSet.has(String(m.userId || '').toLowerCase()) ||
        (targetUser?.email && m.userEmail?.toLowerCase() === targetUser.email.toLowerCase())
      );
    }

    if (filter?.mediaType) {
      result = result.filter(m => m.mediaType === filter.mediaType);
    }

    if (filter?.folder && filter.folder !== 'all') {
      result = result.filter(m => m.folder?.toLowerCase() === filter.folder?.toLowerCase());
    }

    if (filter?.search) {
      const q = filter.search.toLowerCase().trim();
      result = result.filter(m => 
        m.originalName.toLowerCase().includes(q) ||
        m.storedName.toLowerCase().includes(q) ||
        m.tags?.some(t => t.toLowerCase().includes(q)) ||
        m.mimeType.toLowerCase().includes(q)
      );
    }

    // Sort
    const sortMode = filter?.sort || 'newest';
    if (sortMode === 'newest') {
      result.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    } else if (sortMode === 'oldest') {
      result.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
    } else if (sortMode === 'name_asc') {
      result.sort((a, b) => a.originalName.localeCompare(b.originalName));
    } else if (sortMode === 'name_desc') {
      result.sort((a, b) => b.originalName.localeCompare(a.originalName));
    } else if (sortMode === 'size_desc') {
      result.sort((a, b) => b.fileSize - a.fileSize);
    } else if (sortMode === 'size_asc') {
      result.sort((a, b) => a.fileSize - b.fileSize);
    }

    return result;
  }

  getMediaById(id: string): MediaFile | undefined {
    return this.data.media_files.find(m => m.id === id);
  }

  getMediaEngagementCounts(mediaId: string) {
    return {
      likesCount: this.data.likes.filter(l => l.mediaId === mediaId).length,
      commentsCount: this.data.comments.filter(c => c.mediaId === mediaId).length,
      sharesCount: this.data.shares.filter(s => s.mediaId === mediaId).length,
      savesCount: this.data.saves.filter(s => s.mediaId === mediaId).length
    };
  }

  addMediaFile(media: Omit<MediaFile, 'id' | 'createdAt' | 'updatedAt'>): MediaFile {
    const id = 'med_' + uuidv4().slice(0, 10);
    const now = new Date().toISOString();

    // Auto-resolve user folder if not explicitly provided or generic
    let resolvedFolder = (media.folder || '').trim().replace(/[\/\\:*?"<>|]/g, '_');
    if (!resolvedFolder || resolvedFolder.toLowerCase() === 'general' || resolvedFolder.toLowerCase() === 'all') {
      if (media.userName) {
        resolvedFolder = media.userName.trim().replace(/[\/\\:*?"<>|]/g, '_');
      } else if (media.userEmail) {
        resolvedFolder = media.userEmail.split('@')[0].replace(/[\/\\:*?"<>|]/g, '_');
      } else if (media.userId) {
        const found = this.findUserById(media.userId);
        if (found) {
          resolvedFolder = (found.name || found.email.split('@')[0]).trim().replace(/[\/\\:*?"<>|]/g, '_');
        }
      }
    }
    if (!resolvedFolder) {
      resolvedFolder = 'General';
    }

    const canonicalOwnerId = media.userId ? this.resolveCanonicalUserId(media.userId) : (media.userEmail ? this.resolveCanonicalUserId(media.userEmail) : 'usr_anonymous');
    const ownerUser = canonicalOwnerId !== 'usr_anonymous' ? this.findUserByIdentifier(canonicalOwnerId) : undefined;

    const newMedia: MediaFile = {
      ...media,
      userId: ownerUser?.id || canonicalOwnerId || media.userId,
      userEmail: media.userEmail || ownerUser?.email,
      userName: media.userName || ownerUser?.name,
      userAvatar: media.userAvatar || (ownerUser as any)?.avatarUrl,
      viewsCount: media.viewsCount ?? 0,
      likesCount: media.likesCount ?? 0,
      commentsCount: media.commentsCount ?? 0,
      sharesCount: media.sharesCount ?? 0,
      savesCount: media.savesCount ?? 0,
      folder: resolvedFolder,
      id,
      createdAt: now,
      updatedAt: now
    };
    this.data.media_files.unshift(newMedia);
    this.persist();
    return newMedia;
  }

  updateMediaFile(id: string, updates: Partial<MediaFile>): MediaFile | undefined {
    const index = this.data.media_files.findIndex(m => m.id === id);
    if (index === -1) return undefined;

    this.data.media_files[index] = {
      ...this.data.media_files[index],
      ...updates,
      updatedAt: new Date().toISOString()
    };
    this.persist();
    return this.data.media_files[index];
  }

  deleteMediaFile(id: string): boolean {
    const media = this.getMediaById(id);
    if (!media) return false;

    // If file is stored locally in /uploads, delete it from disk
    if (media.storedName && !media.fileUrl.startsWith('http://') && !media.fileUrl.startsWith('https://')) {
      const localPath = path.join(UPLOADS_DIR, media.storedName);
      if (fs.existsSync(localPath)) {
        try {
          fs.unlinkSync(localPath);
        } catch (err) {
          console.warn('Could not delete local file:', err);
        }
      }
    } else if (media.fileUrl.includes('/uploads/')) {
      const parts = media.fileUrl.split('/uploads/');
      if (parts[1]) {
        const localPath = path.join(UPLOADS_DIR, parts[1]);
        if (fs.existsSync(localPath)) {
          try {
            fs.unlinkSync(localPath);
          } catch (err) {
            console.warn('Could not delete local file:', err);
          }
        }
      }
    }

    this.data.media_files = this.data.media_files.filter(m => m.id !== id);
    this.persist();
    return true;
  }

  deleteBatchMedia(ids: string[]): number {
    let count = 0;
    for (const id of ids) {
      if (this.deleteMediaFile(id)) {
        count++;
      }
    }
    return count;
  }

  // API Key operations
  getUserApiKeys(userId: string): ApiKey[] {
    const keys = this.data.api_keys.filter(k => k.userId === userId);
    const user = this.findUserById(userId);
    if (user?.apiKey && !keys.some(k => k.key === user.apiKey)) {
      const primaryKeyRecord: ApiKey = {
        id: 'key_' + uuidv4().slice(0, 8),
        userId: user.id,
        keyName: `Personal API Key (${user.email || user.id})`,
        key: user.apiKey,
        createdAt: user.createdAt || new Date().toISOString()
      };
      this.data.api_keys.push(primaryKeyRecord);
      this.persist();
      return [primaryKeyRecord, ...keys];
    }
    return keys;
  }

  createApiKey(userId: string, keyName: string): ApiKey {
    const newKey: ApiKey = {
      id: 'key_' + uuidv4().slice(0, 8),
      userId,
      keyName: keyName || 'API Key',
      key: 'mb_live_' + uuidv4().replace(/-/g, '').slice(0, 24),
      createdAt: new Date().toISOString()
    };
    this.data.api_keys.push(newKey);
    this.persist();
    return newKey;
  }

  deleteApiKey(id: string, userId: string): boolean {
    const initialLen = this.data.api_keys.length;
    this.data.api_keys = this.data.api_keys.filter(k => !(k.id === id && k.userId === userId));
    if (this.data.api_keys.length !== initialLen) {
      this.persist();
      return true;
    }
    return false;
  }

  // Stats
  getStats(userId?: string) {
    const files = userId ? this.data.media_files.filter(m => m.userId === userId) : this.data.media_files;
    const totalFiles = files.length;
    const totalVideos = files.filter(f => f.mediaType === 'video').length;
    const totalImages = files.filter(f => f.mediaType === 'image').length;
    const totalBytes = files.reduce((acc, f) => acc + (f.fileSize || 0), 0);

    const folders = Array.from(new Set(files.map(f => f.folder || 'general'))).filter(Boolean);
    const tags = Array.from(new Set(files.flatMap(f => f.tags || []))).filter(Boolean);

    return {
      totalFiles,
      totalVideos,
      totalImages,
      totalBytes,
      totalUsers: this.data.users.length,
      totalLikes: this.data.likes.length,
      totalComments: this.data.comments.length,
      totalShares: this.data.shares.length,
      totalChats: this.data.chats.length,
      folders,
      tags
    };
  }

  // ---------------- Social & Interactive Operations ---------------- //

  // Notifications System
  createNotification(params: {
    userId: string;
    actorId: string;
    actorName: string;
    actorAvatar?: string;
    type: 'like' | 'comment' | 'follow' | 'share' | 'chat' | 'monetization' | 'system' | 'save' | 'video_call' | 'audio_call';
    title: string;
    message: string;
    mediaId?: string;
    mediaThumbnail?: string;
  }): Notification {
    const targetCanonicalId = this.resolveCanonicalUserId(params.userId);
    const actorCanonicalId = this.resolveCanonicalUserId(params.actorId);
    const targetAliases = this.getUserAliasIds(this.findUserByIdentifier(targetCanonicalId), targetCanonicalId);

    // Avoid self-notifications across aliases
    if (
      (targetCanonicalId === actorCanonicalId || targetAliases.has(actorCanonicalId.toLowerCase())) &&
      params.type !== 'monetization' &&
      params.type !== 'system'
    ) {
      return null as any;
    }

    const actorUser = this.findUserByIdentifier(actorCanonicalId);
    const notif: Notification = {
      id: 'notif_' + uuidv4().slice(0, 8),
      userId: targetCanonicalId,
      actorId: actorCanonicalId,
      actorName: params.actorName || actorUser?.name || 'Masti User',
      actorAvatar: params.actorAvatar || (actorUser as any)?.avatarUrl || '',
      type: params.type,
      title: params.title,
      message: params.message,
      mediaId: params.mediaId,
      mediaThumbnail: params.mediaThumbnail,
      isRead: false,
      createdAt: new Date().toISOString()
    };

    this.data.notifications.unshift(notif);
    this.persist();
    return notif;
  }

  getUserNotifications(userId: string): Notification[] {
    const aliasSet = this.getUserAliasIds(this.findUserByIdentifier(userId), userId);
    return this.data.notifications
      .filter(n => aliasSet.has(String(n.userId || '').toLowerCase()))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  markNotificationRead(notificationId: string, userId: string): boolean {
    const aliasSet = this.getUserAliasIds(this.findUserByIdentifier(userId), userId);
    const notif = this.data.notifications.find(n => n.id === notificationId && aliasSet.has(String(n.userId || '').toLowerCase()));
    if (notif) {
      notif.isRead = true;
      this.persist();
      return true;
    }
    return false;
  }

  markAllNotificationsRead(userId: string): boolean {
    const aliasSet = this.getUserAliasIds(this.findUserByIdentifier(userId), userId);
    let changed = false;
    for (const notif of this.data.notifications) {
      if (aliasSet.has(String(notif.userId || '').toLowerCase()) && !notif.isRead) {
        notif.isRead = true;
        changed = true;
      }
    }
    if (changed) this.persist();
    return changed;
  }

  getUnreadNotificationsCount(userId: string): number {
    const aliasSet = this.getUserAliasIds(this.findUserByIdentifier(userId), userId);
    return this.data.notifications.filter(n => aliasSet.has(String(n.userId || '').toLowerCase()) && !n.isRead).length;
  }

  clearNotifications(userId: string): boolean {
    const aliasSet = this.getUserAliasIds(this.findUserByIdentifier(userId), userId);
    const initialLen = this.data.notifications.length;
    this.data.notifications = this.data.notifications.filter(n => !aliasSet.has(String(n.userId || '').toLowerCase()));
    if (this.data.notifications.length !== initialLen) {
      this.persist();
      return true;
    }
    return false;
  }

  // Likes System
  toggleLike(mediaId: string, userId: string, userName?: string): { isLiked: boolean; likesCount: number; userIds: string[] } {
    const resolvedId = this.resolveCanonicalUserId(userId);
    const actor = resolvedId !== 'usr_anonymous' ? this.ensureAppUser({ userId: resolvedId, userName }) : undefined;
    const effectiveUserId = actor?.id || resolvedId;
    const aliasSet = this.getUserAliasIds(actor, effectiveUserId);

    const existingIndex = this.data.likes.findIndex(
      l => l.mediaId === mediaId && aliasSet.has(String(l.userId || '').toLowerCase())
    );
    let isLiked = false;
    const media = this.getMediaById(mediaId);
    const actorName = userName || actor?.name || 'Masti User';

    if (existingIndex >= 0) {
      // Remove all matching alias likes for this media+user
      this.data.likes = this.data.likes.filter(
        l => !(l.mediaId === mediaId && aliasSet.has(String(l.userId || '').toLowerCase()))
      );
      isLiked = false;
    } else {
      // Add like under canonical user ID
      this.data.likes.push({
        id: 'like_' + uuidv4().slice(0, 8),
        mediaId,
        userId: effectiveUserId,
        userName: actorName,
        createdAt: new Date().toISOString()
      });
      isLiked = true;

      // Trigger Notification for creator
      if (media && media.userId && !aliasSet.has(String(media.userId).toLowerCase())) {
        this.createNotification({
          userId: media.userId,
          actorId: effectiveUserId,
          actorName,
          actorAvatar: (actor as any)?.avatarUrl || '',
          type: 'like',
          title: 'New Like on your Video!',
          message: `${actorName} liked your video "${media.originalName}".`,
          mediaId: media.id,
          mediaThumbnail: media.thumbnailUrl || media.fileUrl
        });
      }
    }

    const likesForMedia = this.data.likes.filter(l => l.mediaId === mediaId);
    const likesCount = likesForMedia.length;
    const userIds = likesForMedia.map(l => l.userId);

    // Sync media item likesCount
    if (media) {
      media.likesCount = likesCount;
      media.likedBy = userIds;
    }

    this.persist();
    return { isLiked, likesCount, userIds };
  }

  getMediaLikes(mediaId: string): Like[] {
    return this.data.likes.filter(l => l.mediaId === mediaId);
  }

  getUserLikedMediaIds(userId: string): string[] {
    const user = this.findUserByIdentifier(userId);
    const aliasSet = this.getUserAliasIds(user, userId);
    return Array.from(new Set(
      this.data.likes
        .filter(l => aliasSet.has(String(l.userId || '').toLowerCase()))
        .map(l => l.mediaId)
    ));
  }

  // Comments System
  addComment(mediaId: string, userId: string, userName: string, text: string, userAvatar?: string): Comment {
    const resolvedId = this.resolveCanonicalUserId(userId);
    const actor = resolvedId !== 'usr_anonymous' ? this.ensureAppUser({ userId: resolvedId, userName, userAvatar }) : undefined;
    const effectiveUserId = actor?.id || resolvedId;
    const actorName = (userName && userName.trim()) || actor?.name || 'Masti User';
    const comment: Comment = {
      id: 'cmt_' + uuidv4().slice(0, 8),
      mediaId,
      userId: effectiveUserId,
      userName: actorName,
      userAvatar: userAvatar || (actor as any)?.avatarUrl || '',
      text: text.trim(),
      createdAt: new Date().toISOString()
    };

    this.data.comments.push(comment);

    const actorAliasSet = this.getUserAliasIds(actor, effectiveUserId);

    // Update media commentsCount
    const media = this.getMediaById(mediaId);
    if (media) {
      media.commentsCount = this.data.comments.filter(c => c.mediaId === mediaId).length;

      // Trigger Notification for creator
      const mediaOwnerTarget = media.userId || (media as any).userEmail;
      if (mediaOwnerTarget && !actorAliasSet.has(String(mediaOwnerTarget).toLowerCase())) {
        this.createNotification({
          userId: mediaOwnerTarget,
          actorId: effectiveUserId,
          actorName,
          actorAvatar: comment.userAvatar,
          type: 'comment',
          title: 'New Comment on your Video',
          message: `${actorName}: "${text.length > 50 ? text.substring(0, 47) + '...' : text}"`,
          mediaId: media.id,
          mediaThumbnail: media.thumbnailUrl || media.fileUrl
        });
      }
    }

    this.persist();
    return comment;
  }

  getComments(mediaId?: string): Comment[] {
    if (mediaId) {
      return this.data.comments
        .filter(c => c.mediaId === mediaId)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }
    return this.data.comments.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  deleteComment(commentId: string, userId?: string, isAdmin: boolean = false): boolean {
    const idx = this.data.comments.findIndex(c => c.id === commentId);
    if (idx === -1) return false;

    const comment = this.data.comments[idx];
    if (!isAdmin && userId) {
      const user = this.findUserByIdentifier(userId);
      const aliasSet = this.getUserAliasIds(user, userId);
      if (!aliasSet.has(String(comment.userId || '').toLowerCase())) {
        return false;
      }
    }

    const mediaId = comment.mediaId;
    this.data.comments.splice(idx, 1);

    const media = this.getMediaById(mediaId);
    if (media) {
      media.commentsCount = this.data.comments.filter(c => c.mediaId === mediaId).length;
    }

    this.persist();
    return true;
  }

  // Shares System
  recordShare(mediaId: string, userId?: string, platform?: string, shareUrl?: string): { share: Share; totalShares: number } {
    const resolvedId = userId ? this.resolveCanonicalUserId(userId) : 'anonymous';
    const actor = (resolvedId !== 'anonymous' && resolvedId !== 'usr_anonymous')
      ? this.ensureAppUser({ userId: resolvedId })
      : undefined;
    const effectiveUserId = actor?.id || resolvedId || 'anonymous';
    const actorAliasSet = this.getUserAliasIds(actor, effectiveUserId);

    const share: Share = {
      id: 'shr_' + uuidv4().slice(0, 8),
      mediaId,
      userId: effectiveUserId,
      platform: platform || 'direct',
      shareUrl,
      createdAt: new Date().toISOString()
    };

    this.data.shares.push(share);

    const totalShares = this.data.shares.filter(s => s.mediaId === mediaId).length;
    const media = this.getMediaById(mediaId);
    if (media) {
      media.sharesCount = totalShares;

      // Trigger Notification for creator
      const mediaOwnerTarget = media.userId || (media as any).userEmail;
      if (mediaOwnerTarget && effectiveUserId && !actorAliasSet.has(String(mediaOwnerTarget).toLowerCase())) {
        this.createNotification({
          userId: mediaOwnerTarget,
          actorId: effectiveUserId,
          actorName: actor?.name || 'A Fan',
          actorAvatar: (actor as any)?.avatarUrl || '',
          type: 'share',
          title: 'Video Shared!',
          message: `${actor?.name || 'Someone'} shared your video on ${platform || 'Masti Social'}.`,
          mediaId: media.id,
          mediaThumbnail: media.thumbnailUrl || media.fileUrl
        });
      }
    }

    this.persist();
    return { share, totalShares };
  }

  getShares(mediaId?: string): Share[] {
    if (mediaId) {
      return this.data.shares.filter(s => s.mediaId === mediaId);
    }
    return this.data.shares;
  }

  // Followers & Following System
  toggleFollow(followerId: string, followingId: string, followerName?: string, followingName?: string): { isFollowing: boolean; followersCount: number; followingCount: number } {
    const resolvedFollowerId = this.resolveCanonicalUserId(followerId);
    const resolvedFollowingId = this.resolveCanonicalUserId(followingId);

    const followerUser = resolvedFollowerId !== 'usr_anonymous'
      ? this.ensureAppUser({ userId: resolvedFollowerId, userName: followerName })
      : undefined;
    const followingUser = resolvedFollowingId !== 'usr_anonymous'
      ? this.ensureAppUser({ userId: resolvedFollowingId, userName: followingName })
      : undefined;

    const effectiveFollowerId = followerUser?.id || resolvedFollowerId;
    const effectiveFollowingId = followingUser?.id || resolvedFollowingId;
    const followerAliases = this.getUserAliasIds(followerUser, effectiveFollowerId);
    const followingAliases = this.getUserAliasIds(followingUser, effectiveFollowingId);

    const countFollowersForTarget = () => new Set(
      this.data.follows
        .filter(f => followingAliases.has(String(f.followingId || '').toLowerCase()))
        .map(f => String(this.resolveCanonicalUserId(f.followerId)).toLowerCase())
    ).size;

    const countFollowingForActor = () => new Set(
      this.data.follows
        .filter(f => followerAliases.has(String(f.followerId || '').toLowerCase()))
        .map(f => String(this.resolveCanonicalUserId(f.followingId)).toLowerCase())
    ).size;

    if (effectiveFollowerId === effectiveFollowingId) {
      return {
        isFollowing: false,
        followersCount: countFollowersForTarget(),
        followingCount: countFollowingForActor()
      };
    }

    const existingIdx = this.data.follows.findIndex(
      f => followerAliases.has(String(f.followerId || '').toLowerCase()) &&
           followingAliases.has(String(f.followingId || '').toLowerCase())
    );
    let isFollowing = false;
    const actorName = followerName || followerUser?.name || 'Masti Creator';

    if (existingIdx >= 0) {
      this.data.follows = this.data.follows.filter(
        f => !(followerAliases.has(String(f.followerId || '').toLowerCase()) &&
               followingAliases.has(String(f.followingId || '').toLowerCase()))
      );
      isFollowing = false;
    } else {
      this.data.follows.push({
        id: 'fol_' + uuidv4().slice(0, 8),
        followerId: effectiveFollowerId,
        followerName: actorName,
        followingId: effectiveFollowingId,
        followingName: followingName || followingUser?.name || 'Creator',
        createdAt: new Date().toISOString()
      });
      isFollowing = true;

      // Trigger Notification for followed creator
      this.createNotification({
        userId: effectiveFollowingId,
        actorId: effectiveFollowerId,
        actorName,
        actorAvatar: (followerUser as any)?.avatarUrl || '',
        type: 'follow',
        title: 'New Follower Alert!',
        message: `${actorName} started following your Masti profile.`,
      });
    }

    const followersCount = countFollowersForTarget();
    const followingCount = countFollowingForActor();

    // Update user caches
    if (followingUser) {
      followingUser.followersCount = followersCount;
      followingUser.updatedAt = new Date().toISOString();
    }
    if (followerUser) {
      followerUser.followingCount = followingCount;
      followerUser.updatedAt = new Date().toISOString();
    }

    this.persist();
    return { isFollowing, followersCount, followingCount };
  }

  getFollowers(userId: string): Follow[] {
    const user = this.findUserByIdentifier(userId);
    const aliasSet = this.getUserAliasIds(user, userId);
    return this.data.follows.filter(f => aliasSet.has(String(f.followingId || '').toLowerCase()));
  }

  getFollowing(userId: string): Follow[] {
    const user = this.findUserByIdentifier(userId);
    const aliasSet = this.getUserAliasIds(user, userId);
    return this.data.follows.filter(f => aliasSet.has(String(f.followerId || '').toLowerCase()));
  }

  isUserFollowing(followerId: string, followingId: string): boolean {
    const followerAliases = this.getUserAliasIds(this.findUserByIdentifier(followerId), followerId);
    const followingAliases = this.getUserAliasIds(this.findUserByIdentifier(followingId), followingId);
    return this.data.follows.some(
      f => followerAliases.has(String(f.followerId || '').toLowerCase()) &&
           followingAliases.has(String(f.followingId || '').toLowerCase())
    );
  }

  // Realtime Live Chat Messages System
  sendChatMessage(params: {
    senderId: string;
    senderName: string;
    receiverId: string;
    receiverName?: string;
    message: string;
    mediaUrl?: string;
    mediaType?: 'image' | 'video' | 'audio';
  }): ChatMessage {
    const canonicalSenderId = this.resolveCanonicalUserId(params.senderId);
    const canonicalReceiverId = this.resolveCanonicalUserId(params.receiverId);
    const senderUser = this.findUserByIdentifier(canonicalSenderId);
    const receiverUser = this.findUserByIdentifier(canonicalReceiverId);
    const senderName = params.senderName || senderUser?.name || 'User';
    const receiverName = params.receiverName || receiverUser?.name || 'Contact';

    const chat: ChatMessage = {
      id: 'msg_' + uuidv4().slice(0, 8),
      senderId: canonicalSenderId,
      senderName,
      receiverId: canonicalReceiverId,
      receiverName,
      message: params.message.trim(),
      mediaUrl: params.mediaUrl,
      mediaType: params.mediaType,
      isRead: false,
      createdAt: new Date().toISOString()
    };

    this.data.chats.push(chat);

    // Trigger Notification for receiver
    if (canonicalReceiverId && canonicalReceiverId !== canonicalSenderId) {
      this.createNotification({
        userId: canonicalReceiverId,
        actorId: canonicalSenderId,
        actorName: senderName,
        actorAvatar: (senderUser as any)?.avatarUrl,
        type: 'chat',
        title: `New message from ${senderName}`,
        message: params.message.length > 50 ? params.message.substring(0, 47) + '...' : params.message
      });
    }

    this.persist();
    return chat;
  }

  clearConversation(userId: string, contactId: string): boolean {
    const userAliases = this.getUserAliasIds(this.findUserByIdentifier(userId), userId);
    const contactAliases = this.getUserAliasIds(this.findUserByIdentifier(contactId), contactId);
    this.data.chats = this.data.chats.filter(c => {
      const s = String(c.senderId || '').toLowerCase();
      const r = String(c.receiverId || '').toLowerCase();
      const isPair = (userAliases.has(s) && contactAliases.has(r)) || (contactAliases.has(s) && userAliases.has(r));
      return !isPair;
    });
    this.persist();
    return true;
  }

  getChatConversation(user1Id: string, user2Id: string): ChatMessage[] {
    const user1Aliases = this.getUserAliasIds(this.findUserByIdentifier(user1Id), user1Id);
    const user2Aliases = this.getUserAliasIds(this.findUserByIdentifier(user2Id), user2Id);
    return this.data.chats
      .filter(c => {
        const s = String(c.senderId || '').toLowerCase();
        const r = String(c.receiverId || '').toLowerCase();
        return (user1Aliases.has(s) && user2Aliases.has(r)) || (user2Aliases.has(s) && user1Aliases.has(r));
      })
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  }

  getUserChatThreads(userId: string): { contactId: string; contactName: string; lastMessage: ChatMessage; unreadCount: number }[] {
    const userAliases = this.getUserAliasIds(this.findUserByIdentifier(userId), userId);
    const userMessages = this.data.chats.filter(
      c => userAliases.has(String(c.senderId || '').toLowerCase()) || userAliases.has(String(c.receiverId || '').toLowerCase())
    );
    const contactMap = new Map<string, { contactName: string; lastMessage: ChatMessage; unreadCount: number }>();

    for (const msg of userMessages) {
      const sentByMe = userAliases.has(String(msg.senderId || '').toLowerCase());
      const rawContactId = sentByMe ? msg.receiverId : msg.senderId;
      const contactId = this.resolveCanonicalUserId(rawContactId);
      const contactUser = this.findUserByIdentifier(contactId);
      const contactName = sentByMe
        ? (contactUser?.name || msg.receiverName || 'User')
        : (contactUser?.name || msg.senderName || 'User');

      const existing = contactMap.get(contactId);
      const isUnread = !sentByMe && userAliases.has(String(msg.receiverId || '').toLowerCase()) && !msg.isRead;

      if (!existing || new Date(msg.createdAt).getTime() > new Date(existing.lastMessage.createdAt).getTime()) {
        contactMap.set(contactId, {
          contactName,
          lastMessage: msg,
          unreadCount: (existing?.unreadCount || 0) + (isUnread ? 1 : 0)
        });
      } else if (isUnread && existing) {
        existing.unreadCount++;
      }
    }

    return Array.from(contactMap.entries()).map(([contactId, data]) => {
      const contactUser = this.findUserByIdentifier(contactId);
      const contactAvatar = (contactUser as any)?.avatarUrl || (contactUser as any)?.userAvatar || '';
      return {
        contactId,
        contactName: data.contactName,
        contactAvatar,
        lastMessage: data.lastMessage,
        unreadCount: data.unreadCount
      };
    }).sort((a, b) => new Date(b.lastMessage.createdAt).getTime() - new Date(a.lastMessage.createdAt).getTime());
  }

  markChatRead(messageId: string, userId: string): boolean {
    const userAliases = this.getUserAliasIds(this.findUserByIdentifier(userId), userId);
    const msg = this.data.chats.find(c => c.id === messageId && userAliases.has(String(c.receiverId || '').toLowerCase()));
    if (msg) {
      msg.isRead = true;
      this.persist();
      return true;
    }
    return false;
  }

  // ---------------- Monetization & Creator Revenue Engine ---------------- //
  recordMediaView(mediaId: string, viewerId?: string): { viewsCount: number; earningsEarned: number } {
    const media = this.getMediaById(mediaId);
    if (!media) return { viewsCount: 0, earningsEarned: 0 };

    media.viewsCount = (media.viewsCount || 0) + 1;

    // Check if media creator's monetization is active
    let isOwnerMonetized = false;
    if (media.userId || (media as any).userEmail) {
      const ownerMonetization = this.getMonetizationData(media.userId || (media as any).userEmail);
      isOwnerMonetized = ownerMonetization.isEnabled && ownerMonetization.monetizationStatus === 'active';
    }

    // Base RPM: ₹35 per 1,000 views = ₹0.035 per view ONLY if monetization is active!
    const earningsEarned = isOwnerMonetized ? 0.035 : 0;

    this.persist();
    return { viewsCount: media.viewsCount, earningsEarned };
  }

  getMonetizationData(userIdOrEmail: string): MonetizationData {
    const user = this.findUserByIdentifier(userIdOrEmail);
    const userId = user?.id || userIdOrEmail;
    const aliasSet = this.getUserAliasIds(user, userId);

    const userMedia = this.data.media_files.filter(
      m => aliasSet.has(String(m.userId || '').toLowerCase()) ||
           (user?.email && m.userEmail?.toLowerCase() === user.email.toLowerCase())
    );
    const totalViews = userMedia.reduce((sum, m) => sum + (m.viewsCount || 0), 0);
    const monetizedViews = Math.floor(totalViews * 0.85);

    // Custom admin overrides if configured
    const custom = (user as any)?.monetizationSettings || {};
    const isExplicitlyDisabled = (user as any)?.monetizationStatus === 'disabled' || custom.isEnabled === false;

    // RPM ₹1.00 per 1k views by default
    const rpm = custom.rpm !== undefined ? Number(custom.rpm) : 1.0;
    const cpm = custom.cpm !== undefined ? Number(custom.cpm) : 1.0;

    const calculatedGross = Number(((monetizedViews / 1000) * rpm).toFixed(2));
    const baseBonus = 0.0;
    const totalEarnings = (custom.totalEarnings !== undefined && custom.totalEarnings !== null)
      ? Number(custom.totalEarnings)
      : (calculatedGross + baseBonus);

    const userPayouts = this.data.payouts.filter(p =>
      p.userId === userId ||
      (user && (p.userId === user.id || (user.email && p.userId === user.email)))
    );
    const totalPaidOut = userPayouts.filter(p => p.status === 'completed').reduce((sum, p) => sum + p.amount, 0);
    const walletBalance = (custom.walletBalance !== undefined && custom.walletBalance !== null)
      ? Number(custom.walletBalance)
      : Math.max(0, Number((totalEarnings - totalPaidOut).toFixed(2)));

    // Monetization status: eligible / active / disabled
    let monetizationStatus: 'eligible' | 'approved' | 'active' | 'in_review' | 'disabled' | 'suspended' = 'disabled';
    if ((user as any)?.monetizationStatus) {
      monetizationStatus = (user as any).monetizationStatus;
    } else if (isExplicitlyDisabled) {
      monetizationStatus = 'disabled';
    }

    const isEnabled = monetizationStatus === 'active' || monetizationStatus === 'approved';

    const statusMessage = isEnabled
      ? 'Monetization is ACTIVE on Masti Video App. Earnings from views and payouts are enabled.'
      : 'Monetization is DISABLED on Masti Video App by Admin. Views will NOT earn revenue and payouts are blocked.';

    return {
      userId,
      userName: user?.name,
      userEmail: user?.email,
      monetizationStatus,
      isEnabled,
      statusMessage,
      appSyncStatus: isEnabled ? 'MONETIZED_ACTIVE' : 'MONETIZED_DISABLED',
      totalEarnings,
      walletBalance,
      hasWalletOverride: custom.walletBalance !== undefined && custom.walletBalance !== null,
      hasEarningsOverride: custom.totalEarnings !== undefined && custom.totalEarnings !== null,
      estimatedMonthlyRevenue: Number((totalEarnings * 1.4).toFixed(2)),
      rpm,
      cpm,
      totalViews,
      monetizedViews,
      currency: 'INR',
      bankDetails: {
        upiId: custom.upiId || (user as any)?.upiId || '',
        accountNumber: custom.bankDetails?.accountNumber || custom.accountNumber || '',
        ifsc: custom.bankDetails?.ifsc || custom.ifsc || '',
        bankName: custom.bankDetails?.bankName || custom.bankName || '',
        accountHolderName: custom.bankDetails?.accountHolderName || custom.accountHolderName || user?.name || '',
        panNumber: custom.bankDetails?.panNumber || custom.panNumber || '',
        panHolderName: custom.bankDetails?.panHolderName || custom.panHolderName || ''
      },
      payouts: userPayouts
    };
  }

  updateUserMonetization(userIdOrEmail: string, update: {
    isEnabled?: boolean;
    monetizationStatus?: 'active' | 'disabled' | 'in_review' | 'eligible' | 'suspended';
    walletBalance?: number | null;
    totalEarnings?: number | null;
    rpm?: number;
    cpm?: number;
    upiId?: string;
    accountHolderName?: string;
    note?: string;
  }): MonetizationData {
    let user = this.findUserByIdentifier(userIdOrEmail);
    if (!user && userIdOrEmail.includes('@')) {
      user = this.findUserByEmail(userIdOrEmail);
    }
    if (!user) {
      const randomKey = 'mb_live_' + uuidv4().replace(/-/g, '').slice(0, 24);
      user = {
        id: userIdOrEmail,
        name: userIdOrEmail.includes('@') ? userIdOrEmail.split('@')[0] : 'Masti User',
        email: userIdOrEmail.includes('@') ? userIdOrEmail.toLowerCase() : `${userIdOrEmail}@users.mastibase.app`,
        role: 'user',
        passwordHash: 'synced_user',
        apiKey: randomKey,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      this.data.users.push(user);
      this.data.api_keys.push({
        id: 'key_' + uuidv4().slice(0, 8),
        userId: user.id,
        keyName: `Creator API Key (${user.email})`,
        key: randomKey,
        createdAt: new Date().toISOString()
      });
    }

    const currentSettings = { ...((user as any).monetizationSettings || {}) };
    if (update.walletBalance === null) {
      delete currentSettings.walletBalance;
    }
    if (update.totalEarnings === null) {
      delete currentSettings.totalEarnings;
    }

    const existingStatus = (user as any).monetizationStatus
      || (currentSettings.isEnabled === true ? 'active' : 'disabled');
    let newStatus: 'active' | 'disabled' | 'in_review' | 'eligible' | 'suspended' = existingStatus;
    const hasStatusChange = update.monetizationStatus !== undefined || update.isEnabled !== undefined;

    if (update.monetizationStatus) {
      newStatus = update.monetizationStatus;
    } else if (update.isEnabled === false) {
      newStatus = 'disabled';
    } else if (update.isEnabled === true) {
      newStatus = 'active';
    }

    (user as any).monetizationStatus = newStatus;
    (user as any).monetizationSettings = {
      ...currentSettings,
      isEnabled: newStatus !== 'disabled',
      ...(update.walletBalance !== undefined && update.walletBalance !== null ? { walletBalance: Math.max(0, Number(update.walletBalance)) } : {}),
      ...(update.totalEarnings !== undefined && update.totalEarnings !== null ? { totalEarnings: Math.max(0, Number(update.totalEarnings)) } : {}),
      ...(update.rpm !== undefined ? { rpm: Number(update.rpm) } : {}),
      ...(update.cpm !== undefined ? { cpm: Number(update.cpm) } : {}),
      ...(update.upiId ? { upiId: update.upiId } : {}),
      ...(update.accountHolderName ? { accountHolderName: update.accountHolderName } : {}),
      ...(update.note ? { note: update.note } : {})
    };
    user.updatedAt = new Date().toISOString();

    if (hasStatusChange && newStatus !== existingStatus) {
      this.createNotification({
        userId: user.id,
        actorId: 'masti_admin',
        actorName: 'Masti Bash Admin',
        type: 'monetization',
        title: newStatus === 'active' ? '💰 Monetization Activated!' : '⚠️ Monetization Status Changed',
        message: newStatus === 'active'
          ? 'Admin has approved & enabled your monetization! Earnings from video views and payouts are active.'
          : `Your creator monetization status has been set to: ${newStatus.toUpperCase()} by Admin.`
      });
    }

    this.persist();
    return this.getMonetizationData(user.id);
  }

  parseOrFormatPayoutDetails(params: {
    method: 'upi' | 'bank_transfer' | 'bank' | 'paytm';
    accountInfo?: string;
    accountHolderName?: string;
    bankName?: string;
    accountNumber?: string;
    ifsc?: string;
    upiId?: string;
    panNumber?: string;
    panHolderName?: string;
    userName?: string;
  }) {
    const { method, panHolderName, userName } = params;
    let { accountInfo = '', accountHolderName, bankName, accountNumber, ifsc, upiId, panNumber } = params;
    accountInfo = String(accountInfo || '').trim();

    if (!panNumber && accountInfo) {
      const panMatch = accountInfo.match(/(?:PAN(?:\s*No|\s*Card)?[:\s]+)?\b([A-Z]{5}[0-9]{4}[A-Z])\b/i);
      if (panMatch) panNumber = panMatch[1].toUpperCase();
    }
    const cleanPanNumber = panNumber
      ? String(panNumber).trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10)
      : undefined;
    const cleanPanHolderName = panHolderName ? String(panHolderName).trim() : undefined;

    const isUpiMethod = method === 'upi' || method === 'paytm' || (!accountNumber && accountInfo.includes('@'));

    if (isUpiMethod) {
      if (!upiId) {
        const upiMatch = accountInfo.match(/([a-zA-Z0-9.\-_]{2,}@[a-zA-Z0-9.\-_]+)/);
        if (upiMatch) upiId = upiMatch[1];
        else if (accountInfo && !accountInfo.includes('A/C')) upiId = accountInfo.replace(/^UPI:\s*/i, '').replace(/\s*\([^)]*\)$/, '').trim();
      }
      if (!accountHolderName) {
        const holderMatch = accountInfo.match(/(?:Holder|Name|Beneficiary|A\/C Holder)[:\s]+([^,\n)]+)/i);
        if (holderMatch) accountHolderName = holderMatch[1].trim();
        else if (userName) accountHolderName = userName;
      }
    } else {
      // Bank transfer
      if (!accountNumber) {
        const acMatch = accountInfo.match(/(?:A\/C|AC|Account(?:\s*No|\s*Number)?|Acc)[:\s]+([0-9]{6,22})/i);
        if (acMatch) accountNumber = acMatch[1];
        else {
          const digits = accountInfo.match(/\b([0-9]{9,18})\b/);
          if (digits) accountNumber = digits[1];
        }
      }
      if (!ifsc) {
        const ifscMatch = accountInfo.match(/(?:IFSC|FCI|Code)[:\s]+([A-Z]{4}0[A-Z0-9]{6})/i) || accountInfo.match(/\b([A-Z]{4}0[A-Z0-9]{6})\b/i);
        if (ifscMatch) ifsc = ifscMatch[1].toUpperCase();
      }
      if (!bankName) {
        const bankMatch = accountInfo.match(/(?:Bank(?:\s*Name)?)[:\s]+([^,\n]+)/i);
        if (bankMatch) bankName = bankMatch[1].trim();
        else if (/SBI|State Bank/i.test(accountInfo)) bankName = 'State Bank of India (SBI)';
        else if (/HDFC/i.test(accountInfo)) bankName = 'HDFC Bank';
        else if (/ICICI/i.test(accountInfo)) bankName = 'ICICI Bank';
        else if (/PNB|Punjab National/i.test(accountInfo)) bankName = 'Punjab National Bank';
        else if (/Axis/i.test(accountInfo)) bankName = 'Axis Bank';
        else if (/Bank of Baroda|BOB/i.test(accountInfo)) bankName = 'Bank of Baroda';
        else if (/Canara/i.test(accountInfo)) bankName = 'Canara Bank';
        else bankName = 'Bank Account';
      }
      if (!accountHolderName) {
        const holderMatch = accountInfo.match(/(?:Holder|Name|Beneficiary|A\/C Holder)[:\s]+([^,\n)]+)/i);
        if (holderMatch) accountHolderName = holderMatch[1].trim();
        else if (userName) accountHolderName = userName;
      }
    }

    let cleanAccountInfo = '';
    if (isUpiMethod) {
      cleanAccountInfo = `UPI: ${upiId || accountInfo || 'N/A'}${accountHolderName ? ` (${accountHolderName})` : ''}`;
    } else {
      cleanAccountInfo = `Bank: ${bankName || 'Bank'}, A/C: ${accountNumber || 'N/A'}, IFSC: ${ifsc || 'N/A'}${accountHolderName ? `, Holder: ${accountHolderName}` : ''}`;
    }

    return {
      accountInfo: cleanAccountInfo,
      accountHolderName: accountHolderName || userName || 'Masti Creator',
      bankName: bankName || (isUpiMethod ? undefined : 'Bank Transfer'),
      accountNumber: accountNumber || undefined,
      ifsc: ifsc ? ifsc.toUpperCase() : undefined,
      upiId: upiId || undefined,
      panNumber: cleanPanNumber || undefined,
      panHolderName: cleanPanHolderName || undefined
    };
  }

  requestPayout(
    userId: string,
    amount: number,
    method: 'upi' | 'bank_transfer' | 'bank' | 'paytm',
    accountInfo: string,
    extraDetails?: {
      accountHolderName?: string;
      bankName?: string;
      accountNumber?: string;
      ifsc?: string;
      upiId?: string;
      panNumber?: string;
      panHolderName?: string;
      userName?: string;
      userAvatar?: string;
    }
  ): PayoutTransaction {
    const numericAmount = Number(amount);
    if (isNaN(numericAmount) || numericAmount < 1) {
      throw new Error('Minimum withdrawal amount is ₹1.00.');
    }

    const monetization = this.getMonetizationData(userId);
    if (!monetization.isEnabled || monetization.monetizationStatus === 'disabled') {
      throw new Error('Monetization is disabled for this account on Masti Video App by Admin. Payouts and withdrawals are suspended.');
    }

    if (numericAmount > monetization.walletBalance) {
      throw new Error(`Insufficient wallet balance! Available: ₹${monetization.walletBalance.toFixed(2)}, Requested: ₹${numericAmount.toFixed(2)}`);
    }

    let user = this.findUserById(userId) || this.findUserByIdentifier(userId);
    if (!user && userId.includes('@')) {
      user = this.findUserByEmail(userId);
    }
    const canonicalUserId = user ? user.id : userId;

    const genericNames = new Set(['masti user', 'masti creator', 'masti app creator', 'creator', 'user']);
    const incomingMastiName = extraDetails?.userName ? String(extraDetails.userName).trim() : '';
    const incomingMastiAvatar = extraDetails?.userAvatar ? String(extraDetails.userAvatar).trim() : '';

    if (user) {
      if (incomingMastiName && !genericNames.has(incomingMastiName.toLowerCase()) && (!user.name || genericNames.has(user.name.trim().toLowerCase()))) {
        user.name = incomingMastiName;
      }
      if (incomingMastiAvatar && !(user as any).avatarUrl) {
        (user as any).avatarUrl = incomingMastiAvatar;
      }
    }

    const mastiDisplayName =
      (user?.name && !genericNames.has(user.name.trim().toLowerCase()) ? user.name.trim() : '') ||
      (incomingMastiName && !genericNames.has(incomingMastiName.toLowerCase()) ? incomingMastiName : '') ||
      user?.name?.trim() ||
      undefined;

    const parsed = this.parseOrFormatPayoutDetails({
      method,
      accountInfo: (accountInfo && accountInfo.trim().length > 0) ? accountInfo : (monetization.bankDetails?.upiId || (user?.email ? `${user.email.split('@')[0]}@oksbi` : 'creator@oksbi')),
      accountHolderName: extraDetails?.accountHolderName || monetization.bankDetails?.accountHolderName || mastiDisplayName || user?.name,
      bankName: extraDetails?.bankName || monetization.bankDetails?.bankName,
      accountNumber: extraDetails?.accountNumber || monetization.bankDetails?.accountNumber,
      ifsc: extraDetails?.ifsc || monetization.bankDetails?.ifsc,
      upiId: extraDetails?.upiId || monetization.bankDetails?.upiId,
      panNumber: extraDetails?.panNumber || monetization.bankDetails?.panNumber,
      panHolderName: extraDetails?.panHolderName || monetization.bankDetails?.panHolderName,
      userName: mastiDisplayName || user?.name
    });

    const payout: PayoutTransaction = {
      id: 'pay_' + uuidv4().slice(0, 8),
      userId: canonicalUserId,
      amount: numericAmount,
      currency: 'INR',
      status: 'pending',
      method,
      accountInfo: parsed.accountInfo,
      accountHolderName: parsed.accountHolderName,
      bankName: parsed.bankName,
      accountNumber: parsed.accountNumber,
      ifsc: parsed.ifsc,
      upiId: parsed.upiId,
      panNumber: parsed.panNumber,
      panHolderName: parsed.panHolderName,
      userName: mastiDisplayName || parsed.accountHolderName || 'Masti Creator',
      userEmail: user?.email || '',
      avatarUrl: (user as any)?.avatarUrl || incomingMastiAvatar || '',
      transactionRef: 'MB_' + (method === 'bank_transfer' || method === 'bank' ? 'BANK_' : 'UPI_') + Math.floor(100000000 + Math.random() * 900000000),
      createdAt: new Date().toISOString()
    };

    // Deduct from wallet balance in user's monetization settings and remember bankDetails + PAN
    if (user) {
      if (!(user as any).monetizationSettings) {
        (user as any).monetizationSettings = {};
      }
      const updatedBalance = Math.max(0, Number((monetization.walletBalance - numericAmount).toFixed(2)));
      (user as any).monetizationSettings.walletBalance = updatedBalance;
      (user as any).monetizationSettings.bankDetails = {
        upiId: parsed.upiId || (user as any).monetizationSettings?.bankDetails?.upiId,
        accountNumber: parsed.accountNumber || (user as any).monetizationSettings?.bankDetails?.accountNumber,
        ifsc: parsed.ifsc || (user as any).monetizationSettings?.bankDetails?.ifsc,
        bankName: parsed.bankName || (user as any).monetizationSettings?.bankDetails?.bankName,
        accountHolderName: parsed.accountHolderName || (user as any).monetizationSettings?.bankDetails?.accountHolderName,
        panNumber: parsed.panNumber || (user as any).monetizationSettings?.bankDetails?.panNumber,
        panHolderName: parsed.panHolderName || (user as any).monetizationSettings?.bankDetails?.panHolderName,
      };
      user.updatedAt = new Date().toISOString();
    }

    this.data.payouts.unshift(payout);

    // Send notification to creator
    this.createNotification({
      userId: canonicalUserId,
      actorId: 'masti_payout_bot',
      actorName: 'Masti Bash Payouts',
      type: 'monetization',
      title: '⏳ Withdrawal Request Submitted!',
      message: `₹${numericAmount.toFixed(2)} withdrawal request to ${parsed.accountInfo} (${method.toUpperCase()}) has been received and is under review. Ref: ${payout.transactionRef}`,
    });

    this.persist();
    return payout;
  }

  private resolveAccountLedgerKey(params: { userId?: string; email?: string; userName?: string }): string {
    const cleanUid = String(params.userId || '').trim();
    if (cleanUid && cleanUid !== 'usr_anonymous') {
      return cleanUid.toLowerCase();
    }
    const cleanEmail = String(params.email || '').trim().toLowerCase();
    if (cleanEmail) {
      return `email:${cleanEmail}`;
    }
    const cleanName = String(params.userName || 'masti creator').trim().toLowerCase();
    return `name:${cleanName}`;
  }

  private appendPermanentTransactionHistory(payout: PayoutTransaction, shouldPersist: boolean = true): TransactionHistoryEntry {
    if (!Array.isArray(this.data.transaction_history)) {
      this.data.transaction_history = [];
    }
    const existing = this.data.transaction_history.find(t => t.payoutId === payout.id);
    if (existing) {
      return existing;
    }

    const user =
      this.findUserById(payout.userId) ||
      this.findUserByIdentifier(payout.userId) ||
      (payout.userEmail ? this.findUserByEmail(payout.userEmail) : undefined);

    const resolvedUserId = user?.id || payout.userId;
    const resolvedEmail = (user?.email || payout.userEmail || '').trim();
    const resolvedEmailLower = resolvedEmail.toLowerCase();
    const genericNames = new Set(['masti user', 'masti creator', 'masti app creator', 'creator', 'user']);
    const isNonGeneric = (val?: string) => Boolean(val && val.trim() && !genericNames.has(val.trim().toLowerCase()));

    // Find any prior approved entry for this exact Masti Video App account so second/future payouts stay in the SAME list
    const aliases = this.getUserAliasIds(user, resolvedUserId);
    if (resolvedEmailLower) aliases.add(resolvedEmailLower);
    const priorEntry = this.data.transaction_history.find(t =>
      aliases.has(String(t.userId || '').toLowerCase()) ||
      (resolvedEmailLower && String(t.userEmail || '').toLowerCase() === resolvedEmailLower)
    );

    const approvedIso = payout.processedAt || payout.updatedAt || new Date().toISOString();
    const dt = new Date(approvedIso);
    const validDate = isNaN(dt.getTime()) ? new Date() : dt;
    const monthNames = [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December'
    ];
    const day = String(validDate.getDate()).padStart(2, '0');
    const month = monthNames[validDate.getMonth()] || 'January';
    const monthNumber = String(validDate.getMonth() + 1).padStart(2, '0');
    const year = String(validDate.getFullYear());
    const timePart = validDate.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
    const fullDateLabel = `${day} ${month} ${year}, ${timePart}`;

    const holderName = String(payout.accountHolderName || user?.name || payout.userName || 'Masti Creator').trim();
    // Always prefer the Masti Video App ID's name & DP first!
    const creatorName = (
      (isNonGeneric(user?.name) ? user!.name.trim() : '') ||
      (isNonGeneric(payout.userName) ? String(payout.userName).trim() : '') ||
      (isNonGeneric(priorEntry?.userName) ? String(priorEntry!.userName).trim() : '') ||
      holderName ||
      'Masti Creator'
    );
    const creatorAvatar = (user as any)?.avatarUrl || payout.avatarUrl || priorEntry?.avatarUrl || '';
    const bankDetails = (user as any)?.monetizationSettings?.bankDetails || {};
    const accountKey = priorEntry?.accountKey || this.resolveAccountLedgerKey({
      userId: resolvedUserId,
      email: resolvedEmail,
      userName: creatorName
    });

    const entry: TransactionHistoryEntry = {
      id: 'txh_' + uuidv4().slice(0, 10),
      payoutId: payout.id,
      accountKey,
      userId: resolvedUserId,
      userName: creatorName,
      userEmail: resolvedEmail,
      avatarUrl: creatorAvatar,
      accountHolderName: holderName,
      amount: Number(payout.amount) || 0,
      currency: payout.currency || 'INR',
      method: payout.method,
      accountInfo: payout.accountInfo,
      bankName: payout.bankName,
      accountNumber: payout.accountNumber,
      ifsc: payout.ifsc,
      upiId: payout.upiId,
      panNumber: payout.panNumber || bankDetails.panNumber || undefined,
      panHolderName: payout.panHolderName || bankDetails.panHolderName || undefined,
      transactionRef: payout.transactionRef,
      requestedAt: payout.createdAt || approvedIso,
      approvedAt: approvedIso,
      day,
      month,
      monthNumber,
      year,
      fullDateLabel,
      status: 'completed',
      immutable: true
    };

    // Append-only permanent record — never deleted
    this.data.transaction_history.unshift(entry);
    if (shouldPersist) {
      this.persist();
    }
    return entry;
  }

  getTransactionHistory(scopeUser?: { id?: string; email?: string; role?: string }): TransactionHistoryEntry[] {
    if (!Array.isArray(this.data.transaction_history)) {
      this.data.transaction_history = [];
    }
    // Backfill any approved payouts that aren't in transaction_history yet
    let backfilled = false;
    for (const p of (this.data.payouts || [])) {
      if (p.status === 'completed' && !this.data.transaction_history.some(t => t.payoutId === p.id)) {
        this.appendPermanentTransactionHistory(p, false);
        backfilled = true;
      }
    }
    if (backfilled) {
      this.persist();
    }

    const genericNames = new Set(['masti user', 'masti creator', 'masti app creator', 'creator', 'user']);
    const isNonGeneric = (val?: string) => Boolean(val && val.trim() && !genericNames.has(val.trim().toLowerCase()));

    // Live-enrich each permanent entry with the user's Masti Video App ID name, DP, and canonical accountKey
    const enriched = this.data.transaction_history.map(entry => {
      const liveUser =
        this.findUserById(entry.userId) ||
        this.findUserByIdentifier(entry.userId) ||
        (entry.userEmail ? this.findUserByEmail(entry.userEmail) : undefined);

      const resolvedUserId = liveUser?.id || entry.userId;
      const resolvedEmail = (liveUser?.email || entry.userEmail || '').trim();
      const mastiName = (
        (isNonGeneric(liveUser?.name) ? liveUser!.name.trim() : '') ||
        (isNonGeneric(entry.userName) ? entry.userName.trim() : '') ||
        entry.accountHolderName ||
        'Masti Creator'
      );
      const mastiAvatar = (liveUser as any)?.avatarUrl || entry.avatarUrl || '';
      const accountKey = this.resolveAccountLedgerKey({
        userId: resolvedUserId,
        email: resolvedEmail,
        userName: mastiName
      });

      return {
        ...entry,
        accountKey,
        userId: resolvedUserId,
        userName: mastiName,
        userEmail: resolvedEmail,
        avatarUrl: mastiAvatar
      };
    });

    const sorted = enriched.sort(
      (a, b) => new Date(b.approvedAt).getTime() - new Date(a.approvedAt).getTime()
    );

    if (!scopeUser || scopeUser.role === 'admin') {
      return sorted;
    }

    const selfUser = scopeUser.id ? (this.findUserById(scopeUser.id) || this.findUserByIdentifier(scopeUser.id)) : undefined;
    const aliases = this.getUserAliasIds(selfUser, scopeUser.id || scopeUser.email || '');
    const emailLower = (scopeUser.email || selfUser?.email || '').toLowerCase();
    if (emailLower) aliases.add(emailLower);

    return sorted.filter(entry =>
      aliases.has(String(entry.userId || '').toLowerCase()) ||
      (emailLower && String(entry.userEmail || '').toLowerCase() === emailLower)
    );
  }

  getSelfAdminOverview(userId: string) {
    const user = this.findUserByIdentifier(userId) || this.findUserById(userId);
    if (!user) {
      return {
        stats: {
          totalFiles: 0,
          totalVideos: 0,
          totalImages: 0,
          totalBytes: 0,
          totalUsers: 0,
          totalLikes: 0,
          totalComments: 0,
          totalShares: 0,
          totalChats: 0,
          folders: [],
          tags: []
        },
        users: [],
        recentMedia: []
      };
    }

    const myMedia = this.getAllMedia({ userId: user.id });
    const totalVideos = myMedia.filter(f => f.mediaType === 'video').length;
    const totalImages = myMedia.filter(f => f.mediaType === 'image').length;
    const totalBytes = myMedia.reduce((acc, f) => acc + (f.fileSize || 0), 0);
    const totalLikes = myMedia.reduce((acc, f) => acc + (Number((f as any).likesCount) || 0), 0);
    const totalComments = myMedia.reduce((acc, f) => acc + (Number((f as any).commentsCount) || 0), 0);
    const totalShares = myMedia.reduce((acc, f) => acc + (Number((f as any).sharesCount) || 0), 0);

    const selfUserRecord = {
      id: user.id,
      name: user.name,
      username: user.username,
      email: user.email,
      role: user.role,
      avatarUrl: (user as any).avatarUrl,
      bio: (user as any).bio,
      createdAt: user.createdAt,
      totalUploads: myMedia.length,
      isVerified: Boolean(user.isVerified),
      monetization: this.getMonetizationData(user.id)
    };

    return {
      stats: {
        totalFiles: myMedia.length,
        totalVideos,
        totalImages,
        totalBytes,
        totalUsers: 1,
        totalLikes,
        totalComments,
        totalShares,
        totalChats: this.data.chats.filter(c => c.senderId === user.id || c.receiverId === user.id).length,
        folders: Array.from(new Set(myMedia.map(f => f.folder || 'general'))).filter(Boolean),
        tags: Array.from(new Set(myMedia.flatMap(f => f.tags || []))).filter(Boolean)
      },
      users: [selfUserRecord],
      recentMedia: myMedia.slice(0, 10)
    };
  }

  updatePayoutStatus(payoutId: string, status: 'completed' | 'rejected', transactionRef?: string, adminMessage?: string): PayoutTransaction {
    const payout = this.data.payouts.find(p => p.id === payoutId);
    if (!payout) {
      throw new Error('Payout request not found.');
    }
    if (payout.status !== 'pending') {
      throw new Error(`Payout request already ${payout.status}.`);
    }

    const nowIso = new Date().toISOString();
    payout.status = status;
    payout.processedAt = nowIso;
    payout.updatedAt = nowIso;
    if (transactionRef) {
      payout.transactionRef = transactionRef;
    }
    if (adminMessage) {
      (payout as any).adminMessage = adminMessage;
    }

    const user = this.findUserById(payout.userId);

    if (status === 'completed') {
      // Permanently record approved withdrawal under user's name (Date / Month / Year — never deleted)
      this.appendPermanentTransactionHistory(payout, false);

      // Create success notification
      this.createNotification({
        userId: payout.userId,
        actorId: 'masti_payout_bot',
        actorName: 'Masti Bash Payouts',
        type: 'monetization',
        title: '🎉 Withdrawal Successful!',
        message: `Your withdrawal of ₹${payout.amount.toFixed(2)} to ${payout.accountInfo} (${payout.method.toUpperCase()}) has been APPROVED and processed. Ref: ${payout.transactionRef}`,
      });
    } else if (status === 'rejected') {
      // Refund user's balance
      if (user) {
        if (!(user as any).monetizationSettings) {
          (user as any).monetizationSettings = {};
        }
        const currentBal = (user as any).monetizationSettings.walletBalance || 0;
        (user as any).monetizationSettings.walletBalance = Number((currentBal + payout.amount).toFixed(2));
        user.updatedAt = nowIso;
      }

      // Create failure notification
      this.createNotification({
        userId: payout.userId,
        actorId: 'masti_payout_bot',
        actorName: 'Masti Bash Payouts',
        type: 'monetization',
        title: '❌ Withdrawal Rejected',
        message: `Your withdrawal of ₹${payout.amount.toFixed(2)} to ${payout.accountInfo} was rejected. The amount has been refunded back to your wallet.`,
      });
    }

    this.persist();
    return payout;
  }

  deletePayout(payoutId: string): boolean {
    const index = this.data.payouts.findIndex(p => p.id === payoutId);
    if (index === -1) {
      throw new Error('Payout request not found.');
    }
    // Note: Only deletes from pending/active requests queue; NEVER deletes from permanent transaction_history
    this.data.payouts.splice(index, 1);
    this.persist();
    return true;
  }

  deletePayouts(payoutIds: string[]): number {
    const idSet = new Set(payoutIds);
    const before = this.data.payouts.length;
    // Note: Never removes permanent transaction_history records
    this.data.payouts = this.data.payouts.filter(p => !idSet.has(p.id));
    const deletedCount = before - this.data.payouts.length;
    if (deletedCount > 0) {
      this.persist();
    }
    return deletedCount;
  }

  getPayouts(): PayoutTransaction[] {
    const list = this.data.payouts || [];
    const genericNames = new Set(['masti user', 'masti creator', 'masti app creator', 'creator', 'user']);
    return list.map(p => {
      const user =
        this.findUserById(p.userId) ||
        this.findUserByIdentifier(p.userId) ||
        (p.userEmail ? this.findUserByEmail(p.userEmail) : undefined);
      const bankDetails = (user as any)?.monetizationSettings?.bankDetails || {};
      const resolvedName =
        (user?.name && !genericNames.has(user.name.trim().toLowerCase()) ? user.name.trim() : '') ||
        (p.userName && !genericNames.has(p.userName.trim().toLowerCase()) ? p.userName.trim() : '') ||
        user?.name ||
        p.userName;
      const parsed = this.parseOrFormatPayoutDetails({
        method: p.method,
        accountInfo: p.accountInfo,
        accountHolderName: p.accountHolderName,
        bankName: p.bankName,
        accountNumber: p.accountNumber,
        ifsc: p.ifsc,
        upiId: p.upiId,
        panNumber: p.panNumber || bankDetails.panNumber,
        panHolderName: p.panHolderName || bankDetails.panHolderName,
        userName: resolvedName
      });
      return {
        ...p,
        userId: user?.id || p.userId,
        accountInfo: p.accountInfo || parsed.accountInfo,
        accountHolderName: p.accountHolderName || parsed.accountHolderName,
        bankName: p.bankName || parsed.bankName,
        accountNumber: p.accountNumber || parsed.accountNumber,
        ifsc: p.ifsc || parsed.ifsc,
        upiId: p.upiId || parsed.upiId,
        panNumber: p.panNumber || parsed.panNumber,
        panHolderName: p.panHolderName || parsed.panHolderName,
        userName: resolvedName || 'Masti Creator',
        userEmail: user?.email || p.userEmail || '',
        avatarUrl: (user as any)?.avatarUrl || p.avatarUrl || ''
      };
    });
  }

  // Two-Way App Sync: Save and return real comprehensive data for Masti Video App users
  syncUserFromApp(userData: {
    userId: string;
    firebaseUid?: string;
    username?: string;
    userName: string;
    userAvatar?: string;
    email?: string;
    followersCount?: number;
    followingCount?: number;
    bio?: string;
    socialLinks?: {
      instagram?: string;
      youtube?: string;
      facebook?: string;
      twitter?: string;
      website?: string;
      whatsapp?: string;
      telegram?: string;
    };
  }) {
    const cleanEmail = userData.email && userData.email.includes('@') ? userData.email.trim().toLowerCase() : '';
    const genericNames = new Set(['masti user', 'masti creator', 'masti app creator', 'creator', 'user']);
    const incomingName = userData.userName ? String(userData.userName).trim() : '';
    const hasSpecificName = Boolean(incomingName && !genericNames.has(incomingName.toLowerCase()));

    let user =
      this.resolveOrSyncActor({
        userId: userData.userId,
        firebaseUid: userData.firebaseUid,
        email: cleanEmail || undefined,
        userName: userData.userName,
        userAvatar: userData.userAvatar
      });

    if (!user) {
      const derivedUsername = userData.username
        ? String(userData.username).trim().toLowerCase().replace(/[^a-z0-9_]/g, '')
        : (cleanEmail ? cleanEmail.split('@')[0].replace(/[^a-zA-Z0-9_]/g, '').toLowerCase() : userData.userId.replace(/[^a-zA-Z0-9_]/g, '').toLowerCase());
      const randomApiKey = 'mb_live_' + uuidv4().replace(/-/g, '').slice(0, 24);
      user = {
        id: userData.userId,
        firebaseUid: userData.firebaseUid,
        username: derivedUsername,
        name: hasSpecificName ? incomingName : (cleanEmail ? cleanEmail.split('@')[0] : 'Masti Creator'),
        email: cleanEmail || `${userData.userId}@users.mastibase.app`,
        role: 'user',
        passwordHash: 'masti_video_app_synced',
        apiKey: randomApiKey,
        followersCount: userData.followersCount !== undefined && Number.isFinite(Number(userData.followersCount)) ? Number(userData.followersCount) : 0,
        followingCount: userData.followingCount !== undefined && Number.isFinite(Number(userData.followingCount)) ? Number(userData.followingCount) : 0,
        isVerified: false,
        monetizationStatus: 'disabled',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      (user as any).avatarUrl = userData.userAvatar ? String(userData.userAvatar).trim() : '';
      (user as any).bio = userData.bio !== undefined ? String(userData.bio).trim() : '';
      (user as any).socialLinks = userData.socialLinks && typeof userData.socialLinks === 'object' ? userData.socialLinks : {};
      this.data.users.push(user);
      this.data.api_keys.push({
        id: 'key_' + uuidv4().slice(0, 8),
        userId: user.id,
        keyName: 'Personal Key',
        key: randomApiKey,
        createdAt: new Date().toISOString()
      });
    } else {
      if (userData.firebaseUid && !user.firebaseUid) {
        user.firebaseUid = userData.firebaseUid;
      }
      if (cleanEmail && (!user.email || user.email.endsWith('@mastiapp.io') || user.email.endsWith('@users.mastibase.app') || user.email.endsWith('@firebase.mastibash.io'))) {
        user.email = cleanEmail;
      }
      if (userData.username) {
        const cleanUsername = String(userData.username).trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
        if (cleanUsername) user.username = cleanUsername;
      }
      if (hasSpecificName || !user.name) {
        const nextName = incomingName || user.name || 'Masti Creator';
        if (nextName !== user.name) {
          user.name = nextName;
          const userAliases = this.getUserAliasIds(user, user.id);
          for (const m of this.data.media_files) {
            if (userAliases.has(String(m.userId || '').toLowerCase()) || (user.email && m.userEmail?.toLowerCase() === user.email.toLowerCase())) {
              m.userName = nextName;
            }
          }
          for (const c of this.data.comments) {
            if (userAliases.has(String(c.userId || '').toLowerCase())) c.userName = nextName;
          }
        }
      }
      if (typeof userData.userAvatar === 'string' && userData.userAvatar.trim()) {
        const nextAvatar = userData.userAvatar.trim();
        (user as any).avatarUrl = nextAvatar;
        const userAliases = this.getUserAliasIds(user, user.id);
        for (const m of this.data.media_files) {
          if (userAliases.has(String(m.userId || '').toLowerCase()) || (user.email && m.userEmail?.toLowerCase() === user.email.toLowerCase())) {
            m.userAvatar = nextAvatar;
          }
        }
        for (const c of this.data.comments) {
          if (userAliases.has(String(c.userId || '').toLowerCase())) c.userAvatar = nextAvatar;
        }
      }
      if (userData.bio !== undefined) {
        (user as any).bio = String(userData.bio).trim();
      }
      if (userData.socialLinks && typeof userData.socialLinks === 'object') {
        (user as any).socialLinks = {
          ...((user as any).socialLinks || {}),
          ...userData.socialLinks
        };
      }
      // Preserve real server follow graph counts; only seed imported counts if server follows table has never tracked any follow for this user and count is currently 0
      const serverFollows = this.getFollowers(user.id).length;
      const serverFollowing = this.getFollowing(user.id).length;
      if (serverFollows > 0) {
        user.followersCount = serverFollows;
      } else if (!user.followersCount && userData.followersCount !== undefined && userData.followersCount !== null && Number.isFinite(Number(userData.followersCount))) {
        user.followersCount = Number(userData.followersCount);
      }
      if (serverFollowing > 0) {
        user.followingCount = serverFollowing;
      } else if (!user.followingCount && userData.followingCount !== undefined && userData.followingCount !== null && Number.isFinite(Number(userData.followingCount))) {
        user.followingCount = Number(userData.followingCount);
      }
      user.updatedAt = new Date().toISOString();
    }

    this.persist();
    return this.getUserSyncedProfile(user.id);
  }

  getUserSyncedProfile(userIdOrEmail: string) {
    const user = this.findUserByIdentifier(userIdOrEmail);
    const targetUserId = user?.id || userIdOrEmail;
    const targetEmail = user?.email?.toLowerCase() || (userIdOrEmail.includes('@') ? userIdOrEmail.toLowerCase() : undefined);
    const aliasSet = this.getUserAliasIds(user, targetUserId);
    if (targetEmail) aliasSet.add(targetEmail);

    const userMedia = this.data.media_files.filter(
      m => aliasSet.has(String(m.userId || '').toLowerCase()) ||
           (targetEmail && m.userEmail?.toLowerCase() === targetEmail)
    );
    const likedMediaIds = Array.from(new Set(
      this.data.likes.filter(l => aliasSet.has(String(l.userId || '').toLowerCase())).map(l => l.mediaId)
    ));
    const savedMediaIds = Array.from(new Set(
      this.data.saves.filter(s => aliasSet.has(String(s.userId || '').toLowerCase())).map(s => s.mediaId)
    ));
    const followers = this.data.follows.filter(f => aliasSet.has(String(f.followingId || '').toLowerCase()));
    const following = this.data.follows.filter(f => aliasSet.has(String(f.followerId || '').toLowerCase()));
    const chatThreads = this.getUserChatThreads(targetUserId);
    const notifications = this.getUserNotifications(targetUserId);
    const monetization = this.getMonetizationData(targetUserId);

    const mediaIdSet = new Set(userMedia.map(m => m.id));
    const totalLikesReceived = this.data.likes.filter(l => mediaIdSet.has(l.mediaId)).length;
    const totalCommentsReceived = this.data.comments.filter(c => mediaIdSet.has(c.mediaId)).length;
    const totalSharesReceived = this.data.shares.filter(s => mediaIdSet.has(s.mediaId)).length;
    const totalSavesReceived = this.data.saves.filter(s => mediaIdSet.has(s.mediaId)).length;
    const totalViewsReceived = userMedia.reduce((acc, m) => acc + (m.viewsCount || 0), 0);
    const uniqueFollowerIds = new Set(followers.map(f => String(this.resolveCanonicalUserId(f.followerId)).toLowerCase()));
    const uniqueFollowingIds = new Set(following.map(f => String(this.resolveCanonicalUserId(f.followingId)).toLowerCase()));
    const followersCount = uniqueFollowerIds.size > 0 ? uniqueFollowerIds.size : (user?.followersCount || 0);
    const followingCount = uniqueFollowingIds.size > 0 ? uniqueFollowingIds.size : (user?.followingCount || 0);
    const username = user?.username || (targetEmail ? targetEmail.split('@')[0] : targetUserId);

    return {
      syncedAt: new Date().toISOString(),
      user: {
        id: targetUserId,
        firebaseUid: user?.firebaseUid,
        username,
        name: user?.name || (targetEmail ? targetEmail.split('@')[0] : 'Masti Creator'),
        email: user?.email || targetEmail || `${targetUserId}@users.mastibase.app`,
        avatarUrl: (user as any)?.avatarUrl || '',
        bio: (user as any)?.bio || '',
        socialLinks: (user as any)?.socialLinks || {},
        followersCount,
        followingCount,
        postsCount: userMedia.length,
        mediaCount: userMedia.length,
        totalUploads: userMedia.length,
        savesCount: savedMediaIds.length,
        totalLikesReceived,
        totalCommentsReceived,
        totalSharesReceived,
        totalSavesReceived,
        totalViewsReceived,
        isMonetized: monetization.isEnabled,
        monetizationEnabled: monetization.isEnabled,
        monetizationStatus: monetization.monetizationStatus,
        isVerified: user ? Boolean(user.isVerified) : false,
        apiKey: user?.apiKey || ''
      },
      uploadedMedia: userMedia,
      savedMedia: this.data.media_files.filter(m => savedMediaIds.includes(m.id)),
      savedMediaIds,
      notifications,
      unreadNotificationsCount: notifications.filter(n => !n.isRead).length,
      monetization,
      followers,
      following,
      chatThreads,
      unreadChatsCount: chatThreads.reduce((sum, t) => sum + t.unreadCount, 0),
      likedMediaIds
    };
  }

  getPublicCreators(): Array<{
    id: string;
    name: string;
    username: string;
    email: string;
    role: string;
    avatarUrl?: string;
    followersCount: number;
    followingCount: number;
    postsCount: number;
    mediaCount: number;
    likesCount: number;
    commentsCount: number;
    sharesCount: number;
    savesCount: number;
    viewsCount: number;
    totalViewsReceived: number;
    badge?: string;
    bio?: string;
    socialLinks?: any;
    monetization?: MonetizationData;
    isVerified?: boolean;
    createdAt: string;
  }> {
    const seenIds = new Set<string>();
    const uniqueUsers = this.data.users.filter(u => {
      if (!u.id || seenIds.has(u.id)) return false;
      seenIds.add(u.id);
      return true;
    });

    return uniqueUsers.map(u => {
      const aliasSet = this.getUserAliasIds(u, u.id);
      const userMedia = this.data.media_files.filter(
        m => aliasSet.has(String(m.userId || '').toLowerCase()) ||
             (u.email && m.userEmail?.toLowerCase() === u.email.toLowerCase())
      );
      const mediaIdSet = new Set(userMedia.map(m => m.id));
      const userLikes = this.data.likes.filter(l => mediaIdSet.has(l.mediaId)).length;
      const userComments = this.data.comments.filter(c => mediaIdSet.has(c.mediaId)).length;
      const userShares = this.data.shares.filter(s => mediaIdSet.has(s.mediaId)).length;
      const userSaves = this.data.saves.filter(s => mediaIdSet.has(s.mediaId)).length;
      const userViews = userMedia.reduce((sum, m) => sum + (m.viewsCount || 0), 0);
      const followersList = this.data.follows.filter(f => aliasSet.has(String(f.followingId || '').toLowerCase()));
      const followingList = this.data.follows.filter(f => aliasSet.has(String(f.followerId || '').toLowerCase()));
      const followers = new Set(followersList.map(f => String(this.resolveCanonicalUserId(f.followerId)).toLowerCase())).size;
      const following = new Set(followingList.map(f => String(this.resolveCanonicalUserId(f.followingId)).toLowerCase())).size;

      let badge = 'Creator';
      if (u.role === 'admin') badge = 'Official Admin';
      else if (u.name.includes('DJ')) badge = 'Top DJ';
      else if (u.name.includes('Music') || u.name.includes('Star')) badge = 'Star Artist';
      else if (u.name.includes('Comedy')) badge = 'Popular Comedy';
      else if (u.name.includes('Tech')) badge = 'Developer Studio';

      const username = u.username || (u.email ? u.email.split('@')[0] : `user_${u.id.slice(0, 6)}`);

      return {
        id: u.id,
        name: u.name,
        username,
        email: u.email,
        role: u.role,
        avatarUrl: (u as any).avatarUrl || '',
        followersCount: followers > 0 ? followers : (u.followersCount || 0),
        followingCount: following > 0 ? following : (u.followingCount || 0),
        postsCount: userMedia.length,
        mediaCount: userMedia.length,
        likesCount: userLikes,
        commentsCount: userComments,
        sharesCount: userShares,
        savesCount: userSaves,
        viewsCount: userViews,
        totalViewsReceived: userViews,
        badge,
        isVerified: Boolean(u.isVerified),
        bio: (u as any).bio || '',
        monetization: this.getMonetizationData(u.id),
        socialLinks: (u as any).socialLinks || {},
        createdAt: u.createdAt
      };
    });
  }

  getSocialStats() {
    return {
      totalUsers: this.data.users.length,
      totalMedia: this.data.media_files.length,
      totalLikes: this.data.likes.length,
      totalSaves: this.data.saves.length,
      totalComments: this.data.comments.length,
      totalShares: this.data.shares.length,
      totalFollows: this.data.follows.length,
      totalChats: this.data.chats.length
    };
  }

  // ---------------- SAVES / BOOKMARKS / FAVORITES ---------------- //
  toggleSave(mediaId: string, userId: string): { isSaved: boolean; savesCount: number } {
    const resolvedId = this.resolveCanonicalUserId(userId);
    const actor = resolvedId !== 'usr_anonymous' ? this.ensureAppUser({ userId: resolvedId }) : undefined;
    const effectiveUserId = actor?.id || resolvedId;
    const aliasSet = this.getUserAliasIds(actor, effectiveUserId);

    const existingIndex = this.data.saves.findIndex(
      s => s.mediaId === mediaId && aliasSet.has(String(s.userId || '').toLowerCase())
    );
    let isSaved = false;

    if (existingIndex >= 0) {
      this.data.saves = this.data.saves.filter(
        s => !(s.mediaId === mediaId && aliasSet.has(String(s.userId || '').toLowerCase()))
      );
      isSaved = false;
    } else {
      this.data.saves.push({
        id: 'save_' + uuidv4().slice(0, 8),
        mediaId,
        userId: effectiveUserId,
        createdAt: new Date().toISOString()
      });
      isSaved = true;
    }

    const savesCount = this.data.saves.filter(s => s.mediaId === mediaId).length;
    const media = this.getMediaById(mediaId);
    if (media) {
      media.savesCount = savesCount;
      media.updatedAt = new Date().toISOString();
    }

    this.persist();

    if (isSaved && media && !aliasSet.has(String(media.userId || '').toLowerCase())) {
      this.createNotification({
        userId: media.userId,
        actorId: effectiveUserId,
        actorName: actor?.name || 'Someone',
        actorAvatar: (actor as any)?.avatarUrl || '',
        type: 'save',
        title: 'Video Saved',
        message: `${actor?.name || 'Someone'} saved your video to their bookmarks!`,
        mediaId: media.id,
        mediaThumbnail: media.thumbnailUrl || media.fileUrl
      });
    }

    return { isSaved, savesCount };
  }

  logCall(params: { callerId: string; callerName: string; receiverId: string; receiverName: string; callType: 'video' | 'audio' }): Notification {
    const caller = this.findUserById(params.callerId);
    const notif = this.createNotification({
      userId: params.receiverId,
      actorId: params.callerId,
      actorName: params.callerName || caller?.name || 'Someone',
      type: params.callType === 'video' ? 'video_call' : 'audio_call',
      title: params.callType === 'video' ? 'Incoming Video Call 📹' : 'Incoming Audio Call 📞',
      message: `initiated a ${params.callType} call with you.`
    });
    return notif;
  }

  initiateCall(callerId: string, callerName: string, receiverId: string, receiverName: string, callType: 'audio' | 'video') {
    const callId = 'call_' + uuidv4().slice(0, 8);
    const newCall = {
      callId,
      callerId,
      receiverId,
      status: 'ringing' as const,
      callType,
      createdAt: new Date().toISOString()
    };
    this.activeCallsList.push(newCall);

    // Also trigger logCall notification
    this.logCall({
      callerId,
      callerName,
      receiverId,
      receiverName,
      callType
    });

    return newCall;
  }

  addCallSignal(senderId: string, receiverId: string, type: string, payload: any) {
    const signal = {
      id: 'sig_' + uuidv4().slice(0, 8),
      senderId,
      receiverId,
      type,
      payload,
      createdAt: new Date().toISOString()
    };
    this.callSignals.push(signal);
    return signal;
  }

  getCallSignals(receiverId: string) {
    // Get and clear signals for this receiver
    const filtered = this.callSignals.filter(s => s.receiverId === receiverId);
    this.callSignals = this.callSignals.filter(s => s.receiverId !== receiverId);
    return filtered;
  }

  updateCallStatus(callId: string, status: 'connected' | 'ended') {
    const call = this.activeCallsList.find(c => c.callId === callId);
    if (call) {
      call.status = status;
    }
    return call;
  }

  getUserSaves(userIdOrEmail: string): MediaFile[] {
    const u = this.findUserByIdentifier(userIdOrEmail);
    const aliasSet = this.getUserAliasIds(u, userIdOrEmail);
    const savedMediaIds = new Set(
      this.data.saves
        .filter(s => aliasSet.has(String(s.userId || '').toLowerCase()))
        .map(s => s.mediaId)
    );
    return this.data.media_files.filter(m => savedMediaIds.has(m.id));
  }

  // ---------------- SEARCH HISTORY ---------------- //
  addSearchHistory(userId: string, query: string): SearchHistoryItem {
    const cleanQuery = query.trim();
    if (!cleanQuery) return null as any;

    // Remove duplicates for this user
    this.data.search_history = this.data.search_history.filter(s => !(s.userId === userId && s.query.toLowerCase() === cleanQuery.toLowerCase()));

    const item: SearchHistoryItem = {
      id: 'sh_' + uuidv4().slice(0, 8),
      userId,
      query: cleanQuery,
      createdAt: new Date().toISOString()
    };

    this.data.search_history.unshift(item);
    if (this.data.search_history.length > 500) {
      this.data.search_history = this.data.search_history.slice(0, 500);
    }
    this.persist();
    return item;
  }

  getSearchHistory(userId: string): SearchHistoryItem[] {
    return this.data.search_history.filter(s => s.userId === userId).slice(0, 20);
  }

  clearSearchHistory(userId: string): boolean {
    this.data.search_history = this.data.search_history.filter(s => s.userId !== userId);
    this.persist();
    return true;
  }

  // ---------------- BLOCK / MUTE / REPORT ---------------- //
  blockUser(userId: string, targetUserId: string): { isBlocked: boolean; blockedUsers: string[] } {
    const user = this.findUserById(userId);
    if (!user) return { isBlocked: false, blockedUsers: [] };

    user.blockedUsers = user.blockedUsers || [];
    const index = user.blockedUsers.indexOf(targetUserId);
    let isBlocked = false;

    if (index >= 0) {
      user.blockedUsers.splice(index, 1);
      isBlocked = false;
    } else {
      user.blockedUsers.push(targetUserId);
      isBlocked = true;
    }

    user.updatedAt = new Date().toISOString();
    this.persist();
    return { isBlocked, blockedUsers: user.blockedUsers };
  }

  muteUser(userId: string, targetUserId: string): { isMuted: boolean; mutedUsers: string[] } {
    const user = this.findUserById(userId);
    if (!user) return { isMuted: false, mutedUsers: [] };

    user.mutedUsers = user.mutedUsers || [];
    const index = user.mutedUsers.indexOf(targetUserId);
    let isMuted = false;

    if (index >= 0) {
      user.mutedUsers.splice(index, 1);
      isMuted = false;
    } else {
      user.mutedUsers.push(targetUserId);
      isMuted = true;
    }

    user.updatedAt = new Date().toISOString();
    this.persist();
    return { isMuted, mutedUsers: user.mutedUsers };
  }

  reportContent(reporterId: string, targetType: 'video' | 'user' | 'comment', targetId: string, reason: string): ReportItem {
    const report: ReportItem = {
      id: 'rep_' + uuidv4().slice(0, 8),
      reporterId,
      targetType,
      targetId,
      reason,
      createdAt: new Date().toISOString()
    };

    this.data.reports.push(report);
    this.persist();
    return report;
  }

  createSupportTicket(params: { userId: string; userName: string; userEmail?: string; subject: string; message: string }): SupportTicket {
    const user = this.findUserById(params.userId);
    const ticket: SupportTicket = {
      id: 'tkt_' + uuidv4().slice(0, 8),
      userId: params.userId,
      userName: params.userName || user?.name || 'User',
      userEmail: params.userEmail || user?.email,
      subject: params.subject,
      message: params.message,
      status: 'open',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    this.data.support_tickets.unshift(ticket);

    this.createNotification({
      userId: 'usr_rajkali_owner',
      actorId: params.userId,
      actorName: ticket.userName,
      type: 'system',
      title: '🆘 New Help / Support Ticket',
      message: `sent a support request: "${params.subject}"`
    });

    this.persist();
    return ticket;
  }

  getSupportTickets(): SupportTicket[] {
    return this.data.support_tickets.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  resolveSupportTicket(ticketId: string, adminReply: string): SupportTicket | null {
    const ticket = this.data.support_tickets.find(t => t.id === ticketId);
    if (ticket) {
      ticket.status = 'resolved';
      ticket.adminReply = adminReply;
      ticket.updatedAt = new Date().toISOString();

      this.createNotification({
        userId: ticket.userId,
        actorId: 'usr_rajkali_owner',
        actorName: 'Rajkali (Admin)',
        type: 'system',
        title: '✅ Support Ticket Resolved',
        message: `Admin replied: "${adminReply}"`
      });

      this.persist();
      return ticket;
    }
    return null;
  }

  // ---------------- LIVE STREAM VIEWER COUNT ---------------- //
  getLiveVideoViewerCount(videoId: string): { count: number; videoId: string } {
    const count = this.liveViewers.get(videoId) || 0;
    return { count, videoId };
  }

  setLiveVideoViewerCount(videoId: string, count: number): { count: number; videoId: string } {
    this.liveViewers.set(videoId, Math.max(0, count));
    return { count: this.liveViewers.get(videoId)!, videoId };
  }

  // ---------------- VIDEO FEED WITH DYNAMIC LIVE PROFILE & SOCIAL DATA ---------------- //
  getVideoFeed(currentUserId?: string, limit: number = 0, page: number = 1, baseUrl: string = ''): VideoFeedItem[] {
    const videos = this.data.media_files
      .filter(m => m.mediaType === 'video' && m.visibility !== 'private')
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    // If limit <= 0, return all videos (unlimited)
    const paginated = limit > 0
      ? videos.slice((Math.max(1, page) - 1) * limit, (Math.max(1, page) - 1) * limit + limit)
      : videos;

    const viewerUser = currentUserId ? this.findUserByIdentifier(currentUserId) : undefined;
    const viewerAliasSet = currentUserId ? this.getUserAliasIds(viewerUser, currentUserId) : new Set<string>();

    return paginated.map(video => {
      // Resolve latest user profile dynamically from users table (Single Source of Truth)
      const creator = this.findUserByIdentifier(video.userId) || this.findUserByEmail(video.userEmail || '');
      const creatorAliasSet = this.getUserAliasIds(creator, video.userId);
      const creatorName = creator?.name || video.userName || 'Masti Creator';
      const creatorUsername = creator?.username || (creator?.email ? creator.email.split('@')[0] : `user_${(video.userId || 'guest').slice(0, 6)}`);
      const creatorAvatar = (creator as any)?.avatarUrl || video.userAvatar || '';
      const creatorFollowsCount = new Set(
        this.data.follows
          .filter(f => creatorAliasSet.has(String(f.followingId || '').toLowerCase()))
          .map(f => String(this.resolveCanonicalUserId(f.followerId)).toLowerCase())
      ).size;
      const creatorFollowingCount = new Set(
        this.data.follows
          .filter(f => creatorAliasSet.has(String(f.followerId || '').toLowerCase()))
          .map(f => String(this.resolveCanonicalUserId(f.followingId)).toLowerCase())
      ).size;
      const followersCount = creatorFollowsCount > 0 ? creatorFollowsCount : (creator?.followersCount || 0);
      const followingCount = creatorFollowingCount > 0 ? creatorFollowingCount : (creator?.followingCount || 0);

      // Resolve real-time social metrics
      const likesCount = this.data.likes.filter(l => l.mediaId === video.id).length;
      const commentsCount = this.data.comments.filter(c => c.mediaId === video.id).length;
      const sharesCount = this.data.shares.filter(s => s.mediaId === video.id).length;
      const savesCount = this.data.saves.filter(s => s.mediaId === video.id).length;
      const viewsCount = video.viewsCount || 0;

      const isLiked = currentUserId
        ? this.data.likes.some(l => l.mediaId === video.id && viewerAliasSet.has(String(l.userId || '').toLowerCase()))
        : false;
      const isSaved = currentUserId
        ? this.data.saves.some(s => s.mediaId === video.id && viewerAliasSet.has(String(s.userId || '').toLowerCase()))
        : false;
      const isFollowing = currentUserId
        ? this.data.follows.some(
            f => viewerAliasSet.has(String(f.followerId || '').toLowerCase()) &&
                 creatorAliasSet.has(String(f.followingId || '').toLowerCase())
          )
        : false;

      let fullVideoUrl = video.fileUrl || '';
      if (fullVideoUrl.startsWith('/') && baseUrl) {
        fullVideoUrl = `${baseUrl}${fullVideoUrl}`;
      }

      let fullThumbnailUrl = video.posterUrl || video.thumbnailUrl || video.fileUrl || '';
      if (fullThumbnailUrl.startsWith('/') && baseUrl) {
        fullThumbnailUrl = `${baseUrl}${fullThumbnailUrl}`;
      }

      const { qualities, qualityUrls } = buildQualityOptions(video.id, baseUrl, video.width, video.height, (video as any).qualityFiles);

      return {
        id: video.id,
        userId: creator?.id || video.userId,
        videoUrl: fullVideoUrl,
        thumbnailUrl: fullThumbnailUrl,
        qualities,
        qualityUrls,
        title: video.title || video.originalName,
        caption: video.caption || video.tags?.join(' ') || video.originalName,
        hashtags: video.tags || [],
        mentions: video.mentions || [],
        music: video.music || { title: 'Original Sound', artist: creatorName },
        duration: video.duration || 15,
        createdAt: video.createdAt,
        visibility: video.visibility || 'public',
        commentsEnabled: video.commentsEnabled !== false,
        duetEnabled: video.duetEnabled !== false,
        profile: {
          id: creator?.id || video.userId,
          firebaseUid: creator?.firebaseUid,
          name: creatorName,
          username: creatorUsername,
          avatarUrl: creatorAvatar,
          bio: (creator as any)?.bio || '',
          socialLinks: (creator as any)?.socialLinks || {},
          followersCount,
          followingCount,
          isVerified: Boolean(creator?.isVerified)
        },
        social: {
          likes: likesCount,
          comments: commentsCount,
          views: viewsCount,
          shares: sharesCount,
          saves: savesCount,
          isLiked,
          isSaved,
          isBookmarked: isSaved,
          isFollowing,
          isFollowingCreator: isFollowing
        },
        likesCount,
        commentsCount,
        sharesCount,
        savesCount,
        viewsCount,
        isLiked,
        isSaved,
        isBookmarked: isSaved,
        isFollowing: isFollowing
      };
    });
  }

  // ---------------- GOOGLE ADMOB REVENUE & ADS ENGINE ---------------- //
  getAdMobConfig(): AdMobConfig {
    if (!this.data.admob_config) {
      this.data.admob_config = {
        appId: 'ca-app-pub-3940256099942544~3347511713',
        bannerAdUnitId: 'ca-app-pub-3940256099942544/6300978111',
        interstitialAdUnitId: 'ca-app-pub-3940256099942544/1033173712',
        rewardedAdUnitId: 'ca-app-pub-3940256099942544/5224354917',
        nativeAdUnitId: 'ca-app-pub-3940256099942544/2247696110',
        appOpenAdUnitId: 'ca-app-pub-3940256099942544/9257395921',
        customAdUnits: [],
        isAdMobEnabled: true,
        isMonetizationEnabled: true,
        testMode: true,
        adFrequency: 4,
        reelsAdFrequency: 4,
        isVideoCallingEnabled: true,
        isAudioCallingEnabled: true,
        isVirtualGiftingEnabled: false,
        isBadgesEnabled: false,
        isSubscriptionsEnabled: false,
        isStarsEnabled: false,
        isPremiumGoldEnabled: false,
        isVerificationEnabled: true,
        isLiveStreamingEnabled: false,
        isReferralEnabled: false,
        isCoinStoreEnabled: false,
        isMaintenanceMode: false,
        minWithdrawalAmount: 500,
        earningRatePer1000Views: 10,
        announcementText: 'Welcome to Masti Video App! Earn coins by watching and creating reels.',
        isUploadAllowed: true,
        appVersion: '1.0.0',
        forceUpdate: false,
        updateUrl: 'https://play.google.com/store',
        theme: {
          primaryColor: '#6366f1',
          secondaryColor: '#db2777',
          fontFamily: 'modern',
          borderRadius: 16,
          layoutType: 'reels',
          iconStyle: 'outline',
          isDarkMode: true,
          cameraEngine: 'expo'
        },
        updatedAt: new Date().toISOString()
      };
      this.persist();
    }
    const cfg = this.data.admob_config;
    const freq = Math.max(1, Math.min(100, Math.floor(Number(cfg.adFrequency ?? cfg.reelsAdFrequency ?? 4) || 4)));
    cfg.adFrequency = freq;
    cfg.reelsAdFrequency = freq;
    if (!Array.isArray(cfg.customAdUnits)) {
      cfg.customAdUnits = [];
    }
    if (cfg.appOpenAdUnitId === undefined) {
      cfg.appOpenAdUnitId = 'ca-app-pub-3940256099942544/9257395921';
    }
    return cfg;
  }

  updateAdMobConfig(updates: Partial<AdMobConfig>): AdMobConfig {
    const current = this.getAdMobConfig();
    const incoming = (updates && typeof updates === 'object') ? updates : {};

    const cleanStr = (val: unknown, fallback: string) =>
      typeof val === 'string' ? val.trim() : fallback;

    const rawFreq = incoming.adFrequency ?? incoming.reelsAdFrequency ?? current.adFrequency ?? 4;
    const parsedFreq = Math.floor(Number(rawFreq));
    const adFrequency = Number.isFinite(parsedFreq) && parsedFreq >= 1
      ? Math.min(100, parsedFreq)
      : (current.adFrequency || 4);

    const allowedTypes = new Set(['banner', 'interstitial', 'rewarded', 'native', 'app_open']);
    const customAdUnits = Array.isArray(incoming.customAdUnits)
      ? incoming.customAdUnits
          .filter((u: any) => u && typeof u === 'object' && typeof u.unitId === 'string' && u.unitId.trim().length > 0)
          .map((u: any, idx: number) => ({
            id: typeof u.id === 'string' && u.id.trim() ? u.id.trim() : `unit_${Date.now()}_${idx}`,
            name: typeof u.name === 'string' && u.name.trim() ? u.name.trim() : `Custom Ad Unit ${idx + 1}`,
            adType: allowedTypes.has(u.adType) ? u.adType : 'banner',
            unitId: u.unitId.trim(),
            enabled: u.enabled !== false,
          }))
      : (Array.isArray(current.customAdUnits) ? current.customAdUnits : []);

    const hasCustomUnitsUpdate = Array.isArray(incoming.customAdUnits);
    const firstEnabledUnit = (type: string) =>
      customAdUnits.find((u: any) => u.adType === type && u.enabled)?.unitId || '';

    this.data.admob_config = {
      ...current,
      ...incoming,
      appId: cleanStr(incoming.appId, current.appId),
      bannerAdUnitId: hasCustomUnitsUpdate && incoming.bannerAdUnitId === undefined
        ? firstEnabledUnit('banner')
        : cleanStr(incoming.bannerAdUnitId, hasCustomUnitsUpdate ? firstEnabledUnit('banner') : current.bannerAdUnitId),
      interstitialAdUnitId: hasCustomUnitsUpdate && incoming.interstitialAdUnitId === undefined
        ? firstEnabledUnit('interstitial')
        : cleanStr(incoming.interstitialAdUnitId, hasCustomUnitsUpdate ? firstEnabledUnit('interstitial') : current.interstitialAdUnitId),
      rewardedAdUnitId: hasCustomUnitsUpdate && incoming.rewardedAdUnitId === undefined
        ? firstEnabledUnit('rewarded')
        : cleanStr(incoming.rewardedAdUnitId, hasCustomUnitsUpdate ? firstEnabledUnit('rewarded') : current.rewardedAdUnitId),
      nativeAdUnitId: hasCustomUnitsUpdate && incoming.nativeAdUnitId === undefined
        ? firstEnabledUnit('native')
        : cleanStr(incoming.nativeAdUnitId, hasCustomUnitsUpdate ? firstEnabledUnit('native') : current.nativeAdUnitId),
      appOpenAdUnitId: hasCustomUnitsUpdate && incoming.appOpenAdUnitId === undefined
        ? firstEnabledUnit('app_open')
        : cleanStr(incoming.appOpenAdUnitId, hasCustomUnitsUpdate ? firstEnabledUnit('app_open') : (current.appOpenAdUnitId || '')),
      customAdUnits,
      adFrequency,
      reelsAdFrequency: adFrequency,
      theme: incoming.theme ? { ...(current.theme || {}), ...incoming.theme } as any : current.theme,
      updatedAt: new Date().toISOString()
    };
    this.persist();
    return this.data.admob_config;
  }
}

// Lazy: Workers forbid random values at global scope, so construct on first use (inside a request).
let __dbInstance: any = null;
const __getDb = () => (__dbInstance ??= new Database());
export const db: Database = new Proxy({} as any, {
  get(_t, prop) { const d = __getDb(); const v = d[prop]; return typeof v === 'function' ? v.bind(d) : v; },
  set(_t, prop, value) { __getDb()[prop] = value; return true; },
  has(_t, prop) { return prop in __getDb(); },
});

