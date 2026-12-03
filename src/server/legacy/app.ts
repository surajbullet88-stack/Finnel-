// @ts-nocheck
import express from './shims/express';
import path from 'pathe';
import fs from './shims/fs';
import authRouter from './routes/auth';
import mediaRouter from './routes/media';
import keysRouter from './routes/keys';
import adminRouter from './routes/admin';
import socialRouter from './routes/social';
import videosRouter from './routes/videos';
import searchRouter from './routes/search';
import { db } from './db';
import { authenticate, requireAdmin } from './middleware/auth';



const app = express();
const PORT = 3000;

// Helper to build API Root Discovery Payload
const getApiRootDiscovery = (req: express.Request) => {
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'masti-basen.lovable.app';
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
  const baseUrl = `${proto}://${host}`;
  const admob = db.getAdMobConfig();
  const stats = db.getStats();

  return {
    success: true,
    status: 'online',
    service: 'MastiBase Cloud Backend & Media Delivery Engine',
    version: '2.5.0',
    timestamp: new Date().toISOString(),
    config: {
      baseUrl,
      authHeader: 'x-api-key'
    },
    admob: {
      isAdMobEnabled: Boolean(admob.isAdMobEnabled),
      isMonetizationEnabled: Boolean(admob.isMonetizationEnabled),
      appId: admob.appId,
      bannerAdUnitId: admob.bannerAdUnitId,
      interstitialAdUnitId: admob.interstitialAdUnitId,
      rewardedAdUnitId: admob.rewardedAdUnitId,
      nativeAdUnitId: admob.nativeAdUnitId,
      appOpenAdUnitId: admob.appOpenAdUnitId || '',
      customAdUnits: admob.customAdUnits || [],
      adFrequency: admob.adFrequency || 4,
      reelsAdFrequency: admob.adFrequency || 4,
      testMode: Boolean(admob.testMode)
    },
    stats: {
      totalVideos: stats.totalVideos,
      totalUsers: stats.totalUsers,
      totalLikes: stats.totalLikes,
      totalComments: stats.totalComments,
      totalShares: stats.totalShares
    },
    endpoints: {
      auth: {
        emailSync: `${baseUrl}/api/auth/email-sync`,
        firebaseLogin: `${baseUrl}/api/auth/firebase-login`,
        syncedProfile: `${baseUrl}/api/v1/social/user/:email/synced-profile`
      },
      feed: {
        videoFeed: `${baseUrl}/api/videos/feed`,
        qualities: ['1080p', '720p', '460p', '360p', '260p', 'auto']
      },
      social: {
        like: `${baseUrl}/api/v1/social/like`,
        comment: `${baseUrl}/api/v1/social/comment`,
        comments: `${baseUrl}/api/v1/social/comments/:mediaId`,
        follow: `${baseUrl}/api/v1/social/follow`,
        bookmark: `${baseUrl}/api/v1/social/bookmark`,
        bookmarks: `${baseUrl}/api/v1/social/bookmarks/:email`,
        share: `${baseUrl}/api/v1/social/share`
      },
      media: {
        upload: `${baseUrl}/api/v1/media/upload`,
        streaming: `${baseUrl}/uploads/:filename`
      },
      monetization: {
        stats: `${baseUrl}/api/v1/social/monetization/:email`,
        payout: `${baseUrl}/api/v1/social/monetization/payout`
      },
      webrtcCalling: {
        initiate: `${baseUrl}/api/v1/social/call`,
        signal: `${baseUrl}/api/v1/social/call/signal`,
        signals: `${baseUrl}/api/v1/social/call/signals/:receiverId`,
        status: `${baseUrl}/api/v1/social/call/status`
      },
      chat: {
        send: `${baseUrl}/api/v1/social/chat/send`,
        conversation: `${baseUrl}/api/v1/social/chat/conversation?user1=...&user2=...`,
        threads: `${baseUrl}/api/v1/social/chat/threads/:userId`
      },
      search: {
        query: `${baseUrl}/api/v1/search?query=...&type=all|videos|users|hashtags`
      },
      admobConfig: `${baseUrl}/api/videos/admob`
    }
  };
};

// API Routes
app.use(['/api/v1/auth', '/api/auth'], authRouter);
app.use(['/api/v1/videos', '/api/videos'], videosRouter);
app.use(['/api/v1/media', '/api/media'], mediaRouter);
app.use(['/api/v1/keys', '/api/keys'], keysRouter);
app.use(['/api/v1/admin', '/api/admin'], adminRouter);
app.use(['/api/v1/social', '/api/social', '/api/v1/users', '/api/users'], socialRouter);
app.use(['/api/v1/search', '/api/search'], searchRouter);

// AdMob standalone endpoint alias
app.get(['/api/v1/admob', '/api/admob'], (_req, res) => {
  const admob = db.getAdMobConfig();
  return res.status(200).json({
    success: true,
    data: admob,
    ...admob,
    reelsAdFrequency: admob.adFrequency || 4
  });
});

app.post(['/api/v1/admob', '/api/admob'], authenticate, requireAdmin, (req, res) => {
  try {
    const updated = db.updateAdMobConfig(req.body || {});
    return res.status(200).json({
      success: true,
      message: 'Google AdMob settings updated successfully! Changes will reflect live in Masti Video App.',
      data: updated,
      ...updated,
      reelsAdFrequency: updated.adFrequency || 4
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message || 'Failed to update AdMob config' });
  }
});

// API Root Discovery & Health Endpoints
app.get(['/api', '/api/v1', '/api/health', '/api/v1/health', '/api/status', '/api/discovery'], (req, res) => {
  res.status(200).json(getApiRootDiscovery(req));
});

// API Root interceptor for direct API requests to "/"
app.use((req, res, next) => {
  if (req.path === '/' || req.path === '') {
    const isApiRequest = Boolean(
      req.headers['x-api-key'] ||
      (req.headers.accept && req.headers.accept.includes('application/json')) ||
      req.query.format === 'json'
    );
    if (isApiRequest) {
      return res.status(200).json(getApiRootDiscovery(req));
    }
  }
  next();
});

export default app;
