// @ts-nocheck
import React, { useRef, useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { MediaFile, VideoQualityLevel } from '../types.js';
import { useToast } from './Toast.js';
import { formatBytes, formatDate, resolveMediaUrl, api } from '../services/api.js';
import { useAuth } from '../context/AuthContext.js';
import { CommentsDrawer } from './CommentsDrawer.js';
import { RichCaption } from './RichCaption.js';
import { Button } from '@/components/ui/button';
import { restorePlaybackQuality } from '../utils/playbackQuality';
import {
  X,
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize,
  Copy,
  Download,
  Code,
  Check,
  Film,
  Layers,
  Sparkles,
  AlertCircle,
  RefreshCw,
  ExternalLink,
  RotateCcw,
  RotateCw,
  Tv,
  Monitor,
  Heart,
  MessageSquare,
  Share2,
  Bookmark,
  User as UserIcon,
  UserPlus,
  UserCheck,
  CheckCircle2,
  Globe,
  MessageCircle,
  Music,
  Link as LinkIcon,
  Edit2,
  Save,
  Settings,
  Sliders,
  Eye
} from 'lucide-react';

const UniqueMastiVerifiedBadge = ({ className = "w-3.5 h-3.5" }: { className?: string }) => (
  <svg 
    aria-label="Verified" 
    className={`shrink-0 drop-shadow-[0_0_3px_rgba(168,85,247,0.6)] ${className}`} 
    viewBox="0 0 100 100" 
    fill="none" 
    xmlns="http://www.w3.org/2000/svg"
  >
    <defs>
      <linearGradient id="mastiPremiumGrad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#00F0FF" />
        <stop offset="50%" stopColor="#8A2BE2" />
        <stop offset="100%" stopColor="#FF1493" />
      </linearGradient>
    </defs>
    <path d="M50 0L64.4 12.5H82.5V30.6L100 50L82.5 69.4V87.5H64.4L50 100L35.6 87.5H17.5V69.4L0 50L17.5 30.6V12.5H35.6L50 0Z" fill="url(#mastiPremiumGrad)" />
    <path d="M35 50L45 60L65 40" stroke="white" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>
);

interface VideoPlayerModalProps {
  media: MediaFile | null;
  onClose: () => void;
  onMediaUpdated?: (updated: MediaFile) => void;
}

export const VideoPlayerModal: React.FC<VideoPlayerModalProps> = ({ media, onClose, onMediaUpdated }) => {
  const [currentMedia, setCurrentMedia] = useState<MediaFile | null>(media);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [hasError, setHasError] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState<number>(media?.duration || 0);
  const [videoDimensions, setVideoDimensions] = useState<{ width: number; height: number } | null>(
    media?.width && media?.height ? { width: media.width, height: media.height } : null
  );
  const [playbackRate, setPlaybackRate] = useState(1);
  const [copiedType, setCopiedType] = useState<string | null>(null);
  const [isLiked, setIsLiked] = useState(false);
  const [isBookmarked, setIsBookmarked] = useState(false);
  const [bookmarksCount, setBookmarksCount] = useState(0);
  const [likesCount, setLikesCount] = useState(media?.likesCount || 0);
  const [commentsCount, setCommentsCount] = useState(media?.commentsCount || 0);
  const [sharesCount, setSharesCount] = useState(media?.sharesCount || 0);
  const [viewsCount, setViewsCount] = useState(media?.viewsCount || 0);
  const recordedViewIdsRef = useRef<Set<string>>(new Set());
  const [showCommentsDrawer, setShowCommentsDrawer] = useState(false);

  // Video Quality Control State (Low, High, Medium, Auto, 260p, 360p, 460p, 720p, 1080p)
  const [selectedQuality, setSelectedQuality] = useState<VideoQualityLevel | 'auto'>('auto');

  // Instagram / YouTube style Smart Auto Network Speed detection
  const [detectedSpeedQuality, setDetectedSpeedQuality] = useState<'1080p' | '720p' | '460p' | '360p'>('720p');

  useEffect(() => {
    if (selectedQuality === 'auto') {
      const conn = (navigator as any).connection || (navigator as any).mozConnection || (navigator as any).webkitConnection;
      if (conn) {
        const downlink = conn.downlink || 10; // Mbps
        const effectiveType = conn.effectiveType || '4g';
        
        if (effectiveType === '4g' && downlink > 3) {
          setDetectedSpeedQuality('1080p'); // Fast net -> HD High (uses more MB for top quality)
        } else if (effectiveType === '4g' || downlink >= 2) {
          setDetectedSpeedQuality('720p'); // Good net -> 720p HD
        } else if (effectiveType === '3g' || (downlink >= 1 && downlink < 2)) {
          setDetectedSpeedQuality('460p'); // Medium net
        } else {
          setDetectedSpeedQuality('360p'); // Slow net (2g/slow-3g) -> Data Saver (saves MB)
        }
      } else {
        setDetectedSpeedQuality('720p');
      }
    }
  }, [selectedQuality]);
  const [showQualityMenu, setShowQualityMenu] = useState(false);
  const [encodingProgress, setEncodingProgress] = useState<string | null>(null);
  const targetSeekTimeRef = useRef<number | null>(null);
  const wasPlayingRef = useRef<boolean>(false);

  // Quick edit title & caption state
  const [isEditingMeta, setIsEditingMeta] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editCaption, setEditCaption] = useState('');
  const [editSoundtrackTitle, setEditSoundtrackTitle] = useState('');
  const [editAudioUrl, setEditAudioUrl] = useState('');
  const [isSavingMeta, setIsSavingMeta] = useState(false);

  // Follow / Unfollow & Creator state
  const [isFollowing, setIsFollowing] = useState(false);
  const [followersCount, setFollowersCount] = useState(0);
  const [creatorProfile, setCreatorProfile] = useState<{
    id: string;
    name: string;
    username: string;
    avatarUrl: string;
    bio: string;
    postsCount: number;
    followersCount: number;
    followingCount: number;
    isVerified?: boolean;
    socialLinks?: {
      instagram?: string;
      youtube?: string;
      facebook?: string;
      twitter?: string;
      website?: string;
      whatsapp?: string;
    };
  } | null>(null);

  const { user } = useAuth();
  const { showToast } = useToast();
  const currentMediaRef = useRef<MediaFile | null>(media);

  useEffect(() => {
    currentMediaRef.current = media;
    setCurrentMedia(media);
  }, [media]);

  const updateMediaAndNotify = (targetId: string, patch: Partial<MediaFile>) => {
    const base = currentMediaRef.current || media;
    if (!base || base.id !== targetId) return;
    const updated = { ...base, ...patch };
    currentMediaRef.current = updated;
    setCurrentMedia(updated);
    onMediaUpdated?.(updated);
  };

  const activeItem = currentMedia || media;
  const resolvedUrl = activeItem ? resolveMediaUrl(activeItem.fileUrl) : '';
  const streamUrl = activeItem ? `/api/v1/media/stream/${activeItem.id}` : '';

  // Determine stream source based on current quality selection (high, low, medium, 1080p, 720p, 460p, 360p, 260p, auto)
  const activeVideoUrl = activeItem
    ? (() => {
        let qToUse = selectedQuality;
        if (selectedQuality === 'auto') {
          qToUse = activeItem.qualityUrls?.[detectedSpeedQuality] ? detectedSpeedQuality : 'auto';
        }
        return activeItem.qualityUrls?.[qToUse] || `${streamUrl}?quality=${encodeURIComponent(qToUse)}`;
      })()
    : '';

  useEffect(() => {
    // Preserve user preferred quality if set
    const saved = typeof window !== 'undefined' ? (localStorage.getItem('masti_preferred_video_quality') as VideoQualityLevel | null) : null;
    setSelectedQuality(restorePlaybackQuality(saved, media?.qualityUrls));
    if (saved && saved !== 'auto' && !media?.qualityUrls?.[saved]) {
      showToast('info', 'Auto quality selected', `${saved} ki file is video mein nahi hai; Auto select hua hai.`);
    }
    setShowQualityMenu(false);
    targetSeekTimeRef.current = null;
  }, [media?.id]);

  useEffect(() => {
    if (typeof document === 'undefined' || !media) return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
    };
  }, [media?.id]);

  useEffect(() => {
    setHasError(false);
    setIsLoading(true);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(activeItem?.duration || 0);
    setLikesCount(activeItem?.likesCount ?? 0);
    setCommentsCount(activeItem?.commentsCount ?? 0);
    setSharesCount(activeItem?.sharesCount ?? 0);
    setBookmarksCount(activeItem?.savesCount ?? 0);
    setViewsCount(activeItem?.viewsCount ?? 0);
    setIsEditingMeta(false);
    if (activeItem?.width && activeItem?.height) {
      setVideoDimensions({ width: activeItem.width, height: activeItem.height });
    } else {
      setVideoDimensions(null);
    }

    if (activeItem) {
      setEditTitle(activeItem.title || '');
      setEditCaption(activeItem.caption || '');
      setEditSoundtrackTitle(activeItem.music?.title || activeItem.soundtrackTitle || '');
      setEditAudioUrl(activeItem.music?.url || activeItem.audioUrl || '');
    }

    if (activeItem) {
      // Determine creator info from media
      const targetUserId = activeItem.userId || 'usr_creator';
      const targetEmail = activeItem.userEmail || (targetUserId.includes('@') ? targetUserId : '');
      const targetName = activeItem.userName || (targetEmail ? targetEmail.split('@')[0] : 'Masti Creator');
      const formattedUsername = targetName.toLowerCase().replace(/[^a-z0-9_]/g, '');

      const initialCreator = {
        id: targetUserId,
        name: targetName.charAt(0).toUpperCase() + targetName.slice(1),
        username: `@${formattedUsername || 'creator'}`,
        avatarUrl: activeItem.userAvatar || `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(targetEmail || targetUserId)}`,
        bio: 'Masti Video Creator & Content Publisher',
        postsCount: 0,
        followersCount: 0,
        followingCount: 0,
        isVerified: false,
        socialLinks: {
          instagram: formattedUsername ? `https://instagram.com/${formattedUsername}` : '',
          youtube: '',
          facebook: '',
          twitter: '',
          website: '',
          whatsapp: ''
        }
      };

      setCreatorProfile(initialCreator);
      setFollowersCount(0);

      // Record 1 real view per modal open on this media
      if (activeItem.id && !recordedViewIdsRef.current.has(activeItem.id)) {
        const viewedMediaId = activeItem.id;
        recordedViewIdsRef.current.add(viewedMediaId);
        api.recordView(viewedMediaId, user?.id || user?.email).then((vRes) => {
          if (vRes?.success && typeof vRes.viewsCount === 'number') {
            setViewsCount(vRes.viewsCount);
            updateMediaAndNotify(viewedMediaId, { viewsCount: vRes.viewsCount });
          }
        }).catch(() => {});
      }

      // Fetch live media engagement counts (likes, comments, shares, saves, views)
      if (activeItem.id) {
        api.getMediaById(activeItem.id).then((res) => {
          if (res?.success && res?.data) {
            const fresh = res.data;
            setLikesCount(fresh.likesCount ?? 0);
            setCommentsCount(fresh.commentsCount ?? 0);
            setSharesCount(fresh.sharesCount ?? 0);
            setBookmarksCount(fresh.savesCount ?? 0);
            if (typeof fresh.viewsCount === 'number') {
              setViewsCount(prev => Math.max(prev, fresh.viewsCount));
            }
          }
        }).catch((e: any) => console.warn('Could not refresh media counts:', e?.message));
      }

      // Fetch dynamic creator profile and follow state
      api.getUserSyncedProfile(targetEmail || targetUserId).then((res) => {
        if (res?.success && res?.data?.user) {
          const u = res.data.user;
          const realFollowers = u.followersCount ?? 0;
          const realFollowing = u.followingCount ?? 0;
          const realPosts = u.postsCount ?? u.totalUploads ?? u.mediaCount ?? (Array.isArray(res.data.uploadedMedia) ? res.data.uploadedMedia.length : 0);
          setCreatorProfile((prev) => ({
            id: u.id || targetUserId,
            name: u.name || prev?.name || 'Masti Creator',
            username: `@${(u.name || formattedUsername || 'creator').toLowerCase().replace(/[^a-z0-9_]/g, '')}`,
            avatarUrl: u.avatarUrl || prev?.avatarUrl || '',
            bio: u.bio || prev?.bio || 'Masti Video Creator',
            postsCount: realPosts,
            followersCount: realFollowers,
            followingCount: realFollowing,
            isVerified: u.isVerified !== undefined ? Boolean(u.isVerified) : false,
            socialLinks: u.socialLinks || prev?.socialLinks
          }));
          setFollowersCount(realFollowers);
        }
      }).catch((e: any) => console.warn('Could not fetch creator profile:', e?.message));

      // Check if current user follows this creator
      if (user?.id) {
        api.getFollowing(user.id).then((res) => {
          if (res.success && Array.isArray(res.data)) {
            const alreadyFollowing = res.data.some((f: any) =>
              f.followingId === targetUserId ||
              (targetEmail && f.followingId === targetEmail) ||
              f.followingName === targetName
            );
            setIsFollowing(alreadyFollowing);
          }
        }).catch((e: any) => console.warn('Could not check following status:', e?.message));
      }
    }

    if (media?.id && user?.id) {
      api.getUserLikedMediaIds(user.id).then((res) => {
        if (res.success && Array.isArray(res.likedMediaIds)) {
          setIsLiked(res.likedMediaIds.includes(media.id));
        }
      }).catch((e: any) => console.warn('Could not fetch like status:', e?.message));

      api.getUserBookmarks(user.email || user.id).then((res) => {
        if (res.success && Array.isArray(res.data)) {
          const isSaved = res.data.some((item: any) => item.id === media.id || item._id === media.id);
          setIsBookmarked(isSaved);
        }
      }).catch((e: any) => console.warn('Could not fetch bookmark status:', e?.message));
    }
  }, [media?.id, user?.id]);

  const handleToggleLike = async () => {
    if (!media) return;
    const targetId = media.id;
    try {
      const res = await api.toggleLike(targetId, user?.id, user?.name);
      if (res.success && res.data) {
        setIsLiked(res.data.isLiked);
        setLikesCount(res.data.likesCount);
        updateMediaAndNotify(targetId, { likesCount: res.data.likesCount });
        showToast('info', res.data.isLiked ? 'Liked' : 'Unliked', res.data.isLiked ? 'Saved to your favorites' : 'Like removed');
      }
    } catch (err: any) {
      showToast('error', 'Error', err?.message || 'Could not toggle like');
    }
  };

  const handleToggleBookmark = async () => {
    if (!media) return;
    const targetId = media.id;
    try {
      const res = await api.toggleBookmark(targetId, user?.email || user?.id);
      if (res.success) {
        const nextSaved = res.isBookmarked ?? !isBookmarked;
        const nextSavesCount = res.savesCount ?? (nextSaved ? bookmarksCount + 1 : Math.max(0, bookmarksCount - 1));
        setIsBookmarked(nextSaved);
        setBookmarksCount(nextSavesCount);
        updateMediaAndNotify(targetId, { savesCount: nextSavesCount });
        showToast('success', nextSaved ? 'Saved to Bookmarks' : 'Removed from Bookmarks', nextSaved ? 'Video saved to your collection.' : 'Video removed from saved collection.');
      }
    } catch (err: any) {
      showToast('error', 'Error', err?.message || 'Could not toggle bookmark');
    }
  };

  const handleToggleFollow = async (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (!media) return;

    const targetId = creatorProfile?.id || media.userId || 'usr_creator';
    const targetName = creatorProfile?.name || media.userId || 'Creator';
    const nextState = !isFollowing;

    setIsFollowing(nextState);
    setFollowersCount((prev) => (nextState ? prev + 1 : Math.max(0, prev - 1)));

    try {
      const res = await api.toggleFollow(targetId, targetName, user?.id || user?.email || 'anon_user', user?.name || 'Masti Viewer');
      if (res.success && res.data) {
        setIsFollowing(res.data.isFollowing);
        if (res.data.followersCount !== undefined) {
          setFollowersCount(res.data.followersCount);
          setCreatorProfile(prev => prev ? { ...prev, followersCount: res.data.followersCount } : prev);
        }
        showToast(
          'success',
          res.data.isFollowing ? `Following ${targetName}` : `Unfollowed ${targetName}`,
          res.data.isFollowing ? 'You will now receive updates on new videos from this creator.' : 'Removed from your following list.'
        );
      }
    } catch (err: any) {
      showToast('error', 'Error', err?.message || 'Could not update follow state');
    }
  };

  const handleShareVideo = async () => {
    if (!media) return;
    const targetId = media.id;
    const url = window.location.origin + resolveMediaUrl(media.fileUrl);
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(url);
      }
      const res = await api.recordShare(targetId, 'clipboard', url, user?.id);
      if (res.success && res.data) {
        setSharesCount(res.data.totalShares);
        updateMediaAndNotify(targetId, { sharesCount: res.data.totalShares });
      }
      showToast('success', 'Link Copied & Share Saved', 'Video streaming URL copied to clipboard.');
    } catch (err: any) {
      showToast('info', 'Link Copied', url);
    }
  };

  if (!media || typeof document === 'undefined') return null;

  const togglePlay = () => {
    if (videoRef.current) {
      if (!videoRef.current.paused) {
        videoRef.current.pause();
        setIsPlaying(false);
      } else {
        const playPromise = videoRef.current.play();
        if (playPromise !== undefined) {
          playPromise
            .then(() => {
              setIsPlaying(true);
              setHasError(false);
            })
            .catch(err => {
              if (err?.name === 'AbortError') {
                // Ignore harmless interruption caused by quick pause or seek
                return;
              }
              if (err?.name === 'NotAllowedError') {
                console.warn('Video playback requires user permission');
                return;
              }
              console.warn('Video play error:', err?.message || 'Playback failed');
            });
        }
      }
    }
  };

  const toggleMute = () => {
    if (videoRef.current) {
      const nextMute = !isMuted;
      videoRef.current.muted = nextMute;
      setIsMuted(nextMute);
    }
  };

  const handleVolumeChange = (newVol: number) => {
    if (videoRef.current) {
      videoRef.current.volume = newVol;
      setVolume(newVol);
      if (newVol === 0) {
        setIsMuted(true);
        videoRef.current.muted = true;
      } else if (isMuted) {
        setIsMuted(false);
        videoRef.current.muted = false;
      }
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const time = parseFloat(e.target.value);
    if (videoRef.current) {
      videoRef.current.currentTime = time;
      setCurrentTime(time);
    }
  };

  const skipTime = (seconds: number) => {
    if (videoRef.current) {
      const newTime = Math.min(Math.max(0, videoRef.current.currentTime + seconds), duration || videoRef.current.duration || 0);
      videoRef.current.currentTime = newTime;
      setCurrentTime(newTime);
    }
  };

  const handleFullScreen = () => {
    if (videoRef.current) {
      if (videoRef.current.requestFullscreen) {
        videoRef.current.requestFullscreen();
      }
    }
  };

  const togglePiP = async () => {
    if (videoRef.current && document.pictureInPictureEnabled) {
      try {
        if (document.pictureInPictureElement) {
          await document.exitPictureInPicture();
        } else {
          await videoRef.current.requestPictureInPicture();
        }
      } catch (err) {
        console.warn('PiP error:', err);
      }
    }
  };

  const handleSpeedChange = (rate: number) => {
    if (videoRef.current) {
      videoRef.current.playbackRate = rate;
      setPlaybackRate(rate);
    }
  };

  const handleQualityChange = (newQuality: VideoQualityLevel | 'auto') => {
    if (newQuality !== 'auto' && !activeItem?.qualityUrls?.[newQuality]) {
      showToast('info', 'Yeh quality abhi tayyar nahi', `${newQuality} ki alag video file abhi nahi bani, isliye video ki chalti quality nahi badli. Owner ya admin “Asli qualities banao / retry” dabakar ise bana sakte hain.`);
      return;
    }
    if (newQuality === selectedQuality) {
      setShowQualityMenu(false);
      return;
    }

    if (videoRef.current) {
      targetSeekTimeRef.current = videoRef.current.currentTime;
      wasPlayingRef.current = !videoRef.current.paused;
    } else {
      targetSeekTimeRef.current = currentTime;
      wasPlayingRef.current = isPlaying;
    }

    setSelectedQuality(newQuality);
    setShowQualityMenu(false);
    setIsLoading(true);

    if (typeof window !== 'undefined') {
      localStorage.setItem('masti_preferred_video_quality', newQuality);
    }

    const qualityNames: Record<string, string> = {
      'high': '🚀 High Quality (1080p HD)',
      '1080p': '🚀 1080p Full HD (Crystal Clear)',
      '720p': '🚀 720p HD (Sharp)',
      'medium': '⚖️ Medium Quality (460p)',
      '460p': '⚖️ 460p Standard (Normal Data)',
      'low': '🔋 Low Quality (Data Saver 360p)',
      '360p': '🔋 360p Data Saver (Fast Load)',
      '260p': '🔋 260p Super Saver (2G/3G)',
      'auto': '⚡ Auto Quality (Adaptive Source)'
    };

    showToast('info', 'Video Quality Selected', `Selected: ${qualityNames[newQuality] || newQuality}`);
  };

  const handleRetry = () => {
    setHasError(false);
    setIsLoading(true);
    if (videoRef.current) {
      videoRef.current.load();
      const playPromise = videoRef.current.play();
      if (playPromise !== undefined) {
        playPromise
          .then(() => {
            setIsPlaying(true);
            setHasError(false);
          })
          .catch((err) => {
            if (err.name === 'AbortError') return;
            console.warn('Retry playback notice:', err);
          });
      }
    }
  };

  const handleCopy = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    setCopiedType(label);
    showToast('success', 'Copied to Clipboard', label);
    setTimeout(() => setCopiedType(null), 2000);
  };

  const formatTime = (secs: number) => {
    if (!secs || isNaN(secs)) return '00:00';
    const totalSecs = Math.floor(secs);
    const m = Math.floor(totalSecs / 60);
    const s = totalSecs % 60;
    const h = Math.floor(m / 60);
    if (h > 0) {
      const remM = m % 60;
      return `${h}:${remM.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
    }
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  // Determine resolution and 4K quality
  const w = videoDimensions?.width || media.width || 0;
  const h = videoDimensions?.height || media.height || 0;

  let qualityLabel = 'Full HD 1080p';
  let is4K = false;
  if (w >= 3800 || h >= 2000) {
    qualityLabel = '4K Ultra HD (2160p)';
    is4K = true;
  } else if (w >= 2400 || h >= 1400) {
    qualityLabel = '2K Quad HD (1440p)';
  } else if (w >= 1800 || h >= 1000) {
    qualityLabel = 'Full HD (1080p)';
  } else if (w >= 1200 || h >= 700) {
    qualityLabel = 'HD (720p)';
  } else if (w > 0) {
    qualityLabel = 'SD Video';
  }

  const absolutePublicUrl = typeof window !== 'undefined' 
    ? `${window.location.origin}${resolvedUrl}` 
    : resolvedUrl;

  const embedHtml = `<video controls width="100%" preload="metadata" playsinline>
  <source src="${absolutePublicUrl}" type="${media.mimeType || 'video/mp4'}">
  <source src="${streamUrl}" type="${media.mimeType || 'video/mp4'}">
  Your browser does not support HTML5 video streaming.
</video>`;

  const cleanHeaderTitle = activeItem ? (activeItem.title || (activeItem.caption ? activeItem.caption.split('\n')[0] : activeItem.originalName)) : '';

  const handleSaveQuickEdit = async () => {
    if (!activeItem) return;
    setIsSavingMeta(true);
    try {
      const res = await api.updateMedia(activeItem.id, {
        title: editTitle.trim(),
        caption: editCaption.trim(),
        soundtrackTitle: editSoundtrackTitle.trim(),
        audioUrl: editAudioUrl.trim()
      });

      if (res.success && res.data) {
        const updated = res.data;
        setCurrentMedia(updated);
        setIsEditingMeta(false);
        showToast('success', 'Video Details Saved', 'Unique title & caption saved for this video.');
        if (onMediaUpdated) {
          onMediaUpdated(updated);
        }
      } else {
        showToast('error', 'Update Failed', res.error || 'Failed to update video details');
      }
    } catch (err: any) {
      showToast('error', 'Error', err.message || 'Failed to update video');
    } finally {
      setIsSavingMeta(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-2.5 sm:p-6 bg-slate-950/90 backdrop-blur-xl animate-in fade-in duration-200">
      <div className="relative w-full max-w-5xl bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92dvh]">
        {/* Header Bar */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-3 sm:py-4 border-b border-slate-800 bg-slate-900/90 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 rounded-xl bg-purple-600/20 text-purple-400 border border-purple-500/30 shrink-0">
              <Film className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="text-base font-semibold text-white truncate" title={cleanHeaderTitle}>
                  {cleanHeaderTitle}
                </h3>
                {is4K && (
                  <span className="px-2 py-0.5 rounded-md bg-gradient-to-r from-purple-500 to-indigo-600 text-white font-extrabold text-[10px] tracking-wider shadow-sm uppercase shrink-0">
                    4K UHD
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400 truncate">
                {activeItem.originalName !== cleanHeaderTitle && (
                  <span className="text-slate-400 mr-1.5 font-mono">[{activeItem.originalName}] •</span>
                )}
                {formatBytes(activeItem.fileSize)} • {duration > 0 ? `${formatTime(duration)} duration • ` : ''}Uploaded {formatDate(activeItem.createdAt)}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-3 gap-6 p-6">
          {/* Video Player Column */}
          <div className="lg:col-span-2 flex flex-col items-center justify-center bg-black rounded-xl overflow-hidden border border-slate-800 relative group min-h-[360px]">
            {/* Video Resolution & Quality Badge Overlay */}
            <div className="absolute top-3 left-3 z-10 flex items-center gap-2 pointer-events-none">
              <div className="px-2.5 py-1 rounded-lg bg-slate-950/80 backdrop-blur-md border border-purple-500/40 flex items-center gap-1.5 shadow-lg">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                <span className="text-[11px] font-bold text-white tracking-wide uppercase">
                  {selectedQuality !== 'auto'
                    ? `${selectedQuality} ${selectedQuality === '1080p' ? 'Full HD' : selectedQuality === '720p' ? 'HD' : selectedQuality === '460p' ? 'Standard' : 'Saver'}`
                    : (is4K ? '4K ULTRA HD' : qualityLabel)}
                </span>
              </div>
              {w > 0 && h > 0 && (
                <div className="px-2 py-1 rounded-lg bg-slate-950/80 backdrop-blur-md border border-slate-800 text-[10px] font-mono text-slate-300">
                  {`${w}×${h}`}
                </div>
              )}
            </div>

            {/* Top Right Creator Floating Pill on Video */}
            {creatorProfile && (
              <div className="absolute top-3 right-3 z-10 flex items-center gap-2">
                <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-full bg-slate-950/85 backdrop-blur-md border border-slate-700/80 shadow-lg">
                  <img
                    src={creatorProfile.avatarUrl}
                    alt={creatorProfile.name}
                    className="w-6 h-6 rounded-full border border-purple-400/60 object-cover bg-slate-800"
                    referrerPolicy="no-referrer"
                  />
                  <div className="flex flex-col">
                    <span className="text-[11px] font-bold text-white leading-tight flex items-center gap-1">
                      {creatorProfile.name}
                      {creatorProfile.isVerified && <UniqueMastiVerifiedBadge className="w-3 h-3" />}
                    </span>
                    <span className="text-[9px] text-purple-300 font-mono">
                      UID: {creatorProfile.id}
                    </span>
                    <span className="text-[9px] text-purple-300 font-mono">
                      {followersCount} {followersCount === 1 ? 'follower' : 'followers'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleToggleFollow}
                    className={`ml-1 px-2.5 py-1 rounded-full text-[10px] font-bold transition-all flex items-center gap-1 ${
                      isFollowing
                        ? 'bg-slate-800 hover:bg-slate-700 text-emerald-400 border border-emerald-500/40 shadow-sm'
                        : 'bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white shadow-md'
                    }`}
                  >
                    {isFollowing ? (
                      <>
                        <UserCheck className="w-3 h-3" />
                        <span>Following</span>
                      </>
                    ) : (
                      <>
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>Follow</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* Native Video Stream */}
            <video
              ref={videoRef}
              key={activeVideoUrl}
              src={activeVideoUrl}
              playsInline
              preload="auto"
              onTimeUpdate={() => {
                if (videoRef.current) {
                  setCurrentTime(videoRef.current.currentTime);
                }
              }}
              onLoadedMetadata={() => {
                if (videoRef.current) {
                  setDuration(videoRef.current.duration);
                  if (videoRef.current.videoWidth && videoRef.current.videoHeight) {
                    setVideoDimensions({
                      width: videoRef.current.videoWidth,
                      height: videoRef.current.videoHeight
                    });
                  }
                }
                setIsLoading(false);
              }}
              onLoadStart={() => setIsLoading(true)}
              onLoadedData={() => {
                setIsLoading(false);
                setHasError(false);
                if (targetSeekTimeRef.current !== null && videoRef.current) {
                  const targetTime = targetSeekTimeRef.current;
                  targetSeekTimeRef.current = null;
                  videoRef.current.currentTime = targetTime;
                  if (wasPlayingRef.current) {
                    videoRef.current.play().catch(e => console.warn('Quality resume notice:', e));
                  }
                }
              }}
              onCanPlay={() => setIsLoading(false)}
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              onError={() => {
                setIsLoading(false);
                setHasError(true);
              }}
              className="w-full h-full max-h-[460px] object-contain cursor-pointer"
              onClick={togglePlay}
            />

            {/* Loading Spinner */}
            {isLoading && (
              <div className="absolute inset-0 bg-black/50 backdrop-blur-sm flex flex-col items-center justify-center z-10">
                <div className="w-10 h-10 border-3 border-purple-500/30 border-t-purple-500 rounded-full animate-spin mb-2" />
                <span className="text-xs text-purple-300 font-medium">Buffering 4K Stream...</span>
              </div>
            )}

            {/* Error Overlay with Fallback & Direct Controls */}
            {hasError && (
              <div className="absolute inset-0 bg-slate-950/95 flex flex-col items-center justify-center p-6 text-center z-20 space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-rose-500/20 border border-rose-500/40 flex items-center justify-center text-rose-400">
                  <AlertCircle className="w-6 h-6" />
                </div>
                <div className="max-w-md">
                  <h4 className="text-sm font-bold text-white">Video Playback Notice</h4>
                  <p className="text-xs text-slate-400 mt-1">
                    Your browser or player may require an alternate streaming channel or direct link to decode this video codec ({media.mimeType || 'video/mp4'}).
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    onClick={handleRetry}
                    className="flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-semibold shadow-md transition-all"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Retry Stream</span>
                  </button>
                  <a
                    href={resolvedUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-1.5 px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-xs font-semibold transition-all"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open in New Tab</span>
                  </a>
                  <a
                    href={resolvedUrl}
                    download={media.originalName}
                    className="flex items-center gap-1.5 px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-xs font-semibold transition-all"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download File</span>
                  </a>
                </div>
              </div>
            )}

            {/* Custom Scrub Timeline & Player Controls */}
            <div className="w-full bg-slate-950/90 backdrop-blur-md border-t border-slate-800 px-4 py-3 flex flex-col gap-2 text-xs text-slate-300">
              {/* Scrub Seek Bar */}
              <div className="flex items-center gap-3">
                <span className="text-[11px] font-mono text-slate-300 w-12 text-right">
                  {formatTime(currentTime)}
                </span>
                <input
                  type="range"
                  min="0"
                  max={duration || 100}
                  step="0.1"
                  value={currentTime}
                  onChange={handleSeek}
                  className="flex-1 h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-purple-500 hover:accent-purple-400 transition-all"
                />
                <span className="text-[11px] font-mono text-slate-400 w-12">
                  {formatTime(duration)}
                </span>
              </div>

              {/* Bottom Controls Row */}
              <div className="flex items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => skipTime(-10)}
                    className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"
                    title="Rewind 10s"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>

                  <button
                    onClick={togglePlay}
                    className="p-2 bg-purple-600 hover:bg-purple-500 text-white rounded-xl shadow-md transition-all flex items-center justify-center"
                    title={isPlaying ? 'Pause' : 'Play'}
                  >
                    {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
                  </button>

                  <button
                    onClick={() => skipTime(10)}
                    className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"
                    title="Forward 10s"
                  >
                    <RotateCw className="w-4 h-4" />
                  </button>

                  {/* Volume Control */}
                  <div className="flex items-center gap-1.5 ml-2 group/vol">
                    <button
                      onClick={toggleMute}
                      className="p-1.5 text-slate-400 hover:text-white transition-colors"
                      title={isMuted ? 'Unmute' : 'Mute'}
                    >
                      {isMuted || volume === 0 ? (
                        <VolumeX className="w-4 h-4 text-rose-400" />
                      ) : (
                        <Volume2 className="w-4 h-4" />
                      )}
                    </button>
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.05"
                      value={isMuted ? 0 : volume}
                      onChange={(e) => handleVolumeChange(parseFloat(e.target.value))}
                      className="w-16 h-1 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-indigo-500"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {/* Speed Selector */}
                  <div className="flex items-center gap-1 bg-slate-900 px-2 py-0.5 rounded-lg border border-slate-800 text-[11px]">
                    {[0.75, 1, 1.25, 1.5, 2].map(speed => (
                      <button
                        key={speed}
                        onClick={() => handleSpeedChange(speed)}
                        className={`px-1.5 py-0.5 rounded transition-colors ${
                          playbackRate === speed ? 'bg-purple-600 text-white font-bold' : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {speed}x
                      </button>
                    ))}
                  </div>

                  {/* Direct 1-Click Quick Quality Presets: Low, High, Auto */}
                  <div className="flex items-center gap-0.5 bg-slate-900/90 p-0.5 rounded-lg border border-slate-800 text-[11px]">
                    <button
                      type="button"
                      onClick={() => handleQualityChange('low')}
                      className={`px-2 py-0.5 rounded-md font-semibold transition-all flex items-center gap-1 ${
                        selectedQuality === 'low' || selectedQuality === '360p' || selectedQuality === '260p'
                          ? 'bg-amber-600 text-white font-bold shadow-sm'
                          : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                      }`}
                      title="Low Quality (डेटा सेवर / कम डेटा खपत)"
                    >
                      <span>🔋 Low</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleQualityChange('high')}
                      className={`px-2 py-0.5 rounded-md font-semibold transition-all flex items-center gap-1 ${
                        selectedQuality === 'high' || selectedQuality === '1080p' || selectedQuality === '720p'
                          ? 'bg-gradient-to-r from-purple-600 to-indigo-600 text-white font-bold shadow-sm'
                          : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                      }`}
                      title="High Quality (हाई क्वालिटी HD / साफ वीडियो)"
                    >
                      <span>🚀 High</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleQualityChange('auto')}
                      className={`px-1.5 py-0.5 rounded-md font-semibold transition-all flex items-center gap-1 ${
                        selectedQuality === 'auto'
                          ? 'bg-indigo-600 text-white font-bold shadow-sm'
                          : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                      }`}
                      title="Auto Adaptive Quality"
                    >
                      <span>Auto</span>
                    </button>
                  </div>

                  {/* Quality Selector Dropdown (Low, High, 1080p, 720p, 460p, 360p, 260p, Auto) */}
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setShowQualityMenu(!showQualityMenu)}
                      className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-all shadow-sm cursor-pointer ${
                        selectedQuality !== 'auto'
                          ? 'bg-gradient-to-r from-purple-600 to-indigo-600 text-white border-purple-400 shadow-purple-900/30'
                          : 'bg-slate-900 text-slate-300 border-slate-700 hover:text-white hover:border-slate-600'
                      }`}
                      title="Video Quality Manager (High, Medium, Low, 1080p, 720p, 460p, 360p)"
                    >
                      <Settings className="w-3.5 h-3.5 text-purple-300" />
                      <span className="uppercase tracking-wider">
                        {selectedQuality === 'auto' ? 'Quality' : selectedQuality}
                      </span>
                    </button>

                    {/* Quality Selection Dropdown Menu */}
                    {showQualityMenu && (
                      <div className="absolute bottom-full right-0 mb-2 w-64 bg-slate-900/95 backdrop-blur-xl border border-slate-700 rounded-2xl shadow-2xl p-2 z-40 animate-in fade-in zoom-in-95 duration-150">
                        <div className="px-2 py-1.5 border-b border-slate-800 flex items-center justify-between mb-1.5">
                          <span className="text-[10px] font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                            <Sliders className="w-3.5 h-3.5 text-purple-400" />
                            <span>Video Quality Manager</span>
                          </span>
                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-purple-950/80 text-purple-300 font-mono border border-purple-800/40">
                            H.264 MP4
                          </span>
                        </div>

                        {/* Presets Grid */}
                        <div className="grid grid-cols-2 gap-1 mb-2 pb-2 border-b border-slate-800">
                          <button
                            type="button"
                            onClick={() => handleQualityChange('high')}
                            className={`p-1.5 rounded-xl text-left border transition-all ${
                              selectedQuality === 'high' || selectedQuality === '1080p' || selectedQuality === '720p'
                                ? 'bg-purple-600/30 border-purple-500 text-white'
                                : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700'
                            }`}
                          >
                            <span className="text-xs font-bold block text-purple-300">🚀 High Quality</span>
                            <span className="text-[9px] text-slate-400 block">Full HD • Crystal Clear</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleQualityChange('low')}
                            className={`p-1.5 rounded-xl text-left border transition-all ${
                              selectedQuality === 'low' || selectedQuality === '360p' || selectedQuality === '260p'
                                ? 'bg-amber-600/30 border-amber-500 text-white'
                                : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700'
                            }`}
                          >
                            <span className="text-xs font-bold block text-amber-300">🔋 Low Quality</span>
                            <span className="text-[9px] text-slate-400 block">Data Saver • Fast Load</span>
                          </button>
                        </div>

                        {/* Resolutions list */}
                        <div className="space-y-0.5 max-h-56 overflow-y-auto pr-0.5">
                          {[
                            { q: 'auto', label: '⚡ Auto (Adaptive)', desc: 'Network स्पीड के अनुसार अपने आप अडैप्ट' },
                            { q: '1080p', label: '1080p Full HD', desc: '1920×1080 • Best High Quality' },
                            { q: '720p', label: '720p HD', desc: '1280×720 • Fast & Sharp High Quality' },
                            { q: '460p', label: '460p Standard', desc: '854×460 • Balanced Medium Quality' },
                            { q: '360p', label: '360p Low Quality', desc: '640×360 • Data Saver & Fast Play' },
                            { q: '260p', label: '260p Super Saver', desc: '426×260 • 2G/3G Slow Net Saver' }
                          ].map(item => {
                            const isCurrent = selectedQuality === item.q || 
                              (item.q === '1080p' && selectedQuality === 'high') ||
                              (item.q === '360p' && selectedQuality === 'low');
                            return (
                              <button
                                key={item.q}
                                type="button"
                                onClick={() => handleQualityChange(item.q as any)}
                                className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left transition-all ${
                                  isCurrent
                                    ? 'bg-purple-600 text-white font-bold shadow-md'
                                    : 'text-slate-300 hover:bg-slate-800/90 hover:text-white'
                                }`}
                              >
                                <div className="flex flex-col">
                                  <span className="text-xs font-semibold leading-tight">{item.label}</span>
                                  <span className={`text-[10px] leading-tight mt-0.5 ${isCurrent ? 'text-purple-100' : 'text-slate-400'}`}>
                                    {item.desc}
                                  </span>
                                </div>
                                {isCurrent && (
                                  <Check className="w-3.5 h-3.5 shrink-0 ml-1.5 text-white" />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* PiP Button */}
                  <button
                    onClick={togglePiP}
                    className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"
                    title="Picture in Picture"
                  >
                    <Tv className="w-4 h-4" />
                  </button>

                  {/* Fullscreen Button */}
                  <button
                    onClick={handleFullScreen}
                    className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"
                    title="Fullscreen"
                  >
                    <Maximize className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Details & Delivery Sidebar */}
          <div className="flex flex-col gap-4">
            {/* Title & Caption Card */}
            <div className="p-4 rounded-xl bg-slate-900/90 border border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Video Title & Caption</span>
                <button
                  type="button"
                  onClick={() => setIsEditingMeta(!isEditingMeta)}
                  className="flex items-center gap-1 text-[11px] font-semibold text-purple-400 hover:text-purple-300 transition-colors"
                >
                  <Edit2 className="w-3 h-3" />
                  <span>{isEditingMeta ? 'Cancel' : 'Quick Edit'}</span>
                </button>
              </div>

              {isEditingMeta ? (
                <div className="space-y-2.5 pt-1">
                  <div>
                    <label className="text-[10px] text-slate-400 uppercase font-semibold block mb-1">Title</label>
                    <input
                      type="text"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      placeholder="e.g. प्यार वाले को गाली देते"
                      className="w-full px-3 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-none focus:border-purple-500"
                    />
                  </div>

                  <div>
                    <label className="text-[10px] text-slate-400 uppercase font-semibold block mb-1">Caption & Hashtags</label>
                    <textarea
                      rows={3}
                      value={editCaption}
                      onChange={(e) => setEditCaption(e.target.value)}
                      placeholder="e.g. @real #lipstick #shadowsense #mysenelook"
                      className="w-full px-3 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-none focus:border-purple-500 leading-relaxed"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[10px] text-slate-400 uppercase font-semibold block mb-1">Soundtrack Title</label>
                      <input
                        type="text"
                        value={editSoundtrackTitle}
                        onChange={(e) => setEditSoundtrackTitle(e.target.value)}
                        placeholder="Soundtrack name"
                        className="w-full px-2.5 py-1 bg-slate-950 border border-slate-700 rounded-lg text-xs text-amber-300 focus:outline-none focus:border-amber-500"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-400 uppercase font-semibold block mb-1">Audio URL</label>
                      <input
                        type="text"
                        value={editAudioUrl}
                        onChange={(e) => setEditAudioUrl(e.target.value)}
                        placeholder="https://..."
                        className="w-full px-2.5 py-1 bg-slate-950 border border-slate-700 rounded-lg text-xs text-slate-300 focus:outline-none focus:border-amber-500"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end gap-2 pt-1">
                    <button
                      type="button"
                      disabled={isSavingMeta}
                      onClick={() => setIsEditingMeta(false)}
                      className="px-3 py-1 text-xs text-slate-400 hover:text-white"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={isSavingMeta}
                      onClick={handleSaveQuickEdit}
                      className="flex items-center gap-1.5 px-3 py-1 bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold rounded-lg transition-all shadow-md"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{isSavingMeta ? 'Saving...' : 'Save Details'}</span>
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {activeItem.title && activeItem.title !== activeItem.originalName && (
                    <div className="text-sm font-bold text-white leading-snug">
                      <RichCaption
                        text={activeItem.title}
                        showAll={true}
                        className="text-sm font-bold text-white leading-snug"
                      />
                    </div>
                  )}
                  <RichCaption
                    text={activeItem.caption || activeItem.title || activeItem.originalName}
                    showAll={true}
                    className="text-xs font-medium text-slate-200 leading-relaxed"
                  />
                </>
              )}
            </div>

            {/* Audio Soundtrack Info */}
            <div className="p-3.5 rounded-xl bg-slate-950 border border-amber-900/40 flex items-center justify-between gap-3 shadow-md">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-amber-500/20 text-amber-300 border border-amber-500/30 flex items-center justify-center shrink-0">
                  <Music className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <span className="text-[10px] uppercase font-bold text-amber-400/80 block">Soundtrack / Audio Link</span>
                  <span className="text-xs font-bold text-amber-200 truncate block">
                    {activeItem.music?.title || activeItem.soundtrackTitle || `Original Audio - ${activeItem.userName || 'Creator'}`}
                  </span>
                  <span className="text-[10px] text-slate-400 font-mono truncate block">
                    {activeItem.music?.url || activeItem.audioUrl || `${window.location.origin}/api/v1/media/stream/${activeItem.id}`}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  const audioLink = activeItem.music?.url || activeItem.audioUrl || `${window.location.origin}/api/v1/media/stream/${activeItem.id}`;
                  handleCopy(audioLink, 'Audio Track URL');
                }}
                className="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 text-xs font-bold shrink-0 flex items-center gap-1.5 transition-all"
              >
                {copiedType === 'Audio Track URL' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <LinkIcon className="w-3.5 h-3.5" />}
                <span>{copiedType === 'Audio Track URL' ? 'Copied' : 'Audio Link'}</span>
              </button>
            </div>

            {/* Multi-Bitrate Video Quality Controls (260p, 360p, 460p, 720p, 1080p, Auto) */}
            <div className="p-3.5 rounded-xl bg-slate-950 border border-purple-900/40 space-y-2.5 shadow-md">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-[10px] uppercase font-bold text-purple-300 tracking-wider">
                  <Sliders className="w-3.5 h-3.5 text-purple-400" />
                  <span>Quality & Resolution (कम / ज्यादा)</span>
                </div>
                <span className="px-1.5 py-0.5 rounded bg-purple-900/40 text-purple-200 text-[10px] font-mono border border-purple-700/40 uppercase">
                  {selectedQuality === 'auto' ? 'Auto Stream' : activeItem.qualityUrls?.[selectedQuality] ? selectedQuality : 'Original'}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { q: 'auto', label: 'Auto', res: 'Adaptive' },
                  { q: '1080p', label: '1080p', res: 'Full HD' },
                  { q: '720p', label: '720p', res: 'HD' },
                  { q: '460p', label: '460p', res: '480p SD' },
                  { q: '360p', label: '360p', res: 'Saver' },
                  { q: '260p', label: '260p', res: 'Super Saver' }
                ].map((item) => (
                  <Button
                    key={item.q}
                    type="button"
                    variant="outline"
                    onClick={() => handleQualityChange(item.q as any)}
                    className="h-12 px-2 text-center flex flex-col items-center justify-center"
                  >
                    <span className="text-xs font-bold leading-tight">{item.label}</span>
                    <span className="text-[9px] leading-tight mt-0.5">{item.q === 'auto' ? 'Original / Auto' : activeItem.qualityUrls?.[item.q] ? 'Taiyar' : 'Abhi nahi bani'}</span>
                  </Button>
                ))}
              </div>

              {(user?.role === 'admin' || user?.id === activeItem.userId) && (
                <Button variant="outline" size="sm" disabled={!!encodingProgress} className="w-full" onClick={async () => {
                  const id = activeItem.id;
                  setEncodingProgress('Original video download ho raha hai…');
                  try {
                    const updated = await api.generateQualities(activeItem, undefined, ({ quality, percent }) => {
                      setEncodingProgress(`${quality} ban rahi hai ${percent}%`);
                    });
                    setCurrentMedia(previous => previous?.id === id ? updated : previous);
                    onMediaUpdated?.(updated);
                    showToast('success', 'Real qualities ready', 'Original resolution tak ki alag MP4 files save ho gayi hain.');
                  } catch (error: any) {
                    showToast('error', 'Quality generation incomplete', error.message);
                    const refreshed = await api.getMediaById(id).catch(() => null);
                    if (refreshed?.success) setCurrentMedia(previous => previous?.id === id ? refreshed.data : previous);
                  } finally { setEncodingProgress(null); }
                }}>
                  <RefreshCw className={encodingProgress ? 'animate-spin' : ''} />
                  {encodingProgress || 'Asli qualities banao / retry'}
                </Button>
              )}

              <div className="pt-1 flex items-center justify-between text-[11px] text-slate-400">
                <span>Active quality stream:</span>
                <button
                  type="button"
                  onClick={() => {
                    const qualityUrl = `${window.location.origin}/api/v1/media/stream/${activeItem.id}${selectedQuality !== 'auto' ? `?quality=${selectedQuality}` : ''}`;
                    handleCopy(qualityUrl, `${selectedQuality} Stream URL`);
                  }}
                  className="text-purple-400 hover:text-purple-300 font-semibold flex items-center gap-1"
                >
                  <Copy className="w-3 h-3" />
                  <span>Copy Stream URL</span>
                </button>
              </div>
            </div>

            {/* Creator Channel & Follow Card */}
            {creatorProfile && (
              <div className="p-4 rounded-xl bg-gradient-to-b from-slate-900 to-slate-950 border border-purple-900/40 shadow-lg space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <img
                      src={creatorProfile.avatarUrl}
                      alt={creatorProfile.name}
                      className="w-12 h-12 rounded-2xl border-2 border-purple-500/50 shadow-md object-cover bg-slate-800 shrink-0"
                      referrerPolicy="no-referrer"
                    />
                    <div>
                      <h3 className="text-sm font-bold text-white flex items-center gap-1.5 leading-tight">
                        {creatorProfile.name}
                        {creatorProfile.isVerified && <UniqueMastiVerifiedBadge className="w-4 h-4" />}
                      </h3>
                      <div className="flex flex-col gap-0.5 mt-0.5">
                        <span className="text-xs text-purple-400 font-medium">
                          {creatorProfile.username}
                        </span>
                        <span className="text-[10px] font-mono text-slate-500">
                          UID: {creatorProfile.id}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5 line-clamp-1">
                        {creatorProfile.bio}
                      </p>
                    </div>
                  </div>

                  {/* Follow / Unfollow Action Button */}
                  <button
                    type="button"
                    onClick={handleToggleFollow}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 flex items-center gap-1.5 shadow-md ${
                      isFollowing
                        ? 'bg-slate-800 hover:bg-slate-700 text-emerald-400 border border-emerald-500/50 hover:border-emerald-400'
                        : 'bg-gradient-to-r from-purple-600 via-indigo-600 to-pink-600 hover:from-purple-500 hover:to-pink-500 text-white shadow-purple-900/30'
                    }`}
                  >
                    {isFollowing ? (
                      <>
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>Following</span>
                      </>
                    ) : (
                      <>
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>Follow</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Creator Stats */}
                <div className="grid grid-cols-3 gap-2 pt-1 border-t border-slate-800/80 text-center">
                  <div className="p-2 bg-slate-900/80 rounded-lg border border-slate-800">
                    <span className="text-xs font-bold text-white block">{creatorProfile.postsCount ?? 0}</span>
                    <span className="text-[10px] text-slate-400 uppercase tracking-wider">Posts</span>
                  </div>
                  <div className="p-2 bg-slate-900/80 rounded-lg border border-slate-800">
                    <span className="text-xs font-bold text-purple-300 block">{followersCount}</span>
                    <span className="text-[10px] text-slate-400 uppercase tracking-wider">Followers</span>
                  </div>
                  <div className="p-2 bg-slate-900/80 rounded-lg border border-slate-800">
                    <span className="text-xs font-bold text-slate-200 block">{creatorProfile.followingCount ?? 0}</span>
                    <span className="text-[10px] text-slate-400 uppercase tracking-wider">Following</span>
                  </div>
                </div>

                {/* Social Media Links if present */}
                {creatorProfile.socialLinks && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {creatorProfile.socialLinks.instagram && (
                      <a
                        href={creatorProfile.socialLinks.instagram}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-pink-950/50 hover:bg-pink-900/60 text-pink-300 border border-pink-800/40 text-[11px] font-semibold transition-colors"
                      >
                        <span className="text-pink-400">📸</span> Instagram
                      </a>
                    )}
                    {creatorProfile.socialLinks.youtube && (
                      <a
                        href={creatorProfile.socialLinks.youtube}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-950/50 hover:bg-rose-900/60 text-rose-300 border border-rose-800/40 text-[11px] font-semibold transition-colors"
                      >
                        <span className="text-rose-400">▶</span> YouTube
                      </a>
                    )}
                    {creatorProfile.socialLinks.website && (
                      <a
                        href={creatorProfile.socialLinks.website}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-950/50 hover:bg-indigo-900/60 text-indigo-300 border border-indigo-800/40 text-[11px] font-semibold transition-colors"
                      >
                        <Globe className="w-3 h-3 text-indigo-400" /> Website
                      </a>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Direct URL Box */}
            <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span className="font-semibold uppercase tracking-wider text-[11px] text-purple-400 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" /> 4K Direct Streaming URL
                </span>
                <span className="text-emerald-400 text-[11px] font-semibold flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                  Active CDN
                </span>
              </div>
              <div className="flex items-center gap-2 bg-slate-900 p-2 rounded-lg border border-slate-800 font-mono text-xs text-slate-300 break-all">
                <span className="truncate flex-1">{absolutePublicUrl}</span>
                <button
                  onClick={() => handleCopy(absolutePublicUrl, 'Direct Streaming URL')}
                  className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-md transition-colors shrink-0"
                  title="Copy Direct URL"
                >
                  {copiedType === 'Direct Streaming URL' ? (
                    <Check className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {/* Social Engagement Actions */}
            <div className="p-3.5 rounded-xl bg-slate-900 border border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-300 flex items-center gap-2">
                  <span>Social Engagement</span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 text-[10px] font-mono">
                    <Eye className="w-3 h-3" />
                    <span>{viewsCount} {viewsCount === 1 ? 'View' : 'Views'}</span>
                  </span>
                </span>
                <span className="text-[10px] font-mono text-slate-500">
                  Uploaded by: {media.userId ? media.userId.slice(0, 10) : 'creator'}
                </span>
              </div>

              <div className="grid grid-cols-4 gap-2">
                {/* Like Button */}
                <button
                  type="button"
                  onClick={handleToggleLike}
                  className={`flex flex-col items-center justify-center gap-1 py-2 px-1.5 rounded-xl text-xs font-bold transition-all border ${
                    isLiked
                      ? 'bg-rose-500/20 text-rose-300 border-rose-500/40 shadow-sm shadow-rose-500/20'
                      : 'bg-slate-950 text-slate-300 hover:text-rose-400 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <Heart className={`w-4 h-4 ${isLiked ? 'fill-rose-500 text-rose-500' : ''}`} />
                  <span className="truncate text-[11px]">{likesCount} {likesCount === 1 ? 'Like' : 'Likes'}</span>
                </button>

                {/* Comments Button */}
                <button
                  type="button"
                  onClick={() => setShowCommentsDrawer(true)}
                  className="flex flex-col items-center justify-center gap-1 py-2 px-1.5 bg-slate-950 hover:bg-indigo-600/20 text-slate-300 hover:text-indigo-300 border border-slate-800 hover:border-indigo-500/40 rounded-xl text-xs font-bold transition-all"
                >
                  <MessageSquare className="w-4 h-4 text-indigo-400" />
                  <span className="truncate text-[11px]">{commentsCount} {commentsCount === 1 ? 'Comment' : 'Comments'}</span>
                </button>

                {/* Bookmark / Save Button */}
                <button
                  type="button"
                  onClick={handleToggleBookmark}
                  className={`flex flex-col items-center justify-center gap-1 py-2 px-1.5 rounded-xl text-xs font-bold transition-all border ${
                    isBookmarked
                      ? 'bg-amber-500/20 text-amber-300 border-amber-500/40 shadow-sm shadow-amber-500/20'
                      : 'bg-slate-950 text-slate-300 hover:text-amber-400 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <Bookmark className={`w-4 h-4 ${isBookmarked ? 'fill-amber-400 text-amber-400' : ''}`} />
                  <span className="truncate text-[11px]">{bookmarksCount} {isBookmarked ? 'Saved' : (bookmarksCount === 1 ? 'Save' : 'Saves')}</span>
                </button>

                {/* Share Button */}
                <button
                  type="button"
                  onClick={handleShareVideo}
                  className="flex flex-col items-center justify-center gap-1 py-2 px-1.5 bg-slate-950 hover:bg-emerald-600/20 text-slate-300 hover:text-emerald-300 border border-slate-800 hover:border-emerald-500/40 rounded-xl text-xs font-bold transition-all"
                >
                  <Share2 className="w-4 h-4 text-emerald-400" />
                  <span className="truncate text-[11px]">{sharesCount} {sharesCount === 1 ? 'Share' : 'Shares'}</span>
                </button>
              </div>
            </div>

            {/* Quick Actions */}
            <div className="grid grid-cols-2 gap-2">

              <button
                onClick={() => handleCopy(embedHtml, 'HTML5 Embed Snippet')}
                className="flex items-center justify-center gap-2 p-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-semibold border border-slate-700 transition-all"
              >
                <Code className="w-3.5 h-3.5 text-cyan-400" />
                <span>Copy 4K Embed</span>
              </button>

              <a
                href={resolvedUrl}
                download={media.originalName}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-center gap-2 p-2.5 bg-purple-600/20 hover:bg-purple-600/30 text-purple-300 border border-purple-500/30 rounded-xl text-xs font-semibold transition-all"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Original</span>
              </a>
            </div>

            {/* File & Stream Metadata */}
            <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800/80 space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5" /> Video Specifications
              </h4>
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="p-2 bg-slate-900 rounded-lg border border-slate-800/80">
                  <span className="text-slate-500 block text-[10px] uppercase">Resolution</span>
                  <span className="font-semibold text-purple-300">
                    {w > 0 && h > 0 ? `${w} × ${h} (${is4K ? '4K UHD' : 'HD'})` : qualityLabel}
                  </span>
                </div>
                <div className="p-2 bg-slate-900 rounded-lg border border-slate-800/80">
                  <span className="text-slate-500 block text-[10px] uppercase">Duration</span>
                  <span className="font-semibold text-slate-200">
                    {duration > 0 ? formatTime(duration) : 'Stream live'}
                  </span>
                </div>
                <div className="p-2 bg-slate-900 rounded-lg border border-slate-800/80">
                  <span className="text-slate-500 block text-[10px] uppercase">File Size</span>
                  <span className="font-semibold text-slate-200">{formatBytes(media.fileSize)}</span>
                </div>
                <div className="p-2 bg-slate-900 rounded-lg border border-slate-800/80">
                  <span className="text-slate-500 block text-[10px] uppercase">Codec / Format</span>
                  <span className="font-semibold text-slate-200">{media.mimeType || 'video/mp4'}</span>
                </div>
                <div className="p-2 bg-slate-900 rounded-lg border border-slate-800/80">
                  <span className="text-slate-500 block text-[10px] uppercase">Folder</span>
                  <span className="font-semibold text-slate-200 capitalize">{media.folder || 'general'}</span>
                </div>
                <div className="p-2 bg-slate-900 rounded-lg border border-slate-800/80">
                  <span className="text-slate-500 block text-[10px] uppercase">Asset ID</span>
                  <span className="font-mono text-[11px] text-slate-300 truncate block">{media.id}</span>
                </div>
              </div>

              {/* Tags */}
              {media.tags && media.tags.length > 0 && (
                <div>
                  <span className="text-slate-500 block text-[10px] uppercase mb-1.5">Tags</span>
                  <div className="flex flex-wrap gap-1.5">
                    {media.tags.map((t, idx) => (
                      <span
                        key={idx}
                        className="px-2 py-0.5 rounded-md bg-purple-950/80 text-purple-300 border border-purple-800/50 text-[11px]"
                      >
                        #{t}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
      {/* Comments Drawer for Video Player */}
      {showCommentsDrawer && activeItem && (
        <CommentsDrawer
          media={activeItem}
          isOpen={showCommentsDrawer}
          onClose={() => setShowCommentsDrawer(false)}
          onCommentsUpdated={(updatedMediaId, count) => {
            setCommentsCount(count);
            updateMediaAndNotify(updatedMediaId, { commentsCount: count });
          }}
        />
      )}
    </div>,
    document.body
  );
};
