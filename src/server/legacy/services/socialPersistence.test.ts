import { describe, expect, it } from 'vitest';
import app from '../app';
import { db } from '../db';
import { handleLegacy } from '../handler';
import { createRes } from '../shims/express';

const MEDIA_ID = 'med_social_persistence_test';
const VIEWER_ID = 'usr_social_viewer_test';
const CREATOR_ID = 'usr_social_creator_test';

function runAndReload(action: () => void, afterReload?: () => void) {
  const previousState = JSON.parse(JSON.stringify(db.__snapshot()));
  try {
    db.__hydrate({
      users: [
        { id: VIEWER_ID, name: 'Viewer', email: 'viewer@example.com' },
        { id: CREATOR_ID, name: 'Creator', email: 'creator@example.com' },
      ],
      media_files: [{
        id: MEDIA_ID,
        userId: CREATOR_ID,
        originalName: 'Test video',
        likesCount: 0,
        commentsCount: 0,
        sharesCount: 0,
        savesCount: 0,
      }],
      likes: [],
      saves: [],
      comments: [],
      shares: [],
      follows: [],
      notifications: [],
    });
    db.__dirty = false;

    action();

    expect(db.__dirty).toBe(true);
    const persistedState = JSON.parse(JSON.stringify(db.__snapshot()));
    db.__dirty = false;
    db.__hydrate(persistedState);
    expect(db.__dirty).toBe(false);
    if (afterReload) afterReload();
    return JSON.parse(JSON.stringify(db.__snapshot()));
  } finally {
    db.__dirty = false;
    db.__hydrate(previousState);
    db.__dirty = false;
  }
}

async function callApp(method: string, path: string, headers: Record<string, string>, body?: any) {
  const req: any = {
    method,
    url: path,
    originalUrl: path,
    path: path.split('?')[0],
    baseUrl: '',
    query: {},
    params: {},
    body: body || {},
    headers: Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])),
    protocol: 'https',
    hostname: 'test.local',
    ip: '127.0.0.1',
    get(n: string) { return this.headers[n.toLowerCase()]; },
    header(n: string) { return this.headers[n.toLowerCase()]; },
  };
  const res = createRes();
  await (app as any).handle(req, res);
  return { status: res.statusCode, body: res.body ? JSON.parse(res.body) : null };
}

describe('social action persistence after reopening', () => {
  it('keeps a video like for the same user', () => {
    const state = runAndReload(() => db.toggleLike(MEDIA_ID, VIEWER_ID, 'Viewer'));
    expect(state.likes).toEqual(expect.arrayContaining([
      expect.objectContaining({ mediaId: MEDIA_ID, userId: VIEWER_ID }),
    ]));
  });

  it('keeps a comment attached to its video and user', () => {
    const state = runAndReload(() => db.addComment(MEDIA_ID, VIEWER_ID, 'Viewer', 'Keeps after reopening'));
    expect(state.comments).toEqual(expect.arrayContaining([
      expect.objectContaining({ mediaId: MEDIA_ID, userId: VIEWER_ID, text: 'Keeps after reopening' }),
    ]));
  });

  it('keeps a share record for the video', () => {
    const state = runAndReload(() => db.recordShare(MEDIA_ID, VIEWER_ID, 'direct'));
    expect(state.shares).toEqual(expect.arrayContaining([
      expect.objectContaining({ mediaId: MEDIA_ID, userId: VIEWER_ID, platform: 'direct' }),
    ]));
  });

  it('keeps a saved video in the same user bookmark list', () => {
    const state = runAndReload(() => db.toggleSave(MEDIA_ID, VIEWER_ID));
    expect(state.saves).toEqual(expect.arrayContaining([
      expect.objectContaining({ mediaId: MEDIA_ID, userId: VIEWER_ID }),
    ]));
  });

  it('keeps the follow relationship between the same two accounts', () => {
    const state = runAndReload(() => db.toggleFollow(VIEWER_ID, CREATOR_ID, 'Viewer', 'Creator'));
    expect(state.follows).toEqual(expect.arrayContaining([
      expect.objectContaining({ followerId: VIEWER_ID, followingId: CREATOR_ID }),
    ]));
  });

  it('preserves full synced profile (DP, bio, socialLinks, userId, counts) across partial re-sync and purge', () => {
    const state = runAndReload(() => {
      db.syncUserFromApp({
        userId: 'mv_user_101',
        userName: 'Suman Verma',
        userAvatar: 'https://cdn.example.com/suman-dp.jpg',
        bio: 'Daily reels & vlogs',
        socialLinks: {
          instagram: 'https://instagram.com/suman_reels',
          youtube: 'https://youtube.com/@suman_reels',
        },
        followersCount: 42,
        followingCount: 15,
      });

      // Simulate partial update (only bio changed; followers/avatar omitted)
      db.syncUserFromApp({
        userId: 'mv_user_101',
        userName: 'Suman Verma',
        bio: 'Updated creator bio',
      });

      // Run purge cleanup to prove real app users without explicit email are never deleted
      db.purgeAllFakeUsersAndMedia();
    });

    const reloaded = state.users.find((u: any) => u.id === 'mv_user_101');
    expect(reloaded).toBeDefined();
    expect(reloaded?.name).toBe('Suman Verma');
    expect((reloaded as any)?.avatarUrl).toBe('https://cdn.example.com/suman-dp.jpg');
    expect((reloaded as any)?.bio).toBe('Updated creator bio');
    expect((reloaded as any)?.socialLinks).toEqual({
      instagram: 'https://instagram.com/suman_reels',
      youtube: 'https://youtube.com/@suman_reels',
    });
    expect(reloaded?.followersCount).toBe(42);
    expect(reloaded?.followingCount).toBe(15);
  });

  it('keeps social actions from external Masti Video actors across reload and identity edit', () => {
    const state = runAndReload(
      () => {
        db.toggleLike(MEDIA_ID, 'fb_uid_rahul_99', 'Rahul');
        db.addComment(MEDIA_ID, 'fb_uid_rahul_99', 'Rahul', 'Awesome reel!');
        db.recordShare(MEDIA_ID, 'fb_uid_rahul_99', 'whatsapp');
        db.toggleSave(MEDIA_ID, 'fb_uid_rahul_99');
        db.toggleFollow('fb_uid_rahul_99', CREATOR_ID, 'Rahul', 'Creator');

        db.updateUserIdentity('fb_uid_rahul_99', {
          newUserId: 'rahul_official',
          bio: 'Verified creator',
        });

        db.purgeAllFakeUsersAndMedia();
      },
      () => {
        expect(db.resolveCanonicalUserId('fb_uid_rahul_99')).toBe('rahul_official');
        const profile = db.getUserSyncedProfile('rahul_official');
        expect(profile.user.id).toBe('rahul_official');
        expect(profile.user.bio).toBe('Verified creator');
        expect(profile.likedMediaIds).toContain(MEDIA_ID);
        expect(profile.savedMediaIds).toContain(MEDIA_ID);
        expect(profile.following).toHaveLength(1);
      }
    );

    expect(state.comments).toEqual(expect.arrayContaining([
      expect.objectContaining({ userId: 'rahul_official', text: 'Awesome reel!' }),
    ]));
  });

  it('isolates each Masti Video user separately even when using shared master x-api-key', async () => {
    const previousState = JSON.parse(JSON.stringify(db.__snapshot()));
    try {
      db.__hydrate({
        users: [
          { id: 'usr_rajkali_owner', name: 'Raj Kali Kumar', email: 'rajkalikumar8789@gmail.com', role: 'admin', apiKey: 'mb_live_master_key_test' },
          { id: CREATOR_ID, name: 'Creator', email: 'creator@example.com' },
        ],
        api_keys: [
          { id: 'key_master', userId: 'usr_rajkali_owner', keyName: 'Master', key: 'mb_live_master_key_test', createdAt: new Date().toISOString() },
        ],
        media_files: [{
          id: MEDIA_ID,
          userId: CREATOR_ID,
          originalName: 'Shared video',
          likesCount: 0,
          commentsCount: 0,
          sharesCount: 0,
          savesCount: 0,
        }],
        likes: [],
        saves: [],
        comments: [],
        shares: [],
        follows: [],
        notifications: [],
      });

      const headers = { 'x-api-key': 'mb_live_master_key_test' };

      await callApp('POST', '/api/social/user/sync', headers, {
        userId: 'user_alice',
        userName: 'Alice',
        userAvatar: 'https://cdn.example.com/alice.jpg',
        bio: 'Alice bio',
      });
      await callApp('POST', '/api/social/user/sync', headers, {
        userId: 'user_bob',
        userName: 'Bob',
        userAvatar: 'https://cdn.example.com/bob.jpg',
        bio: 'Bob bio',
      });

      await callApp('POST', '/api/social/like', headers, { mediaId: MEDIA_ID, userId: 'user_alice', userName: 'Alice' });
      await callApp('POST', '/api/social/like', headers, { mediaId: MEDIA_ID, userId: 'user_bob', userName: 'Bob' });
      await callApp('POST', '/api/social/bookmark', headers, { mediaId: MEDIA_ID, userId: 'user_alice' });
      await callApp('POST', '/api/social/follow', headers, { userId: 'user_alice', followingId: CREATOR_ID });
      await callApp('POST', '/api/social/comment', headers, { mediaId: MEDIA_ID, userId: 'user_bob', userName: 'Bob', text: 'Nice from Bob' });

      const aliceProfile = db.getUserSyncedProfile('user_alice');
      const bobProfile = db.getUserSyncedProfile('user_bob');
      const ownerProfile = db.getUserSyncedProfile('usr_rajkali_owner');

      expect(aliceProfile.user.name).toBe('Alice');
      expect(aliceProfile.user.bio).toBe('Alice bio');
      expect(aliceProfile.likedMediaIds).toEqual([MEDIA_ID]);
      expect(aliceProfile.savedMediaIds).toEqual([MEDIA_ID]);
      expect(aliceProfile.following).toHaveLength(1);

      expect(bobProfile.user.name).toBe('Bob');
      expect(bobProfile.user.bio).toBe('Bob bio');
      expect(bobProfile.likedMediaIds).toEqual([MEDIA_ID]);
      expect(bobProfile.savedMediaIds).toEqual([]);
      expect(bobProfile.following).toHaveLength(0);

      expect(ownerProfile.likedMediaIds).toEqual([]);
      expect(ownerProfile.savedMediaIds).toEqual([]);
      expect(ownerProfile.following).toEqual([]);
      expect(db.getMediaLikes(MEDIA_ID)).toHaveLength(2);
    } finally {
      db.__dirty = false;
      db.__hydrate(previousState);
      db.__dirty = false;
    }
  });

  it('syncs identical real views, likes, comments, shares, saves, follows, notifications, chats, DP and username across Masti Video and MastiBase', async () => {
    const previousState = JSON.parse(JSON.stringify(db.__snapshot()));
    try {
      db.__hydrate({
        users: [
          { id: 'usr_rajkali_owner', name: 'Raj Kali Kumar', email: 'rajkalikumar8789@gmail.com', role: 'admin', apiKey: 'mb_live_master_key_test' },
          { id: 'usr_creator_1', name: 'Creator One', username: 'creator1', email: 'creator1@example.com', avatarUrl: 'https://cdn.example.com/c1.jpg' },
          { id: 'usr_fan_2', name: 'Fan Two', username: 'fantwo', email: 'fantwo@example.com', avatarUrl: 'https://cdn.example.com/f2.jpg' },
        ],
        api_keys: [
          { id: 'key_master', userId: 'usr_rajkali_owner', keyName: 'Master', key: 'mb_live_master_key_test', createdAt: new Date().toISOString() },
        ],
        media_files: [{
          id: 'vid_real_1',
          userId: 'usr_creator_1',
          userEmail: 'creator1@example.com',
          mediaType: 'video',
          fileUrl: '/uploads/vid_real_1.mp4',
          originalName: 'Dance Reel',
          likesCount: 0,
          commentsCount: 0,
          sharesCount: 0,
          savesCount: 0,
          viewsCount: 0,
          visibility: 'public',
          createdAt: new Date().toISOString(),
        }],
        likes: [],
        saves: [],
        comments: [],
        shares: [],
        follows: [],
        chats: [],
        notifications: [],
      });

      const masterHeaders = { 'x-api-key': 'mb_live_master_key_test' };

      // Record views, social actions, and chat using Fan email alias
      await callApp('POST', '/api/social/view', masterHeaders, { mediaId: 'vid_real_1', viewerId: 'fantwo@example.com' });
      await callApp('POST', '/api/social/view', masterHeaders, { mediaId: 'vid_real_1', viewerId: 'fantwo@example.com' });
      await callApp('POST', '/api/social/like', masterHeaders, { mediaId: 'vid_real_1', userId: 'fantwo@example.com', userName: 'Fan Two' });
      await callApp('POST', '/api/social/comment', masterHeaders, { mediaId: 'vid_real_1', userId: 'fantwo@example.com', userName: 'Fan Two', comment: 'Superb!' });
      await callApp('POST', '/api/social/share', masterHeaders, { mediaId: 'vid_real_1', userId: 'fantwo@example.com', platform: 'whatsapp' });
      await callApp('POST', '/api/social/bookmark', masterHeaders, { mediaId: 'vid_real_1', userId: 'fantwo@example.com' });
      await callApp('POST', '/api/social/follow', masterHeaders, { followerId: 'fantwo@example.com', followingId: 'creator1@example.com' });
      await callApp('POST', '/api/social/chat/send', masterHeaders, {
        senderId: 'fantwo@example.com',
        receiverId: 'creator1@example.com',
        message: 'Hello Creator!',
      });

      // Verify synced-profile returns identical real counts for creator and fan
      const creatorSynced = await callApp('GET', '/api/social/user/creator1@example.com/synced-profile', masterHeaders);
      expect(creatorSynced.status).toBe(200);
      expect(creatorSynced.body.avatarUrl).toBe('https://cdn.example.com/c1.jpg');
      expect(creatorSynced.body.user.username).toBe('creator1');
      expect(creatorSynced.body.totalViews).toBe(2);
      expect(creatorSynced.body.totalLikes).toBe(1);
      expect(creatorSynced.body.totalComments).toBe(1);
      expect(creatorSynced.body.totalShares).toBe(1);
      expect(creatorSynced.body.totalSaves).toBe(1);
      expect(creatorSynced.body.followersCount).toBe(1);
      expect(creatorSynced.body.unreadNotificationsCount).toBe(6); // like + comment + share + save + follow + chat
      expect(creatorSynced.body.unreadChatsCount).toBe(1);

      // Verify /api/videos/social/notifications and /chat respect x-user-id (not master admin)
      const creatorNotifs = await callApp('GET', '/api/videos/social/notifications', {
        ...masterHeaders,
        'x-user-id': 'creator1@example.com',
      });
      expect(creatorNotifs.status).toBe(200);
      expect(creatorNotifs.body.unreadCount).toBe(6);
      expect(creatorNotifs.body.data).toHaveLength(6);

      const ownerNotifs = await callApp('GET', '/api/videos/social/notifications', masterHeaders);
      expect(ownerNotifs.status).toBe(200);
      expect(ownerNotifs.body.unreadCount).toBe(0);

      const creatorThreads = await callApp('GET', '/api/videos/social/chat/threads', {
        ...masterHeaders,
        'x-user-id': 'creator1@example.com',
      });
      expect(creatorThreads.status).toBe(200);
      expect(creatorThreads.body.data).toHaveLength(1);
      expect(creatorThreads.body.data[0].unreadCount).toBe(1);
      expect(creatorThreads.body.data[0].lastMessage.message).toBe('Hello Creator!');

      // Verify feed returns exact matching counts + per-user isLiked / isBookmarked / isFollowingCreator
      const fanFeed = await callApp('GET', '/api/videos/feed', {
        ...masterHeaders,
        'x-user-id': 'fantwo@example.com',
      });
      expect(fanFeed.status).toBe(200);
      const item = fanFeed.body.data[0];
      expect(item.social.views).toBe(2);
      expect(item.social.likes).toBe(1);
      expect(item.social.comments).toBe(1);
      expect(item.social.shares).toBe(1);
      expect(item.social.saves).toBe(1);
      expect(item.social.isLiked).toBe(true);
      expect(item.social.isBookmarked).toBe(true);
      expect(item.social.isFollowingCreator).toBe(true);
    } finally {
      db.__dirty = false;
      db.__hydrate(previousState);
      db.__dirty = false;
    }
  });

  it('allows x-user-id & x-user-name in CORS preflight and attributes cross-alias engagement to the real video owner without resetting or inflating unfollows', async () => {
    // Verify CORS preflight allows Masti Video per-user identity headers
    const preflightRes = await handleLegacy(
      new Request('https://masti-basen.lovable.app/api/videos/feed', {
        method: 'OPTIONS',
        headers: { Origin: 'https://masti-video.app' },
      })
    );
    expect(preflightRes.status).toBe(204);
    const allowHeaders = preflightRes.headers.get('Access-Control-Allow-Headers') || '';
    expect(allowHeaders.toLowerCase()).toContain('x-user-id');
    expect(allowHeaders.toLowerCase()).toContain('x-user-name');

    const previousState = JSON.parse(JSON.stringify(db.__snapshot()));
    try {
      db.__hydrate({
        users: [],
        api_keys: [],
        media_files: [],
        likes: [],
        saves: [],
        comments: [],
        shares: [],
        follows: [],
        chats: [],
        notifications: [],
      });
      // Re-run owner/key seeding via public purgeAllFakeUsersAndMedia
      db.purgeAllFakeUsersAndMedia();
      const owner = db.findUserByEmail('rajkalikumar8789@gmail.com');
      expect(owner).toBeDefined();
      expect(db.findUserByApiKey('mb_live_rajkali_8789_7b31a6fe89d24643')?.id).toBe(owner!.id);

      // Creator uploads video with firebaseUid + email resolved via unified actor resolver
      const creatorActor = db.resolveOrSyncActor({
        firebaseUid: 'fb_owner_999',
        email: 'owner.real@example.com',
        userName: 'Real Owner',
        userAvatar: 'https://cdn.example.com/owner.jpg',
      })!;
      const fanActor = db.resolveOrSyncActor({
        firebaseUid: 'fb_viewer_888',
        email: 'fan.real@example.com',
        userName: 'Real Fan',
      })!;
      expect(creatorActor).toBeDefined();
      expect(fanActor).toBeDefined();

      const uploaded = db.addMediaFile({
        userId: creatorActor.id,
        userEmail: creatorActor.email,
        userName: creatorActor.name,
        userAvatar: creatorActor.avatarUrl || '',
        mediaType: 'video',
        originalName: 'Owner Reel',
        storedName: 'owner_reel.mp4',
        fileSize: 1024,
        mimeType: 'video/mp4',
        fileUrl: '/uploads/owner_reel.mp4',
        tags: [],
        folder: 'Videos',
      });
      expect(uploaded.viewsCount).toBe(0);

      // Masti Video sends actions using aliases (firebaseUid / email / canonical ID)
      const masterHeaders = { 'x-api-key': 'mb_live_rajkali_8789_7b31a6fe89d24643' };
      await callApp('POST', '/api/v1/social/view', masterHeaders, { mediaId: uploaded.id, viewerId: 'fb_viewer_888' });
      await callApp('POST', '/api/v1/social/like', masterHeaders, { mediaId: uploaded.id, userId: 'fb_viewer_888', userName: 'Real Fan' });
      await callApp('POST', '/api/v1/social/comment', masterHeaders, { mediaId: uploaded.id, userId: 'fan.real@example.com', userName: 'Real Fan', comment: 'Mast video!' });
      await callApp('POST', '/api/v1/social/share', masterHeaders, { mediaId: uploaded.id, userId: 'fb_viewer_888', platform: 'whatsapp' });
      await callApp('POST', '/api/v1/social/bookmark', masterHeaders, { mediaId: uploaded.id, userId: 'fb_viewer_888' });
      const followRes = await callApp('POST', '/api/v1/social/follow', masterHeaders, {
        followerId: 'fb_viewer_888',
        followingId: 'fb_owner_999',
      });
      expect(followRes.status).toBe(200);
      expect(followRes.body.isFollowing).toBe(true);
      expect(followRes.body.followersCount).toBe(1);

      // Simulate server reload/restart
      const snapshot = JSON.parse(JSON.stringify(db.__snapshot()));
      db.__dirty = false;
      db.__hydrate(snapshot);

      // Check MastiBase creators list, synced-profile, feed, and by-email endpoint all show identical real owner counts
      const creators = db.getPublicCreators();
      const ownerCard = creators.find((c: any) => c.id === creatorActor.id)!;
      expect(ownerCard).toBeDefined();
      expect(ownerCard.followersCount).toBe(1);
      expect(ownerCard.viewsCount).toBe(1);
      expect(ownerCard.likesCount).toBe(1);
      expect(ownerCard.commentsCount).toBe(1);
      expect(ownerCard.sharesCount).toBe(1);
      expect(ownerCard.savesCount).toBe(1);

      const byEmailRes = await callApp('GET', '/api/v1/media/user/by-email/owner.real@example.com', masterHeaders);
      expect(byEmailRes.status).toBe(200);
      expect(byEmailRes.body.user.followersCount).toBe(1);
      expect(byEmailRes.body.user.totalViewsReceived).toBe(1);

      const fanFeedRes = await callApp('GET', '/api/videos/feed', {
        ...masterHeaders,
        'x-user-id': 'fan.real@example.com',
      });
      const feedVideo = fanFeedRes.body.data.find((v: any) => v.id === uploaded.id);
      expect(feedVideo.profile.id).toBe(creatorActor.id);
      expect(feedVideo.social.views).toBe(1);
      expect(feedVideo.social.likes).toBe(1);
      expect(feedVideo.social.comments).toBe(1);
      expect(feedVideo.social.shares).toBe(1);
      expect(feedVideo.social.saves).toBe(1);
      expect(feedVideo.social.isLiked).toBe(true);
      expect(feedVideo.social.isBookmarked).toBe(true);
      expect(feedVideo.social.isFollowingCreator).toBe(true);

      // Unfollow must reduce owner's real follower count back to 0 everywhere (never stuck at 1)
      const unfollowRes = await callApp('POST', '/api/v1/social/follow', masterHeaders, {
        followerId: fanActor.id,
        followingId: 'owner.real@example.com',
      });
      expect(unfollowRes.body.isFollowing).toBe(false);
      expect(unfollowRes.body.followersCount).toBe(0);

      const syncedAfterUnfollow = db.getUserSyncedProfile('fb_owner_999');
      expect(syncedAfterUnfollow?.user?.followersCount).toBe(0);
    } finally {
      db.__dirty = false;
      db.__hydrate(previousState);
      db.__dirty = false;
    }
  });
});